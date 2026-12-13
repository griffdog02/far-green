import type * as THREE from 'three';

/**
 * Dynamic resolution. Watches the rolling frame time; when frames stay slow it steps the render scale down, and when
 * they stay fast it steps back up, so the game holds 60 fps on weaker devices instead of stuttering.
 */
export class Scaler {
  scale = 1;
  private avg = 1 / 60;
  private slow = 0;
  private fast = 0;
  private settle = 0;
  /** Lowest scale; World sets it so the pixel ratio stays near 1.35x or above on sharp screens. */
  floor = 0.75;
  /** ?fixeddpr turns scaling off, for like-for-like measurements. */
  private off = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fixeddpr');

  reset() { this.scale = 1; this.slow = this.fast = 0; this.settle = 1; this.avg = 1 / 60; }

  /** Returns true when the scale changed and the renderer should resize. */
  update(dt: number): boolean {
    if (this.off || dt <= 0 || dt > 0.25 || (typeof document !== 'undefined' && document.hidden)) return false;
    this.avg += (dt - this.avg) * 0.08;
    // Give a resize a moment to show its effect before judging again.
    if (this.settle > 0) { this.settle -= dt; return false; }
    if (this.avg > 0.019) { this.slow += dt; this.fast = 0; } else if (this.avg < 0.013) { this.fast += dt; this.slow = 0; } else { this.slow = this.fast = 0; }
    let next = this.scale;
    if (this.slow > 1.5 && this.scale > this.floor) next = Math.max(this.floor, this.scale - 0.1);
    else if (this.fast > 4 && this.scale < 1) next = Math.min(1, this.scale + 0.05);
    if (next === this.scale) return false;
    this.scale = +next.toFixed(2);
    this.slow = this.fast = 0;
    this.settle = 0.8;
    return true;
  }
}

/** A small monospace readout turned on by ?perf in the address: fps, frame time, draw calls, triangles and scale. */
export class PerfHud {
  private el: HTMLElement;
  private t = 0;
  private n = 0;
  private sum = 0;
  private worst = 0;
  private constructor() {
    this.el = document.createElement('div');
    this.el.id = 'perf-hud';
    this.el.style.cssText = 'position:fixed;right:max(6px,env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + 142px);z-index:9999;pointer-events:none;'
      + 'font:500 10px/1.45 "JetBrains Mono Variable",ui-monospace,monospace;color:#bfffe0;background:rgba(4,8,12,.72);border:1px solid rgba(110,255,190,.25);'
      + 'padding:5px 7px;border-radius:3px;white-space:pre;letter-spacing:.02em;backdrop-filter:blur(4px)';
    document.body.appendChild(this.el);
  }
  static fromUrl(): PerfHud | null {
    if (typeof location === 'undefined' || !new URLSearchParams(location.search).has('perf')) return null;
    return new PerfHud();
  }
  update(dt: number, r: THREE.WebGLRenderer, scale: number) {
    if (dt <= 0) return;
    this.n++; this.sum += dt; this.worst = Math.max(this.worst, dt); this.t += dt;
    if (this.t < 0.5) return;
    const ms = (this.sum / this.n) * 1000, fps = 1000 / ms, i = r.info.render;
    this.el.textContent = `FPS  ${fps.toFixed(0).padStart(4)}   ${ms.toFixed(1)} ms (max ${(this.worst * 1000).toFixed(0)})\n`
      + `DRAW ${String(i.calls).padStart(4)}   TRI ${(i.triangles / 1000).toFixed(1)}k\n`
      + `DPR  ${r.getPixelRatio().toFixed(2)}   SCALE ${scale.toFixed(2)}  SHD ${r.shadowMap.enabled ? 'on' : 'off'}`;
    this.el.style.color = fps >= 55 ? '#bfffe0' : fps >= 40 ? '#ffe7a8' : '#ffb0a0';
    this.t = this.n = this.sum = this.worst = 0;
  }
}
