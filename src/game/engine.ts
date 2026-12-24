import { retroAudio, SPECIAL_VOICES } from './audio';
import { FIGHTER_MAP, recordCareerWin } from './fighters';
import {
  drawBonusItem,
  drawCarameloDog,
  drawEggCar,
  drawMascot,
  drawRuaLambariStage,
  drawEffects,
  drawFighterSprite,
  drawFishWaveAssist,
  drawLulaAssist,
  drawProjectile,
  GROUND_Y,
  STAGE_H,
  STAGE_W,
  WORLD_W,
} from './pixelArt';
import {
  AssistEntity,
  BonusItem,
  BonusItemKind,
  CarameloDog,
  ComicPopup,
  EggCar,
  FighterId,
  FighterRuntime,
  HudSnapshot,
  InputState,
  MascotKind,
  MascotRuntime,
  MatchPhase,
  Particle,
  Projectile,
} from './types';

const GRAVITY = 900;
// Safe lateral margin (95px on 480px logical canvas ~= 190px on 960px screen) keeps fighters clear of left D-pad & right action buttons!
const MOBILE_SAFE_MARGIN = 92;
const MAX_FIGHTER_SEPARATION = STAGE_W - MOBILE_SAFE_MARGIN * 2; // 296px max distance between P1 & P2
const STAGE_LEFT = 82;
const STAGE_RIGHT = WORLD_W - 82;
const MAX_HP = 200;
const MAX_SPECIAL_DAMAGE = 55;
const MASCOT_DAMAGE = 15;
const MASCOT_MAX_ATTACKS = 3;

const MASCOT_NAMES: Record<MascotKind, string> = {
  lucas: 'GALO CAOLHO',
  paulo: 'MINI POLICIAL',
  vinicius: 'PINGUIM',
  samuel: 'MINI CR7',
  michael: 'HALTER VIVO',
};
const PUNCH_COOLDOWN = 0.35;
const KICK_COOLDOWN = 0.5;
const RECOVERY_INVULN = 0.3;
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
  const fighterMaxHp = config.maxHp ?? MAX_HP;
  return {
    slot,
    id,
    config,
    x: slot === 1 ? WORLD_W / 2 - 96 : WORLD_W / 2 + 96,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing: slot === 1 ? 1 : -1,
    hp: fighterMaxHp,
    maxHp: fighterMaxHp,
    displayHp: fighterMaxHp,
    special: 0,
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
    jumpCount: 0,
    punchCooldown: 0,
    kickCooldown: 0,
    consecutiveHitsTaken: 0,
    wasLaunched: false,
    specialDamageDealt: 0,
    teleportPhase: 'none',
    teleportTimer: 0,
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
  public mascots: MascotRuntime[] = [];
  public bonusItems: BonusItem[] = [];
  public carameloDog: CarameloDog | null = null;
  public eggCar: EggCar | null = null;
  public particles: Particle[] = [];
  public popups: ComicPopup[] = [];

  private bonusItemSpawnedThisRound = false;
  private bonusItemSpawnTime = 14;
  private dogSpawnedThisRound = false;
  private dogSpawnTime = 16;
  private eggCarSpawnedThisMatch = false;
  private eggCarMatchTimer = 10;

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
  public bossIntroText = '';
  public isHauntedNight = false;
  public winnerSlot: 1 | 2 | null = null;

  private elapsed = 0;
  private hitstop = 0;
  private superFlashTimer = 0;
  private superFlashSlot: 1 | 2 | null = null;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private flashAlpha = 0;
  private nextId = 1;

  // Dynamic 2D Fighting Camera (follows midpoint + subtle proximity zoom 1.0x -> 1.12x)
  private cameraX = WORLD_W / 2;
  private cameraZoom = 1.06;

  private p1PrevAttack = { punch: false, kick: false, jump: false, up: false, special: false };
  private aiDecisionTimer = 0;
  private aiAction: 'approach' | 'retreat' | 'idle' | 'jump_in' | 'crouch' = 'approach';
  private aiBlockTimer = 0;
  private aiAttackCooldown = 0.65;
  private aiCounterTimer = 0;
  private aiHitsInBurst = 0;
  private aiWantDoubleJump = false;

  // Loira do Bonfim Secret Final Boss AI timers
  private loiraTeleportCooldown = 6.5;
  private loiraSpectralCooldown = 2.4;
  private loiraTeleportTargetX = 0;

  private initialP1Special = 0;

  constructor(p1Id: FighterId, p2Id: FighterId, initialP1Special = 0) {
    this.p1 = createFighterRuntime(1, p1Id, 0);
    this.p2 = createFighterRuntime(2, p2Id, 0);
    this.isHauntedNight = p2Id === 'loira';
    this.initialP1Special = Math.max(0, Math.min(100, initialP1Special));
    this.eggCar = null;
    this.eggCarSpawnedThisMatch = false;
    this.eggCarMatchTimer = 7 + Math.random() * 14;
    this.startRound(1);
  }

  public restartMatch() {
    const p1Id = this.p1.id;
    const p2Id = this.p2.id;
    this.p1 = createFighterRuntime(1, p1Id, 0);
    this.p2 = createFighterRuntime(2, p2Id, 0);
    this.winnerSlot = null;
    this.eggCar = null;
    this.eggCarSpawnedThisMatch = false;
    this.eggCarMatchTimer = 7 + Math.random() * 14;
    this.startRound(1);
  }

  private startRound(roundNum: number) {
    this.round = roundNum;
    const p1Wins = this.p1.wins;
    const p2Wins = this.p2.wins;
    const p1Stats = { ...this.p1.stats };
    const p2Stats = { ...this.p2.stats };
    // Preserve accumulated Special bar across rounds (Round 1 -> 2 -> 3);
    // on Round 1 of Fight 2 after a PERFECT Car Bonus Stage, start P1 with 100% Special!
    const p1CarrySpecial = roundNum > 1 ? this.p1.special : this.initialP1Special;
    const p2CarrySpecial = roundNum > 1 ? this.p2.special : 0;

    this.p1 = createFighterRuntime(1, this.p1.id, p1Wins);
    this.p2 = createFighterRuntime(2, this.p2.id, p2Wins);
    this.p1.stats = p1Stats;
    this.p2.stats = p2Stats;
    this.p1.special = p1CarrySpecial;
    this.p2.special = p2CarrySpecial;

    this.projectiles = [];
    this.assists = [];
    this.mascots = [this.createMascot(this.p1), this.createMascot(this.p2)].filter(
      (m): m is MascotRuntime => m !== null
    );
    this.bonusItems = [];
    this.bonusItemSpawnedThisRound = false;
    this.bonusItemSpawnTime = 12 + Math.random() * 6; // Drops once per round between 12s and 18s!
    this.carameloDog = null;
    this.dogSpawnedThisRound = false;
    this.dogSpawnTime = 10 + Math.random() * 15; // Caramelo dog sprints across Rua Lambari 1x per round (10s-25s)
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
    this.cameraX = WORLD_W / 2;
    this.cameraZoom = 1.06;
    this.aiDecisionTimer = 0.25;
    this.aiAction = 'approach';
    this.aiBlockTimer = 0;
    this.aiAttackCooldown = 0.65;
    this.aiCounterTimer = 0;
    this.aiHitsInBurst = 0;
    this.aiWantDoubleJump = false;
    this.loiraTeleportCooldown = 6 + Math.random() * 2;
    this.loiraSpectralCooldown = 2.2 + Math.random() * 0.9;
    this.bossIntroText = '';

    // Dramatic Haunted Night Boss Entrance on Round 1 vs Loira do Bonfim!
    if (this.isHauntedNight && roundNum === 1) {
      this.phaseTimer = 2.95;
      this.announcement = 'CHEFÃO FINAL';
      this.bossIntroText = 'Vamos dar uma voltinha no Bonfim?!';
      retroAudio.speakLoiraIntro();
      for (let i = 0; i < 24; i++) {
        this.spawnParticle(
          this.p2.x + (Math.random() - 0.5) * 76,
          GROUND_Y - Math.random() * 18,
          (Math.random() - 0.5) * 32,
          -34 - Math.random() * 58,
          i % 3 === 0 ? '#5eead4' : i % 3 === 1 ? '#22d3ee' : '#e0f2fe',
          3 + Math.floor(Math.random() * 3),
          0.9 + Math.random() * 0.65,
          -36
        );
      }
    }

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

    // Smooth HP trailing bar (scaled proportionally for 200 MAX_HP)
    for (const f of [this.p1, this.p2]) {
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - clampedDt * 84);
      } else {
        f.displayHp = f.hp;
      }
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - clampedDt);
      if (f.comboTimer > 0) {
        f.comboTimer = Math.max(0, f.comboTimer - clampedDt);
        if (f.comboTimer === 0) f.comboCount = 0;
      }
    }

    // Smooth dynamic camera always tracks midpoint & proximity zoom (even during hitstop/intro/round_over!)
    this.updateCamera(clampedDt);

    // Hitstop freeze frames on big impacts
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - clampedDt);
      return;
    }

    if (this.phase === 'intro') {
      this.p1.animTime += clampedDt;
      this.p2.animTime += clampedDt;
      this.updateMascots(clampedDt, false);
      if (this.isHauntedNight && this.round === 1 && this.phaseTimer > 0.7 && Math.random() < 0.7) {
        this.spawnParticle(
          this.p2.x + (Math.random() - 0.5) * 72,
          GROUND_Y - Math.random() * 14,
          (Math.random() - 0.5) * 26,
          -36 - Math.random() * 48,
          Math.random() < 0.5 ? '#5eead4' : '#22d3ee',
          3,
          0.65,
          -42
        );
      }
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0.7 && this.announcement !== 'FIGHT!') {
        this.announcement = 'FIGHT!';
        this.bossIntroText = '';
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.announcement = '';
        this.bossIntroText = '';
      }
      return;
    }

    if (this.phase === 'round_over') {
      this.p1.animTime += clampedDt;
      this.p2.animTime += clampedDt;
      this.updateMascots(clampedDt, false);
      this.applyGravityAndBounds(this.p1, clampedDt);
      if (!(this.p2.id === 'loira' && this.p2.state === 'ko')) {
        this.applyGravityAndBounds(this.p2, clampedDt);
      } else if (Math.random() < 0.88) {
        // Loira dissolves into glowing cyan-blue spirit particles rising into the night sky!
        const soulColors = ['#22d3ee', '#67e8f9', '#a5f3fc', '#ffffff'];
        this.spawnParticle(
          this.p2.x + (Math.random() - 0.5) * 46,
          this.p2.y - 18 - Math.random() * 58,
          (Math.random() - 0.5) * 34,
          -45 - Math.random() * 72,
          soulColors[Math.floor(Math.random() * soulColors.length)],
          Math.random() < 0.45 ? 4 : 3,
          0.75 + Math.random() * 0.5,
          -110
        );
      }
      // Keep the Egg Car cruising smoothly in the background if already on-screen
      if (this.eggCar?.active) {
        this.updateEggCar(clampedDt, false);
      }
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
      this.updateMascots(clampedDt, false);
      return;
    }

    // --- ACTIVE FIGHTING ---
    this.timer = Math.max(0, this.timer - clampedDt);
    if (this.timer <= 0) {
      this.finishRoundByTimeout();
      return;
    }

    // Continuous passive Special bar recharge: +3% per second for both fighters while active!
    if (this.p1.state !== 'special') {
      this.addSpecial(this.p1, 3 * clampedDt);
    }
    if (this.p2.state !== 'special') {
      this.addSpecial(this.p2, 3 * clampedDt);
    }

    // "TENSÃO MÁXIMA" mode (Street Fighter II style): HP < 25% or Timer <= 20s -> 170 BPM!
    const lowHp =
      this.p1.hp / this.p1.maxHp < 0.25 || this.p2.hp / this.p2.maxHp < 0.25;
    const lowTime = this.timer <= 20;
    retroAudio.setBgmTension(lowHp || lowTime);

    // Edge-detect P1 presses (independent up & jump edges make Double Jump super responsive on D-pad + PULO!)
    const p1Edges = {
      punch: p1Input.punch && !this.p1PrevAttack.punch,
      kick: p1Input.kick && !this.p1PrevAttack.kick,
      jump:
        (p1Input.jump && !this.p1PrevAttack.jump) ||
        (p1Input.up && !this.p1PrevAttack.up),
      special: p1Input.special && !this.p1PrevAttack.special,
    };
    this.p1PrevAttack = {
      punch: p1Input.punch,
      kick: p1Input.kick,
      jump: p1Input.jump,
      up: p1Input.up,
      special: p1Input.special,
    };

    // Compute CPU AI input for P2
    const p2Ai = this.computeCpuInput(clampedDt);

    this.updateFighter(this.p1, this.p2, p1Input, p1Edges, clampedDt);
    this.updateFighter(this.p2, this.p1, p2Ai.input, p2Ai.edges, clampedDt);

    // Pushbox separation on ground (free pass-through while airborne!)
    this.resolvePushboxes();

    // Immediate auto-turn upon landing behind the opponent after a cross-up jump
    if (this.p1.isGrounded && this.p1.state !== 'hurt' && this.p1.state !== 'special') {
      this.p1.facing = this.p2.x >= this.p1.x ? 1 : -1;
    }
    if (this.p2.isGrounded && this.p2.state !== 'hurt' && this.p2.state !== 'special') {
      this.p2.facing = this.p1.x >= this.p2.x ? 1 : -1;
    }

    // Update companion mascots, projectiles, assists, bonus items, Caramelo dog & background Egg Car
    this.updateMascots(clampedDt, true);
    this.updateProjectiles(clampedDt);
    this.updateAssists(clampedDt);
    this.updateBonusItems(clampedDt);
    this.updateCarameloDog(clampedDt);
    if (!this.isHauntedNight) {
      this.updateEggCar(clampedDt, true);
    }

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
    this.aiCounterTimer = Math.max(0, this.aiCounterTimer - dt);

    // Threat detection: incoming projectile, fish wave, or close attack
    const incomingProj =
      this.projectiles.some(
        (pr) =>
          pr.active &&
          pr.kind === 'peteca_meteor' &&
          pr.ownerSlot !== me.slot &&
          Math.abs(pr.x - me.x) < 125
      ) ||
      this.assists.some(
        (a) =>
          a.active &&
          a.kind === 'fish_wave' &&
          a.ownerSlot !== me.slot &&
          Math.abs(a.x - me.x) < 140
      );

    // Jump over the Caramelo Dog dashing down Rua Lambari!
    if (
      this.carameloDog?.active &&
      me.isGrounded &&
      Math.abs(this.carameloDog.x - me.x) < 92 &&
      Math.sign(me.x - this.carameloDog.x) === this.carameloDog.facing &&
      Math.random() < 0.14
    ) {
      edges.jump = true;
      input.jump = true;
      return { input, edges };
    }

    if (incomingProj && me.isGrounded) {
      if (Math.random() < 0.08) {
        edges.jump = true;
        input.jump = true;
        this.aiWantDoubleJump = Math.random() < 0.55;
      } else if (this.aiBlockTimer <= 0 && Math.random() < 0.55) {
        this.aiBlockTimer = 0.42;
      }
    }

    // Reactive blocking against player's close attacks (sets up a smart counter-attack window!)
    const oppAttackingNear =
      dist < 88 && (opp.state === 'punch' || opp.state === 'kick' || opp.state === 'special');
    if (oppAttackingNear && me.isGrounded && this.aiBlockTimer <= 0 && Math.random() < 0.22) {
      this.aiBlockTimer = 0.34 + Math.random() * 0.14;
      this.aiCounterTimer = 0.32;
    }

    // Hold back to block while guard timer is active
    if (this.aiBlockTimer > 0 && me.superModeTimer <= 0) {
      if (dirToOpp > 0) input.left = true;
      else input.right = true;
      return { input, edges };
    }

    // Mid-air Double Jump cross-up when AI planned an aerial cross-over
    if (!me.isGrounded && me.jumpCount === 1 && this.aiWantDoubleJump && me.vy > -35) {
      this.aiWantDoubleJump = false;
      edges.jump = true;
      input.jump = true;
      if (dirToOpp > 0) input.right = true;
      else input.left = true;
      return { input, edges };
    }

    // =========================================================================
    // SECRET FINAL BOSS AI: LOIRA DO BONFIM (Ghost Teleport + Spectral Skulls + Onda de Almas)
    // =========================================================================
    if (me.id === 'loira') {
      this.loiraTeleportCooldown = Math.max(0, this.loiraTeleportCooldown - dt);
      this.loiraSpectralCooldown = Math.max(0, this.loiraSpectralCooldown - dt);

      if (me.teleportPhase && me.teleportPhase !== 'none') {
        return { input, edges };
      }

      // 1. Teleporte Fantasma: every 6-8s OR when cornered near the edge with player close!
      const isCornered =
        (me.x < STAGE_LEFT + 42 || me.x > STAGE_RIGHT - 42) &&
        dist < 115 &&
        this.loiraTeleportCooldown < 3.4;
      if (
        me.isGrounded &&
        (me.state === 'idle' || me.state === 'walk') &&
        (this.loiraTeleportCooldown <= 0 || isCornered)
      ) {
        this.startLoiraTeleport(me, opp);
        this.loiraTeleportCooldown = 6 + Math.random() * 2;
        this.aiAttackCooldown = 0.48;
        return { input, edges };
      }

      // 2. ESPECIAL — "ONDA DE ALMAS" when bar is 100%
      if (
        me.special >= 100 &&
        me.isGrounded &&
        (me.state === 'idle' || me.state === 'walk') &&
        dist > 46 &&
        this.aiAttackCooldown <= 0
      ) {
        if (Math.random() < 0.14) {
          edges.special = true;
          input.special = true;
          this.aiAttackCooldown = 1.2;
          this.aiHitsInBurst = 0;
          return { input, edges };
        }
      }

      // 3. Ataque Espectral: mid-range flying spectral skull projectile (blockable or jumpable)
      if (
        this.loiraSpectralCooldown <= 0 &&
        dist > 82 &&
        dist < 320 &&
        me.isGrounded &&
        (me.state === 'idle' || me.state === 'walk') &&
        this.aiAttackCooldown <= 0
      ) {
        edges.kick = true;
        input.kick = true;
        this.loiraSpectralCooldown = 2.6 + Math.random() * 1.4;
        this.aiAttackCooldown = 0.72;
        return { input, edges };
      }
    }

    // Trigger CPU special when meter is full and range is favorable
    if (
      me.special >= 100 &&
      me.isGrounded &&
      (me.state === 'idle' || me.state === 'walk') &&
      this.aiAttackCooldown <= 0
    ) {
      const goodRange =
        me.id === 'lucas'
          ? dist > 60
          : me.id === 'vinicius'
            ? dist > 55 && dist < 310
            : me.id === 'samuel'
              ? dist < 230
              : dist < 245;
      if (goodRange && Math.random() < 0.06) {
        edges.special = true;
        input.special = true;
        this.aiAttackCooldown = 1.15;
        this.aiHitsInBurst = 0;
        return { input, edges };
      }
    }

    // Scramble for a nearby grounded bonus item when safe and beneficial!
    const targetItem = this.bonusItems.find(
      (it) =>
        it.active &&
        it.isGrounded &&
        Math.abs(it.x - me.x) < 175 &&
        ((it.kind === 'espetinho' && me.hp < me.maxHp * 0.92) ||
          (it.kind === 'energetico' && me.special < 100))
    );
    if (targetItem && Math.abs(targetItem.x - me.x) <= Math.abs(targetItem.x - opp.x) + 32) {
      if (targetItem.x > me.x + 10) input.right = true;
      else if (targetItem.x < me.x - 10) input.left = true;
      return { input, edges };
    }

    // Cadenced footsies movement decisions (alternates approach, breathing pauses, retreats, jump-ins)
    if (this.aiDecisionTimer <= 0) {
      this.aiDecisionTimer = 0.38 + Math.random() * 0.44;
      const r = Math.random();
      if (dist > 148) {
        this.aiAction = r < 0.64 ? 'approach' : r < 0.80 ? 'idle' : r < 0.92 ? 'jump_in' : 'retreat';
      } else if (dist > 72) {
        this.aiAction =
          r < 0.38 ? 'approach' : r < 0.64 ? 'idle' : r < 0.84 ? 'retreat' : r < 0.93 ? 'jump_in' : 'crouch';
      } else {
        this.aiAction = r < 0.38 ? 'retreat' : r < 0.68 ? 'idle' : r < 0.88 ? 'approach' : 'jump_in';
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
        this.aiWantDoubleJump = dist < 115 && Math.random() < 0.55;
      }
      this.aiAction = 'approach';
    } else if (this.aiAction === 'crouch') {
      input.down = true;
    }

    // Cadenced close-combat attacks (faster counter-attack after blocking, brief retreat after 2-hit bursts)
    const readyToCounter = this.aiCounterTimer > 0 && opp.state !== 'punch' && opp.state !== 'kick';
    if (dist < 78 && (this.aiAttackCooldown <= 0 || readyToCounter)) {
      if (readyToCounter) {
        this.aiCounterTimer = 0;
      }
      const roll = Math.random();
      if (roll < 0.44) {
        edges.punch = true;
        input.punch = true;
        this.aiAttackCooldown = 0.62 + Math.random() * 0.42;
      } else if (roll < 0.78) {
        edges.kick = true;
        input.kick = true;
        this.aiAttackCooldown = 0.78 + Math.random() * 0.45;
      } else {
        // Natural feint / short pause without swinging
        this.aiAttackCooldown = 0.36 + Math.random() * 0.25;
      }

      if (this.aiHitsInBurst >= 2) {
        this.aiHitsInBurst = 0;
        this.aiAction = Math.random() < 0.65 ? 'retreat' : 'idle';
        this.aiDecisionTimer = 0.42 + Math.random() * 0.25;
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
    if (f.punchCooldown > 0) f.punchCooldown = Math.max(0, f.punchCooldown - dt);
    if (f.kickCooldown > 0) f.kickCooldown = Math.max(0, f.kickCooldown - dt);

    // Loira do Bonfim Ghost Teleport (0.4s total invulnerability: vanish in mist -> reappear behind player!)
    if (f.teleportPhase && f.teleportPhase !== 'none') {
      f.vx = 0;
      f.vy = 0;
      f.teleportTimer = Math.max(0, (f.teleportTimer ?? 0) - dt);
      if (Math.random() < 0.7) {
        this.spawnParticle(
          f.x + (Math.random() - 0.5) * 38,
          f.y - 20 - Math.random() * 54,
          (Math.random() - 0.5) * 55,
          -30 - Math.random() * 45,
          Math.random() < 0.5 ? '#a5f3fc' : '#e0f2fe',
          3,
          0.34,
          -30
        );
      }
      if (f.teleportPhase === 'vanish' && f.teleportTimer <= 0) {
        f.x = this.loiraTeleportTargetX;
        f.facing = opp.x >= f.x ? 1 : -1;
        f.teleportPhase = 'reappear';
        f.teleportTimer = 0.18;
        this.spawnBurst(f.x, f.y - 46, '#67e8f9', 14);
      } else if (f.teleportPhase === 'reappear' && f.teleportTimer <= 0) {
        f.teleportPhase = 'none';
        f.state = 'idle';
      }
      return;
    }

    // Michael's punch flurry charge during special (balanced multi-hit, capped at MAX_SPECIAL_DAMAGE)
    if (f.state === 'special' && f.id === 'michael') {
      f.superPunchCooldown = Math.max(0, f.superPunchCooldown - dt);
      f.facing = opp.x >= f.x ? 1 : -1;
      const dist = Math.abs(opp.x - f.x);
      if (dist > 46) {
        f.vx = f.facing * (f.config.moveSpeed * 1.45);
      } else {
        f.vx = f.facing * 45;
      }
      if (f.superPunchCooldown <= 0 && dist < 86 && f.specialDamageDealt < MAX_SPECIAL_DAMAGE) {
        f.superPunchCooldown = 0.28;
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

    // Decrement locked state timers (hurt, punch, kick)
    if (f.state === 'hurt' || f.state === 'punch' || f.state === 'kick') {
      f.stateTimer -= dt;
      if (f.state === 'hurt') {
        f.vx *= Math.pow(0.08, dt);
      } else if (f.isGrounded) {
        f.vx *= Math.pow(0.01, dt);
      }
      if (f.stateTimer <= 0) {
        if (f.state === 'hurt') {
          f.consecutiveHitsTaken = 0;
        }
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

    // Check 1st Jump (from ground) & 2nd Jump / Salto Duplo (in mid-air!)
    if (edges.jump && f.isGrounded) {
      f.vy = -f.config.jumpForce;
      f.isGrounded = false;
      f.jumpCount = 1;
      f.state = 'jump';
      f.isBlocking = false;
      retroAudio.playJump();
    } else if (edges.jump && !f.isGrounded && f.jumpCount === 1) {
      f.vy = -Math.round(f.config.jumpForce * 0.88);
      f.jumpCount = 2;
      f.state = 'jump';
      f.isBlocking = false;
      // Crisp directional burst if steering left or right during double jump cross-up
      if (input.right && !input.left) {
        f.vx = f.config.moveSpeed * 1.12;
      } else if (input.left && !input.right) {
        f.vx = -f.config.moveSpeed * 1.12;
      }
      this.spawnDoubleJumpEffect(f.x, f.y - 2);
      retroAudio.playDoubleJump();
    }

    // Check Punch (350ms min cooldown) / Kick (500ms min cooldown)
    if (edges.punch && f.punchCooldown <= 0) {
      f.state = 'punch';
      f.stateDuration = 0.24;
      f.stateTimer = f.stateDuration;
      f.punchCooldown = PUNCH_COOLDOWN;
      f.hasHitCurrentAttack = false;
      f.isBlocking = false;
      if (f.isGrounded) f.vx = f.facing * 24;
      retroAudio.playWhoosh();
      this.applyGravityAndBounds(f, dt);
      return;
    }
    if (edges.kick && f.kickCooldown <= 0) {
      f.state = 'kick';
      f.stateDuration = 0.31;
      f.stateTimer = f.stateDuration;
      f.kickCooldown = KICK_COOLDOWN;
      f.hasHitCurrentAttack = false;
      f.isBlocking = false;
      if (f.id === 'loira') {
        // Loira casts a flying spectral skull/mist projectile!
        f.vx = 0;
        f.facing = opp.x >= f.x ? 1 : -1;
        this.projectiles.push({
          id: this.nextId++,
          ownerSlot: f.slot,
          kind: 'spectral_skull',
          x: f.x + f.facing * 28,
          y: f.y - 46,
          vx: f.facing * 218,
          vy: 0,
          width: 24,
          height: 22,
          damage: 14,
          facing: f.facing,
          rotation: 0,
          life: 2.3,
          active: true,
          hitAlready: false,
        });
        this.spawnBurst(f.x + f.facing * 28, f.y - 46, '#22d3ee', 8);
        retroAudio.playSpectralCast();
      } else {
        if (f.isGrounded) f.vx = f.facing * 32;
        retroAudio.playWhoosh();
      }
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
    if (!f.isGrounded) {
      // Responsive mid-air steering (especially great for Double Jump cross-ups over the opponent!)
      const airSpeed = f.config.moveSpeed * (f.jumpCount >= 2 ? 1.1 : 1.0) * speedBoost;
      if (input.right && !input.left) {
        f.vx = airSpeed;
      } else if (input.left && !input.right) {
        f.vx = -airSpeed;
      } else {
        f.vx *= Math.pow(0.18, dt);
      }
    } else if (f.isBlocking) {
      f.state = 'block';
      f.vx = 0;
    } else if (input.down) {
      f.state = 'crouch';
      f.vx = 0;
    } else if (holdingForward) {
      f.vx = f.facing * f.config.moveSpeed * speedBoost;
      f.state = 'walk';
    } else if (holdingBack) {
      f.vx = -f.facing * f.config.moveSpeed * 0.82 * speedBoost;
      f.state = 'walk';
    } else {
      f.vx = 0;
      f.state = 'idle';
    }

    this.applyGravityAndBounds(f, dt);
  }

  private activateSpecial(f: FighterRuntime, opp: FighterRuntime) {
    f.special = 0;
    f.specialDamageDealt = 0;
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
      const startX =
        f.facing === 1
          ? Math.max(STAGE_LEFT - 55, f.x - 95)
          : Math.min(STAGE_RIGHT + 55, f.x + 95);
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
      f.stateDuration = 1.42; // Rapid 5-punch flurry charge (capped at 50-55 total dmg)
      f.stateTimer = 1.42;
      this.spawnBurst(f.x, f.y - 36, '#facc15', 14);
      this.spawnPopup('FÚRIA!', f.x, f.y - 88, '#fef08a', '#78350f', 1.05);
    } else if (f.id === 'loira') {
      f.stateDuration = 1.32;
      f.stateTimer = 1.32;
      this.triggerShake(0.6, 7.5);
      this.spawnBurst(f.x, f.y - 48, '#22d3ee', 20);
      this.spawnPopup('ONDA DE ALMAS!', f.x, f.y - 92, '#67e8f9', '#083344', 1.15);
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
        const targetX = Math.max(STAGE_LEFT + 8, Math.min(STAGE_RIGHT - 8, opp.x + spreadOffsets[idx]));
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
          damage: 9,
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
          hitsRemaining: 5,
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
    } else if (f.id === 'loira') {
      // ONDA DE ALMAS: unleash 5 sweeping cyan spirits & skulls across the screen!
      // Player can Double Jump cleanly over them or Block for 85% damage reduction.
      f.vx = 0;
      const fireTimes = [0.26, 0.42, 0.58, 0.74, 0.90];
      const waveHeights = [
        GROUND_Y - 26,
        GROUND_Y - 50,
        GROUND_Y - 30,
        GROUND_Y - 52,
        GROUND_Y - 24,
      ];
      if (
        f.specialFiredCount < fireTimes.length &&
        elapsed >= fireTimes[f.specialFiredCount]
      ) {
        const idx = f.specialFiredCount;
        f.specialFiredCount++;
        this.projectiles.push({
          id: this.nextId++,
          ownerSlot: f.slot,
          kind: 'soul_wave',
          x: f.x + f.facing * 34,
          y: waveHeights[idx],
          vx: f.facing * (248 + (idx % 2) * 28),
          vy: 0,
          width: 34,
          height: 26,
          damage: 13,
          facing: f.facing,
          rotation: idx,
          life: 2.5,
          active: true,
          hitAlready: false,
        });
        this.spawnBurst(f.x + f.facing * 32, waveHeights[idx], '#22d3ee', 8);
        retroAudio.playSpectralCast();
      }
    }

    if (f.stateTimer <= 0) {
      f.state = 'idle';
      f.vx = 0;
      f.specialPhase = 0;
    }
  }

  private startLoiraTeleport(loira: FighterRuntime, opp: FighterRuntime) {
    // Disappear in blue-white mist (0.42s total invuln) and reappear behind the player!
    const behindX = opp.x - opp.facing * 82;
    const altX = opp.x + opp.facing * 88;
    const chosenX =
      behindX >= STAGE_LEFT + 14 && behindX <= STAGE_RIGHT - 14
        ? behindX
        : Math.max(STAGE_LEFT + 14, Math.min(STAGE_RIGHT - 14, altX));

    this.loiraTeleportTargetX = chosenX;
    loira.teleportPhase = 'vanish';
    loira.teleportTimer = 0.22;
    loira.invulnerableTimer = Math.max(loira.invulnerableTimer, 0.42);
    loira.isBlocking = false;
    loira.vx = 0;
    loira.vy = 0;
    retroAudio.playGhostTeleport();
    this.spawnBurst(loira.x, loira.y - 46, '#a5f3fc', 16);
    this.spawnPopup('SUMIU!', loira.x, loira.y - 84, '#a5f3fc', '#083344', 0.92);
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
        f.jumpCount = 0;
        if (f.wasLaunched) {
          f.wasLaunched = false;
          f.consecutiveHitsTaken = 0;
          f.invulnerableTimer = Math.max(f.invulnerableTimer, RECOVERY_INVULN);
        }
        if (f.state === 'jump') f.state = 'idle';
      }
    }

    f.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f.x));
  }

  private resolvePushboxes() {
    const minDist = 40;
    const dx = this.p2.x - this.p1.x;
    const absDx = Math.abs(dx);
    // Only collide horizontally when BOTH fighters are on/near the ground — allows clean jump & double-jump cross-ups!
    const bothNearGround = GROUND_Y - this.p1.y < 34 && GROUND_Y - this.p2.y < 34;

    // 1. Minimum pushbox separation so grounded fighters don't stack on top of each other
    if (absDx < minDist && bothNearGround) {
      const push = (minDist - absDx) / 2;
      const dir = dx >= 0 ? 1 : -1;
      this.p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, this.p1.x - dir * push));
      this.p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, this.p2.x + dir * push));
    }

    // 2. Maximum separation clamp so both fighters stay comfortably inside the mobile safe zone (never behind touch controls!)
    const afterDx = this.p2.x - this.p1.x;
    const afterAbsDx = Math.abs(afterDx);
    if (afterAbsDx > MAX_FIGHTER_SEPARATION) {
      const mid = (this.p1.x + this.p2.x) / 2;
      const halfMax = MAX_FIGHTER_SEPARATION / 2;
      const sign = afterDx >= 0 ? 1 : -1;
      this.p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, mid - sign * halfMax));
      this.p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, mid + sign * halfMax));

      // Cancel outward velocity trying to walk past the safe separation tether
      if (Math.sign(this.p1.vx) === -sign) this.p1.vx = 0;
      if (Math.sign(this.p2.vx) === sign) this.p2.vx = 0;
    }
  }

  /**
   * Smooth classic fighting-game 2D camera:
   * - Follows midpoint between P1 and P2 with linear interpolation (lerp ~0.1)
   * - Subtle zoom (1.12x) when fighters are close, smoothly returning to 1.0x when separated
   * - Strictly clamped inside [0, WORLD_W] so no empty black borders ever appear!
   */
  private updateCamera(dt: number) {
    const dist = Math.abs(this.p1.x - this.p2.x);
    const zoomT = Math.max(0, Math.min(1, (dist - 125) / (255 - 125)));
    const targetZoom = 1.12 - zoomT * 0.12;

    // Frame-rate independent lerp equivalent to 0.1 per 60fps frame
    const lerpAlpha = 1 - Math.pow(1 - 0.1, dt * 60);
    this.cameraZoom += (targetZoom - this.cameraZoom) * lerpAlpha;

    const targetX = (this.p1.x + this.p2.x) / 2;
    this.cameraX += (targetX - this.cameraX) * lerpAlpha;

    // Clamp cameraX inside world bounds based on visible zoomed viewport width
    const visibleW = STAGE_W / this.cameraZoom;
    const minCamX = visibleW / 2;
    const maxCamX = WORLD_W - visibleW / 2;
    this.cameraX = Math.max(minCamX, Math.min(maxCamX, this.cameraX));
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

    const isNormalAttack =
      attacker.state === 'punch' || (attacker.state === 'kick' && attacker.id !== 'loira');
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
    let knockback = 175;
    let label = 'POW!';
    let heavy = false;
    let unblockableChip = false;
    let isSpecialHit = false;
    let grantsWakeupInvuln = false;

    if (attacker.state === 'kick') {
      reach = 56;
      hitY = attacker.y - 46;
      hitH = 30;
      damage = attacker.config.kickDamage;
      knockback = 235;
      label = 'CRACK!';
      heavy = true;
    } else if (isSamuelCharge) {
      reach = 58;
      hitY = attacker.y - 96;
      hitH = 64;
      damage = 52;
      knockback = 325;
      label = 'CABEÇADA!';
      heavy = true;
      isSpecialHit = true;
      grantsWakeupInvuln = true;
    } else if (isMichaelFury) {
      reach = 54;
      hitY = attacker.y - 72;
      hitH = 44;
      damage = 10;
      knockback = 148;
      label = 'POW!';
      heavy = true;
      unblockableChip = false;
      isSpecialHit = true;
      grantsWakeupInvuln = attacker.specialDamageDealt + damage >= 50;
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
      this.applyHit(
        attacker,
        defender,
        damage,
        knockback,
        label,
        heavy,
        unblockableChip,
        customSfx,
        isSpecialHit,
        grantsWakeupInvuln
      );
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

      // Handle Companion Mascot projectiles (Paulinho bullet, Vinícius snowball, Samuel soccer ball)
      if (
        pr.kind === 'mascot_bullet' ||
        pr.kind === 'mascot_snowball' ||
        pr.kind === 'mascot_soccer_ball'
      ) {
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        if (pr.kind === 'mascot_snowball') {
          pr.vy += 170 * dt;
        }
        pr.rotation += pr.facing * dt * 18;
        pr.life -= dt;

        if (pr.life <= 0 || pr.x < -120 || pr.x > WORLD_W + 120) {
          pr.active = false;
          continue;
        }

        if (pr.kind === 'mascot_snowball' && Math.random() < 0.65) {
          this.spawnParticle(
            pr.x - pr.facing * 5,
            pr.y + (Math.random() - 0.5) * 6,
            -pr.vx * 0.1,
            -12 - Math.random() * 18,
            Math.random() < 0.5 ? '#bae6fd' : '#ffffff',
            2,
            0.22,
            40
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

        if (!pr.hitAlready && this.boxesOverlap(box, hurt)) {
          pr.hitAlready = true;
          pr.active = false;
          if (pr.kind === 'mascot_snowball') {
            this.spawnBurst(pr.x, pr.y, '#7dd3fc', 14);
            this.spawnBurst(pr.x, pr.y, '#ffffff', 8);
            retroAudio.playMascotIceShatter();
            this.applyHit(attacker, defender, pr.damage, 128, 'GELO!', false, false, undefined, false, false);
          } else if (pr.kind === 'mascot_soccer_ball') {
            this.spawnBurst(pr.x, pr.y, '#f8fafc', 11);
            this.applyHit(attacker, defender, pr.damage, 134, 'GOLAÇO!', false, false, 'kick', false, false);
          } else {
            this.spawnBurst(pr.x, pr.y, '#fde047', 10);
            this.applyHit(attacker, defender, pr.damage, 124, 'BANG!', false, false, undefined, false, false);
          }
          continue;
        }

        if (pr.kind === 'mascot_snowball' && pr.y >= GROUND_Y - 4) {
          pr.active = false;
          this.spawnBurst(pr.x, GROUND_Y - 6, '#bae6fd', 10);
          retroAudio.playMascotIceShatter();
        }
        continue;
      }

      // Handle Loira do Bonfim's Spectral Skulls & Onda de Almas horizontal spirit projectiles
      if (pr.kind === 'spectral_skull' || pr.kind === 'soul_wave') {
        pr.x += pr.vx * dt;
        pr.y += Math.sin(this.elapsed * 11 + pr.id) * 20 * dt;
        pr.life -= dt;

        if (pr.life <= 0 || pr.x < -140 || pr.x > WORLD_W + 140) {
          pr.active = false;
          continue;
        }

        if (Math.random() < 0.72) {
          this.spawnParticle(
            pr.x - pr.facing * (8 + Math.random() * 8),
            pr.y + (Math.random() - 0.5) * 12,
            -pr.vx * 0.14,
            -14 - Math.random() * 24,
            Math.random() < 0.55 ? '#22d3ee' : '#e0f2fe',
            pr.kind === 'soul_wave' ? 4 : 3,
            0.24,
            -20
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

        if (!pr.hitAlready && this.boxesOverlap(box, hurt)) {
          pr.hitAlready = true;
          pr.active = false;
          const isSoulWave = pr.kind === 'soul_wave';
          this.spawnBurst(pr.x, pr.y, '#22d3ee', isSoulWave ? 14 : 9);
          this.triggerShake(isSoulWave ? 0.16 : 0.1, isSoulWave ? 4.2 : 2.6);
          this.applyHit(
            attacker,
            defender,
            pr.damage,
            isSoulWave ? 130 : 96,
            isSoulWave ? 'ALMAS!' : 'ESPECTRO!',
            isSoulWave,
            false,
            isSoulWave ? 'paulo_punch_finisher' : 'kick',
            isSoulWave,
            false
          );
        }
        continue;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rotation += dt * 16;
      pr.life -= dt;

      if (pr.life <= 0 || pr.x < -160 || pr.x > WORLD_W + 160) {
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
        this.applyHit(
          attacker,
          defender,
          pr.damage,
          92,
          'POW!',
          false,
          false,
          'lucas_meteor',
          true,
          false
        );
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
          this.applyHit(
            attacker,
            defender,
            pr.damage,
            85,
            'POW!',
            false,
            false,
            'lucas_meteor',
            true,
            false
          );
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
          } else if (a.x < -55 || a.x > WORLD_W + 55) {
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
              isFinisher ? 14 : 9,
              isFinisher ? 285 : 74,
              'POW!',
              isFinisher,
              false,
              isFinisher ? 'vinicius_slap_finisher' : 'vinicius_slap',
              true,
              isFinisher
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
            isFinisher ? 14 : 9,
            isFinisher ? 275 : 78,
            'POW!',
            isFinisher,
            false,
            isFinisher ? 'paulo_punch_finisher' : 'paulo_punch',
            true,
            isFinisher
          );
          if (a.hitsRemaining <= 0) {
            a.phase = 'exit';
            a.vx = -a.facing * 290;
          }
        }
      } else if (a.phase === 'exit') {
        a.x += a.vx * dt;
        if (a.x < -50 || a.x > WORLD_W + 50) {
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
      | 'michael_punch',
    isSpecialHit = false,
    grantsWakeupInvuln = false
  ) {
    // Respect 300ms recovery invulnerability window (anti-stunlock / post-knockdown grace period)
    if (defender.invulnerableTimer > 0) return;

    // Cap total damage of any single Special (including multi-hit specials) to MAX_SPECIAL_DAMAGE (~55 = 22% HP)
    let scaledRawDamage = rawDamage;
    if (isSpecialHit) {
      const remainingBudget = Math.max(0, MAX_SPECIAL_DAMAGE - attacker.specialDamageDealt);
      if (remainingBudget <= 0) return;
      scaledRawDamage = Math.min(rawDamage, remainingBudget);
    }

    // Samuel's giant headbutt has super armor during active charge
    const hasArmor =
      defender.state === 'special' && defender.id === 'samuel' && defender.specialPhase === 1;

    const hitX = (attacker.x + defender.x) / 2;
    const hitY = defender.y - 44;

    // Blocking check: reduces incoming damage by 85% (15% chip damage), +5% Special to both fighters!
    if (defender.isBlocking && !unblockableChip) {
      const chip = Math.max(1, Math.round(scaledRawDamage * 0.15 * defender.config.defenseFactor));
      if (isSpecialHit) {
        attacker.specialDamageDealt += chip;
      }
      defender.hp = Math.max(1, defender.hp - chip);
      defender.vx = -defender.facing * (knockback * 0.52);
      this.addSpecial(defender, 5);
      if (!isSpecialHit) {
        this.addSpecial(attacker, 5);
      }
      defender.stats.blocks += 1;
      retroAudio.playBlock();
      this.spawnBurst(hitX, hitY, '#38bdf8', 7);
      this.spawnPopup('BLOCK!', hitX, hitY - 14, '#7dd3fc', '#0c4a6e', 0.85);
      return;
    }

    const finalDmg = Math.max(1, Math.round(scaledRawDamage * defender.config.defenseFactor));
    if (isSpecialHit) {
      attacker.specialDamageDealt += finalDmg;
    }
    defender.hp = Math.max(0, defender.hp - finalDmg);
    defender.hitFlash = 0.22;
    attacker.stats.hitsLanded += 1;

    // Track CPU burst so AI backs off/breathes naturally after 2 normal hits instead of spamming
    if (attacker.slot === 2 && !isSpecialHit) {
      this.aiHitsInBurst += 1;
    }

    // Combo counter
    attacker.comboCount += 1;
    attacker.comboTimer = 1.4;

    // Fast arcade Special meter charging: Punch +12%, Kick +18%, Taking damage +12% comeback!
    if (!isSpecialHit && attacker.state !== 'special' && attacker.superModeTimer <= 0) {
      this.addSpecial(attacker, heavy ? 18 : 12);
    }
    this.addSpecial(defender, isSpecialHit ? (heavy ? 12 : 4) : 12);

    // Apply knockback, hitstun, and 3-hit / knockdown 300ms anti-stunlock invulnerability
    if (!hasArmor) {
      const pushDir = attacker.x <= defender.x ? 1 : -1;
      let effectiveKnockback = knockback;

      if (!isSpecialHit) {
        defender.consecutiveHitsTaken += 1;
        if (defender.consecutiveHitsTaken >= 3) {
          defender.consecutiveHitsTaken = 0;
          defender.invulnerableTimer = Math.max(defender.invulnerableTimer, RECOVERY_INVULN);
          effectiveKnockback = Math.max(knockback * 1.38, 255);
        }
      }

      if (grantsWakeupInvuln) {
        defender.invulnerableTimer = Math.max(defender.invulnerableTimer, RECOVERY_INVULN);
        defender.consecutiveHitsTaken = 0;
      }

      defender.vx = pushDir * effectiveKnockback;
      if (heavy && effectiveKnockback >= 245 && defender.isGrounded) {
        defender.vy = -165;
        defender.isGrounded = false;
        defender.wasLaunched = true;
      }
      defender.state = 'hurt';
      defender.stateDuration = heavy ? 0.28 : 0.19;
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
      this.p2.teleportPhase = 'none';
      if (this.p2.id === 'loira') {
        // Boss Defeat: Loira hovers and dissolves into glowing cyan-blue spirit particles!
        this.phaseTimer = 2.8;
        this.p2.vy = 0;
        this.p2.vx = 0;
        this.p2.isGrounded = true;
        retroAudio.playBossDissolve();
        const soulColors = ['#22d3ee', '#67e8f9', '#a5f3fc', '#ffffff'];
        for (let i = 0; i < 28; i++) {
          this.spawnParticle(
            this.p2.x + (Math.random() - 0.5) * 52,
            this.p2.y - 16 - Math.random() * 64,
            (Math.random() - 0.5) * 58,
            -55 - Math.random() * 88,
            soulColors[i % soulColors.length],
            i % 3 === 0 ? 4 : 3,
            0.95 + Math.random() * 0.65,
            -110
          );
        }
      } else {
        this.p2.vy = -175;
        this.p2.vx = -this.p2.facing * 120;
        this.p2.isGrounded = false;
      }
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
      }, this.p2.id === 'loira' && this.p2.hp <= 0 ? 520 : 360);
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

  private spawnDoubleJumpEffect(x: number, y: number) {
    // Expanding 8-bit pixel air ring directly beneath the fighter's feet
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
    // Small white/sky-blue pixel air clouds puffing outward left & right
    const puffDirs = [-1, 1, -0.65, 0.65, -0.3, 0.3];
    for (let i = 0; i < puffDirs.length; i++) {
      this.spawnParticle(
        x + puffDirs[i] * 8,
        y,
        puffDirs[i] * (68 + Math.random() * 45),
        18 + Math.random() * 24,
        i % 2 === 0 ? '#ffffff' : '#bae6fd',
        i < 2 ? 4 : 3,
        0.22 + Math.random() * 0.1,
        40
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

  private updateBonusItems(dt: number) {
    // 1. Spawn 1 random bonus item per round between 12s and 18s into the round
    const roundElapsed = ROUND_TIME - this.timer;
    if (!this.bonusItemSpawnedThisRound && roundElapsed >= this.bonusItemSpawnTime) {
      this.bonusItemSpawnedThisRound = true;
      const kind: BonusItemKind = Math.random() < 0.5 ? 'espetinho' : 'energetico';
      const midX = (this.p1.x + this.p2.x) / 2;
      const dropX = Math.max(
        STAGE_LEFT + 34,
        Math.min(STAGE_RIGHT - 34, midX + (Math.random() - 0.5) * 110)
      );
      this.bonusItems.push({
        id: this.nextId++,
        kind,
        x: dropX,
        y: -18,
        vy: 55,
        isGrounded: false,
        life: 8.0,
        animTime: 0,
        active: true,
      });
      retroAudio.playBonusDrop();
    }

    // 2. Fall physics, 8s asphalt timer, and first-touch pickup (1P or CPU)
    for (const item of this.bonusItems) {
      if (!item.active) continue;
      item.animTime += dt;

      if (!item.isGrounded) {
        item.vy += 420 * dt;
        item.y += item.vy * dt;
        if (Math.random() < 0.4) {
          this.spawnParticle(
            item.x + (Math.random() - 0.5) * 14,
            item.y - 14,
            (Math.random() - 0.5) * 28,
            -25 - Math.random() * 25,
            item.kind === 'espetinho' ? '#4ade80' : '#facc15',
            3,
            0.25,
            40
          );
        }
        if (item.y >= GROUND_Y) {
          item.y = GROUND_Y;
          item.vy = 0;
          item.isGrounded = true;
          this.spawnBurst(
            item.x,
            GROUND_Y - 10,
            item.kind === 'espetinho' ? '#4ade80' : '#facc15',
            8
          );
        }
      } else {
        item.life -= dt;
        if (item.life <= 0) {
          item.active = false;
          continue;
        }
      }

      const itemBox = {
        x: item.x - 16,
        y: item.y - 30,
        w: 32,
        h: 30,
      };
      const p1Touches =
        this.p1.hp > 0 &&
        this.p1.state !== 'ko' &&
        this.boxesOverlap(itemBox, this.getHurtbox(this.p1));
      const p2Touches =
        this.p2.hp > 0 &&
        this.p2.state !== 'ko' &&
        this.boxesOverlap(itemBox, this.getHurtbox(this.p2));

      if (p1Touches || p2Touches) {
        const collector =
          p1Touches && p2Touches
            ? Math.abs(this.p1.x - item.x) <= Math.abs(this.p2.x - item.x)
              ? this.p1
              : this.p2
            : p1Touches
              ? this.p1
              : this.p2;

        item.active = false;
        retroAudio.playBonusPickup(item.kind);

        if (item.kind === 'espetinho') {
          const healAmount = Math.round(collector.maxHp * 0.15);
          collector.hp = Math.min(collector.maxHp, collector.hp + healAmount);
          collector.displayHp = Math.max(collector.displayHp, collector.hp);
          this.spawnBurst(collector.x, collector.y - 42, '#4ade80', 14);
          this.spawnPopup('+HP!', collector.x, collector.y - 84, '#4ade80', '#052e16', 1.15);
        } else {
          this.addSpecial(collector, 50);
          this.spawnBurst(collector.x, collector.y - 42, '#facc15', 14);
          this.spawnPopup('+ESPECIAL!', collector.x, collector.y - 84, '#fde047', '#713f12', 1.12);
        }
      }
    }

    this.bonusItems = this.bonusItems.filter((it) => it.active);
  }

  /**
   * Random Event: Cachorro Caramelo sprints across Rua Lambari 1x per round (between 10s and 25s).
   * Grounded fighters who don't jump over him trip face-first (1.0s stun, 5 symbolic damage, "TROPEÇOU!").
   */
  private updateCarameloDog(dt: number) {
    const roundElapsed = ROUND_TIME - this.timer;
    if (!this.dogSpawnedThisRound && !this.carameloDog && roundElapsed >= this.dogSpawnTime) {
      this.dogSpawnedThisRound = true;
      const fromLeft = Math.random() < 0.5;
      const facing: 1 | -1 = fromLeft ? 1 : -1;
      const spawnX = fromLeft ? -36 : WORLD_W + 36;
      this.carameloDog = {
        active: true,
        x: spawnX,
        y: GROUND_Y,
        vx: facing * 238,
        facing,
        animTime: 0,
        barkTimer: 0.25,
        hitP1: false,
        hitP2: false,
      };
      retroAudio.playDogBark();
      this.spawnPopup(
        'AU! AU!',
        fromLeft ? STAGE_LEFT + 12 : STAGE_RIGHT - 12,
        GROUND_Y - 38,
        '#fde68a',
        '#78350f',
        0.82
      );
    }

    const dog = this.carameloDog;
    if (!dog || !dog.active) return;

    dog.animTime += dt;
    dog.x += dog.vx * dt;
    dog.barkTimer -= dt;

    // Kick up tiny street dust pixels behind running paws
    if (Math.random() < 0.45) {
      this.spawnParticle(
        dog.x - dog.facing * 12,
        GROUND_Y - 2,
        -dog.facing * (35 + Math.random() * 40),
        -22 - Math.random() * 26,
        '#cbd5e1',
        2,
        0.24,
        180
      );
    }

    // Periodic playful "AU! AU!" barks while crossing the street
    if (dog.barkTimer <= 0 && dog.x > 30 && dog.x < WORLD_W - 30) {
      dog.barkTimer = 0.54;
      retroAudio.playDogBark();
      this.spawnPopup('AU! AU!', dog.x + dog.facing * 14, dog.y - 34, '#fde68a', '#78350f', 0.78);
    }

    // Trip collision: ONLY hits grounded fighters who did not jump over the Caramelo!
    for (const f of [this.p1, this.p2]) {
      const alreadyHit = f.slot === 1 ? dog.hitP1 : dog.hitP2;
      if (alreadyHit || f.hp <= 0 || f.state === 'ko' || f.state === 'special') continue;

      const isOnGround = f.isGrounded && GROUND_Y - f.y < 14;
      if (isOnGround && Math.abs(f.x - dog.x) < 28) {
        if (f.slot === 1) dog.hitP1 = true;
        else dog.hitP2 = true;

        f.hp = Math.max(0, f.hp - 5);
        f.hitFlash = 0.25;
        f.isBlocking = false;
        f.state = 'hurt';
        f.stateDuration = 1.0;
        f.stateTimer = 1.0;
        f.vx = dog.facing * 128;
        f.vy = -108;
        f.isGrounded = false;
        f.wasLaunched = true;
        retroAudio.playTripBonk();
        this.triggerShake(0.16, 3.2);
        this.spawnBurst(f.x, GROUND_Y - 12, '#fb923c', 9);
        this.spawnPopup('TROPEÇOU!', f.x, f.y - 78, '#fb923c', '#431407', 1.08);
      }
    }

    if (dog.x < -75 || dog.x > WORLD_W + 75) {
      dog.active = false;
      this.carameloDog = null;
    }
  }

  /**
   * Background Easter Egg: "Carro do Ovo" cruises slowly along the Rua Lambari curb 1x per match
   * (visual + quiet background audio only — zero collision!).
   */
  private updateEggCar(dt: number, canTriggerSpawn: boolean) {
    if (canTriggerSpawn && !this.eggCarSpawnedThisMatch && !this.eggCar) {
      this.eggCarMatchTimer -= dt;
      if (this.eggCarMatchTimer <= 0) {
        this.eggCarSpawnedThisMatch = true;
        const fromLeft = Math.random() < 0.5;
        const facing: 1 | -1 = fromLeft ? 1 : -1;
        this.eggCar = {
          active: true,
          x: fromLeft ? -85 : WORLD_W + 85,
          y: GROUND_Y - 19,
          vx: facing * 46,
          facing,
          animTime: 0,
          noteTimer: 0,
        };
        retroAudio.speakEggCar();
      }
    }

    const car = this.eggCar;
    if (!car || !car.active) return;

    car.animTime += dt;
    car.x += car.vx * dt;

    if (car.x < -130 || car.x > WORLD_W + 130) {
      car.active = false;
      this.eggCar = null;
    }
  }

  // ===========================================================================
  // ALWAYS-ON-SCREEN COMPANION MASCOTS (100% AUTOMATIC · MAX 3 ATTACKS / ROUND)
  // ===========================================================================

  private createMascot(owner: FighterRuntime): MascotRuntime | null {
    if (owner.id === 'loira') return null;
    const kind = owner.id as MascotKind;
    const startX = Math.max(
      STAGE_LEFT - 18,
      Math.min(STAGE_RIGHT + 18, owner.x - owner.facing * 36)
    );
    return {
      ownerSlot: owner.slot,
      kind,
      name: MASCOT_NAMES[kind],
      x: startX,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing: owner.facing,
      phase: 'follow',
      stateAnim: 'idle',
      phaseTimer: 0,
      animTime: owner.slot === 1 ? 0 : 0.4,
      attacksRemaining: MASCOT_MAX_ATTACKS,
      maxAttacks: MASCOT_MAX_ATTACKS,
      // Stagger first auto-attack (7-13s for P1, 10-16s for P2); subsequent attacks wait min 15s!
      cooldownTimer: (owner.slot === 1 ? 7 : 10) + Math.random() * 6,
      hasDealtDamage: false,
      hasFiredProjectile: false,
      spinAngle: 0,
    };
  }

  private startMascotAttack(m: MascotRuntime, opp: FighterRuntime) {
    m.attacksRemaining = Math.max(0, m.attacksRemaining - 1);
    // Minimum 15s cooldown between attacks so the 3 attacks spread naturally across the round!
    m.cooldownTimer = 15 + Math.random() * 7;
    m.hasDealtDamage = false;
    m.hasFiredProjectile = false;
    m.facing = opp.x >= m.x ? 1 : -1;
    m.spinAngle = 0;

    if (m.kind === 'lucas') {
      // Galo de um Olho Só: fast sprint forward to peck with POW!
      m.phase = 'dash_out';
      m.stateAnim = 'walk';
      m.vx = m.facing * 290;
      m.vy = 0;
      m.phaseTimer = 0.62;
      retroAudio.playMascotRoosterCrow();
    } else if (m.kind === 'paulo') {
      // Mini Policial Civil: holds position, draws pistol, fires 1 quick BANG! shot
      m.phase = 'attack_pose';
      m.stateAnim = 'attack';
      m.vx = 0;
      m.vy = 0;
      m.phaseTimer = 0.42;
    } else if (m.kind === 'vinicius') {
      // Pinguim: wing throw launching a pixel snowball
      m.phase = 'attack_pose';
      m.stateAnim = 'attack';
      m.vx = 0;
      m.vy = 0;
      m.phaseTimer = 0.44;
    } else if (m.kind === 'samuel') {
      // Mini CR7: runs slightly forward with the ball, fires a powerful shot, then celebrates SIUUU!
      m.phase = 'dash_out';
      m.stateAnim = 'walk';
      m.vx = m.facing * 175;
      m.vy = 0;
      m.phaseTimer = 0.24;
    } else if (m.kind === 'michael') {
      // Halter Vivo: leaps spinning forward like a living iron boomerang!
      m.phase = 'dash_out';
      m.stateAnim = 'attack';
      m.vx = m.facing * 275;
      m.vy = -135;
      m.phaseTimer = 0.65;
      retroAudio.playMascotDumbbellSpin();
    }
  }

  private updateMascots(dt: number, canAttack: boolean) {
    for (const m of this.mascots) {
      const owner = m.ownerSlot === 1 ? this.p1 : this.p2;
      const opp = m.ownerSlot === 1 ? this.p2 : this.p1;
      m.animTime += dt;

      const followTargetX = Math.max(
        STAGE_LEFT - 18,
        Math.min(STAGE_RIGHT + 18, owner.x - owner.facing * 36)
      );

      // Round victory celebration beside the winning fighter!
      if (owner.state === 'victory') {
        m.phase = 'victory';
        m.facing = owner.facing;
        m.spinAngle = 0;
        m.y = GROUND_Y;
        const celebX = Math.max(
          STAGE_LEFT - 18,
          Math.min(STAGE_RIGHT + 18, owner.x - owner.facing * 32)
        );
        m.x += (celebX - m.x) * Math.min(1, dt * 8);
        m.stateAnim = Math.floor(m.animTime * 4) % 2 === 0 ? 'retreat' : 'idle';
        if (Math.random() < 0.08) {
          this.spawnParticle(
            m.x + (Math.random() - 0.5) * 20,
            m.y - 36,
            (Math.random() - 0.5) * 28,
            -45 - Math.random() * 35,
            '#fde047',
            2,
            0.4,
            90
          );
        }
        continue;
      }

      if (m.phase === 'follow') {
        const prevX = m.x;
        const lerpAlpha = 1 - Math.pow(1 - 0.085, dt * 60);
        m.x += (followTargetX - m.x) * lerpAlpha;
        m.y = GROUND_Y;
        m.vx = 0;
        m.vy = 0;
        m.spinAngle = 0;
        m.facing = owner.facing;

        const dxMove = m.x - prevX;
        if (dxMove * owner.facing < -0.22) {
          m.stateAnim = 'retreat';
        } else if (Math.abs(dxMove) > 0.22 || owner.state === 'walk') {
          m.stateAnim = 'walk';
        } else {
          m.stateAnim = 'idle';
        }

        if (
          canAttack &&
          m.attacksRemaining > 0 &&
          owner.hp > 0 &&
          opp.hp > 0 &&
          owner.state !== 'ko' &&
          opp.state !== 'ko'
        ) {
          m.cooldownTimer -= dt;
          const distToOpp = Math.abs(opp.x - m.x);
          const isRanged = m.kind === 'paulo' || m.kind === 'vinicius' || m.kind === 'samuel';
          const inRange = isRanged ? distToOpp < 290 : distToOpp < 200;
          if (m.cooldownTimer <= 0 && (inRange || m.cooldownTimer <= -3.5)) {
            this.startMascotAttack(m, opp);
          }
        }
        continue;
      }

      if (m.phase === 'dash_out') {
        m.phaseTimer -= dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < GROUND_Y) {
          m.vy += 640 * dt;
        } else {
          m.y = GROUND_Y;
          m.vy = 0;
        }
        m.x = Math.max(STAGE_LEFT - 14, Math.min(STAGE_RIGHT + 14, m.x));

        if (m.kind === 'lucas') {
          m.stateAnim = 'walk';
          if (Math.abs(opp.x - m.x) < 34 || m.phaseTimer <= 0) {
            m.phase = 'attack_pose';
            m.stateAnim = 'attack';
            m.vx = 0;
            m.vy = 0;
            m.y = GROUND_Y;
            m.phaseTimer = 0.34;
          }
        } else if (m.kind === 'samuel') {
          m.stateAnim = 'walk';
          if (m.phaseTimer <= 0) {
            m.phase = 'attack_pose';
            m.stateAnim = 'attack';
            m.vx = 0;
            m.phaseTimer = 0.28;
          }
        } else if (m.kind === 'michael') {
          m.stateAnim = 'attack';
          m.spinAngle += m.facing * dt * 24;
          const box = { x: m.x - 18, y: m.y - 36, w: 36, h: 36 };
          const hitOpp = !m.hasDealtDamage && this.boxesOverlap(box, this.getHurtbox(opp));
          if (hitOpp) {
            m.hasDealtDamage = true;
            retroAudio.playMascotMetalClang();
            this.spawnBurst(m.x, m.y - 24, '#cbd5e1', 12);
            this.applyHit(owner, opp, MASCOT_DAMAGE, 140, 'CLANG!', false, false, undefined, false, false);
            m.phase = 'return';
            m.stateAnim = 'retreat';
            m.vy = -145;
            m.phaseTimer = 0.8;
          } else if (m.phaseTimer <= 0) {
            m.phase = 'return';
            m.stateAnim = 'retreat';
            m.vy = -125;
            m.phaseTimer = 0.8;
          }
        }
        continue;
      }

      if (m.phase === 'attack_pose') {
        m.phaseTimer -= dt;
        m.stateAnim = 'attack';

        if (m.kind === 'lucas') {
          if (!m.hasDealtDamage && m.phaseTimer <= 0.26) {
            m.hasDealtDamage = true;
            retroAudio.playMascotRoosterPeck();
            this.spawnBurst(m.x + m.facing * 20, m.y - 24, '#f97316', 10);
            if (Math.abs(opp.x - m.x) < 64 && GROUND_Y - opp.y < 58) {
              this.applyHit(owner, opp, MASCOT_DAMAGE, 132, 'POW!', false, false, undefined, false, false);
            } else {
              this.spawnPopup('POW!', m.x + m.facing * 18, m.y - 42, '#fde047', '#7f1d1d', 0.85);
            }
          }
          if (m.phaseTimer <= 0) {
            m.phase = 'return';
            m.stateAnim = 'retreat';
            m.phaseTimer = 0.85;
          }
        } else if (m.kind === 'paulo') {
          if (!m.hasFiredProjectile && m.phaseTimer <= 0.3) {
            m.hasFiredProjectile = true;
            retroAudio.playMascotPoliceShot();
            const muzzleX = m.x + m.facing * 22;
            const muzzleY = GROUND_Y - 23;
            this.spawnBurst(muzzleX, muzzleY, '#fde047', 7);
            this.spawnPopup('BANG!', muzzleX, muzzleY - 18, '#fde047', '#0f172a', 0.82);
            this.projectiles.push({
              id: this.nextId++,
              ownerSlot: m.ownerSlot,
              kind: 'mascot_bullet',
              x: muzzleX,
              y: muzzleY,
              vx: m.facing * 400,
              vy: 0,
              width: 14,
              height: 10,
              damage: MASCOT_DAMAGE,
              facing: m.facing,
              rotation: 0,
              life: 1.8,
              active: true,
              hitAlready: false,
            });
          }
          if (m.phaseTimer <= 0) {
            m.phase = 'follow';
          }
        } else if (m.kind === 'vinicius') {
          if (!m.hasFiredProjectile && m.phaseTimer <= 0.3) {
            m.hasFiredProjectile = true;
            retroAudio.playMascotSnowballThrow();
            const throwX = m.x + m.facing * 18;
            const throwY = GROUND_Y - 24;
            this.spawnBurst(throwX, throwY, '#bae6fd', 6);
            this.projectiles.push({
              id: this.nextId++,
              ownerSlot: m.ownerSlot,
              kind: 'mascot_snowball',
              x: throwX,
              y: throwY,
              vx: m.facing * 270,
              vy: -62,
              width: 16,
              height: 16,
              damage: MASCOT_DAMAGE,
              facing: m.facing,
              rotation: 0,
              life: 2.0,
              active: true,
              hitAlready: false,
            });
          }
          if (m.phaseTimer <= 0) {
            m.phase = 'follow';
          }
        } else if (m.kind === 'samuel') {
          if (!m.hasFiredProjectile && m.phaseTimer <= 0.18) {
            m.hasFiredProjectile = true;
            retroAudio.playMascotSoccerKick();
            const ballX = m.x + m.facing * 20;
            const ballY = GROUND_Y - 16;
            this.spawnBurst(ballX, ballY, '#ffffff', 8);
            this.projectiles.push({
              id: this.nextId++,
              ownerSlot: m.ownerSlot,
              kind: 'mascot_soccer_ball',
              x: ballX,
              y: ballY,
              vx: m.facing * 335,
              vy: 0,
              width: 16,
              height: 16,
              damage: MASCOT_DAMAGE,
              facing: m.facing,
              rotation: 0,
              life: 2.0,
              active: true,
              hitAlready: false,
            });
          }
          if (m.phaseTimer <= 0) {
            // Iconic "SIUUU!" quick celebration pose before jogging back!
            m.phase = 'celebrate_pose';
            m.stateAnim = 'retreat';
            m.vy = -105;
            m.phaseTimer = 0.48;
            retroAudio.playMascotSiuuu();
            this.spawnPopup('SIUUU!', m.x, m.y - 46, '#fde047', '#991b1b', 0.92);
          }
        }
        continue;
      }

      if (m.phase === 'celebrate_pose') {
        m.phaseTimer -= dt;
        m.stateAnim = 'retreat';
        m.y += m.vy * dt;
        if (m.y < GROUND_Y) {
          m.vy += 600 * dt;
        } else {
          m.y = GROUND_Y;
          m.vy = 0;
        }
        if (m.phaseTimer <= 0) {
          m.phase = 'return';
          m.phaseTimer = 0.75;
        }
        continue;
      }

      if (m.phase === 'return') {
        m.phaseTimer -= dt;
        m.stateAnim = 'retreat';
        m.spinAngle = 0;
        const dx = followTargetX - m.x;
        const speed = 250;
        if (Math.abs(dx) <= speed * dt + 6) {
          m.x = followTargetX;
        } else {
          m.x += Math.sign(dx) * speed * dt;
        }
        m.y += m.vy * dt;
        if (m.y < GROUND_Y) {
          m.vy += 680 * dt;
        } else {
          m.y = GROUND_Y;
          m.vy = 0;
        }
        m.facing = owner.facing;
        if ((Math.abs(followTargetX - m.x) < 10 && m.y >= GROUND_Y - 2) || m.phaseTimer <= 0) {
          m.y = GROUND_Y;
          m.vy = 0;
          m.phase = 'follow';
        }
      }
    }
  }

  /**
   * Adds Special meter energy and triggers an immediate 8-bit "SPECIAL READY!" alert chime
   * + golden sparkle burst the exact moment Player 1's bar hits 100%!
   */
  private addSpecial(f: FighterRuntime, amount: number) {
    if (amount <= 0 || f.special >= 100) return;
    const prev = f.special;
    f.special = Math.min(100, f.special + amount);
    if (prev < 100 && f.special >= 100 && f.slot === 1) {
      retroAudio.playSpecialReady();
      this.spawnBurst(f.x, f.y - 54, '#facc15', 10);
    }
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

    // --- WORLD-SPACE CAMERA TRANSFORM (stage, fighters, assists, projectiles, effects) ---
    ctx.save();

    // Screen-space Camera Shake
    if (this.shakeTime > 0) {
      const sx = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      const sy = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      ctx.translate(sx, sy);
    }

    // Apply smooth dynamic horizontal scroll & proximity zoom anchored cleanly to the asphalt floor
    const zoom = this.cameraZoom;
    const viewH = STAGE_H / zoom;
    const camY = STAGE_H - viewH / 2;
    ctx.translate(STAGE_W / 2, STAGE_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.cameraX, -camY);

    // 1. Stage 1: Rua Lambari (1.5x scrolling world — Haunted Night when fighting Loira do Bonfim!)
    drawRuaLambariStage(ctx, this.isHauntedNight, this.elapsed);

    // 1.5 Background Detail: Carro do Ovo cruising slowly behind the fighters (no collision!)
    if (this.eggCar?.active) {
      drawEggCar(ctx, this.eggCar);
    }

    // 1.8 Companion Mascots following behind their fighter's heel (drawn behind fighters so they never cover combat!)
    for (const m of this.mascots) {
      if (m.phase === 'follow' || m.phase === 'victory') {
        drawMascot(ctx, m);
      }
    }

    // 2 & 3. SUPER FLASH 400ms Dramatic Spotlight OR Standard Fighter Render
    if (this.superFlashTimer > 0 && this.superFlashSlot !== null) {
      const hero = this.superFlashSlot === 1 ? this.p1 : this.p2;
      const other = this.superFlashSlot === 1 ? this.p2 : this.p1;
      const progress = 1 - this.superFlashTimer / 0.4;
      const isGhostSuper = hero.id === 'loira';

      // Draw opponent behind darkened backdrop
      drawFighterSprite(ctx, other);

      // Dramatic darkened arcade backdrop spanning entire scrolling world
      ctx.fillStyle = isGhostSuper ? 'rgba(2, 10, 26, 0.84)' : 'rgba(2, 6, 22, 0.72)';
      ctx.fillRect(-40, -60, WORLD_W + 80, STAGE_H + 120);

      // Classic Super Combo radiating starburst rays & expanding shockwave ring centered on the hero!
      const cx = Math.round(hero.x);
      const cy = Math.round(hero.y - 48);
      ctx.save();
      ctx.translate(cx, cy);
      const rayCount = 12;
      for (let i = 0; i < rayCount; i++) {
        const ang = (Math.PI * 2 * i) / rayCount + progress * 0.45;
        ctx.fillStyle = isGhostSuper
          ? i % 2 === 0
            ? 'rgba(34, 211, 238, 0.36)'
            : 'rgba(165, 243, 252, 0.24)'
          : i % 2 === 0
            ? 'rgba(250, 204, 21, 0.32)'
            : 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang - 0.08) * 620, Math.sin(ang - 0.08) * 620);
        ctx.lineTo(Math.cos(ang + 0.08) * 620, Math.sin(ang + 0.08) * 620);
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
        ctx.fillRect(-40, -60, WORLD_W + 80, STAGE_H + 120);
      }

      if (this.p1.state === 'punch' || this.p1.state === 'kick' || this.p1.state === 'special') {
        drawFighterSprite(ctx, this.p2);
        drawFighterSprite(ctx, this.p1);
      } else {
        drawFighterSprite(ctx, this.p1);
        drawFighterSprite(ctx, this.p2);
      }
    }

    // 4. Assists (Lula Assist & Vinicius ONDA PEIXE Wave) + Actively Attacking Mascots
    for (const a of this.assists) {
      if (a.kind === 'fish_wave') {
        drawFishWaveAssist(ctx, a);
      } else {
        drawLulaAssist(ctx, a);
      }
    }
    for (const m of this.mascots) {
      if (m.phase !== 'follow' && m.phase !== 'victory') {
        drawMascot(ctx, m);
      }
    }

    // 5. Projectiles (Lucas Meteoro de Peteca & Fire Explosions)
    for (const pr of this.projectiles) {
      drawProjectile(ctx, pr);
    }

    // 5.5 Bonus Items on Rua Lambari (Espetinho +HP & Energético +ESPECIAL)
    for (const item of this.bonusItems) {
      drawBonusItem(ctx, item);
    }

    // 5.7 Random Event: Cachorro Caramelo sprinting across the asphalt!
    if (this.carameloDog?.active) {
      drawCarameloDog(ctx, this.carameloDog);
    }

    // 6. Sparks & Comic Popups
    drawEffects(ctx, this.particles, this.popups);

    ctx.restore();

    // --- SCREEN-SPACE FULL-VIEWPORT OVERLAY (White K.O./Special Flash) ---
    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
  }

  public getHudSnapshot(): HudSnapshot {
    const p1Mascot = this.mascots.find((m) => m.ownerSlot === 1);
    const p2Mascot = this.mascots.find((m) => m.ownerSlot === 2);

    return {
      phase: this.phase,
      round: this.round,
      timer: Math.ceil(this.timer),
      announcement: this.announcement,
      specialBanner: this.specialBanner,
      specialBannerSlot: this.specialBannerSlot,
      superShout: this.superShout,
      superShoutSlot: this.superShoutSlot,
      bossIntroText: this.bossIntroText,
      isHauntedNight: this.isHauntedNight,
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
        mascot: p1Mascot
          ? {
              kind: p1Mascot.kind,
              name: p1Mascot.name,
              attacksRemaining: p1Mascot.attacksRemaining,
              maxAttacks: p1Mascot.maxAttacks,
              attacking: p1Mascot.phase !== 'follow' && p1Mascot.phase !== 'victory',
            }
          : undefined,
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
        isBoss: Boolean(this.p2.config.isBoss),
        wins: this.p2.wins,
        combo: this.p2.comboCount,
        mascot: p2Mascot
          ? {
              kind: p2Mascot.kind,
              name: p2Mascot.name,
              attacksRemaining: p2Mascot.attacksRemaining,
              maxAttacks: p2Mascot.maxAttacks,
              attacking: p2Mascot.phase !== 'follow' && p2Mascot.phase !== 'victory',
            }
          : undefined,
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
