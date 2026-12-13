import { COURSES } from '../data/courses';
import { GOLFERS } from '../data/golfers';
import { PLANETS } from '../data/planets';
import { GIMME, Round, scoreName, STROKE_LIMIT, toPar, type StrokeOutcome } from './round';
import { CLUBS, SHOT_TYPES, type ShotInput } from './shots';
import type { CourseDef, HoleDef, PlanetDef, SurfaceId } from './types';

/**
 * The daily hole. Pure and deterministic: no DOM, no clock reads unless a date is left out, no randomness. The same
 * module runs in the browser and, in Phase 2, in a Cloudflare Worker that replays stroke logs to verify scores.
 */

/** Day #1. */
export const DAILY_EPOCH = '2026-12-12';
/** Changing the salt reshuffles every future day. Never change it after launch. */
const DAILY_SALT = 'far-green:daily:v1';
const DAY = 86_400_000;

export interface DailyHoleRef { planet: string; course: string; hole: number }

/** Every regular hole on every course. Boss holes stay out of the daily rotation. */
export const DAILY_POOL: readonly DailyHoleRef[] = COURSES.flatMap((c) => c.holes.map((_, i) => ({ planet: c.planet, course: c.id, hole: i })));
/** The launch pool: the first four courses. Days already dealt from it keep their holes, so their cards still replay. */
const LEGACY_COURSES = 4;
export const LEGACY_POOL: readonly DailyHoleRef[] = DAILY_POOL.filter((r) => COURSES.findIndex((c) => c.id === r.course) < LEGACY_COURSES);
/** First day dealt from the expanded pool: every regular hole on all seven planets. */
export const EXPANSION_DAY = '2026-12-14';
export const poolFor = (key: string): readonly DailyHoleRef[] => (dayNumber(key) < dayNumber(EXPANSION_DAY) ? LEGACY_POOL : DAILY_POOL);

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseKey(key: string): number {
  if (!KEY_RE.test(key)) throw new Error('Bad date key: ' + key);
  const t = Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
  if (new Date(t).toISOString().slice(0, 10) !== key) throw new Error('Bad date key: ' + key);
  return t;
}
export const isDateKey = (key: string) => { try { parseKey(key); return true; } catch { return false; } };
/** The UTC calendar date, YYYY-MM-DD. */
export const dateKey = (d: Date | number = Date.now()) => new Date(d).toISOString().slice(0, 10);
export const dayNumber = (key: string) => Math.round((parseKey(key) - parseKey(DAILY_EPOCH)) / DAY) + 1;
export const keyForDay = (n: number) => dateKey(parseKey(DAILY_EPOCH) + (n - 1) * DAY);
export const addDays = (key: string, n: number) => dateKey(parseKey(key) + n * DAY);
/** Milliseconds until the next daily hole, at UTC midnight. */
export const msUntilNextDaily = (now = Date.now()) => DAY - (((now % DAY) + DAY) % DAY);

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const orders = new Map<string, number[]>();
/** A shuffle of the whole pool for one cycle. */
function cycleOrder(cycle: number, n: number): number[] {
  const k = cycle + ':' + n;
  let a = orders.get(k);
  if (a) return a;
  const rnd = mulberry32(fnv1a(DAILY_SALT + ':' + cycle + ':' + n));
  a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  orders.set(k, a);
  return a;
}

/**
 * Index into the pool for a day. The pool is dealt in shuffled cycles, so every hole comes up once per cycle, and the
 * first hole of a cycle is never the last hole of the one before: no hole repeats on consecutive days.
 */
export function poolIndexForDay(day: number, n = DAILY_POOL.length): number {
  if (n < 1) throw new Error('Empty daily pool');
  if (n === 1) return 0;
  const i = day - 1, cycle = Math.floor(i / n), pos = i - cycle * n;
  const a = cycleOrder(cycle, n);
  if (n > 2 && pos < 2 && a[0] === cycleOrder(cycle - 1, n)[n - 1]) return a[1 - pos];
  return a[pos];
}

export interface DailyChallenge {
  dateKey: string;
  dayNumber: number;
  planet: PlanetDef;
  course: CourseDef;
  holeIndex: number;
  hole: HoleDef;
  par: number;
}

export function dailyChallenge(key = dateKey(), pool?: readonly DailyHoleRef[]): DailyChallenge {
  pool ??= poolFor(key);
  const day = dayNumber(key), ref = pool[poolIndexForDay(day, pool.length)];
  const course = COURSES.find((c) => c.id === ref.course)!, planet = PLANETS.find((p) => p.id === ref.planet)!, hole = course.holes[ref.hole];
  return { dateKey: key, dayNumber: day, planet, course, holeIndex: ref.hole, hole, par: hole.par };
}

// Strokes, as they appear on the group-chat card.

export type StrokeMark = 'safe' | 'green' | 'trouble' | 'hazard' | 'penalty' | 'holed' | 'gimme' | 'pickup';
export const MARK_GLYPH: Record<StrokeMark, string> = {
  safe: '⬜', green: '🟩', trouble: '🟧', hazard: '🟥', penalty: '⬛', holed: '⛳', gimme: '⛳', pickup: '✖️',
};
export const MARK_LABEL: Record<StrokeMark, string> = {
  safe: 'Fairway', green: 'On the green', trouble: 'Trouble', hazard: 'Hazard', penalty: 'Penalty stroke', holed: 'Holed', gimme: 'Gimme', pickup: 'Picked up',
};

const restMark = (s: SurfaceId): StrokeMark => (s === 'green' ? 'green' : s === 'fairway' || s === 'tee' ? 'safe' : 'trouble');

/** One stroke's marks. A penalty adds a second mark, so the bar has one square per stroke counted. */
export function marksFor(o: StrokeOutcome, surfaceAt: (x: number, z: number) => SurfaceId): StrokeMark[] {
  const res = o.result;
  if (res.outcome === 'holed') return ['holed'];
  const out: StrokeMark[] = [];
  if (o.penalty) out.push('hazard', 'penalty');
  else if (o.washed) out.push('trouble');
  else out.push(restMark(surfaceAt(res.end.x, res.end.z)));
  if (o.gimme) out.push('gimme');
  if (o.pickedUp) out.push('pickup');
  return out;
}

// Verifying a stroke log. This is the exact call a Worker makes before it accepts a leaderboard entry.

export interface DailyRun { dateKey: string; golfer: string; log: ShotInput[] }
export interface DailyResult {
  ok: boolean;
  /** Why the run was rejected, when it was. */
  reason?: string;
  dateKey: string;
  dayNumber: number;
  par: number;
  strokes: number;
  /** Strokes against par. */
  diff: number;
  finished: boolean;
  pickedUp: boolean;
  marks: StrokeMark[];
}

const CLUB_IDS = new Set<string>(CLUBS.map((c) => c.id));
const TYPE_IDS = new Set<string>(SHOT_TYPES.map((t) => t.id));
const inRange = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Rejects inputs no real swing can produce. Returns the problem, or null. */
export function checkShot(i: ShotInput): string | null {
  if (!i || typeof i !== 'object') return 'not a shot';
  if (!CLUB_IDS.has(i.club)) return 'unknown club';
  if (!TYPE_IDS.has(i.type)) return 'unknown shot type';
  if (!inRange(i.aim, -Math.PI * 4, Math.PI * 4)) return 'aim out of range';
  if (!inRange(i.spin, -1, 1) || !inRange(i.shape, -1, 1)) return 'strike out of range';
  if (!inRange(i.power, 0, 1.08)) return 'power out of range';
  if (!inRange(i.face, -1, 1) || !inRange(i.tempo, -1, 1)) return 'swing error out of range';
  if (i.shapeMode !== 'dial' && i.shapeMode !== 'execution') return 'unknown shape mode';
  if (!inRange(i.puttRange, 0.5, 200)) return 'putt range out of range';
  if (!inRange(i.clock, 0, 86_400)) return 'clock out of range';
  return null;
}

/** Replays a daily stroke log from the tee. Same log, same result, on any machine. */
export function replayDaily(run: DailyRun): DailyResult {
  const fail = (reason: string, part: Partial<DailyResult> = {}): DailyResult => ({
    ok: false, reason, dateKey: run.dateKey, dayNumber: 0, par: 0, strokes: 0, diff: 0, finished: false, pickedUp: false, marks: [], ...part,
  });
  if (!isDateKey(run.dateKey)) return fail('bad date');
  const ch = dailyChallenge(run.dateKey), golfer = GOLFERS.find((g) => g.id === run.golfer);
  const base = { dayNumber: ch.dayNumber, par: ch.par };
  if (!golfer) return fail('unknown golfer', base);
  if (!Array.isArray(run.log)) return fail('no stroke log', base);
  if (run.log.length > ch.par + STROKE_LIMIT) return fail('too many strokes', base);
  const round = new Round(ch.course, ch.planet, [golfer], [ch.hole]);
  round.gimme = GIMME;
  const marks: StrokeMark[] = [];
  let clock = 0, pickedUp = false;
  for (let k = 0; k < run.log.length; k++) {
    const i = run.log[k], bad = checkShot(i);
    if (bad) return fail('stroke ' + (k + 1) + ': ' + bad, base);
    if (i.clock < clock) return fail('stroke ' + (k + 1) + ': clock ran backwards', base);
    clock = i.clock;
    if (round.player.done) return fail('strokes after the hole was finished', base);
    const o = round.play(i);
    marks.push(...marksFor(o, (x, z) => round.field.surface(x, z)));
    pickedUp ||= o.pickedUp;
  }
  const p = round.player, part = { ...base, strokes: p.strokes, diff: p.strokes - ch.par, finished: p.done, pickedUp, marks };
  if (!p.done) return fail('unfinished', part);
  return { ok: true, dateKey: run.dateKey, ...part };
}

// The card people paste into group chats.

export interface ScorecardInput {
  dayNumber: number;
  planet: string;
  hole: string;
  par: number;
  strokes: number;
  marks: StrokeMark[];
  streak: number;
  pickedUp?: boolean;
  /** How many Glimpses were used on the official run. Left out on cards saved before this was recorded. */
  glimpses?: number;
  url?: string;
}

export function scoreLine(strokes: number, par: number, pickedUp = false): string {
  const d = strokes - par;
  return pickedUp ? 'Picked up (' + toPar(d) + ')' : scoreName(strokes, par) + ' (' + toPar(d) + ')';
}

export function formatScorecard(s: ScorecardInput): string {
  const lines = [
    'FAR GREEN #' + s.dayNumber + ' · ' + s.planet + ' — ' + s.hole,
    'Par ' + s.par + ' · ' + (s.pickedUp ? '' : s.strokes + (s.strokes === 1 ? ' stroke' : ' strokes') + ' · ') + scoreLine(s.strokes, s.par, s.pickedUp),
    s.marks.map((m) => MARK_GLYPH[m]).join(''),
  ];
  if (s.glimpses !== undefined) lines.push(s.glimpses > 0 ? '🔮 Glimpse used' + (s.glimpses > 1 ? ' ×' + s.glimpses : '') : '◇ No Glimpse');
  if (s.streak > 0) lines.push('🔥 ' + s.streak + '-day streak');
  lines.push(s.url ?? 'fargreen.io');
  return lines.join('\n');
}

/** Consecutive days played, ending today, or yesterday when today is still to play. */
export function streakFrom(played: Iterable<string>, today = dateKey()): number {
  const set = new Set(played);
  let k = set.has(today) ? today : addDays(today, -1), n = 0;
  while (set.has(k)) { n++; k = addDays(k, -1); }
  return n;
}
