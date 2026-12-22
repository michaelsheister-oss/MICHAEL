import { retroAudio, SPECIAL_VOICES } from './audio';
import { createFighterRuntime } from './engine';
import {
  drawEffects,
  drawFighterSprite,
  drawFishWaveAssist,
  drawLulaAssist,
  drawProjectile,
  drawRuaLambariStage,
  GROUND_Y,
  STAGE_H,
  STAGE_W,
  WORLD_W,
} from './pixelArt';
import { spriteManager } from './spriteManager';
import {
  AssistEntity,
  ComicPopup,
  FighterId,
  FighterRuntime,
  InputState,
  Particle,
  Projectile,
} from './types';

const GRAVITY = 900;
const STAGE_LEFT = 82;
const STAGE_RIGHT = WORLD_W - 82;
const CAR_X = WORLD_W / 2;
const CAR_Y = GROUND_Y;
const CAR_HALF_W = 64;
const CAR_HEIGHT = 76;
export const BONUS_TIME = 35;
export const UNO_MAX_HP = 1400;
const BONUS_PUNCH_CD = 0.26;
const BONUS_KICK_CD = 0.38;
const BONUS_SPECIAL_CAP = 75;

export type BonusPhase = 'intro' | 'active' | 'complete';

interface FlyingDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  spriteIdx: number; // 0: glass, 1: bumper, 2: tire
  size: number;
  life: number;
}

export interface BonusHudSnapshot {
  phase: BonusPhase;
  timer: number;
  carHp: number;
  carDisplayHp: number;
  carMaxHp: number;
  carStage: 0 | 1 | 2 | 3;
  damagePct: number;
  hitsLanded: number;
  scoreEarned: number;
  perfect: boolean;
  announcement: string;
  superShout: string;
  specialBanner: string;
  p1: {
    id: FighterId;
    name: string;
    special: number;
    specialReady: boolean;
    redStarShirt: boolean;
  };
}

export class BonusCarEngine {
  public p1: FighterRuntime;
  public projectiles: Projectile[] = [];
  public assists: AssistEntity[] = [];
  public particles: Particle[] = [];
  public popups: ComicPopup[] = [];
  private debris: FlyingDebris[] = [];

  public phase: BonusPhase = 'intro';
  public timer = BONUS_TIME;
  public phaseTimer = 1.85;
  public announcement = 'QUEBRA-CARRO!';
  public specialBanner = '';
  public specialBannerTimer = 0;
  public superShout = '';
  public superShoutTimer = 0;

  public carHp = UNO_MAX_HP;
  public carDisplayHp = UNO_MAX_HP;
  public carStage: 0 | 1 | 2 | 3 = 0;
  private carShakeTime = 0;
  private carFlashTime = 0;
  private carSmokeTimer = 0;
  private carFireTimer = 0;
  public hitsLanded = 0;
  public scoreEarned = 0;
  public perfect = false;

  private hitstop = 0;
  private superFlashTimer = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private flashAlpha = 0;
  private nextId = 1;
  private cameraX = CAR_X;
  private cameraZoom = 1.08;
  private p1PrevAttack = { punch: false, kick: false, jump: false, up: false, special: false };

  constructor(p1Id: FighterId) {
    this.p1 = createFighterRuntime(1, p1Id, 0);
    this.p1.x = CAR_X - 118;
    this.p1.y = GROUND_Y;
    this.p1.facing = 1;
    this.p1.special = 30; // Give players a fun head start toward their Special!
    retroAudio.setBgmTension(false);
    retroAudio.playRoundStart();
  }

  public update(dt: number, input: InputState) {
    const clampedDt = Math.max(0, Math.min(dt, 0.05));

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - clampedDt);
    if (this.carShakeTime > 0) this.carShakeTime = Math.max(0, this.carShakeTime - clampedDt);
    if (this.carFlashTime > 0) this.carFlashTime = Math.max(0, this.carFlashTime - clampedDt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - clampedDt * 3.2);
    if (this.superFlashTimer > 0) {
      this.superFlashTimer = Math.max(0, this.superFlashTimer - clampedDt);
    }
    if (this.superShoutTimer > 0) {
      this.superShoutTimer = Math.max(0, this.superShoutTimer - clampedDt);
      if (this.superShoutTimer === 0) this.superShout = '';
    }
    if (this.specialBannerTimer > 0) {
      this.specialBannerTimer = Math.max(0, this.specialBannerTimer - clampedDt);
      if (this.specialBannerTimer === 0) this.specialBanner = '';
    }

    // Smooth trailing HP bar on Uno Mille (scaled proportionally for 1400 MAX HP)
    if (this.carDisplayHp > this.carHp) {
      this.carDisplayHp = Math.max(this.carHp, this.carDisplayHp - clampedDt * 560);
    } else {
      this.carDisplayHp = this.carHp;
    }

    this.updateParticles(clampedDt);
    this.updatePopups(clampedDt);
    this.updateDebris(clampedDt);
    this.updateCarAmbientEffects(clampedDt);
    this.updateCamera(clampedDt);

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - clampedDt);
      return;
    }

    if (this.phase === 'intro') {
      this.p1.animTime += clampedDt;
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0.65 && this.announcement !== 'QUEBRE TUDO!') {
        this.announcement = 'QUEBRE TUDO!';
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'active';
        this.announcement = '';
      }
      return;
    }

    if (this.phase === 'complete') {
      this.p1.animTime += clampedDt;
      this.applyGravityAndBounds(this.p1, clampedDt);
      return;
    }

    // --- ACTIVE 35-SECOND CAR SMASH ---
    this.timer = Math.max(0, this.timer - clampedDt);
    retroAudio.setBgmTension(this.timer <= 8);

    if (this.timer <= 0) {
      this.finishBonus(false);
      return;
    }

    // Passive Special charge (+4%/s) so player gets multiple Specials during the 35s bonus!
    if (this.p1.state !== 'special') {
      this.addSpecial(4 * clampedDt);
    }

    const edges = {
      punch: input.punch && !this.p1PrevAttack.punch,
      kick: input.kick && !this.p1PrevAttack.kick,
      jump:
        (input.jump && !this.p1PrevAttack.jump) ||
        (input.up && !this.p1PrevAttack.up),
      special: input.special && !this.p1PrevAttack.special,
    };
    this.p1PrevAttack = {
      punch: input.punch,
      kick: input.kick,
      jump: input.jump,
      up: input.up,
      special: input.special,
    };

    this.updateFighter(input, edges, clampedDt);
    this.updateProjectiles(clampedDt);
    this.updateAssists(clampedDt);
    this.checkMeleeHit();

    if (this.carHp <= 0) {
      this.finishBonus(true);
    }
  }

  private updateFighter(
    input: InputState,
    edges: { punch: boolean; kick: boolean; jump: boolean; special: boolean },
    dt: number
  ) {
    const f = this.p1;
    f.animTime += dt;
    if (f.punchCooldown > 0) f.punchCooldown = Math.max(0, f.punchCooldown - dt);
    if (f.kickCooldown > 0) f.kickCooldown = Math.max(0, f.kickCooldown - dt);

    // Michael special flurry against the Uno
    if (f.state === 'special' && f.id === 'michael') {
      f.superPunchCooldown = Math.max(0, f.superPunchCooldown - dt);
      f.facing = CAR_X >= f.x ? 1 : -1;
      const distToEdge = Math.abs(CAR_X - f.x) - CAR_HALF_W;
      f.vx = distToEdge > 18 ? f.facing * (f.config.moveSpeed * 1.45) : f.facing * 24;
      if (f.superPunchCooldown <= 0 && distToEdge < 42 && f.specialDamageDealt < BONUS_SPECIAL_CAP) {
        f.superPunchCooldown = 0.22;
        f.hasHitCurrentAttack = false;
        retroAudio.playWhoosh();
      }
      f.stateTimer -= dt;
      if (f.stateTimer <= 0) {
        f.state = 'idle';
        f.vx = 0;
      }
      this.applyGravityAndBounds(f, dt);
      return;
    }

    if (f.state === 'special') {
      this.updateSpecialState(f, dt);
      this.applyGravityAndBounds(f, dt);
      return;
    }

    if (f.headScale > 1) {
      f.headScale = Math.max(1, f.headScale - dt * 5);
    }

    if (f.state === 'punch' || f.state === 'kick') {
      f.stateTimer -= dt;
      if (f.isGrounded) f.vx *= Math.pow(0.01, dt);
      if (f.stateTimer <= 0) {
        f.state = f.isGrounded ? 'idle' : 'jump';
        f.hasHitCurrentAttack = false;
      }
      this.applyGravityAndBounds(f, dt);
      return;
    }

    // Face the Uno Mille when grounded so attacks always aim cleanly at the car!
    if (f.isGrounded) {
      f.facing = CAR_X >= f.x ? 1 : -1;
    }

    // Activate fighter Special!
    if (edges.special && f.special >= 100 && f.isGrounded) {
      this.activateSpecial(f);
      return;
    }

    // Jump & Double Jump (lets player vault cleanly over the Uno Mille!)
    if (edges.jump && f.isGrounded) {
      f.vy = -f.config.jumpForce;
      f.isGrounded = false;
      f.jumpCount = 1;
      f.state = 'jump';
      retroAudio.playJump();
    } else if (edges.jump && !f.isGrounded && f.jumpCount === 1) {
      f.vy = -Math.round(f.config.jumpForce * 0.9);
      f.jumpCount = 2;
      f.state = 'jump';
      if (input.right && !input.left) f.vx = f.config.moveSpeed * 1.15;
      else if (input.left && !input.right) f.vx = -f.config.moveSpeed * 1.15;
      this.spawnDoubleJumpEffect(f.x, f.y - 2);
      retroAudio.playDoubleJump();
    }

    // Punch & Kick
    if (edges.punch && f.punchCooldown <= 0) {
      f.state = 'punch';
      f.stateDuration = 0.21;
      f.stateTimer = f.stateDuration;
      f.punchCooldown = BONUS_PUNCH_CD;
      f.hasHitCurrentAttack = false;
      if (f.isGrounded) f.vx = f.facing * 26;
      retroAudio.playWhoosh();
      this.applyGravityAndBounds(f, dt);
      return;
    }
    if (edges.kick && f.kickCooldown <= 0) {
      f.state = 'kick';
      f.stateDuration = 0.28;
      f.stateTimer = f.stateDuration;
      f.kickCooldown = BONUS_KICK_CD;
      f.hasHitCurrentAttack = false;
      if (f.isGrounded) f.vx = f.facing * 32;
      retroAudio.playWhoosh();
      this.applyGravityAndBounds(f, dt);
      return;
    }

    // Movement
    if (!f.isGrounded) {
      const airSpeed = f.config.moveSpeed * (f.jumpCount >= 2 ? 1.12 : 1.0);
      if (input.right && !input.left) f.vx = airSpeed;
      else if (input.left && !input.right) f.vx = -airSpeed;
      else f.vx *= Math.pow(0.18, dt);
    } else if (input.down) {
      f.state = 'crouch';
      f.vx = 0;
    } else if (input.right && !input.left) {
      f.vx = f.config.moveSpeed;
      f.state = 'walk';
    } else if (input.left && !input.right) {
      f.vx = -f.config.moveSpeed;
      f.state = 'walk';
    } else {
      f.vx = 0;
      f.state = 'idle';
    }

    this.applyGravityAndBounds(f, dt);
  }

  private activateSpecial(f: FighterRuntime) {
    f.special = 0;
    f.specialDamageDealt = 0;
    f.facing = CAR_X >= f.x ? 1 : -1;
    f.state = 'special';
    f.specialPhase = 0;
    f.specialFiredCount = 0;
    f.hasHitCurrentAttack = false;
    f.vx = 0;

    this.specialBanner = f.config.specialBanner;
    this.specialBannerTimer = 1.6;
    this.superShout = SPECIAL_VOICES[f.id].text;
    this.superShoutTimer = 0.95;
    this.superFlashTimer = 0.36;
    this.flashAlpha = 0.72;
    this.hitstop = 0.36;
    this.triggerShake(0.4, 6);
    retroAudio.playSpecialForFighter(f.id);
    this.spawnBurst(f.x, f.y - 40, f.config.accentColor, 14);

    if (f.id === 'lucas') {
      f.stateDuration = 1.0;
      f.stateTimer = 1.0;
    } else if (f.id === 'vinicius') {
      f.stateDuration = 0.7;
      f.stateTimer = 0.7;
      this.spawnPopup('ONDA PEIXE!', f.x + f.facing * 18, f.y - 84, '#7dd3fc', '#0c4a6e', 1.0);
    } else if (f.id === 'samuel') {
      f.stateDuration = 0.9;
      f.stateTimer = 0.9;
      f.headScale = 1.2;
    } else if (f.id === 'paulo') {
      f.redStarShirtActive = true;
      f.stateDuration = 0.95;
      f.stateTimer = 0.95;
      const startX =
        f.facing === 1
          ? Math.max(STAGE_LEFT - 40, f.x - 85)
          : Math.min(STAGE_RIGHT + 40, f.x + 85);
      this.assists.push({
        id: this.nextId++,
        ownerSlot: 1,
        kind: 'lula',
        x: startX,
        y: GROUND_Y,
        vx: f.facing * 270,
        facing: f.facing,
        phase: 'enter',
        timer: 2.5,
        punchTimer: 0,
        hitsRemaining: 5,
        animTime: 0,
        active: true,
      });
      this.spawnPopup('ASSIST LULA!', f.x, f.y - 84, '#facc15', '#7f1d1d', 1.0);
    } else if (f.id === 'michael') {
      f.superPunchCooldown = 0.2;
      f.stateDuration = 1.3;
      f.stateTimer = 1.3;
      this.spawnPopup('FÚRIA!', f.x, f.y - 88, '#fef08a', '#78350f', 1.05);
    }
  }

  private updateSpecialState(f: FighterRuntime, dt: number) {
    f.stateTimer -= dt;
    const elapsed = f.stateDuration - f.stateTimer;

    if (f.id === 'lucas') {
      if (f.specialPhase === 0 && elapsed >= 0.2) {
        f.specialPhase = 1;
        this.spawnBurst(f.x + f.facing * 32, f.y - 68, '#fef08a', 10);
      }
      const fireTimes = [0.28, 0.4, 0.52, 0.64, 0.76, 0.88];
      const spread = [-42, 16, -18, 42, -26, 20];
      if (f.specialFiredCount < fireTimes.length && elapsed >= fireTimes[f.specialFiredCount]) {
        const idx = f.specialFiredCount++;
        const targetX = CAR_X + spread[idx];
        const spawnX = targetX - f.facing * 120;
        this.projectiles.push({
          id: this.nextId++,
          ownerSlot: 1,
          kind: 'peteca_meteor',
          x: spawnX,
          y: -18,
          vx: f.facing * 200,
          vy: 335,
          width: 26,
          height: 26,
          damage: 13,
          facing: f.facing,
          rotation: idx * 1.1,
          life: 1.5,
          active: true,
          hitAlready: false,
        });
        retroAudio.playLucasMeteorWhistle((idx % 3) * 90 - 60);
      }
    } else if (f.id === 'vinicius') {
      if (elapsed >= 0.26 && f.specialFiredCount === 0) {
        f.specialFiredCount = 1;
        this.assists.push({
          id: this.nextId++,
          ownerSlot: 1,
          kind: 'fish_wave',
          x: f.x + f.facing * 42,
          y: GROUND_Y,
          vx: f.facing * 265,
          facing: f.facing,
          phase: 'enter',
          timer: 2.3,
          punchTimer: 0,
          hitsRemaining: 5,
          animTime: 0,
          active: true,
        });
        retroAudio.playFishSplash();
      }
    } else if (f.id === 'samuel') {
      if (elapsed < 0.22) {
        f.specialPhase = 0;
        f.headScale = 1.0 + (elapsed / 0.22) * 1.65;
        f.vx = -f.facing * 20;
      } else if (elapsed < 0.68) {
        f.specialPhase = 1;
        f.headScale = 2.65;
        f.vx = f.facing * 355;
      } else {
        f.specialPhase = 2;
        f.vx *= 0.85;
        f.headScale = Math.max(1, f.headScale - dt * 7);
      }
    } else if (f.id === 'paulo') {
      f.vx = 0;
    }

    if (f.stateTimer <= 0) {
      f.state = 'idle';
      f.vx = 0;
      f.specialPhase = 0;
    }
  }

  private applyGravityAndBounds(f: FighterRuntime, dt: number) {
    const prevX = f.x;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    if (f.y < GROUND_Y) {
      f.vy += GRAVITY * dt;
      f.isGrounded = false;
    } else {
      f.y = GROUND_Y;
      f.vy = 0;
      if (!f.isGrounded) {
        f.isGrounded = true;
        f.jumpCount = 0;
        if (f.state === 'jump') f.state = 'idle';
      }
    }

    // Prevent walking straight through the Uno Mille body when on the ground,
    // while allowing jumping/double-jumping cleanly over the roof!
    const nearGround = GROUND_Y - f.y < 46;
    const minSep = CAR_HALF_W + 14;
    if (nearGround && Math.abs(f.x - CAR_X) < minSep) {
      const side = prevX <= CAR_X ? -1 : 1;
      f.x = CAR_X + side * minSep;
    }

    f.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f.x));
  }

  private getCarHurtbox() {
    return {
      x: CAR_X - CAR_HALF_W,
      y: CAR_Y - CAR_HEIGHT,
      w: CAR_HALF_W * 2,
      h: CAR_HEIGHT,
    };
  }

  private checkMeleeHit() {
    const f = this.p1;
    if (f.hasHitCurrentAttack || this.carHp <= 0) return;

    const isNormal = f.state === 'punch' || f.state === 'kick';
    const isSamuel = f.state === 'special' && f.id === 'samuel' && f.specialPhase === 1;
    const isMichael = f.state === 'special' && f.id === 'michael';
    if (!isNormal && !isSamuel && !isMichael) return;

    if (isNormal) {
      const elapsed = f.stateDuration - f.stateTimer;
      if (elapsed < 0.04 || elapsed > f.stateDuration - 0.04) return;
    }

    let reach = 48;
    let hitY = f.y - 62;
    let hitH = 34;
    let damage = 15;
    let heavy = false;
    let isSpecial = false;

    if (f.state === 'kick') {
      reach = 58;
      hitY = f.y - 46;
      hitH = 34;
      damage = 24;
      heavy = true;
    } else if (isSamuel) {
      reach = 60;
      hitY = f.y - 96;
      hitH = 66;
      damage = 70;
      heavy = true;
      isSpecial = true;
    } else if (isMichael) {
      reach = 56;
      hitY = f.y - 72;
      hitH = 44;
      damage = 15;
      heavy = true;
      isSpecial = true;
    }

    const hitbox = {
      x: f.facing === 1 ? f.x + 2 : f.x - 2 - reach,
      y: hitY,
      w: reach,
      h: hitH,
    };
    const carBox = this.getCarHurtbox();

    if (this.boxesOverlap(hitbox, carBox)) {
      f.hasHitCurrentAttack = true;
      const hitX = f.facing === 1 ? CAR_X - CAR_HALF_W + 12 : CAR_X + CAR_HALF_W - 12;
      const hitYPos = Math.max(CAR_Y - CAR_HEIGHT + 12, Math.min(CAR_Y - 18, hitY + hitH / 2));
      this.applyCarDamage(damage, hitX, hitYPos, heavy, isSpecial, f.facing);
    }
  }

  private updateProjectiles(dt: number) {
    const newExplosions: Projectile[] = [];
    const carBox = this.getCarHurtbox();

    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      if (pr.kind === 'peteca_explosion') {
        pr.life -= dt;
        if (pr.life <= 0) pr.active = false;
        continue;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rotation += dt * 16;
      pr.life -= dt;

      if (pr.life <= 0 || pr.x < -120 || pr.x > WORLD_W + 120) {
        pr.active = false;
        continue;
      }

      if (pr.kind === 'peteca_meteor' && Math.random() < 0.8) {
        this.spawnParticle(
          pr.x - pr.facing * 6,
          pr.y - 6,
          -pr.vx * 0.14,
          -pr.vy * 0.12,
          Math.random() < 0.5 ? '#facc15' : '#f97316',
          3,
          0.22,
          60
        );
      }

      const box = {
        x: pr.x - pr.width / 2,
        y: pr.y - pr.height / 2,
        w: pr.width,
        h: pr.height,
      };
      if (!pr.hitAlready && (this.boxesOverlap(box, carBox) || pr.y >= GROUND_Y - 8)) {
        pr.hitAlready = true;
        pr.active = false;
        newExplosions.push({
          id: this.nextId++,
          ownerSlot: 1,
          kind: 'peteca_explosion',
          x: pr.x,
          y: Math.min(pr.y, GROUND_Y - 12),
          vx: 0,
          vy: 0,
          width: 44,
          height: 44,
          damage: 0,
          facing: pr.facing,
          rotation: 0,
          life: 0.32,
          active: true,
          hitAlready: true,
        });
        if (Math.abs(pr.x - CAR_X) <= CAR_HALF_W + 26) {
          this.applyCarDamage(pr.damage, pr.x, Math.min(pr.y, CAR_Y - 26), true, true, pr.facing);
        }
      }
    }

    if (newExplosions.length > 0) this.projectiles.push(...newExplosions);
    this.projectiles = this.projectiles.filter((p) => p.active);
  }

  private updateAssists(dt: number) {
    for (const a of this.assists) {
      if (!a.active) continue;
      a.animTime += dt;
      a.timer -= dt;

      const targetX = CAR_X - a.facing * (CAR_HALF_W + 12);

      if (a.phase === 'enter') {
        a.x += a.vx * dt;
        if (Math.abs(a.x - targetX) < 28) {
          a.phase = 'flurry';
          a.punchTimer = 0.04;
        }
      } else if (a.phase === 'flurry') {
        a.x += (targetX - a.x) * Math.min(1, dt * 14);
        a.punchTimer -= dt;
        if (a.punchTimer <= 0 && a.hitsRemaining > 0) {
          a.hitsRemaining--;
          a.punchTimer = 0.16;
          const isFinisher = a.hitsRemaining === 0;
          const hitX = CAR_X - a.facing * (CAR_HALF_W - 14);
          this.applyCarDamage(
            isFinisher ? 20 : 13,
            hitX,
            CAR_Y - 38,
            isFinisher,
            true,
            a.facing
          );
          if (a.hitsRemaining <= 0) {
            a.phase = 'exit';
            a.vx = a.kind === 'fish_wave' ? a.facing * 120 : -a.facing * 260;
            a.timer = Math.min(a.timer, 0.35);
          }
        }
      } else if (a.phase === 'exit') {
        a.x += a.vx * dt;
      }

      if (a.timer <= 0 || a.x < -80 || a.x > WORLD_W + 80) {
        a.active = false;
      }
    }
    this.assists = this.assists.filter((a) => a.active);
  }

  private applyCarDamage(
    rawDmg: number,
    hitX: number,
    hitY: number,
    heavy: boolean,
    isSpecial: boolean,
    dir: 1 | -1
  ) {
    if (this.carHp <= 0 || this.phase !== 'active') return;

    let dmg = rawDmg;
    if (isSpecial) {
      const rem = Math.max(0, BONUS_SPECIAL_CAP - this.p1.specialDamageDealt);
      if (rem <= 0) return;
      dmg = Math.min(rawDmg, rem);
      this.p1.specialDamageDealt += dmg;
    }

    const prevStage = this.carStage;
    this.carHp = Math.max(0, this.carHp - dmg);
    this.hitsLanded += 1;
    this.carShakeTime = heavy ? 0.22 : 0.14;
    this.carFlashTime = 0.09;

    // Update 4 visual damage stages: 0 (Intact) -> 1 (<=75% Glass) -> 2 (<=50% Dented+Smoke) -> 3 (0% Wreck+Fire)
    const ratio = this.carHp / UNO_MAX_HP;
    if (this.carHp <= 0) this.carStage = 3;
    else if (ratio <= 0.5) this.carStage = 2;
    else if (ratio <= 0.75) this.carStage = 1;
    else this.carStage = 0;

    // Fast Special energy charge on non-special hits
    if (!isSpecial) {
      this.addSpecial(heavy ? 22 : 14);
    }

    // Sparks + metallic chunks + glass splinters on EVERY hit!
    this.spawnCarImpactParticles(hitX, hitY, dir, heavy);

    if (this.carStage > prevStage) {
      if (this.carStage === 1) {
        retroAudio.playCarStageBreak();
        this.spawnFlyingDebris(CAR_X, CAR_Y - 50, 0, dir); // Glass burst
        this.spawnCarImpactParticles(CAR_X, CAR_Y - 46, dir, true);
        this.spawnPopup('VIDROS!', CAR_X, CAR_Y - 92, '#7dd3fc', '#0c4a6e', 1.1);
      } else if (this.carStage === 2) {
        retroAudio.playCarStageBreak();
        this.spawnFlyingDebris(CAR_X + dir * 24, CAR_Y - 24, 1, dir); // Detached bumper!
        this.spawnCarImpactParticles(CAR_X, CAR_Y - 36, dir, true);
        this.spawnPopup('AMASSOU!', CAR_X, CAR_Y - 92, '#fde047', '#713f12', 1.15);
      }
    } else {
      retroAudio.playCarHit(heavy);
      const labels = heavy ? ['CRASH!', 'SMASH!', 'BAM!'] : ['POW!', 'CLANG!', 'CRACK!'];
      const label = labels[Math.floor(Math.random() * labels.length)];
      this.spawnPopup(
        label,
        hitX + (Math.random() - 0.5) * 18,
        hitY - 18,
        heavy ? '#fde047' : '#ffffff',
        '#7f1d1d',
        heavy ? 1.05 : 0.88
      );
    }

    this.hitstop = heavy ? 0.05 : 0.025;
    this.triggerShake(heavy ? 0.16 : 0.09, heavy ? 4.2 : 2.1);
  }

  private finishBonus(destroyed: boolean) {
    this.phase = 'complete';
    this.perfect = destroyed;
    retroAudio.setBgmTension(false);
    retroAudio.stopBgm(true);

    if (destroyed) {
      this.carHp = 0;
      this.carStage = 3;
      this.announcement = 'PERFECT! +BONUS';
      this.flashAlpha = 0.85;
      this.hitstop = 0.22;
      this.triggerShake(0.5, 7.5);
      this.p1.state = 'victory';
      this.scoreEarned = Math.round(3000 + this.timer * 150 + 2000);
      retroAudio.playCarExplode();

      // Big wreck debris shower (glass, bumper, tire + massive sparks & fire)
      this.spawnFlyingDebris(CAR_X - 18, CAR_Y - 48, 0, -1);
      this.spawnFlyingDebris(CAR_X + 20, CAR_Y - 26, 1, 1);
      this.spawnFlyingDebris(CAR_X, CAR_Y - 22, 2, -1);
      this.spawnBurst(CAR_X, CAR_Y - 34, '#f97316', 22);
      this.spawnBurst(CAR_X - 24, CAR_Y - 44, '#facc15', 14);
      this.spawnPopup('PERFECT! +BONUS', CAR_X, CAR_Y - 98, '#fde047', '#7f1d1d', 1.3);
    } else {
      this.announcement = 'TIME UP!';
      const pct = Math.max(0, Math.min(1, (UNO_MAX_HP - this.carHp) / UNO_MAX_HP));
      this.scoreEarned = Math.round(pct * 2200);
      retroAudio.playKO();
      this.spawnPopup('TIME UP!', CAR_X, CAR_Y - 94, '#fb923c', '#000000', 1.25);
    }
  }

  private updateCarAmbientEffects(dt: number) {
    // Stage 2 (<=50%): rising gray smoke puffs from hood
    if (this.carStage >= 2) {
      this.carSmokeTimer -= dt;
      if (this.carSmokeTimer <= 0) {
        this.carSmokeTimer = this.carStage === 3 ? 0.08 : 0.14;
        const hoodX = CAR_X + 26 + (Math.random() - 0.5) * 18;
        this.spawnParticle(
          hoodX,
          CAR_Y - 44,
          (Math.random() - 0.5) * 18,
          -34 - Math.random() * 28,
          this.carStage === 3 ? '#334155' : '#94a3b8',
          this.carStage === 3 ? 6 : 5,
          0.65 + Math.random() * 0.25,
          -12
        );
      }
    }

    // Stage 3 (0% destroyed): roaring pixel fire flames on the wrecked Uno Mille!
    if (this.carStage === 3) {
      this.carFireTimer -= dt;
      if (this.carFireTimer <= 0) {
        this.carFireTimer = 0.05;
        const fireColors = ['#fef08a', '#facc15', '#f97316', '#ef4444'];
        const fx = CAR_X + (Math.random() - 0.2) * 64;
        this.spawnParticle(
          fx,
          CAR_Y - 32 - Math.random() * 14,
          (Math.random() - 0.5) * 26,
          -45 - Math.random() * 45,
          fireColors[Math.floor(Math.random() * fireColors.length)],
          3 + Math.floor(Math.random() * 3),
          0.32 + Math.random() * 0.18,
          -20
        );
      }
    }
  }

  private spawnCarImpactParticles(x: number, y: number, dir: 1 | -1, heavy: boolean) {
    const count = heavy ? 16 : 9;
    const palette = ['#fef08a', '#facc15', '#e2e8f0', '#94a3b8', '#7dd3fc', '#bae6fd', '#f97316'];
    for (let i = 0; i < count; i++) {
      const spreadVx = (Math.random() - 0.5) * 190 + dir * (40 + Math.random() * 85);
      const vy = -75 - Math.random() * 155;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 16,
        y + (Math.random() - 0.5) * 14,
        spreadVx,
        vy,
        palette[i % palette.length],
        i % 3 === 0 ? 4 : 3,
        0.3 + Math.random() * 0.28,
        420
      );
    }
    if (heavy && Math.random() < 0.45) {
      this.spawnFlyingDebris(x, y, Math.random() < 0.65 ? 0 : 1, dir);
    }
  }

  private spawnFlyingDebris(x: number, y: number, spriteIdx: number, dir: 1 | -1) {
    this.debris.push({
      x,
      y,
      vx: dir * (75 + Math.random() * 95) + (Math.random() - 0.5) * 60,
      vy: -175 - Math.random() * 110,
      rot: 0,
      vrot: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 6),
      spriteIdx,
      size: spriteIdx === 1 ? 30 : 22,
      life: 1.35,
    });
  }

  private updateDebris(dt: number) {
    for (const d of this.debris) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 580 * dt;
      d.rot += d.vrot * dt;
      if (d.y > GROUND_Y - 4) {
        d.y = GROUND_Y - 4;
        d.vy = -d.vy * 0.35;
        d.vx *= 0.7;
      }
      d.life -= dt;
    }
    this.debris = this.debris.filter((d) => d.life > 0);
  }

  private addSpecial(amount: number) {
    if (amount <= 0 || this.p1.special >= 100) return;
    const prev = this.p1.special;
    this.p1.special = Math.min(100, this.p1.special + amount);
    if (prev < 100 && this.p1.special >= 100) {
      retroAudio.playSpecialReady();
      this.spawnBurst(this.p1.x, this.p1.y - 54, '#facc15', 10);
    }
  }

  private updateCamera(dt: number) {
    const targetX = (this.p1.x + CAR_X) / 2;
    const lerpAlpha = 1 - Math.pow(1 - 0.1, dt * 60);
    this.cameraX += (targetX - this.cameraX) * lerpAlpha;
    const visibleW = STAGE_W / this.cameraZoom;
    this.cameraX = Math.max(visibleW / 2, Math.min(WORLD_W - visibleW / 2, this.cameraX));
  }

  private boxesOverlap(
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  private triggerShake(duration: number, intensity: number) {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number,
    gravity = 260
  ) {
    this.particles.push({ x, y, vx, vy, size, color, life, maxLife: life, gravity });
  }

  private spawnBurst(x: number, y: number, color: string, count: number) {
    const colors = [color, '#ffffff', '#facc15'];
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 65 + Math.random() * 145;
      this.spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 35,
        colors[i % colors.length],
        3,
        0.26 + Math.random() * 0.22,
        300
      );
    }
  }

  private spawnDoubleJumpEffect(x: number, y: number) {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 14,
      size: 16,
      color: '#e0f2fe',
      life: 0.26,
      maxLife: 0.26,
      gravity: 0,
      shape: 'air_ring',
    });
  }

  private spawnPopup(
    text: string,
    x: number,
    y: number,
    color: string,
    outlineColor: string,
    scale = 1
  ) {
    this.popups.push({
      id: this.nextId++,
      text,
      x: Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, x)),
      y: Math.max(54, y),
      vy: -28,
      color,
      outlineColor,
      scale,
      life: 0.72,
      maxLife: 0.72,
    });
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private updatePopups(dt: number) {
    for (const pop of this.popups) {
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
      pop.life -= dt;
    }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  private drawUnoMille(ctx: CanvasRenderingContext2D) {
    const shakeX =
      this.carShakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * 5.5) : 0;
    const shakeY =
      this.carShakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * 2.5) : 0;

    // Ground shadow under Uno Mille
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(CAR_X, CAR_Y + 2, CAR_HALF_W + 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const sheet = spriteManager.getUnoSheet();
    if (sheet) {
      const frame = sheet.stages[this.carStage] || sheet.stages[0];
      const targetH = this.carStage === 3 ? 96 : 90;
      const scale = targetH / Math.max(1, frame.h);
      const drawW = Math.round(frame.w * scale);
      const drawH = Math.round(frame.h * scale);
      const dx = Math.round(CAR_X - drawW / 2 + shakeX);
      const dy = Math.round(CAR_Y - drawH + 6 + shakeY);

      ctx.save();
      if (this.carFlashTime > 0) {
        ctx.filter = 'brightness(1.75) contrast(1.15)';
      }
      ctx.drawImage(
        sheet.canvas,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        dx,
        dy,
        drawW,
        drawH
      );
      ctx.filter = 'none';
      ctx.restore();
      return;
    }

    // Crisp 8-bit procedural fallback while Uno sprite sheet finishes decoding
    ctx.save();
    ctx.translate(CAR_X + shakeX, CAR_Y + shakeY);
    ctx.fillStyle = this.carFlashTime > 0 ? '#ffffff' : '#f1f5f9';
    ctx.fillRect(-56, -42, 112, 32);
    ctx.fillRect(-38, -64, 68, 24);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(-56, -42, 112, 32);
    ctx.strokeRect(-38, -64, 68, 24);
    // Roof ladder ("escada da firma")
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-44, -72, 82, 5);
    ctx.strokeRect(-44, -72, 82, 5);
    // Windows
    ctx.fillStyle = this.carStage >= 1 ? '#38bdf8' : '#0f172a';
    ctx.fillRect(-32, -60, 26, 16);
    ctx.fillRect(0, -60, 24, 16);
    // Wheels
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(-34, -8, 12, 0, Math.PI * 2);
    ctx.arc(34, -8, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawFlyingDebris(ctx: CanvasRenderingContext2D) {
    const sheet = spriteManager.getUnoSheet();
    for (const d of this.debris) {
      ctx.save();
      ctx.translate(Math.round(d.x), Math.round(d.y));
      ctx.rotate(d.rot);
      ctx.globalAlpha = Math.max(0, Math.min(1, d.life * 1.4));
      if (sheet && sheet.debris[d.spriteIdx]) {
        const fr = sheet.debris[d.spriteIdx];
        const sc = d.size / Math.max(fr.w, fr.h);
        const dw = Math.round(fr.w * sc);
        const dh = Math.round(fr.h * sc);
        ctx.drawImage(sheet.canvas, fr.x, fr.y, fr.w, fr.h, -dw / 2, -dh / 2, dw, dh);
      } else {
        ctx.fillStyle = d.spriteIdx === 0 ? '#bae6fd' : d.spriteIdx === 2 ? '#1e293b' : '#e2e8f0';
        ctx.fillRect(-6, -4, 12, 8);
      }
      ctx.restore();
    }
  }

  public render(ctx: CanvasRenderingContext2D) {
    ctx.imageSmoothingEnabled = false;
    ctx.save();

    if (this.shakeTime > 0) {
      const sx = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      const sy = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      ctx.translate(sx, sy);
    }

    const zoom = this.cameraZoom;
    const viewH = STAGE_H / zoom;
    const camY = STAGE_H - viewH / 2;
    ctx.translate(STAGE_W / 2, STAGE_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.cameraX, -camY);

    // 1. Rua Lambari Stage
    drawRuaLambariStage(ctx);

    // 2. Uno Mille com Escada da Firma parked in the middle of the street
    this.drawUnoMille(ctx);

    // 3. Super Flash spotlight or Player Fighter
    if (this.superFlashTimer > 0) {
      ctx.fillStyle = 'rgba(2, 6, 22, 0.65)';
      ctx.fillRect(-40, -60, WORLD_W + 80, STAGE_H + 120);
      ctx.save();
      ctx.filter = 'brightness(1.25)';
      drawFighterSprite(ctx, this.p1);
      ctx.filter = 'none';
      ctx.restore();
    } else {
      drawFighterSprite(ctx, this.p1);
    }

    // 4. Assists & Projectiles
    for (const a of this.assists) {
      if (a.kind === 'fish_wave') drawFishWaveAssist(ctx, a);
      else drawLulaAssist(ctx, a);
    }
    for (const pr of this.projectiles) {
      drawProjectile(ctx, pr);
    }

    // 5. Flying car debris (glass, bumper, tire) + sparks & comic popups
    this.drawFlyingDebris(ctx);
    drawEffects(ctx, this.particles, this.popups);

    ctx.restore();

    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
  }

  public getHudSnapshot(): BonusHudSnapshot {
    const damagePct = Math.round(((UNO_MAX_HP - this.carHp) / UNO_MAX_HP) * 100);
    return {
      phase: this.phase,
      timer: Math.ceil(this.timer),
      carHp: this.carHp,
      carDisplayHp: this.carDisplayHp,
      carMaxHp: UNO_MAX_HP,
      carStage: this.carStage,
      damagePct,
      hitsLanded: this.hitsLanded,
      scoreEarned: this.scoreEarned,
      perfect: this.perfect,
      announcement: this.announcement,
      superShout: this.superShout,
      specialBanner: this.specialBanner,
      p1: {
        id: this.p1.id,
        name: this.p1.config.name,
        special: this.p1.special,
        specialReady: this.p1.special >= 100,
        redStarShirt: this.p1.redStarShirtActive,
      },
    };
  }
}
