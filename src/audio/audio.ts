import { clamp } from '../sim/math';
import type { SurfaceId } from '../sim/types';

/** All sound is synthesised. There are no audio files. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private verb!: ConvolverNode;
  private noise!: AudioBuffer;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private engineGain!: GainNode;
  private engineOsc: OscillatorNode[] = [];
  private engineFilter!: BiquadFilterNode;
  private drone: { stop: () => void } | null = null;
  private root = 55;
  private dense = false;
  private nextBell = 0;
  private vols = { music: 0.6, sfx: 0.8 };
  private wanted: [number, boolean] | null = null;

  /** Browsers only allow sound after a user gesture. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    this.master = c.createGain();
    this.master.connect(comp).connect(c.destination);
    this.music = c.createGain(); this.sfx = c.createGain();
    this.verb = c.createConvolver();
    this.verb.buffer = this.impulse(5.5, 2.4);
    const wet = c.createGain();
    wet.gain.value = 0.9;
    this.verb.connect(wet).connect(this.master);
    this.music.connect(this.master);
    this.music.connect(this.verb);
    this.sfx.connect(this.master);
    const send = c.createGain();
    send.gain.value = 0.22;
    this.sfx.connect(send).connect(this.verb);

    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const w = c.createBufferSource();
    w.buffer = this.noise; w.loop = true;
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 300; this.windFilter.Q.value = 0.7;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    w.connect(this.windFilter).connect(this.windGain).connect(this.sfx);
    w.start();

    this.engineGain = c.createGain(); this.engineGain.gain.value = 0;
    this.engineFilter = c.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 220;
    for (const [type, f] of [['sawtooth', 46], ['sawtooth', 46.7], ['sine', 92]] as const) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(this.engineFilter); o.start(); this.engineOsc.push(o);
    }
    this.engineFilter.connect(this.engineGain).connect(this.sfx);
    this.volumes(this.vols.music, this.vols.sfx);
    if (this.wanted) this.ambience(...this.wanted);
  }

  volumes(music: number, sfx: number) {
    this.vols = { music, sfx };
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.1);
    this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.1);
  }

  private impulse(len: number, pow: number) {
    const c = this.ctx!, n = Math.floor(c.sampleRate * len), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.65 - 0.5 * t); d[i] = lp * (1 - t) ** pow * 0.35; }
    }
    return b;
  }

  /** Crossfades to a place's drone: stacked fifths, slowly beating, with sparse bells from its scale. */
  ambience(root: number, dense: boolean) {
    this.wanted = [root, dense];
    if (!this.ctx || (this.drone && this.root === root)) return;
    this.drone?.stop();
    this.root = root; this.dense = dense;
    const c = this.ctx, t = c.currentTime, out = c.createGain(), f = c.createBiquadFilter();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(1, t + 7);
    f.type = 'lowpass'; f.frequency.value = dense ? 320 : 620; f.Q.value = 0.8;
    const lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = 0.037; depth.gain.value = dense ? 140 : 300;
    lfo.connect(depth).connect(f.frequency); lfo.start();
    const oscs: OscillatorNode[] = [lfo];
    for (const [ratio, type, g] of [[1, 'sawtooth', 0.1], [1.004, 'sawtooth', 0.1], [1.498, 'triangle', 0.1], [2.003, 'triangle', 0.07], [dense ? 2.38 : 2.81, 'sine', 0.05], [0.5, 'sine', 0.22]] as const) {
      const o = c.createOscillator(), a = c.createGain(), sw = c.createOscillator(), sg = c.createGain();
      o.type = type; o.frequency.value = root * ratio; a.gain.value = g;
      sw.frequency.value = 0.03 + Math.random() * 0.07; sg.gain.value = g * 0.6;
      sw.connect(sg).connect(a.gain); sw.start();
      o.connect(a).connect(f); o.start();
      oscs.push(o, sw);
    }
    f.connect(out).connect(this.music);
    this.drone = { stop: () => { const n = c.currentTime; out.gain.cancelScheduledValues(n); out.gain.setTargetAtTime(0, n, 1.2); oscs.forEach((o) => o.stop(n + 7)); } };
    this.nextBell = t + 5;
  }

  /** Called each frame. speed is the camera's pace through the air, thrust the ship's. */
  update(wind: number, speed: number, thrust: number, flying: boolean) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    this.windGain.gain.setTargetAtTime(clamp(0.012 + wind * 0.004 + speed * 0.0016, 0, 0.16), t, 0.3);
    this.windFilter.frequency.setTargetAtTime((this.dense ? 170 : 420) + speed * 11 + Math.sin(t * 0.4) * 60, t, 0.3);
    this.engineGain.gain.setTargetAtTime(flying ? 0.07 + thrust * 0.09 : 0, t, 0.25);
    this.engineFilter.frequency.setTargetAtTime(180 + thrust * 620, t, 0.2);
    this.engineOsc.forEach((o, i) => o.frequency.setTargetAtTime((i === 2 ? 92 : 46 + i * 0.7) * (1 + thrust * 0.55), t, 0.3));
    if (this.drone && t > this.nextBell) {
      const scale = this.dense ? [1, 1.189, 1.335, 1.498, 1.782] : [1, 1.122, 1.414, 1.498, 1.888];
      const n = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) this.bell(this.root * 8 * scale[Math.floor(Math.random() * 5)] * (Math.random() > 0.6 ? 0.5 : 1), t + i * (0.4 + Math.random()), 0.05, 5, this.music);
      this.nextBell = t + 5 + Math.random() * 11;
    }
  }

  private bell(f: number, t: number, g: number, len: number, to: AudioNode) {
    const c = this.ctx!, a = c.createGain();
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.01); a.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const o = c.createOscillator(), m = c.createOscillator(), mg = c.createGain();
    o.frequency.value = f; m.frequency.value = f * 2.76;
    mg.gain.setValueAtTime(f * 0.9, t); mg.gain.exponentialRampToValueAtTime(1, t + len * 0.4);
    m.connect(mg).connect(o.frequency); o.connect(a).connect(to);
    o.start(t); m.start(t); o.stop(t + len); m.stop(t + len);
  }

  private burst(freq: number, q: number, g: number, len: number, type: BiquadFilterType = 'bandpass', sweep = 1) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * sweep), t + len);
    a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(a).connect(this.sfx);
    s.start(t, Math.random() * 3); s.stop(t + len + 0.02);
  }
  private tone(f0: number, f1: number, g: number, len: number, type: OscillatorType = 'sine') {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), a = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(a).connect(this.sfx);
    o.start(t); o.stop(t + len + 0.02);
  }

  strike(power: number, putt: boolean, pure: boolean) {
    if (putt) { this.tone(1350, 900, 0.14 + power * 0.1, 0.06, 'triangle'); this.burst(2400, 2, 0.1, 0.03); return; }
    this.burst(1100, 0.6, 0.35 + power * 0.5, 0.09);
    this.tone(pure ? 980 : 520, pure ? 620 : 180, 0.3 * power + 0.08, pure ? 0.22 : 0.1, 'triangle');
    this.tone(190, 55, 0.4 * power, 0.16);
    this.burst(3200, 0.5, 0.08 * power, 0.5, 'highpass', 0.4);
    if (pure && this.ctx) this.bell(1568, this.ctx.currentTime + 0.02, 0.05, 2.4, this.sfx);
  }
  whoosh() { this.burst(350, 0.9, 0.06, 0.35, 'bandpass', 2.6); }
  bounce(speed: number, s: SurfaceId) {
    const g = clamp(speed / 22, 0.02, 0.5);
    if (s === 'mirror') { if (this.ctx) this.bell(780 + speed * 14, this.ctx.currentTime, g * 0.5, 1.8, this.sfx); this.burst(4200, 3, g * 0.3, 0.05); } else if (s === 'sand') this.burst(this.dense ? 500 : 5200, 0.8, g, 0.25, 'bandpass', 0.5);
    else { this.tone(150, 50, g * 0.8, 0.12); this.burst(s === 'green' ? 700 : 420, 0.7, g * 0.6, 0.08); }
  }
  clang(speed: number) { this.tone(310, 290, clamp(speed / 50, 0.03, 0.3), 0.5, 'triangle'); this.burst(1800, 4, clamp(speed / 40, 0.05, 0.4), 0.1); }
  well() { this.tone(70, 28, 0.5, 1.4); }
  splash(skip: boolean) { this.burst(900, 0.6, skip ? 0.25 : 0.55, skip ? 0.2 : 0.8, 'bandpass', 0.25); if (!skip) this.tone(240, 45, 0.3, 0.6); }
  holed() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(420, 190, 0.3, 0.09, 'triangle');
    [1, 1.498, 2, 2.997].forEach((r, i) => this.bell(this.root * 8 * r, t + 0.25 + i * 0.16, 0.09, 4.5, this.sfx));
  }
  zap(mine: boolean) { this.tone(mine ? 1500 : 700, mine ? 260 : 140, 0.09, 0.22, 'square'); this.burst(mine ? 3000 : 1400, 2, 0.08, 0.15, 'bandpass', 0.3); }
  chime() { if (!this.ctx) return; const t = this.ctx.currentTime; [2, 3].forEach((r, i) => this.bell(this.root * 8 * r, t + i * 0.07, 0.05, 1.6, this.sfx)); }
  tick(up = false) { this.tone(up ? 880 : 660, up ? 900 : 640, 0.035, 0.05, 'sine'); }
  warp() { this.tone(40, 320, 0.22, 2.6, 'sawtooth'); this.burst(200, 0.8, 0.28, 3.2, 'bandpass', 14); }
}
