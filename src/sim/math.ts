export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const DEG = Math.PI / 180;

/** Small seeded generator (mulberry32). Never use Math.random inside the simulation. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded 2D gradient noise, roughly in [-1, 1]. */
export class Noise {
  private perm = new Uint8Array(512);
  constructor(seed: number) {
    const r = rng(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }
  at(x: number, y: number): number {
    const xf = Math.floor(x), yf = Math.floor(y);
    const X = xf & 255, Y = yf & 255;
    x -= xf; y -= yf;
    const u = x * x * x * (x * (x * 6 - 15) + 10);
    const v = y * y * y * (y * (y * 6 - 15) + 10);
    const P = this.perm;
    const A = P[X] + Y, B = P[X + 1] + Y;
    const a = grad(P[A], x, y), b = grad(P[B], x - 1, y);
    const c = grad(P[A + 1], x, y - 1), d = grad(P[B + 1], x - 1, y - 1);
    const ab = a + u * (b - a), cd = c + u * (d - c);
    return (ab + v * (cd - ab)) * 1.5;
  }
  fbm(x: number, y: number, oct: number): number {
    let s = 0, a = 0.5;
    for (let i = 0; i < oct; i++) {
      s += a * this.at(x, y);
      x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5;
    }
    return s;
  }
}

function grad(h: number, x: number, y: number): number {
  switch (h & 7) {
    case 0: return x;
    case 1: return -x;
    case 2: return y;
    case 3: return -y;
    case 4: return 0.7071 * (x + y);
    case 5: return 0.7071 * (x - y);
    case 6: return 0.7071 * (-x + y);
    default: return -0.7071 * (x + y);
  }
}
