export type FighterId = 'lucas' | 'vinicius' | 'samuel' | 'paulo' | 'michael' | 'loira';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'crouch'
  | 'punch'
  | 'kick'
  | 'block'
  | 'hurt'
  | 'ko'
  | 'victory'
  | 'special';

export interface FighterConfig {
  id: FighterId;
  name: string;
  nickname: string;
  pow: number; // 1-5
  spd: number; // 1-5
  def: number; // 1-5
  specialName: string;
  specialShort: string;
  specialBanner: string;
  specialDesc: string;
  accentColor: string;
  portraitBg: string;
  moveSpeed: number;
  jumpForce: number;
  punchDamage: number;
  kickDamage: number;
  defenseFactor: number; // damage multiplier (lower = tougher)
  width: number;
  height: number;
  muscular?: boolean;
  isBoss?: boolean;
  maxHp?: number;
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  jump: boolean;
  special: boolean;
}

export interface FighterRuntime {
  slot: 1 | 2;
  id: FighterId;
  config: FighterConfig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1; // 1 = right, -1 = left
  hp: number;
  maxHp: number;
  displayHp: number; // trailing damage bar
  special: number; // 0..100
  state: FighterState;
  stateTimer: number;
  stateDuration: number;
  animTime: number;
  hasHitCurrentAttack: boolean;
  invulnerableTimer: number;
  superModeTimer: number; // Michael's golden unstoppable Super Mode
  superPunchCooldown: number;
  redStarShirtActive: boolean; // Paulo switches to red shirt with yellow star on Special
  headScale: number; // Samuel's giant headbutt scale (1.0 -> 2.7)
  specialPhase: number; // multi-stage special animations
  specialFiredCount: number;
  comboCount: number;
  comboTimer: number;
  hitFlash: number;
  isGrounded: boolean;
  isBlocking: boolean;
  jumpCount: number;
  punchCooldown: number;
  kickCooldown: number;
  consecutiveHitsTaken: number;
  wasLaunched: boolean;
  specialDamageDealt: number;
  teleportPhase?: 'none' | 'vanish' | 'reappear';
  teleportTimer?: number;
  wins: number;
  stats: {
    hitsLanded: number;
    specialsUsed: number;
    blocks: number;
  };
}

export type MascotKind = Exclude<FighterId, 'loira'>;

export type MascotPhase =
  | 'follow'
  | 'dash_out'
  | 'attack_pose'
  | 'celebrate_pose'
  | 'return'
  | 'victory';

export interface MascotRuntime {
  ownerSlot: 1 | 2;
  kind: MascotKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  phase: MascotPhase;
  stateAnim: 'idle' | 'walk' | 'attack' | 'retreat';
  phaseTimer: number;
  animTime: number;
  attacksRemaining: number;
  maxAttacks: number;
  cooldownTimer: number;
  hasDealtDamage: boolean;
  hasFiredProjectile: boolean;
  spinAngle: number;
}

export type ProjectileKind =
  | 'peteca_meteor'
  | 'peteca_explosion'
  | 'spectral_skull'
  | 'soul_wave'
  | 'mascot_bullet'
  | 'mascot_snowball'
  | 'mascot_soccer_ball';

export interface Projectile {
  id: number;
  ownerSlot: 1 | 2;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  damage: number;
  facing: 1 | -1;
  rotation: number;
  life: number;
  active: boolean;
  hitAlready: boolean;
}

export interface AssistEntity {
  id: number;
  ownerSlot: 1 | 2;
  kind: 'lula' | 'fish_wave';
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  phase: 'enter' | 'flurry' | 'exit';
  timer: number;
  punchTimer: number;
  hitsRemaining: number;
  animTime: number;
  active: boolean;
}

export type BonusItemKind = 'espetinho' | 'energetico';

export interface BonusItem {
  id: number;
  kind: BonusItemKind;
  x: number;
  y: number;
  vy: number;
  isGrounded: boolean;
  life: number;
  animTime: number;
  active: boolean;
}

export interface CarameloDog {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  animTime: number;
  barkTimer: number;
  hitP1: boolean;
  hitP2: boolean;
}

export interface EggCar {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  animTime: number;
  noteTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  shape?: 'pixel' | 'air_ring';
}

export interface ComicPopup {
  id: number;
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  outlineColor: string;
  scale: number;
  life: number;
  maxLife: number;
}

export type MatchPhase = 'intro' | 'fighting' | 'round_over' | 'match_over';

export interface HudSnapshot {
  phase: MatchPhase;
  round: number;
  timer: number;
  announcement: string;
  specialBanner: string;
  specialBannerSlot: 1 | 2 | null;
  superShout: string;
  superShoutSlot: 1 | 2 | null;
  bossIntroText: string;
  isHauntedNight: boolean;
  p1: {
    id: FighterId;
    name: string;
    hp: number;
    maxHp: number;
    displayHp: number;
    special: number;
    specialReady: boolean;
    specialShort: string;
    superMode: boolean;
    redStarShirt: boolean;
    wins: number;
    combo: number;
    mascot?: {
      kind: MascotKind;
      name: string;
      attacksRemaining: number;
      maxAttacks: number;
      attacking: boolean;
    };
  };
  p2: {
    id: FighterId;
    name: string;
    hp: number;
    maxHp: number;
    displayHp: number;
    special: number;
    specialReady: boolean;
    specialShort: string;
    superMode: boolean;
    redStarShirt: boolean;
    isBoss: boolean;
    wins: number;
    combo: number;
    mascot?: {
      kind: MascotKind;
      name: string;
      attacksRemaining: number;
      maxAttacks: number;
      attacking: boolean;
    };
  };
  winnerSlot: 1 | 2 | null;
  matchStats?: {
    p1Hits: number;
    p1Specials: number;
    p2Hits: number;
    p2Specials: number;
    roundsPlayed: number;
  };
}
