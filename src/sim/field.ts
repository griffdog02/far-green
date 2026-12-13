import { clamp, DEG, lerp, Noise, smooth } from './math';
import { collidersFor, placeProps, type Collider, type PlacedProp } from './props';
import type { CoreDef, HoleDef, PlanetDef, SurfaceId, VentDef, WellDef } from './types';

/** Everything known about one point of ground. The distance fields are negative inside a region. */
export interface Sample { h: number; edge: number; fair: number; green: number; sand: number; mirror: number; tee: number }
export const newSample = (): Sample => ({ h: 0, edge: 0, fair: 0, green: 0, sand: 0, mirror: 0, tee: 0 });

interface Node { x: number; z: number; y: number; w: number }
export interface Vec { x: number; y: number; z: number }

function ellipse(dx: number, dz: number, rx: number, rz: number, c: number, s: number): number {
  const u = (dx * c + dz * s) / rx, v = (-dx * s + dz * c) / rz;
  const k = Math.sqrt(u * u + v * v);
  if (k < 1e-5) return -Math.min(rx, rz);
  // First-order distance: accurate near the edge, which is where it matters.
  const g = Math.sqrt((u / rx) ** 2 + (v / rz) ** 2) / k;
  return Math.max((k - 1) / g, -Math.max(rx, rz));
}

/** Analytic playing field for one hole. Physics and rendering both sample this. */
export class Field {
  readonly nodes: Node[] = [];
  readonly tee: Vec;
  readonly pin: Vec;
  readonly props: PlacedProp[];
  colliders: Collider[] = [];
  wells: (WellDef & { x: number; z: number; cy: number })[] = [];
  vents: (VentDef & { x: number; z: number; base: number })[] = [];
  /** Boss cores, with the ground height under each station. */
  readonly cores: (CoreDef & { x: number; z: number; cy: number })[];
  /** Which cores are broken. Empty on an ordinary hole. */
  broken: boolean[] = [];
  /** The dome over the green, centred on the green pad. */
  readonly shield: { x: number; y: number; z: number; r: number } | null;
  readonly wind: { x: number; z: number; speed: number };
  readonly greenC: { x: number; z: number };
  readonly oob: number;
  readonly bounds: { x0: number; x1: number; z0: number; z1: number };
  liquid: number;
  /** Planet quirks, placed in world space. */
  readonly crust: { x: number; z: number; rx: number; rz: number; c: number; s: number; limit: number }[];
  readonly caps: { x: number; z: number; r: number; cy: number; e: number }[];
  readonly ribbons: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; dx: number; dy: number; dz: number; len: number; r: number; accel: number }[];
  readonly domes: { x: number; z: number; cy: number; r: number; grav: number; drag: number }[];
  readonly jet: { height: number; x: number; z: number; speed: number } | null;

  private n: Noise;
  private n2: Noise;
  private greenH: number;
  private tmp = newSample();
  private propColliders: Collider[];
  private strokes = 0;

  constructor(readonly hole: HoleDef, readonly planet: PlanetDef) {
    this.n = new Noise(hole.seed);
    this.n2 = new Noise(hole.seed + 101);
    this.liquid = planet.liquidLevel;
    this.oob = 120 * planet.scale;
    this.buildLine();
    const g = this.nodes[this.nodes.length - 1];
    this.greenC = { x: g.x, z: g.z };
    this.greenH = g.y + (hole.green.lift ?? 0.6);

    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of this.nodes) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    this.bounds = { x0, x1, z0, z1 };

    const at = (x: number, z: number) => ({ x, y: this.height(x, z), z });
    this.tee = at(0, 0);
    this.pin = at(g.x + hole.pin[0], g.z - hole.pin[1]);
    const a = hole.wind[1] * DEG;
    this.wind = { speed: hole.wind[0], x: Math.sin(a) * hole.wind[0], z: -Math.cos(a) * hole.wind[0] };
    this.props = placeProps(hole, planet, (x, z) => this.height(x, z), (x, z) => this.edge(x, z));
    this.propColliders = this.props.flatMap(collidersFor);
    const B = hole.boss;
    this.cores = (B?.cores ?? []).map((c) => ({ ...c, x: c.at[0], z: -c.at[1], cy: this.height(c.at[0], -c.at[1]) + c.y }));
    this.shield = B ? { x: this.greenC.x, y: this.greenH, z: this.greenC.z, r: B.shield } : null;
    this.setBroken(this.cores.map(() => false));
    this.crust = (hole.crust ?? []).map((k) => { const r = (k.rot ?? 0) * DEG; return { x: k.at[0], z: -k.at[1], rx: k.rx, rz: k.rz, c: Math.cos(r), s: Math.sin(r), limit: k.limit ?? 15 }; });
    this.caps = (hole.caps ?? []).map((k) => ({ x: k.at[0], z: -k.at[1], r: k.r, cy: this.height(k.at[0], -k.at[1]) + k.y, e: k.e ?? 0.9 }));
    this.ribbons = (hole.ribbons ?? []).map((k) => {
      const ax = k.from[0], az = -k.from[1], bx = k.to[0], bz = -k.to[1];
      const ay = this.height(ax, az) + k.y, by = this.height(bx, bz) + k.y;
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      return { ax, ay, az, bx, by, bz, dx: (bx - ax) / len, dy: (by - ay) / len, dz: (bz - az) / len, len, r: k.r, accel: k.accel };
    });
    this.domes = (hole.domes ?? []).map((k) => ({ x: k.at[0], z: -k.at[1], cy: this.height(k.at[0], -k.at[1]), r: k.r, grav: k.grav ?? 0.35, drag: k.drag ?? 0.9 }));
    const J = hole.jet;
    this.jet = J ? { height: J.height, speed: J.speed, x: Math.sin(J.dir * DEG) * J.speed, z: -Math.cos(J.dir * DEG) * J.speed } : null;
  }

  /** The crust limit at a point, or 0 where there is no crust. */
  crustAt(x: number, z: number): number {
    for (const k of this.crust) {
      const dx = x - k.x, dz = z - k.z, u = (dx * k.c + dz * k.s) / k.rx, v = (-dx * k.s + dz * k.c) / k.rz;
      if (u * u + v * v < 1) return k.limit;
    }
    return 0;
  }

  /** Breaking cores moves the hole on to its next phase: new wells, new vents, lower liquid. */
  setBroken(broken: boolean[]) {
    this.broken = [...broken];
    const ph = this.phaseDef;
    const W = ph?.wells ?? this.hole.wells ?? [], Vn = ph?.vents ?? this.hole.vents ?? [];
    this.wells = W.map((w) => ({ ...w, x: w.at[0], z: -w.at[1], cy: this.height(w.at[0], -w.at[1]) + w.y }));
    this.vents = Vn.map((v) => ({ ...v, x: v.at[0], z: -v.at[1], base: this.height(v.at[0], -v.at[1]) }));
    this.colliders = [...this.propColliders];
    for (const w of this.wells) this.colliders.push({ t: 'ball', x: w.x, y: w.cy, z: w.z, r: w.r });
    this.setStrokes(this.strokes);
  }

  /** How many cores are broken. */
  get phase() { return this.broken.filter(Boolean).length; }
  get phaseDef() { return this.hole.boss?.phases[this.phase]; }
  /** The cup can be played into: always on an ordinary hole, and on a boss hole once every core is broken. */
  get cupOpen() { return this.broken.every(Boolean); }

  /** Where a core is at a moment of the hole clock. */
  coreAt(i: number, time: number, out: Vec): Vec {
    const c = this.cores[i], a = c.phase + (time / c.period) * Math.PI * 2;
    out.x = c.x + Math.cos(a) * c.orbit; out.z = c.z + Math.sin(a) * c.orbit;
    out.y = c.cy + Math.sin(a * 2) * c.r * 0.25;
    return out;
  }

  /** The tide: liquid height after a number of strokes on this hole. */
  setStrokes(strokes: number) {
    this.strokes = strokes;
    this.liquid = this.planet.liquidLevel + (this.hole.tide ?? 0) * strokes - (this.phaseDef?.drain ?? 0);
  }

  private buildLine() {
    const P = this.hole.line;
    const get = (i: number) => P[clamp(i, 0, P.length - 1)];
    const cr = (a: number, b: number, c: number, d: number, t: number) =>
      0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    const per = Math.max(4, Math.round(32 / (P.length - 1)));
    for (let i = 0; i < P.length - 1; i++) {
      const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
      for (let k = 0; k < per; k++) {
        const t = k / per;
        this.nodes.push({
          x: cr(a[0], b[0], c[0], d[0], t), z: -cr(a[1], b[1], c[1], d[1], t),
          y: cr(a[2], b[2], c[2], d[2], t), w: lerp(b[3], c[3], t),
        });
      }
    }
    const l = P[P.length - 1];
    this.nodes.push({ x: l[0], z: -l[1], y: l[2], w: l[3] });
  }

  sample(x: number, z: number, o: Sample): Sample {
    const { hole, planet, nodes: N } = this;
    const s = planet.scale;
    // Nearest point on the centreline, and an inverse-distance blend of elevation (no seams on doglegs).
    let best = 1e18, wBest = 0, sw = 0, sy = 0;
    const soft = 90 * s * s;
    for (let i = 0; i < N.length; i++) {
      const a = N[i];
      const ax = x - a.x, az = z - a.z;
      const d2 = ax * ax + az * az + soft;
      const w = 1 / (d2 * d2);
      sw += w; sy += w * a.y;
      if (i + 1 < N.length) {
        const b = N[i + 1];
        const ex = b.x - a.x, ez = b.z - a.z;
        const t = clamp((ax * ex + az * ez) / (ex * ex + ez * ez), 0, 1);
        const qx = ax - ex * t, qz = az - ez * t;
        const q = qx * qx + qz * qz;
        if (q < best) { best = q; wBest = a.w + (b.w - a.w) * t; }
      }
    }
    const elev = sy / sw;
    const edge = Math.sqrt(best) - wBest;
    const wob = this.n2.at((x * 0.035) / s, (z * 0.035) / s);
    o.edge = edge;
    o.tee = Math.max(Math.abs(x) - 4.5, Math.abs(z) - 6);
    o.fair = Math.max(edge + wob * 5 * s, z + 22 * s);

    // Base relief.
    const T = planet.terrain;
    const gentle = this.n.at(x * T.gentleFreq, z * T.gentleFreq) * T.gentleAmp
      + this.n2.at(x * T.gentleFreq * 3.1, z * T.gentleFreq * 3.1) * T.gentleAmp * 0.18;
    let h = elev + gentle;
    const k = smooth(3 * s, 75 * s, edge);
    if (k > 0) {
      const fx = x * T.wildFreq, fz = z * T.wildFreq;
      let wild: number;
      if (T.kind === 'dunes') {
        const warp = this.n2.at(fx * 0.6, fz * 0.6) * 0.9;
        const n1 = this.n.at(fx + warp, fz * 0.55 - warp), n2 = this.n2.at(fx * 2.3 + 4, fz * 1.4 + warp * 2);
        // Rounded crests: a true crease would alias badly in the distance.
        const r1 = 1.1 - Math.sqrt(n1 * n1 + 0.01);
        const r2 = 1.14 - Math.sqrt(n2 * n2 + 0.02);
        wild = (r1 * r1 * r1 * 1.15 + r2 * r2 * 0.2 - 0.25) * T.wildAmp + smooth(60 * s, 260 * s, edge) * T.wildAmp * 0.9;
      } else {
        wild = this.n.fbm(fx, fz, 4) * T.wildAmp * 1.7 - elev * 0.75 - T.wildAmp * 0.12;
      }
      h += wild * k;
    }

    if (hole.basins) for (const b of hole.basins) {
      const r = (b.rot ?? 0) * DEG;
      const d = ellipse(x - b.at[0], z + b.at[1], b.rx, b.rz, Math.cos(r), Math.sin(r)) + wob * 3 * s;
      if (d < 0) h = lerp(h, planet.liquidLevel - b.depth, smooth(0, -(b.edge ?? 8) * s, d));
    }

    o.mirror = 1e3;
    if (hole.mirrors) for (const m of hole.mirrors) {
      const r = (m.rot ?? 0) * DEG, c = Math.cos(r), sn = Math.sin(r);
      const dx = x - m.at[0], dz = z + m.at[1];
      const u = dx * c + dz * sn, v = -dx * sn + dz * c;
      const qx = Math.abs(u) - m.hw, qz = Math.abs(v) - m.hl;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
      if (d < 7 * s) {
        const mh = m.h + (m.tilt ? u * m.tilt[0] - v * m.tilt[1] : 0);
        h = lerp(h, mh, smooth(7 * s, 0.2, d));
      }
      o.mirror = Math.min(o.mirror, d);
    }

    // Green pad.
    const G = hole.green;
    const gr = (G.rot ?? 0) * DEG;
    const gx = x - this.greenC.x, gz = z - this.greenC.z;
    let gd = ellipse(gx, gz, G.rx, G.rz, Math.cos(gr), Math.sin(gr));
    if (G.lobes) for (const L of G.lobes) {
      const lr = (L.rot ?? 0) * DEG;
      const d = ellipse(gx - L.at[0], gz + L.at[1], L.rx, L.rz, Math.cos(lr), Math.sin(lr));
      // Smooth union, so the waist between two lobes is a curve rather than a corner.
      const k = 3 * s, hk = clamp(0.5 + (0.5 * (d - gd)) / k, 0, 1);
      gd = lerp(d, gd, hk) - k * hk * (1 - hk);
    }
    const ang = Math.atan2(gz, gx);
    o.green = gd + (Math.sin(ang * 3 + hole.seed) * 0.06 + Math.sin(ang * 2 - hole.seed) * 0.05) * Math.min(G.rx, G.rz) * (G.wobble ?? 1);
    if (o.green < 13 * s) {
      const und = this.n2.at((gx * 0.07) / s + 3.3, (gz * 0.07) / s - 1.7) * G.bumps;
      const gh = this.greenH + gx * G.tilt[0] - gz * G.tilt[1] + und;
      h = lerp(h, gh, smooth(13 * s, 1, o.green));
    }

    o.sand = 1e3;
    if (hole.sand) for (const b of hole.sand) {
      const r = (b.rot ?? 0) * DEG;
      const d = ellipse(x - b.at[0], z + b.at[1], b.rx, b.rz, Math.cos(r), Math.sin(r)) + wob * 1.2;
      if (d < 3) {
        const m = Math.min(b.rx, b.rz);
        const clear = smooth(0.6, 2, o.green);
        h += (0.3 * smooth(3, 0.6, d) * smooth(-0.4, 0.6, d) - (b.depth ?? 1.3) * smooth(0.5, -m * 0.65, d)) * clear;
      }
      o.sand = Math.min(o.sand, d);
    }
    o.sand = Math.max(o.sand, 0.8 - o.green);

    const td = Math.hypot(x, z);
    if (td < 17) h = lerp(h, N[0].y + 0.5, smooth(17, 8, td));
    o.h = h;
    return o;
  }

  height(x: number, z: number): number { return this.sample(x, z, this.tmp).h; }
  edge(x: number, z: number): number { return this.sample(x, z, this.tmp).edge; }

  classify(o: Sample): SurfaceId {
    if (o.h < this.liquid) return 'liquid';
    if (o.green < 0) return 'green';
    if (o.tee < 0) return 'tee';
    if (o.sand < 0) return 'sand';
    if (o.mirror < 0) return 'mirror';
    if (o.fair < 0) return 'fairway';
    return o.edge < 30 * this.planet.scale ? 'rough' : 'wild';
  }
  surface(x: number, z: number): SurfaceId { return this.classify(this.sample(x, z, this.tmp)); }

  normal(x: number, z: number, out: Vec, e = 0.12): Vec {
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const l = 1 / Math.sqrt(hx * hx + hz * hz + 4 * e * e);
    out.x = -hx * l; out.z = -hz * l; out.y = 2 * e * l;
    return out;
  }
}

/** Breath of a vent at a moment: +1 at full exhale, about -0.4 at full inhale. */
export function ventBreath(v: VentDef, time: number): number {
  const s = Math.sin(((time + v.phase) / v.period) * Math.PI * 2);
  return s > 0 ? Math.sqrt(s) : s * 0.4;
}
