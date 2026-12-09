import { FULL_SIM, simulate, type ShotResult } from './ball';
import { Field, newSample } from './field';
import { buildLaunch, type ShotInput } from './shots';
import type { CourseDef, GolferDef, HoleDef, PlanetDef, SurfaceId } from './types';

export interface Player {
  id: string;
  golfer: GolferDef;
  /** Finished scores by hole. */
  card: number[];
  strokes: number;
  pos: { x: number; z: number };
  lie: SurfaceId;
  done: boolean;
}

/** Everything needed to rebuild a round elsewhere: replaying the log gives the same state. */
export interface Stroke { player: number; hole: number; input: ShotInput }

export interface StrokeOutcome {
  result: ShotResult;
  penalty: number;
  finished: boolean;
  /** Reached the stroke limit without holing out. */
  pickedUp: boolean;
  /** The tide covered the ball's resting place and it was moved to dry ground. */
  washed: boolean;
  /** Stopped close enough to be conceded: one more stroke is counted and the hole is over. */
  gimme: boolean;
  /** Boss cores broken by this stroke. */
  broke: number[];
}

/** A gun hit on a boss core, made from the ship between strokes. */
export interface Crack { hole: number; stroke: number; core: number }

/** Putts left this close are conceded, in metres (3 feet). */
export const GIMME = 0.914;

export const STROKE_LIMIT = 5; // over par

/**
 * Authoritative rules for one round. Holds no rendering or input state, takes plain ShotInput data, and supports any
 * number of players, so a network host can run this class and broadcast each Stroke.
 */
export class Round {
  hole = 0;
  turn = 0;
  field: Field;
  readonly players: Player[];
  readonly log: Stroke[] = [];
  readonly cracks: Crack[] = [];
  /** The holes of this round. A boss hole can be added once the course is done. */
  readonly holes: HoleDef[];
  /** Gun hits each boss core can still take, and the stroke count when the gun last hit it. */
  hp: number[] = [];
  private crackedAt: number[] = [];
  /** Concede putts inside this distance. 0 turns gimmes off. */
  gimme = GIMME;
  private undoState: { turn: number; players: Player[]; strokes: number; hp: number[]; crackedAt: number[] } | null = null;

  /** Pass holes to play something other than the course's own holes, such as its planet's boss alone. */
  constructor(readonly course: CourseDef, readonly planet: PlanetDef, golfers: GolferDef[], holes?: HoleDef[]) {
    this.holes = [...(holes ?? course.holes)];
    this.field = new Field(this.holes[0], planet);
    this.armBoss();
    this.players = golfers.map((golfer, i) => ({
      id: `p${i}`, golfer, card: [], strokes: 0, pos: { x: 0, z: 0 }, lie: 'tee', done: false,
    }));
  }

  get def() { return this.holes[this.hole]; }
  get boss() { return this.def.boss ?? null; }
  get player() { return this.players[this.turn]; }
  get holeDone() { return this.players.every((p) => p.done); }
  get roundDone() { return this.holeDone && this.hole === this.holes.length - 1; }

  /** Appends a hole, normally the boss, after the last one. */
  addHole(h: HoleDef) { this.holes.push(h); }

  private armBoss() {
    const b = this.def.boss;
    this.hp = b ? b.cores.map(() => b.hp) : [];
    this.crackedAt = this.hp.map(() => -1);
  }
  private syncBoss() { this.field.setBroken(this.hp.map((h) => h <= 0)); }

  /** Strokes on this hole so far, the most of any player. */
  private get strokesNow() { return Math.max(...this.players.map((q) => q.strokes)); }

  /** Whether the gun can hit this core now: it must be standing, and each core takes one gun hit per stroke. */
  canCrack(core: number) { return !!this.boss && this.hp[core] > 0 && this.crackedAt[core] !== this.strokesNow && !this.holeDone; }

  /** A gun hit on a core. Returns 'broken' when it was the last one the core could take. */
  crack(core: number): 'cracked' | 'broken' | null {
    if (!this.canCrack(core)) return null;
    this.hp[core]--;
    this.crackedAt[core] = this.strokesNow;
    this.cracks.push({ hole: this.hole, stroke: this.strokesNow, core });
    if (this.hp[core] > 0) return 'cracked';
    this.syncBoss();
    return 'broken';
  }

  distance(p = this.player): number { return Math.hypot(this.field.pin.x - p.pos.x, this.field.pin.z - p.pos.z); }

  nearGreen(p = this.player): boolean {
    const s = this.field.sample(p.pos.x, p.pos.z, newSample());
    return s.green < 7 * this.planet.scale && (p.lie === 'fairway' || p.lie === 'green');
  }

  play(input: ShotInput): StrokeOutcome {
    const p = this.player;
    if (p.done) throw new Error('This player has finished the hole');
    this.undoState = {
      turn: this.turn, players: this.players.map((q) => ({ ...q, card: [...q.card], pos: { ...q.pos } })), strokes: this.strokesNow,
      hp: [...this.hp], crackedAt: [...this.crackedAt],
    };
    this.log.push({ player: this.turn, hole: this.hole, input: { ...input } });
    const launch = buildLaunch(input, p.golfer, this.planet, p.lie);
    const result = simulate(this.field, p.pos, launch, {
      ...FULL_SIM, clock: input.clock, cupBonus: p.golfer.id === 'null' && input.type === 'putt' ? 1.4 : 1,
    });
    p.strokes++;
    const broke = result.cores.filter((i) => this.hp[i] > 0);
    for (const i of broke) this.hp[i] = 0;
    if (broke.length) this.syncBoss();
    const penalty = result.outcome === 'liquid' || result.outcome === 'oob' ? 1 : 0;
    p.strokes += penalty;
    let washed = false;
    if (result.outcome === 'holed') {
      p.pos = { x: result.end.x, z: result.end.z };
      p.lie = 'green';
      p.done = true;
    } else {
      p.pos = penalty ? { ...result.drop } : { x: result.end.x, z: result.end.z };
    }
    let gimme = false;
    if (!p.done && !penalty && this.gimme > 0 && this.field.cupOpen && this.distance(p) <= this.gimme) {
      gimme = true;
      p.strokes++;
      p.done = true;
    }
    const limit = this.def.par + STROKE_LIMIT;
    const pickedUp = !p.done && p.strokes >= limit;
    if (pickedUp) { p.done = true; p.strokes = limit; }
    if (gimme) p.strokes = Math.min(p.strokes, limit);
    this.field.setStrokes(Math.max(...this.players.map((q) => q.strokes)));
    if (!p.done) {
      p.lie = this.field.surface(p.pos.x, p.pos.z);
      if (p.lie === 'liquid') {
        washed = true;
        p.pos = this.dryLand(p.pos);
        p.lie = this.field.surface(p.pos.x, p.pos.z);
      }
    } else p.card[this.hole] = p.strokes;
    this.advanceTurn();
    return { result, penalty, finished: p.done, pickedUp, washed, gimme, broke };
  }

  /** A mulligan: the last stroke never happened. Only the most recent stroke can be taken back. */
  get canUndo() { return this.undoState !== null; }
  undo() {
    const u = this.undoState;
    if (!u) return;
    this.undoState = null;
    this.log.pop();
    this.turn = u.turn;
    u.players.forEach((q, i) => Object.assign(this.players[i], q));
    this.hp = u.hp; this.crackedAt = u.crackedAt;
    for (let i = this.cracks.length - 1; i >= 0; i--) if (this.cracks[i].hole === this.hole && this.cracks[i].stroke > u.strokes) this.cracks.splice(i, 1);
    this.syncBoss();
    this.field.setStrokes(u.strokes);
  }

  /** Furthest from the pin plays next. */
  private advanceTurn() {
    let far = -1;
    this.players.forEach((p, i) => {
      if (p.done) return;
      const d = this.distance(p);
      if (d > far) { far = d; this.turn = i; }
    });
  }

  private dryLand(from: { x: number; z: number }) {
    for (let r = 1; r < 120; r += 1.5) {
      for (let a = 0; a < 16; a++) {
        const x = from.x + Math.cos((a / 16) * Math.PI * 2) * r, z = from.z + Math.sin((a / 16) * Math.PI * 2) * r;
        if (this.field.height(x, z) > this.field.liquid + 0.4) return { x, z };
      }
    }
    return { x: 0, z: 0 };
  }

  /** Builds the next hole. Pass a prepared field to avoid generating it twice. */
  nextHole(field?: Field) {
    if (!this.holeDone || this.roundDone) throw new Error('No next hole');
    this.hole++;
    this.field = field ?? new Field(this.def, this.planet);
    this.turn = 0;
    this.undoState = null;
    this.armBoss();
    for (const p of this.players) { p.strokes = 0; p.pos = { x: 0, z: 0 }; p.lie = 'tee'; p.done = false; }
  }
}

export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one';
  const d = strokes - par;
  return d <= -3 ? 'Albatross' : d === -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par'
    : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : d === 3 ? 'Triple bogey' : `${d} over par`;
}
export const toPar = (d: number) => (d === 0 ? 'E' : d > 0 ? `+${d}` : `−${-d}`);
