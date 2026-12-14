export const ROUND_DURATION_SECONDS = 35; // Configurable between 30 and 40 seconds

export const MAX_AMMO = 8;
export const AMMO_REFILL_INTERVAL_MS = 520;
export const AMMO_RELOAD_DELAY_MS = 300;
export const MAX_LIFE = 100;
export const COMBO_WINDOW_MS = 1550;

export const BEST_SCORE_STORAGE_KEY = 'wd_last_light_best_score_v1';

export type ZombieType = 'walker' | 'crawler' | 'brute';

export interface ZombieArchetype {
  type: ZombieType;
  hp: number;
  damage: number;
  baseSpeed: number; // progress in z (1 -> 0) per second
  widthRatio: number;
  heightRatio: number;
}

export const ZOMBIE_ARCHETYPES: Record<ZombieType, ZombieArchetype> = {
  walker: {
    type: 'walker',
    hp: 1,
    damage: 15,
    baseSpeed: 0.215,
    widthRatio: 0.25,
    heightRatio: 0.44,
  },
  crawler: {
    type: 'crawler',
    hp: 1,
    damage: 24,
    baseSpeed: 0.34,
    widthRatio: 0.31,
    heightRatio: 0.24,
  },
  brute: {
    type: 'brute',
    hp: 3,
    damage: 38,
    baseSpeed: 0.145,
    widthRatio: 0.36,
    heightRatio: 0.56,
  },
};

export const COMBO_LINES = [
  'Brain-dead!',
  'Boom!',
  'Rest in pieces!',
  'Splat!',
  'Double tap!',
  'Lights out!',
];

export function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score: number): number {
  const prev = loadBestScore();
  const next = Math.max(prev, Math.max(0, Math.floor(score)));
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
