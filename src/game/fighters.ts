import { FighterConfig, FighterId } from './types';

export const FIGHTERS: FighterConfig[] = [
  {
    id: 'lucas',
    name: 'LUCAS',
    nickname: 'Rei da Peteca',
    pow: 4,
    spd: 3,
    def: 4,
    specialName: 'METEORO DE PETECA',
    specialShort: 'METEORO DE PETECA',
    specialBanner: 'ESPECIAL: METEORO DE PETECA!',
    specialDesc: 'Dá um saque potente pro alto e dispara uma chuva diagonal de petecas pegando fogo!',
    accentColor: '#f97316',
    portraitBg: '#7f1d1d',
    moveSpeed: 132,
    jumpForce: 325,
    punchDamage: 10,
    kickDamage: 18,
    defenseFactor: 0.94,
    width: 34,
    height: 68,
  },
  {
    id: 'vinicius',
    name: 'VINICIUS',
    nickname: 'Mestre da Onda',
    pow: 4,
    spd: 4,
    def: 3,
    specialName: 'ONDA PEIXE',
    specialShort: 'ONDA PEIXE',
    specialBanner: 'ESPECIAL: ONDA PEIXE!',
    specialDesc: 'Invoca uma onda de água azul com um peixe gigante que avança dando vários tapas de barbatana.',
    accentColor: '#38bdf8',
    portraitBg: '#1e3a5f',
    moveSpeed: 146,
    jumpForce: 335,
    punchDamage: 10,
    kickDamage: 18,
    defenseFactor: 1.0,
    width: 34,
    height: 68,
  },
  {
    id: 'samuel',
    name: 'SAMUEL',
    nickname: 'Cabeça de Aço',
    pow: 5,
    spd: 3,
    def: 4,
    specialName: 'CABEÇADA GIGANTE',
    specialShort: 'CABEÇADA',
    specialBanner: 'ESPECIAL: CABEÇADA GIGANTE!',
    specialDesc: 'A cabeça cresce drasticamente e avança em uma cabeçada devastadora.',
    accentColor: '#e2e8f0',
    portraitBg: '#334155',
    moveSpeed: 128,
    jumpForce: 320,
    punchDamage: 11,
    kickDamage: 19,
    defenseFactor: 0.92,
    width: 35,
    height: 68,
  },
  {
    id: 'paulo',
    name: 'PAULO',
    nickname: 'Paulinho',
    pow: 3,
    spd: 5,
    def: 3,
    specialName: 'ASSIST: LULA!',
    specialShort: 'ASSIST LULA',
    specialBanner: 'ESPECIAL: ASSISTÊNCIA LULA!',
    specialDesc: 'Veste camisa vermelha da estrela e chama o Lula de camisa PT para socar o rival.',
    accentColor: '#ef4444',
    portraitBg: '#991b1b',
    moveSpeed: 162,
    jumpForce: 350,
    punchDamage: 9,
    kickDamage: 16,
    defenseFactor: 1.04,
    width: 32,
    height: 66,
  },
  {
    id: 'michael',
    name: 'MICHAEL',
    nickname: 'Monstro da Academia',
    pow: 5,
    spd: 4,
    def: 4,
    specialName: 'FÚRIA FISICULTURISTA',
    specialShort: 'SUPER MODE',
    specialBanner: 'ESPECIAL: FÚRIA FISICULTURISTA!',
    specialDesc: 'Avança em uma sequência rápida de socos pesados contra o adversário.',
    accentColor: '#facc15',
    portraitBg: '#1e3a8a',
    moveSpeed: 142,
    jumpForce: 330,
    punchDamage: 11,
    kickDamage: 20,
    defenseFactor: 0.9,
    width: 38,
    height: 70,
    muscular: true,
  },
];

export const LOIRA_BOSS: FighterConfig = {
  id: 'loira',
  name: 'LOIRA DO BONFIM',
  nickname: 'O Terror do Cemitério',
  pow: 5,
  spd: 5,
  def: 5,
  specialName: 'ONDA DE ALMAS',
  specialShort: 'ONDA DE ALMAS',
  specialBanner: 'ESPECIAL: ONDA DE ALMAS!',
  specialDesc: 'Teleporte fantasma, projéteis espectrais e uma rajada sobrenatural de almas e caveiras.',
  accentColor: '#22d3ee',
  portraitBg: '#082f49',
  moveSpeed: 152,
  jumpForce: 340,
  punchDamage: 12,
  kickDamage: 20,
  defenseFactor: 0.92,
  width: 34,
  height: 70,
  isBoss: true,
  maxHp: 300,
};

export const FIGHTER_MAP: Record<FighterId, FighterConfig> = {
  ...FIGHTERS.reduce(
    (acc, f) => {
      acc[f.id] = f;
      return acc;
    },
    {} as Record<FighterId, FighterConfig>
  ),
  loira: LOIRA_BOSS,
};

const WINS_STORAGE_KEY = 'amigos_de_luta_career_wins_v1';

export function loadCareerWins(): Record<FighterId, number> {
  const defaults: Record<FighterId, number> = {
    lucas: 0,
    vinicius: 0,
    samuel: 0,
    paulo: 0,
    michael: 0,
    loira: 0,
  };
  try {
    const raw = window.localStorage.getItem(WINS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<FighterId, number>>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function recordCareerWin(id: FighterId): Record<FighterId, number> {
  const current = loadCareerWins();
  current[id] = (current[id] || 0) + 1;
  try {
    window.localStorage.setItem(WINS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
  return current;
}
