import type { Quality } from './render/world';
import type { ShapeMode } from './sim/shots';
import type { SwingMode } from './swing';
import type { ShotInput } from './sim/shots';
import type { StrokeMark } from './sim/daily';
import { phone } from './device';

export type Assist = 'full' | 'partial' | 'minimal';
export interface Settings {
  swing: SwingMode; shape: ShapeMode; assist: Assist; quality: Quality; units: 'm' | 'yd';
  music: number; sfx: number; sensitivity: number; reduceFx: boolean;
  mulligans: 'off' | 'hole' | 'on'; gimmes: boolean; transit: 'race' | 'skip';
  /** Auto jumps to the ball after each shot. Manual flies the ship there with the keyboard. */
  flight: 'auto' | 'manual';
}
interface Save {
  settings: Settings; golfer: string;
  /** Best total by course, and whether the host has been beaten. */
  best: Record<string, { score: number; beat: boolean }>;
  /** By planet: whether its boss has been reached, the course it was reached from, and the best boss score. */
  boss: Record<string, { open: boolean; via: string; score?: number }>;
  seenHelp: boolean;
  /** Daily runs by UTC date. The first attempt is the official one; its log is kept so it can be replayed and verified. */
  daily: Record<string, DailyRecord>;
  /** Guest profile. Phase 2 links it to an account so progress follows the player across devices. */
  profile: { id: string; name: string; createdAt: number };
  owned: { planets: string[]; full: boolean };
}
export interface DailyRecord {
  status: 'playing' | 'done';
  golfer: string;
  log: ShotInput[];
  strokes?: number;
  par?: number;
  marks?: StrokeMark[];
  pickedUp?: boolean;
  /** Glimpses used on the official run. */
  glimpses?: number;
  at?: number;
}

const guestId = () => {
  try { return crypto.randomUUID(); } catch { return Array.from({ length: 4 }, () => Math.random().toString(16).slice(2, 10)).join('-'); }
};

const KEY = 'far-green-v1';
const fresh = (): Save => ({
  settings: {
    swing: 'mouse', shape: 'execution', assist: 'partial', quality: phone ? 'low' : 'medium', units: 'm', music: 0.6, sfx: 0.8, sensitivity: 1,
    reduceFx: matchMedia('(prefers-reduced-motion: reduce)').matches,
    mulligans: 'hole', gimmes: true, transit: 'race', flight: 'auto',
  },
  golfer: 'wren', best: {}, boss: {}, seenHelp: false,
  daily: {}, profile: { id: guestId(), name: 'Guest ' + Math.floor(1000 + Math.random() * 9000), createdAt: Date.now() }, owned: { planets: [], full: false },
});

function load(): Save {
  const d = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    return { ...d, ...s, settings: { ...d.settings, ...s.settings } };
  } catch { return d; }
}

export const save = load();
export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* Private browsing: play on without saving. */ }
}
export const dist = (m: number, digits = 0) => {
  const v = save.settings.units === 'yd' ? m * 1.09361 : m;
  return `${v.toFixed(digits)} ${save.settings.units}`;
};
/** Short distances need a decimal; long ones do not. */
export const distAuto = (m: number) => dist(m, m < 15 ? 1 : 0);
