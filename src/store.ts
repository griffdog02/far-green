import type { Quality } from './render/world';
import type { ShapeMode } from './sim/shots';
import type { SwingMode } from './swing';

export type Assist = 'full' | 'partial' | 'minimal';
export interface Settings {
  swing: SwingMode; shape: ShapeMode; assist: Assist; quality: Quality; units: 'm' | 'yd';
  music: number; sfx: number; sensitivity: number; reduceFx: boolean;
  mulligans: 'off' | 'hole' | 'on'; gimmes: boolean; transit: 'race' | 'skip';
}
interface Save {
  settings: Settings; golfer: string;
  /** Best total by course, and whether the host has been beaten. */
  best: Record<string, { score: number; beat: boolean }>;
  /** By planet: whether its boss has been reached, the course it was reached from, and the best boss score. */
  boss: Record<string, { open: boolean; via: string; score?: number }>;
  seenHelp: boolean;
}

const KEY = 'far-green-v1';
const fresh = (): Save => ({
  settings: {
    swing: 'mouse', shape: 'execution', assist: 'partial', quality: 'medium', units: 'm', music: 0.6, sfx: 0.8, sensitivity: 1,
    reduceFx: matchMedia('(prefers-reduced-motion: reduce)').matches,
    mulligans: 'hole', gimmes: true, transit: 'race',
  },
  golfer: 'wren', best: {}, boss: {}, seenHelp: false,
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
