import { flatCarry, NO_MODS, type Launch, type SimMods } from './ball';
import { clamp, DEG } from './math';
import type { GolferDef, PlanetDef, SurfaceId } from './types';

export type ClubId = 'D' | '3W' | '5H' | '4I' | '5I' | '6I' | '7I' | '8I' | '9I' | 'PW' | 'SW' | 'LW' | 'PT';
export interface ClubDef { id: ClubId; name: string; frac: number; loft: number; rpm: number; length: number }

/** frac is carry as a share of the driver. Swing speed is solved per planet so the bag always has even gaps. */
export const CLUBS: ClubDef[] = [
  { id: 'D', name: 'Driver', frac: 1, loft: 12.5, rpm: 2700, length: 1 },
  { id: '3W', name: '3 wood', frac: 0.91, loft: 13.5, rpm: 3500, length: 0.95 },
  { id: '5H', name: '5 hybrid', frac: 0.83, loft: 15, rpm: 4200, length: 0.88 },
  { id: '4I', name: '4 iron', frac: 0.76, loft: 16.5, rpm: 4800, length: 0.8 },
  { id: '5I', name: '5 iron', frac: 0.7, loft: 18.5, rpm: 5400, length: 0.75 },
  { id: '6I', name: '6 iron', frac: 0.64, loft: 20.5, rpm: 6000, length: 0.7 },
  { id: '7I', name: '7 iron', frac: 0.58, loft: 23, rpm: 6800, length: 0.65 },
  { id: '8I', name: '8 iron', frac: 0.52, loft: 26, rpm: 7600, length: 0.6 },
  { id: '9I', name: '9 iron', frac: 0.46, loft: 29.5, rpm: 8300, length: 0.55 },
  { id: 'PW', name: 'Pitching wedge', frac: 0.4, loft: 33.5, rpm: 8900, length: 0.5 },
  { id: 'SW', name: 'Sand wedge', frac: 0.32, loft: 39, rpm: 9600, length: 0.48 },
  { id: 'LW', name: 'Lob wedge', frac: 0.24, loft: 45, rpm: 10000, length: 0.46 },
  { id: 'PT', name: 'Putter', frac: 0, loft: 0, rpm: 0, length: 0.35 },
];
export const club = (id: ClubId) => CLUBS.find((c) => c.id === id)!;

export type ShotTypeId = 'full' | 'punch' | 'pitch' | 'chip' | 'flop' | 'spinner' | 'splash' | 'putt';
export interface ShotTypeDef {
  id: ShotTypeId; name: string; note: string;
  /** Share of the club's full distance at 100% power, before the loft change. */
  reach: number; loft: number; spin: number; err: number; short: boolean;
  clubs: ClubId[] | null; best: ClubId | null;
  /** Offered when distance to the pin is under this multiple of a pitching wedge. */
  within: number;
}
const WEDGES: ClubId[] = ['9I', 'PW', 'SW', 'LW'];
export const SHOT_TYPES: ShotTypeDef[] = [
  { id: 'full', name: 'Full', note: 'Stock swing', reach: 1, loft: 0, spin: 1, err: 1, short: false, clubs: null, best: null, within: Infinity },
  { id: 'punch', name: 'Punch', note: 'Low flight, stays under the wind', reach: 0.86, loft: -0.5, spin: 0.55, err: 0.85, short: false, clubs: null, best: null, within: Infinity },
  { id: 'pitch', name: 'Pitch', note: 'Soft three-quarter shot', reach: 0.6, loft: 4, spin: 0.95, err: 0.8, short: true, clubs: WEDGES, best: 'SW', within: 1 },
  { id: 'spinner', name: 'Spinner', note: 'Flat, hard spin, checks or zips back', reach: 0.72, loft: -7, spin: 1.8, err: 1.25, short: true, clubs: WEDGES, best: 'SW', within: 1.05 },
  { id: 'chip', name: 'Chip', note: 'Lands short and runs out', reach: 0.16, loft: -14, spin: 0.3, err: 0.6, short: true, clubs: ['7I', '8I', '9I', 'PW', 'SW'], best: 'PW', within: 0.42 },
  { id: 'flop', name: 'Flop', note: 'Nearly vertical, stops dead, easy to miss', reach: 0.62, loft: 21, spin: 0.85, err: 1.6, short: true, clubs: ['SW', 'LW'], best: 'LW', within: 0.5 },
  { id: 'splash', name: 'Splash', note: 'Rides out of loose ground', reach: 0.5, loft: 12, spin: 0.9, err: 1, short: true, clubs: ['PW', 'SW', 'LW'], best: 'SW', within: 0.6 },
  { id: 'putt', name: 'Putt', note: 'Rolls from the first inch', reach: 1, loft: 0, spin: 0, err: 1, short: true, clubs: ['PT'], best: 'PT', within: 1 },
];
export const shotType = (id: ShotTypeId) => SHOT_TYPES.find((t) => t.id === id)!;

export type ShapeMode = 'dial' | 'execution';

/** One stroke, as plain data. This is all that has to cross the wire for a remote player to see the same shot. */
export interface ShotInput {
  club: ClubId;
  type: ShotTypeId;
  /** Heading in radians, clockwise from -z. */
  aim: number;
  /** -1 full topspin to +1 full backspin. */
  spin: number;
  /** -1 hook to +1 slice. */
  shape: number;
  /** 0 to 1.08. Above 1 is an overswing. */
  power: number;
  /** Strike error, -1 (early, pulled left) to +1 (late, pushed right). */
  face: number;
  /** Tempo error, -1 (slow) to +1 (rushed). */
  tempo: number;
  shapeMode: ShapeMode;
  /** Distance the putter covers at 100% power on a flat green. */
  puttRange: number;
  clock: number;
}

const bags = new Map<string, Map<ClubId, number>>();

/** Club speeds for a planet, solved so each club carries its share of the planet's driver distance. */
export function bagFor(planet: PlanetDef): Map<ClubId, number> {
  let bag = bags.get(planet.id);
  if (!bag) {
    bag = new Map();
    for (const c of CLUBS) {
      if (c.id === 'PT') continue;
      const want = planet.driverCarry * c.frac;
      let lo = 5, hi = 140;
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        if (flatCarry(planet, { speed: mid, loft: c.loft * DEG, dir: 0, back: rad(c.rpm), side: 0 }).carry < want) lo = mid; else hi = mid;
      }
      bag.set(c.id, hi);
    }
    bags.set(planet.id, bag);
  }
  return bag;
}
const rad = (rpm: number) => (rpm * Math.PI * 2) / 60;
const dead = (v: number, d: number) => Math.sign(v) * Math.max(0, Math.abs(v) - d) / (1 - d);

export const PUTT_RANGES = [1.5, 3, 6, 12, 22, 40, 70, 120];
export const puttRangeFor = (dist: number) => PUTT_RANGES.find((r) => r >= dist * 1.3) ?? 120;

/** How much an error on this shot is magnified. Also sizes the preview's landing zone. */
export function errorScale(i: Pick<ShotInput, 'type' | 'shape' | 'spin' | 'shapeMode'>, g: GolferDef, planet: PlanetDef, lie: SurfaceId): number {
  const t = shotType(i.type);
  const skill = t.short ? g.stats.touch : g.stats.control;
  let e = t.err * (1.3 - skill * 0.06);
  if (i.type !== 'splash' && i.type !== 'putt') e *= planet.surfaces[lie].err;
  if (i.shapeMode === 'execution') e *= 1 + 0.6 * Math.abs(i.shape) + 0.25 * Math.abs(i.spin);
  if (g.id === 'tamsin' && (i.type === 'chip' || i.type === 'pitch')) e *= 0.75;
  return e;
}

/** Perks that bend the planet quirks, by golfer. */
export function modsFor(golferId: string): SimMods {
  switch (golferId) {
    case 'cinder': return { ...NO_MODS, crustTol: 1.5 };
    case 'tamsin': return { ...NO_MODS, capBoost: 1.12 };
    case 'kestrel': return { ...NO_MODS, fluxMul: 1.3 };
    case 'sumi': return { ...NO_MODS, windMul: 0.7 };
    case 'pell': return { ...NO_MODS, jetAssist: true };
    default: return NO_MODS;
  }
}

export function buildLaunch(i: ShotInput, g: GolferDef, planet: PlanetDef, lie: SurfaceId): Launch {
  const err = errorScale(i, g, planet, lie);
  const face = dead(i.face, 0.08), tempo = dead(i.tempo, 0.12) * (g.id === 'wren' ? 0.5 : 1);
  if (i.type === 'putt') {
    const roll = planet.surfaces.green.roll;
    const v = Math.sqrt(2 * roll * planet.gravity * i.puttRange * clamp(i.power, 0.01, 1.08));
    return { speed: v * (1 - Math.abs(tempo) * 0.07), loft: 0, dir: i.aim + face * 2.6 * DEG * err, back: 0, side: 0 };
  }
  const c = club(i.club), t = shotType(i.type);
  const surf = planet.surfaces[lie];
  const bull = g.id === 'rook' && (lie === 'rough' || lie === 'wild');
  const splash = i.type === 'splash';
  const lieSpeed = splash || bull ? 1 : surf.speed, lieSpin = splash ? (g.id === 'cinder' ? 1 : 0.8) : surf.spin;
  const over = Math.max(0, i.power - 1);

  let loft = t.id === 'punch' ? c.loft * 0.55 : c.loft + t.loft;
  // Hitting down adds spin and lowers flight slightly; hitting up with topspin does too, by rolling the ball forward.
  loft -= i.spin > 0 ? i.spin * 2 : -i.spin * 3.5;
  loft = clamp(loft, 5, 72);

  const range = (g.id === 'sable' ? 1.35 : 1) * (0.8 + g.stats.spin * 0.04);
  const base = rad(c.rpm) * t.spin * lieSpin;
  const back = i.spin >= 0 ? base * (1 + 0.7 * i.spin * range) : base * (1 + 1.6 * i.spin * range);
  const tight = i.shapeMode === 'execution' ? face * 0.55 * err : 0;
  const side = (i.shape * range + tight) * (rad(c.rpm) * 0.35 + 120) * Math.min(1, 0.4 + t.spin * 0.6);

  const speed = bagFor(planet).get(i.club)! * Math.sqrt(t.reach) * (1 + (g.stats.power - 5) * 0.013) * lieSpeed
    * Math.pow(clamp(i.power, 0.03, 1), 0.54) * (1 + over * 0.45)
    * (1 - Math.max(0, -tempo) * 0.13 - Math.max(0, tempo) * 0.04)
    * (g.id === 'kestrel' && (i.club === 'D' || i.club === '3W') ? 1.03 : 1);
  const wild = 1 + over * 9 + Math.max(0, tempo) * 0.5;
  return { speed, loft: loft * DEG, dir: i.aim + face * 5.2 * DEG * err * wild, back, side };
}

/** Carry at full power on flat ground in still air. For putts, the chosen range. */
export function stockCarry(i: ShotInput, g: GolferDef, planet: PlanetDef, lie: SurfaceId): number {
  if (i.type === 'putt') return i.puttRange;
  return flatCarry(planet, buildLaunch({ ...i, power: 1, face: 0, tempo: 0 }, g, planet, lie)).carry;
}

/** Power that covers a distance, or null if out of range. */
export function powerFor(dist: number, i: ShotInput, g: GolferDef, planet: PlanetDef, lie: SurfaceId): number | null {
  if (i.type === 'putt') return dist <= i.puttRange ? dist / i.puttRange : null;
  if (stockCarry(i, g, planet, lie) < dist) return null;
  let lo = 0.03, hi = 1;
  for (let k = 0; k < 14; k++) {
    const mid = (lo + hi) / 2;
    if (flatCarry(planet, buildLaunch({ ...i, power: mid, face: 0, tempo: 0 }, g, planet, lie)).carry < dist) lo = mid; else hi = mid;
  }
  return hi;
}

export function availableTypes(dist: number, lie: SurfaceId, nearGreen: boolean, planet: PlanetDef): ShotTypeId[] {
  const r = dist / (planet.driverCarry * 0.4);
  if (lie === 'green') return ['putt', 'chip'];
  const out: ShotTypeId[] = [];
  if (nearGreen && lie !== 'sand') out.push('putt');
  for (const t of SHOT_TYPES) {
    if (t.id === 'putt' || (t.id === 'splash') !== (lie === 'sand' && t.id === 'splash')) continue;
    if (lie === 'tee' && t.short) continue;
    if (lie === 'sand' && (t.id === 'chip' || t.id === 'flop')) continue;
    if (r <= t.within) out.push(t.id);
  }
  return out;
}

/** A sensible starting choice. The player can change all of it. */
export function caddie(dist: number, lie: SurfaceId, nearGreen: boolean, planet: PlanetDef): { club: ClubId; type: ShotTypeId } {
  const types = availableTypes(dist, lie, nearGreen, planet);
  const r = dist / (planet.driverCarry * 0.4);
  if (lie === 'green') return { club: 'PT', type: 'putt' };
  if (types.includes('splash')) return { club: 'SW', type: 'splash' };
  if (types.includes('chip') && r < 0.16) return { club: 'PW', type: 'chip' };
  if (types.includes('pitch') && r < 0.42) return { club: r < 0.3 ? 'LW' : 'SW', type: 'pitch' };
  const surf = planet.surfaces[lie];
  const eff = dist / (surf.speed * surf.speed);
  const fit = [...CLUBS].reverse().find((c) => c.id !== 'PT' && planet.driverCarry * c.frac >= eff * 0.99);
  const pick = fit?.id ?? 'D';
  return { club: pick === 'D' && lie !== 'tee' ? '3W' : pick, type: 'full' };
}
