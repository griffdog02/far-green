import { beforeEach, describe, expect, it } from 'vitest';
import { Swing, type Strike } from '../src/swing';

beforeEach(() => { (globalThis as unknown as { innerHeight: number }).innerHeight = 900; });

/** Plays a mouse swing at 60 Hz: pull to `power`, pause, then push through in `downMs`. */
function mouse(power: number, downMs: number, drift = 0): Strike | null {
  const s = new Swing();
  let out: Strike | null = null;
  s.onStrike = (k) => { out = k; };
  s.arm();
  let t = 1000;
  s.down(500, 400, t);
  const L = 270, step = 16;
  for (let i = 1; i <= 30; i++) s.move(500, 400 + (L * power * i) / 30, (t += step));
  s.move(500, 400 + L * power, (t += 100));
  const n = Math.max(1, Math.round(downMs / step));
  for (let i = 1; i <= n + 2 && !out; i++) s.move(500 + (drift * i) / n, 400 + L * power * (1 - i / n), (t += step));
  return out;
}

describe('mouse swing', () => {
  it('registers strokes of every length at its set power', () => {
    for (const p of [0.06, 0.11, 0.3, 0.6, 1]) {
      const s = mouse(p, 140);
      expect(s, `power ${p}`).not.toBeNull();
      expect(s!.power).toBeCloseTo(p, 1);
      expect(s!.tempo).toBe(0);
    }
  });
  it('reads sideways drift as face angle and a slow push as poor tempo', () => {
    expect(mouse(0.9, 140, 40)!.face).toBeGreaterThan(0.2);
    expect(mouse(0.9, 140, -40)!.face).toBeLessThan(-0.2);
    expect(mouse(0.9, 600)!.tempo).toBeLessThan(-0.3);
  });
  it('backs off without hitting when released early', () => {
    const s = new Swing();
    let hit = false;
    s.onStrike = () => { hit = true; };
    s.arm(); s.down(500, 400, 0); s.move(500, 600, 300); s.up();
    expect(hit).toBe(false);
    expect(s.phase).toBe('ready');
  });
});

describe('hold and release', () => {
  const play = (pressAt: number | null) => {
    const s = new Swing();
    let out: Strike | null = null;
    s.mode = 'timing';
    s.onStrike = (k) => { out = k; };
    s.arm(); s.press();
    for (let i = 0; i < 60; i++) s.update(1 / 60);
    s.release();
    for (let t = 0; t < 1.5 && !out; t += 1 / 120) { if (pressAt !== null && t >= pressAt) s.press(); s.update(1 / 120); }
    return out as Strike | null;
  };
  it('rewards a press as the ring closes', () => {
    expect(Math.abs(play(0.8)!.face)).toBeLessThan(0.08);
    expect(play(0.66)!.face).toBeLessThan(-0.4);
    expect(play(0.94)!.face).toBeGreaterThan(0.4);
  });
  it('still hits, badly, if the ring is missed', () => { expect(play(null)!.face).toBe(1); });
});
