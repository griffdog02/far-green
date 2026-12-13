import { describe, expect, it } from 'vitest';
import { course } from '../src/data/courses';
import { GOLFERS } from '../src/data/golfers';
import { planet } from '../src/data/planets';
import { TUTORIAL_COURSE, TUTORIAL_HOLE, TUTORIAL_STEPS, tutIndex } from '../src/data/tutorial';
import { DAILY_POOL } from '../src/sim/daily';
import { Round } from '../src/sim/round';
import { caddie, puttRangeFor } from '../src/sim/shots';

const fresh = () => {
  const c = course(TUTORIAL_COURSE);
  return new Round(c, planet(c.planet), [GOLFERS[0]], [TUTORIAL_HOLE]);
};

describe('tutorial hole', () => {
  it('builds the same field every time', () => {
    const a = fresh().field, b = fresh().field;
    expect(a.pin).toEqual(b.pin);
    expect(a.tee).toEqual(b.tee);
    expect(a.wind).toEqual(b.wind);
    for (let x = -60; x <= 60; x += 20) for (let z = 0; z >= -260; z -= 40) expect(a.height(x, z)).toBe(b.height(x, z));
  });

  it('is a par 3 with sand, belongs to no course and is never the daily', () => {
    expect(TUTORIAL_HOLE.par).toBe(3);
    expect(TUTORIAL_HOLE.sand?.length).toBeGreaterThan(0);
    expect(course(TUTORIAL_COURSE).holes).not.toContain(TUTORIAL_HOLE);
    expect(JSON.stringify(DAILY_POOL)).not.toContain(TUTORIAL_HOLE.name);
  });

  it('can be played out with caddie clubs', () => {
    const r = fresh();
    for (let i = 0; i < 12 && !r.player.done; i++) {
      const d = r.distance(), c = caddie(d, r.player.lie, r.nearGreen(), r.planet);
      r.play({ ...c, aim: Math.atan2(r.field.pin.x - r.player.pos.x, -(r.field.pin.z - r.player.pos.z)), spin: 0, shape: 0, power: 1, face: 0, tempo: 0, shapeMode: 'execution', puttRange: puttRangeFor(d), clock: 0 });
    }
    expect(r.player.done).toBe(true);
  });
});

describe('tutorial steps', () => {
  it('have unique ids, text for every device and setting, and the walkthrough order', () => {
    const ids = TUTORIAL_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of TUTORIAL_STEPS) for (const touch of [true, false]) for (const swing of ['mouse', 'timing'] as const) for (const assist of ['full', 'partial', 'minimal'] as const) {
      expect(s.text({ touch, swing, assist }).length).toBeGreaterThan(10);
    }
    expect(tutIndex('aim')).toBeLessThan(tutIndex('survey'));
    expect(tutIndex('survey')).toBeLessThan(tutIndex('settings'));
    expect(tutIndex('settings')).toBeLessThan(tutIndex('address'));
    expect(tutIndex('flight')).toBeLessThan(tutIndex('play'));
    expect(TUTORIAL_STEPS.find((s) => s.settings)?.id).toBe('settings');
  });
});
