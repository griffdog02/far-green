import { describe, expect, it } from 'vitest';
import { GOLFERS } from '../src/data/golfers';
import {
  DAILY_POOL, dailyChallenge, dayNumber, formatScorecard, keyForDay, msUntilNextDaily, poolIndexForDay, replayDaily, streakFrom,
} from '../src/sim/daily';
import { Round } from '../src/sim/round';
import { caddie, puttRangeFor, type ShotInput } from '../src/sim/shots';

describe('daily selection', () => {
  it('numbers days from the epoch in UTC', () => {
    expect(dayNumber('2026-12-12')).toBe(1);
    expect(dayNumber('2026-12-31')).toBe(20);
    expect(dayNumber('2027-01-01')).toBe(21);
    expect(dayNumber('2028-03-01')).toBe(446);
    expect(keyForDay(21)).toBe('2027-01-01');
    expect(() => dayNumber('2026-02-30')).toThrow();
  });

  it('picks the same hole for the same date', () => {
    const a = dailyChallenge('2027-03-14'), b = dailyChallenge('2027-03-14');
    expect([a.course.id, a.holeIndex, a.planet.id]).toEqual([b.course.id, b.holeIndex, b.planet.id]);
    expect(a.planet.id).toBe(a.course.planet);
    expect(a.par).toBe(a.hole.par);
  });

  it('never repeats a hole on consecutive days', () => {
    let prev = -1;
    for (let d = -40; d < 3000; d++) {
      const i = poolIndexForDay(d);
      expect(i).not.toBe(prev);
      prev = i;
    }
  });

  it('deals every hole once per cycle', () => {
    const n = DAILY_POOL.length;
    for (let c = 0; c < 20; c++) {
      const seen = new Set<number>();
      for (let k = 1; k <= n; k++) seen.add(poolIndexForDay(c * n + k));
      expect(seen.size).toBe(n);
    }
  });

  it('works with larger pools', () => {
    let prev = -1;
    for (let d = 1; d < 2000; d++) { const i = poolIndexForDay(d, 97); expect(i).not.toBe(prev); expect(i).toBeLessThan(97); prev = i; }
  });

  it('counts down to UTC midnight', () => {
    expect(msUntilNextDaily(Date.UTC(2026, 11, 12, 23, 0))).toBe(3_600_000);
    expect(msUntilNextDaily(Date.UTC(2026, 11, 12))).toBe(86_400_000);
  });
});

describe('scorecard', () => {
  it('formats a compact card for group chats', () => {
    expect(formatScorecard({ dayNumber: 7, planet: 'Vitrine', hole: 'The Missing Work', par: 3, strokes: 2, marks: ['green', 'holed'], streak: 3 })).toBe(
      'FAR GREEN #7 · Vitrine — The Missing Work\nPar 3 · 2 strokes · Birdie (−1)\n🟩⛳\n🔥 3-day streak\nfargreen.io');
    expect(formatScorecard({ dayNumber: 1, planet: 'Undertow', hole: 'Causeway', par: 4, strokes: 6, marks: ['hazard', 'penalty', 'trouble', 'green', 'safe', 'gimme'], streak: 0, url: 'x.io' })).toBe(
      'FAR GREEN #1 · Undertow — Causeway\nPar 4 · 6 strokes · Double bogey (+2)\n🟥⬛🟧🟩⬜⛳\nx.io');
    expect(formatScorecard({ dayNumber: 2, planet: 'Vitrine', hole: 'Vestibule', par: 4, strokes: 9, marks: [], streak: 1, pickedUp: true }).split('\n')[1]).toBe('Par 4 · Picked up (+5)');
    expect(formatScorecard({ dayNumber: 2, planet: 'V', hole: 'H', par: 3, strokes: 1, marks: ['holed'], streak: 1 }).split('\n')[1]).toBe('Par 3 · 1 stroke · Hole in one (−2)');
  });

  it('counts streaks back from today or yesterday', () => {
    expect(streakFrom(['2026-12-10', '2026-12-11', '2026-12-12'], '2026-12-12')).toBe(3);
    expect(streakFrom(['2026-12-10', '2026-12-11'], '2026-12-12')).toBe(2);
    expect(streakFrom(['2026-12-09', '2026-12-11', '2026-12-12'], '2026-12-12')).toBe(2);
    expect(streakFrom(['2026-12-09'], '2026-12-12')).toBe(0);
  });

  it('says whether a Glimpse was used', () => {
    const base = { dayNumber: 7, planet: 'Vitrine', hole: 'The Missing Work', par: 3, strokes: 2, marks: ['green', 'holed'] as const, streak: 3 };
    expect(formatScorecard({ ...base, marks: [...base.marks], glimpses: 0 }).split('\n')).toEqual(
      ['FAR GREEN #7 · Vitrine — The Missing Work', 'Par 3 · 2 strokes · Birdie (−1)', '🟩⛳', '◇ No Glimpse', '🔥 3-day streak', 'fargreen.io']);
    expect(formatScorecard({ ...base, marks: [...base.marks], glimpses: 1 })).toContain('\n🔮 Glimpse used\n');
    expect(formatScorecard({ ...base, marks: [...base.marks], glimpses: 2 })).toContain('\n🔮 Glimpse used ×2\n');
    // Cards from before Glimpse was recorded say nothing about it.
    expect(formatScorecard({ ...base, marks: [...base.marks] })).not.toMatch(/Glimpse/);
  });
});

describe('daily verification', () => {
  const key = '2026-12-12', golfer = GOLFERS[0];
  /** Plays the daily hole with the caddie's club at the pin, recording the log as the game would. */
  const play = () => {
    const ch = dailyChallenge(key), r = new Round(ch.course, ch.planet, [golfer], [ch.hole]);
    const log: ShotInput[] = [];
    let clock = 0.5;
    while (!r.player.done) {
      const p = r.player, d = r.distance(), c = caddie(d, p.lie, r.nearGreen(), r.planet);
      const input: ShotInput = { ...c, aim: Math.atan2(r.field.pin.x - p.pos.x, -(r.field.pin.z - p.pos.z)), spin: 0, shape: 0,
        power: c.type === 'putt' ? Math.min(1, d / puttRangeFor(d)) : 0.9, face: 0, tempo: 0, shapeMode: 'execution', puttRange: puttRangeFor(d), clock };
      clock += 3;
      log.push(input);
      r.play(input);
    }
    return { r, log };
  };

  it('replays a log to the same score', () => {
    const { r, log } = play(), v = replayDaily({ dateKey: key, golfer: golfer.id, log: JSON.parse(JSON.stringify(log)) });
    expect(v.ok).toBe(true);
    expect(v.strokes).toBe(r.player.strokes);
    expect(v.finished).toBe(true);
    expect(v.marks.length).toBeGreaterThan(0);
  });

  it('rejects tampered, unfinished and padded logs', () => {
    const { log } = play();
    expect(replayDaily({ dateKey: key, golfer: golfer.id, log: [{ ...log[0], power: 3 }, ...log.slice(1)] }).reason).toMatch(/power/);
    expect(replayDaily({ dateKey: key, golfer: 'nobody', log }).reason).toBe('unknown golfer');
    expect(replayDaily({ dateKey: '2026-13-01', golfer: golfer.id, log }).reason).toBe('bad date');
    if (log.length > 1) expect(replayDaily({ dateKey: key, golfer: golfer.id, log: log.slice(0, -1) }).reason).toBe('unfinished');
    expect(replayDaily({ dateKey: key, golfer: golfer.id, log: [...log, log[log.length - 1]] }).ok).toBe(false);
    if (log.length > 1) expect(replayDaily({ dateKey: key, golfer: golfer.id, log: [log[1], log[0], ...log.slice(2)].map((s, i) => ({ ...s, clock: 10 - i })) }).reason).toMatch(/clock/);
  });
});

