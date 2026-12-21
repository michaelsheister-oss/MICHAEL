import { retroAudio, SPECIAL_VOICES } from './audio';
import { FIGHTER_MAP, recordCareerWin } from './fighters';
import {
  drawRuaLambariStage,
  drawEffects,
  drawFighterSprite,
  drawFishWaveAssist,
  drawLulaAssist,
  drawProjectile,
  GROUND_Y,
  STAGE_H,
  STAGE_W,
} from './pixelArt';
import {
  AssistEntity,
  ComicPopup,
  FighterId,
  FighterRuntime,
  HudSnapshot,
  InputState,
  MatchPhase,
  Particle,
  Projectile,
} from './types';

const GRAVITY = 900;
const STAGE_LEFT = 28;
const STAGE_RIGHT = STAGE_W - 28;
const MAX_HP = 100;
const ROUND_TIME = 99;
const WINS_NEEDED = 2;

export function createEmptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    punch: false,
    kick: false,
    jump: false,
    special: false,
  };
}

export function createFighterRuntime(
  slot: 1 | 2,
  id: FighterId,
  wins = 0
): FighterRuntime {
  const config = FIGHTER_MAP[id];
  return {
    slot,
    id,
    config,
    x: slot === 1 ? 132 : STAGE_W - 132,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing: slot === 1 ? 1 : -1,
    hp: MAX_HP,
    maxHp: MAX_HP,
    displayHp: MAX_HP,
    special: 25,
    state: 'idle',
    stateTimer: 0,
    stateDuration: 0,
    animTime: 0,
    hasHitCurrentAttack: false,
    invulnerableTimer: 0,
    superModeTimer: 0,
    superPunchCooldown: 0,
    redStarShirtActive: false,
    headScale: 1,
    specialPhase: 0,
    specialFiredCount: 0,
    comboCount: 0,
    comboTimer: 0,
    hitFlash: 0,
    isGrounded: true,
    isBlocking: false,
    wins,
    stats: {
      hitsLanded: 0,
      specialsUsed: 0,
      blocks: 0,
    },
  };
}

export class FightEngine {
  public p1: FighterRuntime;
  public p2: FighterRuntime;
  public projectiles: Projectile[] = [];
  public assists: AssistEntity[] = [];
  public particles: Particle[] = [];
  public popups: ComicPopup[] = [];

  public phase: MatchPhase = 'intro';
  public round = 1;
  public timer = ROUND_TIME;
  public phaseTimer = 1.8;
  public announcement = 'ROUND 1';
  public specialBanner = '';
  public specialBannerSlot: 1 | 2 | null = null;
  public specialBannerTimer = 0;
  public superShout = '';
  public superShoutSlot: 1 | 2 | null = null;
  public superShoutTimer = 0;
  public winnerSlot: 1 | 2 | null = null;

  private elapsed = 0;
  private hitstop = 0;
  private superFlashTimer = 0;
  private superFlashSlot: 1 | 2 | null = null;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private flashAlpha = 0;
  private nextId = 1;

  private p1PrevAttack = { punch: false, kick: false, jump: false, special: false };
  private aiDecisionTimer = 0;
  private aiAction: 'approach' | 'retreat' | 'idle' | 'jump_in' | 'crouch' = 'approach';
  private aiBlockTimer = 0;
  private aiAttackCooldown = 0.4;

  constructor(p1Id: FighterId, p2Id: FighterId) {
    this.p1 = createFighterRuntime(1, p1Id, 0);
    this.p2 = createFighterRuntime(2, p2Id, 0);
    this.startRound(1);
  }

  public restartMatch() {
    const p1Id = this.p1.id;
    const p2Id = this.p2.id;
    this.p1 = createFighterRuntime(1, p1Id, 0);
    this.p2 = createFighterRuntime(2, p2Id, 0);
    this.winnerSlot = null;
    this.startRound(1);
  }

  private startRound(roundNum: number) {
    this.round = roundNum;
    const p1Wins = this.p1.wins;
    const p2Wins = this.p2.wins;
    const p1Stats = { ...this.p1.stats };
    const p2Stats = { ...this.p2.stats };

    this.p1 = createFighterRuntime(1, this.p1.id, p1Wins);
    this.p2 = createFighterRuntime(2, this.p2.id, p2Wins);
    this.p1.stats = p1Stats;
    this.p2.stats = p2Stats;

    this.projectiles = [];
    this.assists = [];
    this.particles = [];
    this.popups = [];
    this.timer = ROUND_TIME;
    this.phase = 'intro';
    this.phaseTimer = 1.75;
    this.announcement = `ROUND ${roundNum}`;
    this.specialBanner = '';
    this.specialBannerSlot = null;
    this.specialBannerTimer = 0;
    this.superShout = '';
    this.superShoutSlot = null;
    this.superShoutTimer = 0;
    this.superFlashTimer = 0;
    this.superFlashSlot = null;
    this.hitstop = 0;
    this.shakeTime = 0;

    retroAudio.setBgmTension(false);
    retroAudio.playRoundStart();
    if (roundNum > 1) {
      retroAudio.startBgm('fight', true);
    }
  }

  public update(dt: number, p1Input: InputState) {
    const clampedDt = Math.max(0, Math.min(dt, 0.05));
    this.elapsed += clampedDt;

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - clampedDt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - clampedDt * 3.4);
    if (this.superFlashTimer > 0) {
      this.superFlashTimer = Math.max(0, this.superFlashTimer - clampedDt);
      if (this.superFlashTimer === 0) {
        this.superFlashSlot = null;
      }
    }
    if (this.superShoutTimer > 0) {
      this.superShoutTimer = Math.max(0, this.superShoutTimer - clampedDt);
      if (this.superShoutTimer === 0) {
        this.superShout = '';
        this.superShoutSlot = null;
      }
    }
    if (this.specialBannerTimer > 0) {
      this.specialBannerTimer = Math.max(0, this.specialBannerTimer - clampedDt);
      if (this.specialBannerTimer === 0) {
        this.specialBanner = '';
        this.specialBannerSlot = null;
      }
    }

    // Update particles & popups even during hitstop for lively feel
    this.updateParticles(clampedDt);
    this.updatePopups(clampedDt);

    // Smooth HP trailing bar
    for (const f of [this.p1, this.p2]) {
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - clampedDt * 42);
      } else {
        f.displayHp = f.hp;
      }
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - clampedDt);
      if (f.comboTimer > 0) {
        f.comboTimer = Math.max(0, f.comboTimer - clampedDt);
        if (f.comboTimer === 0) f.comboCount = 0;
      }
    }

    // Hitstop freeze frames on big impacts
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - clampedDt);
      return;
    }

    if (this.phase === 'intro') {
      this.p1.animTime += clampedDt;
      this.p2.animTime += clampedDt;
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0.65 && this.announcement !== 'FIGHT!') {
        this.announcement = 'FIGHT!';
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.announcement = '';
      }
      return;
    }

    if (this.phase === 'round_over') {
      this.p1.animTime += clampedDt;
      this.p2.animTime += clampedDt;
      this.applyGravityAndBounds(this.p1, clampedDt);
      this.applyGravityAndBounds(this.p2, clampedDt);
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) {
        if (this.p1.wins >= WINS_NEEDED || this.p2.wins >= WINS_NEEDED) {
          this.phase = 'match_over';
          this.winnerSlot = this.p1.wins >= WINS_NEEDED ? 1 : 2;
          if (this.winnerSlot === 1) {
            recordCareerWin(this.p1.id);
          }
          retroAudio.stopBgm(true);
        } else {
          this.startRound(this.round + 1);
        }
      }
      return;
    }

    if (this.phase === 'match_over') {
      this.p1.animTime += clampedDt;
      this.p2.animTime += clampedDt;
      return;
    }

    // --- ACTIVE FIGHTING ---
    this.timer = Math.max(0, this.timer - clampedDt);
    if (this.timer <= 0) {
      this.finishRoundByTimeout();
      return;
    }

    // "TENSÃO MÁXIMA" mode (Street Fighter II style): HP < 25% or Timer <= 20s -> 170 BPM!
    const lowHp =
      this.p1.hp / this.p1.maxHp < 0.25 || this.p2.hp / this.p2.maxHp < 0.25;
    const lowTime = this.timer <= 20;
    retroAudio.setBgmTension(lowHp || lowTime);

    // Edge-detect P1 attack presses
    const p1Edges = {
      punch: p1Input.punch && !this.p1PrevAttack.punch,
      kick: p1Input.kick && !this.p1PrevAttack.kick,
      jump: (p1Input.jump || p1Input.up) && !this.p1PrevAttack.jump,
      special: p1Input.special && !this.p1PrevAttack.special,
    };
    this.p1PrevAttack = {
      punch: p1Input.punch,
      kick: p1Input.kick,
      jump: p1Input.jump || p1Input.up,
      special: p1Input.special,
    };

    // Compute CPU AI input for P2
    const p2Ai = this.computeCpuInput(clampedDt);

    this.updateFighter(this.p1, this.p2, p1Input, p1Edges, clampedDt);
    this.updateFighter(this.p2, this.p1, p2Ai.input, p2Ai.edges, clampedDt);

    // Pushbox separation on ground
    this.resolvePushboxes();

    // Update projectiles & Lula assist
    this.updateProjectiles(clampedDt);
    this.updateAssists(clampedDt);

    // Check melee hits
    this.checkMeleeHit(this.p1, this.p2);
    this.checkMeleeHit(this.p2, this.p1);

    // Check K.O.
    if (this.p1.hp <= 0 || this.p2.hp <= 0) {
      this.finishRoundByKO();
    }
  }

  private computeCpuInput(dt: number): {
    input: InputState;
    edges: { punch: boolean; kick: boolean; jump: boolean; special: boolean };
  } {
    const input = createEmptyInput();
    const edges = { punch: false, kick: false, jump: false, special: false };

    const me = this.p2;
    const opp = this.p1;
    const dx = opp.x - me.x;
    const dist = Math.abs(dx);
    const dirToOpp: 1 | -1 = dx >= 0 ? 1 : -1;

    this.aiDecisionTimer -= dt;
    this.aiAttackCooldown = Math.max(0, this.aiAttackCooldown - dt);
    this.aiBlockTimer = Math.max(0, this.aiBlockTimer - dt);

    // Threat detection: incoming projectile, fish wave, or close attack
    const incomingProj =
      this.projectiles.some(
        (pr) =>
          pr.active &&
          pr.kind === 'peteca_meteor' &&
          pr.ownerSlot !== me.slot &&
          Math.abs(pr.x - me.x) < 120
      ) ||
      this.assists.some(
        (a) =>
          a.active &&
          a.kind === 'fish_wave' &&
          a.ownerSlot !== me.slot &&
          Math.abs(a.x - me.x) < 135
      );

    if (incomingProj && me.isGrounded) {
      if (Math.random() < 0.06) {
        edges.jump = true;
        input.jump = true;
      } else if (this.aiBlockTimer <= 0 && Math.random() < 0.45) {
        this.aiBlockTimer = 0.35;
      }
    }

    const oppAttackingNear =
      dist < 82 && (opp.state === 'punch' || opp.state === 'kick' || opp.state === 'special');
    if (oppAttackingNear && this.aiBlockTimer <= 0 && Math.random() < 0.09) {
      this.aiBlockTimer = 0.32;
    }

    // Hold back to block if blocking timer active
    if (this.aiBlockTimer > 0 && me.superModeTimer <= 0) {
      if (dirToOpp > 0) input.left = true;
      else input.right = true;
      return { input, edges };
    }

    // Trigger CPU special when ready!
    if (
      me.special >= 100 &&
      me.isGrounded &&
      (me.state === 'idle' || me.state === 'walk') &&
      this.aiAttackCooldown <= 0
    ) {
      const goodRange =
        me.id === 'lucas'
          ? dist > 55
          : me.id === 'vinicius'
            ? dist > 55 && dist < 320
            : me.id === 'samuel'
              ? dist < 240
              : dist < 260;
      if (goodRange && Math.random() < 0.08) {
        edges.special = true;
        input.special = true;
        this.aiAttackCooldown = 0.9;
        return { input, edges };
      }
    }

    // Periodic movement decision
    if (this.aiDecisionTimer <= 0) {
      this.aiDecisionTimer = 0.25 + Math.random() * 0.4;
      const r = Math.random();
      if (me.superModeTimer > 0) {
        this.aiAction = 'approach';
      } else if (dist > 135) {
        this.aiAction = r < 0.78 ? 'approach' : r < 0.92 ? 'jump_in' : 'idle';
      } else if (dist > 64) {
        this.aiAction = r < 0.52 ? 'approach' : r < 0.72 ? 'idle' : r < 0.88 ? 'retreat' : 'crouch';
      } else {
        this.aiAction = r < 0.35 ? 'retreat' : r < 0.75 ? 'idle' : 'approach';
      }
    }

    if (this.aiAction === 'approach') {
      if (dirToOpp > 0) input.right = true;
      else input.left = true;
    } else if (this.aiAction === 'retreat') {
      if (dirToOpp > 0) input.left = true;
      else input.right = true;
    } else if (this.aiAction === 'jump_in') {
      if (dirToOpp > 0) input.right = true;
      else input.left = true;
      if (me.isGrounded) {
        edges.jump = true;
        input.jump = true;
      }
      this.aiAction = 'approach';
    } else if (this.aiAction === 'crouch') {
      input.down = true;
    }

    // Close combat attacks
    if (dist < 76 && this.aiAttackCooldown <= 0) {
      const roll = Math.random();
      if (roll < 0.48) {
        edges.punch = true;
        input.punch = true;
        this.aiAttackCooldown = 0.36 + Math.random() * 0.3;
      } else if (roll < 0.86) {
        edges.kick = true;
        input.kick = true;
        this.aiAttackCooldown = 0.48 + Math.random() * 0.35;
      }
    }

    return { input, edges };
  }

  private updateFighter(
    f: FighterRuntime,
    opp: FighterRuntime,
    input: InputState,
    edges: { punch: boolean; kick: boolean; jump: boolean; special: boolean },
    dt: number
  ) {
    f.animTime += dt;
    if (f.invulnerableTimer > 0) f.invulnerableTimer = Math.max(0, f.invulnerableTimer - dt);

    // Michael's punch flurry charge during special (no invincible aura!)
    if (f.state === 'special' && f.id === 'michael') {
      f.superPunchCooldown = Math.max(0, f.superPunchCooldown - dt);
      f.facing = opp.x >= f.x ? 1 : -1;
      const dist = Math.abs(opp.x - f.x);
      if (dist > 46) {
        f.vx = f.facing * (f.config.moveSpeed * 1.45);
      } else {
        f.vx = f.facing * 45;
      }
      if (f.superPunchCooldown <= 0 && dist < 86) {
        f.superPunchCooldown = 0.27;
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

    // Handle active special move animations for Lucas, Vinicius, Samuel, Paulo
    if (f.state === 'special') {
      this.updateSpecialState(f, opp, dt);
      this.applyGravityAndBounds(f, dt);
      return;
    }

    // Smoothly shrink Samuel's giant head back if needed
    if (f.headScale > 1) {
      f.headScale = Math.max(1, f.headScale - dt * 5);
    }

    // Decrement locked state timers (hurt, punch, kick, block)
    if (f.state === 'hurt' || f.state === 'punch' || f.state === 'kick') {
      f.stateTimer -= dt;
      if (f.state === 'hurt') {
        f.vx *= Math.pow(0.08, dt);
      } else if (f.isGrounded) {
        f.vx *= Math.pow(0.01, dt);
      }
      if (f.stateTimer <= 0) {
        f.state = f.isGrounded ? 'idle' : 'jump';
        f.hasHitCurrentAttack = false;
      }
      this.applyGravityAndBounds(f, dt);
      return;
    }

    // Auto-face opponent when grounded
    if (f.isGrounded) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Check Special Activation!
    if (edges.special && f.special >= 100 && f.isGrounded) {
      this.activateSpecial(f, opp);
      return;
    }

    // Check Jump
    if (edges.jump && f.isGrounded) {
      f.vy = -f.config.jumpForce;
      f.isGrounded = false;
      f.state = 'jump';
      f.isBlocking = false;
      retroAudio.playJump();
    }

    // Check Punch / Kick
    if (edges.punch) {
      f.state = 'punch';
      f.stateDuration = f.superModeTimer > 0 ? 0.19 : 0.24;
      f.stateTimer = f.stateDuration;
      f.hasHitCurrentAttack = false;
      f.isBlocking = false;
      if (f.isGrounded) f.vx = f.facing * 24;
      retroAudio.playWhoosh();
      this.applyGravityAndBounds(f, dt);
      return;
    }
    if (edges.kick) {
      f.state = 'kick';
      f.stateDuration = 0.31;
      f.stateTimer = f.stateDuration;
      f.hasHitCurrentAttack = false;
      f.isBlocking = false;
      if (f.isGrounded) f.vx = f.facing * 32;
      retroAudio.playWhoosh();
      this.applyGravityAndBounds(f, dt);
      return;
    }

    // Horizontal Movement & Blocking detection
    const holdingBack = (f.facing === 1 && input.left) || (f.facing === -1 && input.right);
    const holdingForward = (f.facing === 1 && input.right) || (f.facing === -1 && input.left);

    const enemyThreatening =
      (Math.abs(opp.x - f.x) < 110 &&
        (opp.state === 'punch' || opp.state === 'kick' || opp.state === 'special')) ||
      this.projectiles.some(
        (pr) => pr.active && pr.ownerSlot !== f.slot && Math.abs(pr.x - f.x) < 150
      ) ||
      this.assists.some((a) => a.active && a.ownerSlot !== f.slot);

    f.isBlocking = f.isGrounded && holdingBack && enemyThreatening;

    const speedBoost = f.superModeTimer > 0 ? 1.28 : 1;
    if (f.isBlocking) {
      f.state = 'block';
      f.vx = 0;
    } else if (input.down && f.isGrounded) {
      f.state = 'crouch';
      f.vx = 0;
    } else if (holdingForward) {
      f.vx = f.facing * f.config.moveSpeed * speedBoost;
      if (f.isGrounded) f.state = 'walk';
    } else if (holdingBack) {
      f.vx = -f.facing * f.config.moveSpeed * 0.82 * speedBoost;
      if (f.isGrounded) f.state = 'walk';
    } else {
      f.vx = 0;
      if (f.isGrounded) f.state = 'idle';
    }

    this.applyGravityAndBounds(f, dt);
  }

  private activateSpecial(f: FighterRuntime, opp: FighterRuntime) {
    f.special = 0;
    f.stats.specialsUsed += 1;
    f.facing = opp.x >= f.x ? 1 : -1;
    f.state = 'special';
    f.specialPhase = 0;
    f.specialFiredCount = 0;
    f.hasHitCurrentAttack = false;
    f.vx = 0;
    f.isBlocking = false;

    this.specialBanner = f.config.specialBanner;
    this.specialBannerSlot = f.slot;
    this.specialBannerTimer = 1.9;
    // SUPER FLASH: 400ms dramatic freeze + bright flash + darkened spotlight + 1.0s giant hero shout!
    this.superShout = SPECIAL_VOICES[f.id].text;
    this.superShoutSlot = f.slot;
    this.superShoutTimer = 1.0;
    this.superFlashTimer = 0.4;
    this.superFlashSlot = f.slot;
    this.flashAlpha = 0.78;
    this.hitstop = 0.4;
    this.triggerShake(0.45, 6.5);
    retroAudio.playSpecialForFighter(f.id);

    this.spawnBurst(f.x, f.y - 40, f.config.accentColor, 14);

    if (f.id === 'lucas') {
      f.stateDuration = 1.05;
      f.stateTimer = 1.05;
    } else if (f.id === 'vinicius') {
      f.stateDuration = 0.72;
      f.stateTimer = 0.72;
      this.spawnBurst(f.x + f.facing * 42, GROUND_Y - 22, '#38bdf8', 12);
      this.spawnPopup('ONDA PEIXE!', f.x + f.facing * 18, f.y - 84, '#7dd3fc', '#0c4a6e', 1.0);
    } else if (f.id === 'samuel') {
      f.stateDuration = 0.92;
      f.stateTimer = 0.92;
      f.headScale = 1.2;
    } else if (f.id === 'paulo') {
      // Paulo changes into red shirt with yellow star!
      f.redStarShirtActive = true;
      f.stateDuration = 0.95;
      f.stateTimer = 0.95;
      // Summon Lula Assist running in from behind Paulo!
      const startX = f.facing === 1 ? Math.max(10, f.x - 95) : Math.min(STAGE_W - 10, f.x + 95);
      this.assists.push({
        id: this.nextId++,
        ownerSlot: f.slot,
        kind: 'lula',
        x: startX,
        y: GROUND_Y,
        vx: f.facing * 265,
        facing: f.facing,
        phase: 'enter',
        timer: 2.8,
        punchTimer: 0,
        hitsRemaining: 5,
        animTime: 0,
        active: true,
      });
      this.spawnPopup('ASSIST LULA!', f.x, f.y - 84, '#facc15', '#7f1d1d', 1.0);
    } else if (f.id === 'michael') {
      f.superModeTimer = 0;
      f.superPunchCooldown = 0.24;
      f.stateDuration = 1.45; // Rapid punch flurry charge (no invincible aura)
      f.stateTimer = 1.45;
      this.spawnBurst(f.x, f.y - 36, '#facc15', 14);
      this.spawnPopup('FÚRIA!', f.x, f.y - 88, '#fef08a', '#78350f', 1.05);
    }
  }

  private updateSpecialState(f: FighterRuntime, opp: FighterRuntime, dt: number) {
    f.stateTimer -= dt;
    const elapsed = f.stateDuration - f.stateTimer;

    if (f.id === 'lucas') {
      // Phase 1: Dry slap/serve sending the peteca rocketing skyward in flames!
      if (f.specialPhase === 0 && elapsed >= 0.22) {
        f.specialPhase = 1;
        this.spawnBurst(f.x + f.facing * 32, f.y - 68, '#fef08a', 10);
        for (let i = 0; i < 8; i++) {
          this.spawnParticle(
            f.x + f.facing * (34 + i * 3),
            f.y - 70 - i * 4,
            f.facing * (70 + Math.random() * 55),
            -220 - Math.random() * 110,
            i % 2 === 0 ? '#f97316' : '#facc15',
            3,
            0.36,
            120
          );
        }
      }

      // Phase 2: Diagonal meteor shower of 6 flaming petecas raining onto the opponent's zone!
      const fireTimes = [0.32, 0.44, 0.56, 0.68, 0.80, 0.92];
      const spreadOffsets = [-44, 18, -16, 46, -28, 12];
      if (
        f.specialFiredCount < fireTimes.length &&
        elapsed >= fireTimes[f.specialFiredCount]
      ) {
        const idx = f.specialFiredCount;
        f.specialFiredCount++;
        const targetX = Math.max(48, Math.min(STAGE_W - 48, opp.x + spreadOffsets[idx]));
        const spawnX = targetX - f.facing * 125;
        this.projectiles.push({
          id: this.nextId++,
          ownerSlot: f.slot,
          kind: 'peteca_meteor',
          x: spawnX,
          y: -18,
          vx: f.facing * (195 + (idx % 3) * 18),
          vy: 325 + (idx % 2) * 24,
          width: 26,
          height: 26,
          damage: 8,
          facing: f.facing,
          rotation: idx * 1.1,
          life: 1.6,
          active: true,
          hitAlready: false,
        });
        retroAudio.playLucasMeteorWhistle((idx % 3) * 90 - 60);
      }
    } else if (f.id === 'vinicius') {
      // Phase 0..1: Vinicius extends both hands & builds rising blue water wave;
      // at 0.30s, unleash advancing ONDA PEIXE wave + giant multi-hit fin-slapping fish!
      if (elapsed < 0.30) {
        if (Math.random() < 0.65) {
          this.spawnParticle(
            f.x + f.facing * (34 + Math.random() * 30),
            GROUND_Y - 6 - Math.random() * 24,
            f.facing * (25 + Math.random() * 45),
            -45 - Math.random() * 55,
            Math.random() < 0.5 ? '#38bdf8' : '#e0f2fe',
            3,
            0.32,
            260
          );
        }
      } else if (f.specialFiredCount === 0) {
        f.specialFiredCount = 1;
        this.assists.push({
          id: this.nextId++,
          ownerSlot: f.slot,
          kind: 'fish_wave',
          x: f.x + f.facing * 56,
          y: GROUND_Y,
          vx: f.facing * 265,
          facing: f.facing,
          phase: 'enter',
          timer: 2.6,
          punchTimer: 0,
          hitsRemaining: 4,
          animTime: 0,
          active: true,
        });
        retroAudio.playFishSplash();
        this.spawnBurst(f.x + f.facing * 52, GROUND_Y - 26, '#38bdf8', 14);
      }
    } else if (f.id === 'samuel') {
      // Phase 0: Head swells massively!
      if (elapsed < 0.24) {
        f.specialPhase = 0;
        f.headScale = 1.0 + (elapsed / 0.24) * 1.65;
        f.vx = -f.facing * 20;
      } else if (elapsed < 0.72) {
        // Phase 1: Rocket forward with giant armored headbutt!
        f.specialPhase = 1;
        f.headScale = 2.65;
        f.vx = f.facing * 365;
        if (Math.random() < 0.6) {
          this.spawnParticle(
            f.x - f.facing * 12,
            f.y - 54 + (Math.random() - 0.5) * 24,
            -f.facing * 60,
            (Math.random() - 0.5) * 30,
            '#f8fafc',
            3,
            0.22,
            0
          );
        }
      } else {
        // Phase 2: Slow down and shrink head
        f.specialPhase = 2;
        f.vx *= 0.85;
        f.headScale = Math.max(1, f.headScale - dt * 7);
      }
    } else if (f.id === 'paulo') {
      // Paulo cheers in his red yellow-star shirt while Lula rushes in!
      f.vx = 0;
    }

    if (f.stateTimer <= 0) {
      f.state = 'idle';
      f.vx = 0;
      f.specialPhase = 0;
    }
  }

  private applyGravityAndBounds(f: FighterRuntime, dt: number) {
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
        if (f.state === 'jump') f.state = 'idle';
      }
    }

    f.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f.x));
  }

  private resolvePushboxes() {
    const minDist = 40;
    const dx = this.p2.x - this.p1.x;
    const absDx = Math.abs(dx);
    const sameHeight = Math.abs(this.p1.y - this.p2.y) < 58;

    if (absDx < minDist && sameHeight) {
      const push = (minDist - absDx) / 2;
      const dir = dx >= 0 ? 1 : -1;
      this.p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, this.p1.x - dir * push));
      this.p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, this.p2.x + dir * push));
    }
  }

  private getHurtbox(f: FighterRuntime) {
    const crouched = f.state === 'crouch';
    const w = f.config.width * 1.32;
    const h = (crouched ? f.config.height * 0.65 : f.config.height) * 1.32;
    return {
      x: f.x - w / 2,
      y: f.y - h,
      w,
      h,
    };
  }

  private checkMeleeHit(attacker: FighterRuntime, defender: FighterRuntime) {
    if (attacker.hasHitCurrentAttack) return;

    const isNormalAttack = attacker.state === 'punch' || attacker.state === 'kick';
    const isSamuelCharge =
      attacker.state === 'special' && attacker.id === 'samuel' && attacker.specialPhase === 1;
    const isMichaelFury = attacker.state === 'special' && attacker.id === 'michael';

    if (!isNormalAttack && !isSamuelCharge && !isMichaelFury) return;

    // Active window check for punch/kick
    if (isNormalAttack) {
      const elapsed = attacker.stateDuration - attacker.stateTimer;
      if (elapsed < 0.05 || elapsed > attacker.stateDuration - 0.05) return;
    }

    let reach = 46;
    let hitY = attacker.y - 62;
    let hitH = 30;
    let damage = attacker.config.punchDamage;
    let knockback = 140;
    let label = 'POW!';
    let heavy = false;
    let unblockableChip = false;

    if (attacker.state === 'kick') {
      reach = 56;
      hitY = attacker.y - 46;
      hitH = 30;
      damage = attacker.config.kickDamage;
      knockback = 190;
      label = 'CRACK!';
      heavy = true;
    } else if (isSamuelCharge) {
      reach = 58;
      hitY = attacker.y - 96;
      hitH = 64;
      damage = 36;
      knockback = 310;
      label = 'CABEÇADA!';
      heavy = true;
    } else if (isMichaelFury) {
      reach = 54;
      hitY = attacker.y - 72;
      hitH = 44;
      damage = 8;
      knockback = 150;
      label = 'POW!';
      heavy = true;
      unblockableChip = false;
    }

    const hitbox = {
      x: attacker.facing === 1 ? attacker.x + 4 : attacker.x - 4 - reach,
      y: hitY,
      w: reach,
      h: hitH,
    };
    const hurtbox = this.getHurtbox(defender);

    if (this.boxesOverlap(hitbox, hurtbox)) {
      attacker.hasHitCurrentAttack = true;
      const customSfx = isSamuelCharge
        ? 'samuel_gong'
        : isMichaelFury
          ? 'michael_punch'
          : attacker.state === 'kick'
            ? 'kick'
            : undefined;
      this.applyHit(attacker, defender, damage, knockback, label, heavy, unblockableChip, customSfx);
    }
  }

  private updateProjectiles(dt: number) {
    const newExplosions: Projectile[] = [];

    for (const pr of this.projectiles) {
      if (!pr.active) continue;

      if (pr.kind === 'peteca_explosion') {
        pr.life -= dt;
        if (pr.life <= 0) {
          pr.active = false;
        }
        continue;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rotation += dt * 16;
      pr.life -= dt;

      if (pr.life <= 0 || pr.x < -160 || pr.x > STAGE_W + 160) {
        pr.active = false;
        continue;
      }

      // Emit blazing pixel-art flame & ember trail behind each falling peteca
      if (pr.kind === 'peteca_meteor' && Math.random() < 0.85) {
        const colors = ['#fef08a', '#facc15', '#f97316', '#ef4444'];
        this.spawnParticle(
          pr.x - pr.facing * (6 + Math.random() * 8),
          pr.y - 8 - Math.random() * 6,
          -pr.vx * 0.14 + (Math.random() - 0.5) * 35,
          -pr.vy * 0.12 - Math.random() * 30,
          colors[Math.floor(Math.random() * colors.length)],
          Math.random() < 0.45 ? 4 : 3,
          0.26,
          60
        );
      }

      const attacker = pr.ownerSlot === 1 ? this.p1 : this.p2;
      const defender = pr.ownerSlot === 1 ? this.p2 : this.p1;
      const box = {
        x: pr.x - pr.width / 2,
        y: pr.y - pr.height / 2,
        w: pr.width,
        h: pr.height,
      };
      const hurt = this.getHurtbox(defender);

      const spawnFireExplosion = (ex: number, ey: number) => {
        newExplosions.push({
          id: this.nextId++,
          ownerSlot: pr.ownerSlot,
          kind: 'peteca_explosion',
          x: ex,
          y: ey,
          vx: 0,
          vy: 0,
          width: 44,
          height: 44,
          damage: 0,
          facing: pr.facing,
          rotation: 0,
          life: 0.34,
          active: true,
          hitAlready: true,
        });
        this.spawnBurst(ex, ey, '#f97316', 10);
        this.spawnBurst(ex, ey - 4, '#fef08a', 6);
      };

      if (!pr.hitAlready && this.boxesOverlap(box, hurt)) {
        pr.hitAlready = true;
        pr.active = false;
        spawnFireExplosion(pr.x, pr.y);
        this.triggerShake(0.14, 3.8);
        this.applyHit(attacker, defender, pr.damage, 85, 'POW!', false, false, 'lucas_meteor');
        continue;
      }

      if (pr.y >= GROUND_Y - 6) {
        pr.hitAlready = true;
        pr.active = false;
        const gx = pr.x;
        const gy = GROUND_Y - 12;
        spawnFireExplosion(gx, gy);
        this.triggerShake(0.12, 3.2);

        const splashHit = Math.abs(defender.x - gx) < 34 && GROUND_Y - defender.y < 36;
        if (splashHit) {
          this.applyHit(attacker, defender, pr.damage, 80, 'POW!', false, false, 'lucas_meteor');
        } else {
          retroAudio.playLucasMeteorExplosion(false);
          this.spawnPopup('POW!', gx, gy - 22, '#fef08a', '#9a3412', 0.82);
        }
      }
    }

    if (newExplosions.length > 0) {
      this.projectiles.push(...newExplosions);
    }
    this.projectiles = this.projectiles.filter((p) => p.active);
  }

  private updateAssists(dt: number) {
    for (const a of this.assists) {
      if (!a.active) continue;
      a.animTime += dt;
      a.timer -= dt;

      const owner = a.ownerSlot === 1 ? this.p1 : this.p2;
      const target = a.ownerSlot === 1 ? this.p2 : this.p1;

      if (a.kind === 'fish_wave') {
        // Continuous sparkling blue water splash spray along the street floor!
        if (Math.random() < 0.72) {
          this.spawnParticle(
            a.x + (Math.random() - 0.5) * 44,
            GROUND_Y - 4 - Math.random() * 26,
            -a.facing * (35 + Math.random() * 65),
            -40 - Math.random() * 75,
            Math.random() < 0.65 ? '#38bdf8' : '#e0f2fe',
            2 + Math.floor(Math.random() * 3),
            0.28 + Math.random() * 0.16,
            280
          );
        }

        if (a.phase === 'enter') {
          a.x += a.vx * dt;
          const horizClose = Math.abs(target.x - a.x) < 56;
          const withinWaveHeight = GROUND_Y - target.y < 68;

          if (horizClose && withinWaveHeight) {
            a.phase = 'flurry';
            a.punchTimer = 0.03;
            retroAudio.playFishSplash();
          } else if (a.x < -55 || a.x > STAGE_W + 55) {
            a.active = false;
          }
        } else if (a.phase === 'flurry') {
          // Giant fish stays right beside the opponent delivering rapid fin slaps!
          const desiredX = target.x - a.facing * 40;
          a.x += (desiredX - a.x) * Math.min(1, dt * 14);
          a.punchTimer -= dt;

          if (a.punchTimer <= 0 && a.hitsRemaining > 0) {
            a.hitsRemaining--;
            a.punchTimer = 0.16;
            const isFinisher = a.hitsRemaining === 0;
            // Water splash burst on every fin slap!
            this.spawnBurst(target.x, target.y - 44, '#38bdf8', isFinisher ? 18 : 10);
            this.applyHit(
              owner,
              target,
              isFinisher ? 12 : 8,
              isFinisher ? 275 : 68,
              'POW!',
              isFinisher,
              false,
              isFinisher ? 'vinicius_slap_finisher' : 'vinicius_slap'
            );
            if (a.hitsRemaining <= 0) {
              a.phase = 'exit';
              a.timer = Math.min(a.timer, 0.28);
              a.vx = a.facing * 120;
            }
          }
        } else if (a.phase === 'exit') {
          a.x += a.vx * dt;
        }

        if (a.timer <= 0) {
          this.spawnBurst(a.x, GROUND_Y - 20, '#38bdf8', 12);
          a.active = false;
        }
        continue;
      }

      if (a.phase === 'enter') {
        const dx = target.x - a.x;
        a.facing = dx >= 0 ? 1 : -1;
        a.vx = a.facing * 275;
        a.x += a.vx * dt;

        if (Math.abs(target.x - a.x) < 42) {
          a.phase = 'flurry';
          a.punchTimer = 0.04;
        }
      } else if (a.phase === 'flurry') {
        a.facing = target.x >= a.x ? 1 : -1;
        // Stay glued right in front of the opponent during the flurry!
        const desiredX = target.x - a.facing * 36;
        a.x += (desiredX - a.x) * Math.min(1, dt * 12);
        a.punchTimer -= dt;

        if (a.punchTimer <= 0 && a.hitsRemaining > 0) {
          a.hitsRemaining--;
          a.punchTimer = 0.19;
          const isFinisher = a.hitsRemaining === 0;
          this.applyHit(
            owner,
            target,
            isFinisher ? 11 : 7,
            isFinisher ? 260 : 75,
            'POW!',
            isFinisher,
            true,
            isFinisher ? 'paulo_punch_finisher' : 'paulo_punch'
          );
          if (a.hitsRemaining <= 0) {
            a.phase = 'exit';
            a.vx = -a.facing * 290;
          }
        }
      } else if (a.phase === 'exit') {
        a.x += a.vx * dt;
        if (a.x < -50 || a.x > STAGE_W + 50) {
          a.active = false;
        }
      }

      if (a.timer <= 0) {
        a.active = false;
      }
    }
    this.assists = this.assists.filter((a) => a.active);
  }

  private applyHit(
    attacker: FighterRuntime,
    defender: FighterRuntime,
    rawDamage: number,
    knockback: number,
    label: string,
    heavy: boolean,
    unblockableChip: boolean,
    customSfx?:
      | 'kick'
      | 'lucas_meteor'
      | 'vinicius_slap'
      | 'vinicius_slap_finisher'
      | 'samuel_gong'
      | 'paulo_punch'
      | 'paulo_punch_finisher'
      | 'michael_punch'
  ) {
    // Samuel's giant headbutt has super armor during active charge
    const hasArmor =
      defender.state === 'special' && defender.id === 'samuel' && defender.specialPhase === 1;

    const hitX = (attacker.x + defender.x) / 2;
    const hitY = defender.y - 44;

    // Blocking check
    if (defender.isBlocking && !unblockableChip) {
      const chip = Math.max(1, Math.round(rawDamage * 0.2 * defender.config.defenseFactor));
      defender.hp = Math.max(1, defender.hp - chip);
      defender.vx = -defender.facing * (knockback * 0.45);
      defender.special = Math.min(100, defender.special + 10);
      attacker.special = Math.min(100, attacker.special + 6);
      defender.stats.blocks += 1;
      retroAudio.playBlock();
      this.spawnBurst(hitX, hitY, '#38bdf8', 7);
      this.spawnPopup('BLOCK!', hitX, hitY - 14, '#7dd3fc', '#0c4a6e', 0.85);
      return;
    }

    const finalDmg = Math.max(1, Math.round(rawDamage * defender.config.defenseFactor));
    defender.hp = Math.max(0, defender.hp - finalDmg);
    defender.hitFlash = 0.22;
    attacker.stats.hitsLanded += 1;

    // Combo counter
    attacker.comboCount += 1;
    attacker.comboTimer = 1.4;

    // Charge Special bars (attacker gains on hit, defender gains comeback meter!)
    if (attacker.state !== 'special' && attacker.superModeTimer <= 0) {
      attacker.special = Math.min(100, attacker.special + (heavy ? 18 : 13));
    }
    defender.special = Math.min(100, defender.special + (heavy ? 18 : 14));

    // Apply knockback & hitstun unless armored
    if (!hasArmor) {
      const pushDir = attacker.x <= defender.x ? 1 : -1;
      defender.vx = pushDir * knockback;
      if (heavy && knockback >= 220 && defender.isGrounded) {
        defender.vy = -170;
        defender.isGrounded = false;
      }
      defender.state = 'hurt';
      defender.stateDuration = heavy ? 0.3 : 0.2;
      defender.stateTimer = defender.stateDuration;
    }

    // Exclusive 8-bit Audio + Juice (Hitstop, Screen Shake, Sparks, Comic Text)
    switch (customSfx) {
      case 'lucas_meteor':
        retroAudio.playLucasMeteorExplosion(true);
        break;
      case 'vinicius_slap':
        retroAudio.playViniciusFishSlap(false);
        break;
      case 'vinicius_slap_finisher':
        retroAudio.playViniciusFishSlap(true);
        break;
      case 'samuel_gong':
        retroAudio.playSamuelGongImpact();
        break;
      case 'paulo_punch':
        retroAudio.playPauloFlurryPunch(false);
        break;
      case 'paulo_punch_finisher':
        retroAudio.playPauloFlurryPunch(true);
        break;
      case 'michael_punch':
        retroAudio.playMichaelHeavyPunch();
        break;
      case 'kick':
        retroAudio.playKickHit();
        break;
      default:
        if (heavy) retroAudio.playSpecialImpact();
        else retroAudio.playPunchHit();
        break;
    }

    if (heavy) {
      this.hitstop = 0.065;
      this.triggerShake(0.18, 4.5);
    } else {
      this.hitstop = 0.035;
      this.triggerShake(0.1, 2.2);
    }

    this.spawnBurst(hitX, hitY, heavy ? '#facc15' : '#fb923c', heavy ? 12 : 7);
    this.spawnPopup(
      label,
      hitX + (Math.random() - 0.5) * 14,
      hitY - 18,
      heavy ? '#fde047' : '#ffffff',
      '#7f1d1d',
      heavy ? 1.05 : 0.9
    );
  }

  private finishRoundByKO() {
    this.phase = 'round_over';
    this.phaseTimer = 2.3;
    this.hitstop = 0.25;
    this.triggerShake(0.4, 6);
    this.flashAlpha = 0.7;
    retroAudio.setBgmTension(false);
    retroAudio.stopBgm(true);
    retroAudio.playKO();

    const isDoubleKO = this.p1.hp <= 0 && this.p2.hp <= 0;
    if (isDoubleKO) {
      this.p1.state = 'ko';
      this.p1.animTime = 0;
      this.p2.state = 'ko';
      this.p2.animTime = 0;
      this.announcement = 'DOUBLE K.O.!';
    } else if (this.p2.hp <= 0) {
      this.p2.state = 'ko';
      this.p2.animTime = 0;
      this.p2.vy = -175;
      this.p2.vx = -this.p2.facing * 120;
      this.p2.isGrounded = false;
      this.p1.state = 'victory';
      this.p1.wins += 1;
      this.announcement = `${this.p1.config.name} WINS!`;
      this.spawnPopup('K.O.!', this.p2.x, this.p2.y - 68, '#ef4444', '#000000', 1.35);
    } else {
      this.p1.state = 'ko';
      this.p1.animTime = 0;
      this.p1.vy = -175;
      this.p1.vx = -this.p1.facing * 120;
      this.p1.isGrounded = false;
      this.p2.state = 'victory';
      this.p2.wins += 1;
      this.announcement = `${this.p2.config.name} WINS!`;
      this.spawnPopup('K.O.!', this.p1.x, this.p1.y - 68, '#ef4444', '#000000', 1.35);
    }

    if (!isDoubleKO) {
      window.setTimeout(() => {
        if (this.phase === 'round_over' || this.phase === 'match_over') {
          retroAudio.playVictoryFanfare();
        }
      }, 360);
    }
  }

  private finishRoundByTimeout() {
    this.phase = 'round_over';
    this.phaseTimer = 2.2;
    retroAudio.setBgmTension(false);
    retroAudio.stopBgm(true);
    retroAudio.playKO();
    if (this.p1.hp >= this.p2.hp) {
      this.p1.wins += 1;
      this.p1.state = 'victory';
      this.announcement = `TIME OVER! ${this.p1.config.name} WINS!`;
    } else {
      this.p2.wins += 1;
      this.p2.state = 'victory';
      this.announcement = `TIME OVER! ${this.p2.config.name} WINS!`;
    }
    window.setTimeout(() => {
      if (this.phase === 'round_over' || this.phase === 'match_over') {
        retroAudio.playVictoryFanfare();
      }
    }, 360);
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
        2 + Math.floor(Math.random() * 3),
        0.24 + Math.random() * 0.22,
        290
      );
    }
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
      x: Math.max(48, Math.min(STAGE_W - 48, x)),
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

  public render(ctx: CanvasRenderingContext2D) {
    ctx.imageSmoothingEnabled = false;
    ctx.save();

    // Camera Shake
    if (this.shakeTime > 0) {
      const sx = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      const sy = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      ctx.translate(sx, sy);
    }

    // 1. Stage 1: Rua Lambari
    drawRuaLambariStage(ctx);

    // 2 & 3. SUPER FLASH 400ms Dramatic Spotlight OR Standard Fighter Render
    if (this.superFlashTimer > 0 && this.superFlashSlot !== null) {
      const hero = this.superFlashSlot === 1 ? this.p1 : this.p2;
      const other = this.superFlashSlot === 1 ? this.p2 : this.p1;
      const progress = 1 - this.superFlashTimer / 0.4;

      // Draw opponent behind darkened backdrop
      drawFighterSprite(ctx, other);

      // Dramatic darkened arcade backdrop
      ctx.fillStyle = 'rgba(2, 6, 22, 0.72)';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      // Classic Super Combo radiating starburst rays & expanding shockwave ring centered on the hero!
      const cx = Math.round(hero.x);
      const cy = Math.round(hero.y - 48);
      ctx.save();
      ctx.translate(cx, cy);
      const rayCount = 12;
      for (let i = 0; i < rayCount; i++) {
        const ang = (Math.PI * 2 * i) / rayCount + progress * 0.45;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(250, 204, 21, 0.32)' : 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang - 0.08) * 520, Math.sin(ang - 0.08) * 520);
        ctx.lineTo(Math.cos(ang + 0.08) * 520, Math.sin(ang + 0.08) * 520);
        ctx.closePath();
        ctx.fill();
      }
      // Expanding bright pixel energy ring around hero
      const ringR = 18 + progress * 92;
      ctx.strokeStyle = hero.config.accentColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(8, ringR - 8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Highlight the hero fighter brightly on top of the darkened scene!
      ctx.save();
      ctx.filter = 'brightness(1.25) contrast(1.1)';
      drawFighterSprite(ctx, hero);
      ctx.filter = 'none';
      ctx.restore();
    } else {
      if (this.specialBannerTimer > 1.35) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }

      if (this.p1.state === 'punch' || this.p1.state === 'kick' || this.p1.state === 'special') {
        drawFighterSprite(ctx, this.p2);
        drawFighterSprite(ctx, this.p1);
      } else {
        drawFighterSprite(ctx, this.p1);
        drawFighterSprite(ctx, this.p2);
      }
    }

    // 4. Assists (Lula Assist & Vinicius ONDA PEIXE Wave)
    for (const a of this.assists) {
      if (a.kind === 'fish_wave') {
        drawFishWaveAssist(ctx, a);
      } else {
        drawLulaAssist(ctx, a);
      }
    }

    // 5. Projectiles (Lucas Meteoro de Peteca & Fire Explosions)
    for (const pr of this.projectiles) {
      drawProjectile(ctx, pr);
    }

    // 6. Sparks & Comic Popups
    drawEffects(ctx, this.particles, this.popups);

    // 7. White K.O./Special Flash
    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }

    ctx.restore();
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      phase: this.phase,
      round: this.round,
      timer: Math.ceil(this.timer),
      announcement: this.announcement,
      specialBanner: this.specialBanner,
      specialBannerSlot: this.specialBannerSlot,
      superShout: this.superShout,
      superShoutSlot: this.superShoutSlot,
      p1: {
        id: this.p1.id,
        name: this.p1.config.name,
        hp: this.p1.hp,
        maxHp: this.p1.maxHp,
        displayHp: this.p1.displayHp,
        special: this.p1.special,
        specialReady: this.p1.special >= 100,
        specialShort: this.p1.config.specialShort,
        superMode: this.p1.superModeTimer > 0,
        redStarShirt: this.p1.redStarShirtActive,
        wins: this.p1.wins,
        combo: this.p1.comboCount,
      },
      p2: {
        id: this.p2.id,
        name: this.p2.config.name,
        hp: this.p2.hp,
        maxHp: this.p2.maxHp,
        displayHp: this.p2.displayHp,
        special: this.p2.special,
        specialReady: this.p2.special >= 100,
        specialShort: this.p2.config.specialShort,
        superMode: this.p2.superModeTimer > 0,
        redStarShirt: this.p2.redStarShirtActive,
        wins: this.p2.wins,
        combo: this.p2.comboCount,
      },
      winnerSlot: this.winnerSlot,
      matchStats:
        this.phase === 'match_over'
          ? {
              p1Hits: this.p1.stats.hitsLanded,
              p1Specials: this.p1.stats.specialsUsed,
              p2Hits: this.p2.stats.hitsLanded,
              p2Specials: this.p2.stats.specialsUsed,
              roundsPlayed: this.round,
            }
          : undefined,
    };
  }
}
