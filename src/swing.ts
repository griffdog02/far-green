import { clamp } from './sim/math';

export interface Strike { power: number; face: number; tempo: number }
export type SwingMode = 'mouse' | 'timing';
export type SwingPhase = 'ready' | 'back' | 'down' | 'ring' | 'through';

const RING = 0.8; // seconds for the ring to close
const WINDOW = 0.24; // seconds either side that still count

/**
 * Turns player input into a strike. Two styles:
 *  mouse:  hold, pull back for power, then push up through the start line. Speed is tempo, sideways drift is face angle.
 *  timing: hold to charge, release to set power, then press as the ring meets the ball.
 */
export class Swing {
  mode: SwingMode = 'mouse';
  sensitivity = 1;
  phase: SwingPhase = 'ready';
  active = false;
  power = 0;
  /** Sideways drift of the mouse swing, -1 to 1. */
  drift = 0;
  /** 1 to 0 as the ring closes; negative once late. */
  ring = 1;
  /** Swing angle for the figure, in radians. */
  angle = 0;
  wide = 1;
  onStrike: (s: Strike) => void = () => {};
  onBack: () => void = () => {};

  private x0 = 0;
  private y0 = 0;
  private len = 260;
  private top = 0;
  private topT = 0;
  private lastPull = 0;
  private lastT = 0;
  private lastX = 0;
  private t = 0;

  arm() { this.active = true; this.reset(); }
  disarm() { this.active = false; this.phase = 'ready'; }
  private reset() { this.phase = 'ready'; this.power = 0; this.drift = 0; this.ring = 1; this.angle = 0; this.t = 0; }

  down(x: number, y: number, time: number) {
    if (!this.active) return;
    if (this.mode === 'timing') { this.press(); return; }
    if (this.phase !== 'ready') return;
    this.phase = 'back';
    this.x0 = this.lastX = x; this.y0 = y;
    // Near the bottom of the window there is less room to pull, so the full swing gets shorter.
    this.len = clamp(innerHeight - y - 14, 90, 270) / this.sensitivity;
    this.top = this.lastPull = 0;
    this.topT = this.lastT = time;
    this.onBack();
  }

  move(x: number, y: number, time: number) {
    if (!this.active || this.mode !== 'mouse' || (this.phase !== 'back' && this.phase !== 'down')) return;
    const pull = (y - this.y0) / this.len, dt = Math.max(0.001, (time - this.lastT) / 1000), v = (pull - this.lastPull) / dt;
    this.drift = clamp((x - this.x0) / (40 + 40 * this.top), -1, 1);
    // Slower than this is adjusting the backswing; faster is the strike. Short strokes are naturally slower.
    if (v > -(0.14 + 0.95 * this.top)) { this.top = clamp(pull, 0, 1.08); this.topT = time; this.phase = 'back'; } else this.phase = 'down';
    if (this.phase === 'back') this.power = this.top;
    if (pull <= 0 && this.lastPull > 0) {
      if (this.top < 0.025) { this.reset(); return; }
      const k = this.lastPull / (this.lastPull - pull);
      const cross = this.lastX + (x - this.lastX) * k;
      const dur = (time - this.topT) / 1000;
      const slow = 0.3 * this.wide, quick = 0.045;
      const tempo = dur > slow ? -clamp((dur - slow) / 0.4, 0, 1) : dur < quick ? clamp((quick - dur) / quick, 0, 1) * 0.7 : 0;
      this.hit({ power: this.top, face: clamp((cross - this.x0) / (48 + 42 * this.top), -1, 1), tempo });
      return;
    }
    this.lastPull = pull; this.lastT = time; this.lastX = x;
    this.angle = clamp(pull, -0.2, 1.08) * 2.25;
  }

  up() {
    if (!this.active) return;
    if (this.mode === 'timing') { this.release(); return; }
    if (this.phase === 'back' || this.phase === 'down') this.reset();
  }

  press() {
    if (!this.active || this.mode !== 'timing') return;
    if (this.phase === 'ready') { this.phase = 'back'; this.t = 0; this.onBack(); } else if (this.phase === 'ring') {
      const err = (this.t - RING) / (WINDOW * this.wide);
      this.hit({ power: this.power, face: clamp(err, -1, 1), tempo: 0 });
    }
  }
  release() {
    if (!this.active || this.mode !== 'timing' || this.phase !== 'back') return;
    if (this.power < 0.02) { this.reset(); return; }
    this.phase = 'ring';
    this.t = 0;
  }

  private hit(s: Strike) {
    this.phase = 'through';
    this.active = false;
    this.power = s.power;
    this.onStrike(s);
  }

  update(dt: number) {
    if (!this.active || this.mode !== 'timing') return;
    this.t += dt;
    if (this.phase === 'back') {
      // Rises, holds briefly in the overswing zone, then falls back, until released.
      const c = (this.t / 1.45) % 2.2;
      this.power = c < 1.08 ? c : c < 1.12 ? 1.08 : Math.max(0, 2.2 - c);
      this.angle = this.power * 2.25;
    } else if (this.phase === 'ring') {
      this.ring = 1 - this.t / RING;
      const k = clamp((this.t - (RING - 0.22)) / 0.22, 0, 1);
      this.angle = this.power * 2.25 * (1 - k * k);
      if (this.t > RING + WINDOW * this.wide) this.hit({ power: this.power, face: 1, tempo: -0.4 });
    }
  }
}
