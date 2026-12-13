import { describe, expect, it } from 'vitest';
import { COURSES } from '../src/data/courses';
import { GOLFERS } from '../src/data/golfers';
import { PLANETS, planet } from '../src/data/planets';
import { FULL_SIM, NO_MODS, simulate, type Launch } from '../src/sim/ball';
import { DAILY_POOL, dailyChallenge, EXPANSION_DAY, LEGACY_POOL } from '../src/sim/daily';
import { Field } from '../src/sim/field';
import type { HoleDef } from '../src/sim/types';

const flat = (more: Partial<HoleDef>): HoleDef => ({
  name: 'Test', par: 4, seed: 9, line: [[0, 0, 4, 40], [0, 200, 4, 40], [0, 400, 4, 40]], green: { rx: 14, rz: 14, tilt: [0, 0], bumps: 0 },
  pin: [0, 0], wind: [0, 0], rival: 4, intro: '', ...more,
});
const L = (speed: number, loftDeg: number, dir = 0): Launch => ({ speed, loft: (loftDeg * Math.PI) / 180, dir, back: 0, side: 0 });
const calm = { ...FULL_SIM, wind: false };

describe('planet quirks', () => {
  it('Brittle Crust holds a soft landing and breaks under a heavy one', () => {
    const f = new Field(flat({ crust: [{ at: [0, 60], rx: 40, rz: 50, limit: 12 }] }), planet('hearth'));
    const soft = simulate(f, { x: 0, z: 0 }, L(26, 14), calm);
    const heavy = simulate(f, { x: 0, z: 0 }, L(36, 55), calm);
    expect(soft.events.some((e) => e.kind === 'fracture')).toBe(false);
    expect(heavy.outcome).toBe('crust');
    expect(heavy.events.some((e) => e.kind === 'fracture')).toBe(true);
    // A tempered golfer survives what breaks everyone else, up to a point.
    expect(f.crustAt(0, -60)).toBe(12);
    expect(simulate(f, { x: 0, z: 0 }, L(36, 55), { ...calm, mods: { ...NO_MODS, crustTol: 10 } }).outcome).not.toBe('crust');
  });

  it('Bounce Caps rebound the ball with high restitution', () => {
    const p = planet('orchard');
    const without = simulate(new Field(flat({}), p), { x: 0, z: 0 }, L(30, 45), calm);
    const f = new Field(flat({ caps: [{ at: [0, without.carry], r: 12, y: 3 }] }), p);
    const withCap = simulate(f, { x: 0, z: 0 }, L(30, 45), calm);
    const cap = withCap.events.find((e) => e.kind === 'cap')!;
    expect(cap).toBeTruthy();
    expect(withCap.total).toBeGreaterThan(without.total + 15);
    // Just after the pad, the ball is climbing fast again.
    const i = Math.ceil(cap.t * 60) + 2;
    expect(withCap.path[i * 3 + 1]).toBeGreaterThan(cap.y);
  });

  it('Magnetic Flux Ribbons accelerate and deflect the ball along their vector', () => {
    const p = planet('tether');
    const base = flat({ line: [[0, 0, 4, 60], [0, 300, 4, 60], [0, 600, 4, 60]] });
    const without = simulate(new Field(base, p), { x: 0, z: 0 }, L(40, 20), calm);
    const along = simulate(new Field({ ...base, ribbons: [{ from: [0, 10], to: [0, 250], y: 9, r: 10, accel: 8 }] }, p), { x: 0, z: 0 }, L(40, 20), calm);
    const side = simulate(new Field({ ...base, ribbons: [{ from: [0, 10], to: [120, 200], y: 9, r: 12, accel: 8 }] }, p), { x: 0, z: 0 }, L(40, 20), calm);
    expect(along.events.some((e) => e.kind === 'flux')).toBe(true);
    expect(along.carry).toBeGreaterThan(without.carry * 1.15);
    expect(side.end.x).toBeGreaterThan(without.end.x + 8);
  });

  it('Slow-Time Domes damp the fall into a floaty, soft landing', () => {
    const p = planet('lull');
    const without = simulate(new Field(flat({}), p), { x: 0, z: 0 }, L(28, 50), calm);
    const domed = simulate(new Field(flat({ domes: [{ at: [0, 80], r: 120 }] }), p), { x: 0, z: 0 }, L(28, 50), calm);
    expect(domed.events.some((e) => e.kind === 'dome')).toBe(true);
    expect(domed.duration).toBeGreaterThan(without.duration);
    const land = (r: typeof domed) => r.events.find((e) => e.kind === 'bounce')?.speed ?? 0;
    expect(land(domed)).toBeLessThan(land(without));
  });

  it('Altitude Wind Layers leave low shots calm and push high ones hard', () => {
    const p = planet('aloft');
    const hole = flat({ wind: [2, 0], jet: { height: 15, speed: 20, dir: 90 } });
    const f = new Field(hole, p);
    const low = simulate(f, { x: 0, z: 0 }, L(30, 8), FULL_SIM), lowCalm = simulate(f, { x: 0, z: 0 }, L(30, 8), calm);
    const high = simulate(f, { x: 0, z: 0 }, L(34, 50), FULL_SIM), highCalm = simulate(f, { x: 0, z: 0 }, L(34, 50), calm);
    expect(Math.abs(low.end.x - lowCalm.end.x)).toBeLessThan(3);
    expect(high.end.x - highCalm.end.x).toBeGreaterThan(15);
  });
});

describe('expansion content', () => {
  it('has seven planets, three pinned courses each and nine golfers', () => {
    expect(PLANETS.length).toBe(7);
    expect(GOLFERS.length).toBe(9);
    expect(COURSES.length).toBe(21);
    expect(COURSES.reduce((a, c) => a + c.holes.length, 0)).toBe(63);
    for (const g of GOLFERS) { const t = g.stats.power + g.stats.control + g.stats.spin + g.stats.touch; expect(t).toBeGreaterThanOrEqual(21); expect(t).toBeLessThanOrEqual(23); }
    for (const p of PLANETS) {
      const cs = COURSES.filter((c) => c.planet === p.id);
      expect(cs.length, p.id).toBe(3);
      const dirs = cs.map(({ pin }) => { const a = (pin.lat * Math.PI) / 180, b = (pin.lon * Math.PI) / 180; return [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)]; });
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        const d = dirs[i][0] * dirs[j][0] + dirs[i][1] * dirs[j][1] + dirs[i][2] * dirs[j][2];
        expect(Math.acos(d) * 180 / Math.PI, p.id + ' pins well spaced').toBeGreaterThan(40);
      }
      for (const c of cs) { expect(Math.abs(c.pin.lat)).toBeLessThanOrEqual(70); expect(c.holes.length).toBe(3); }
    }
  });

  it('deals every hole on every planet from the expansion day, and keeps launch days as dealt', () => {
    expect(DAILY_POOL.length).toBe(63);
    expect(LEGACY_POOL.length).toBe(12);
    expect(new Set(DAILY_POOL.map((r) => r.planet)).size).toBe(7);
    expect(dailyChallenge('2026-12-12').course.id).toBe(dailyChallenge('2026-12-12', LEGACY_POOL).course.id);
    const planets = new Set<string>();
    for (let d = 0; d < 63; d++) { const k = new Date(Date.parse(EXPANSION_DAY) + d * 86400000).toISOString().slice(0, 10); planets.add(dailyChallenge(k).planet.id); }
    expect(planets.size).toBe(7);
  });
});
