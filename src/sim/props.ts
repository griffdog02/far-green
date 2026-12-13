import { DEG, rng } from './math';
import type { HoleDef, PlanetDef, PropDef } from './types';

/** Collision shapes in world space. Boxes are yaw-rotated and stored by centre. */
export type Collider =
  | { t: 'box'; x: number; y: number; z: number; hx: number; hy: number; hz: number; c: number; s: number }
  | { t: 'cyl'; x: number; z: number; r: number; y0: number; y1: number }
  | { t: 'ball'; x: number; y: number; z: number; r: number };

export interface PlacedProp { kind: PropDef['kind']; x: number; y: number; z: number; yaw: number; w: number; h: number; d: number }

export const PROP_SIZE: Record<PropDef['kind'], [number, number, number]> = {
  monolith: [6, 26, 2], frame: [24, 20, 1.6], stairs: [4, 8, 12], lamp: [0.3, 7, 0.3], door: [1.3, 2.5, 0.4],
  house: [9, 6, 8], booth: [1.6, 2.6, 1.6], lung: [9, 16, 9], stalk: [0.7, 20, 0.7], bench: [2, 0.5, 0.6],
  tripod: [0.8, 1.6, 0.8],
};

/** Turns authored and scattered props into world placements. `ground` is the terrain height function. */
export function placeProps(
  hole: HoleDef, planet: PlanetDef,
  ground: (x: number, z: number) => number,
  edge: (x: number, z: number) => number,
): PlacedProp[] {
  const out: PlacedProp[] = [];
  const put = (p: PropDef) => {
    const x = p.at[0], z = -p.at[1];
    const [w, h, d] = p.size ?? PROP_SIZE[p.kind];
    out.push({ kind: p.kind, x, z, y: ground(x, z) + (p.y ?? 0), yaw: -(p.rot ?? 0) * DEG, w, h, d });
  };
  hole.props?.forEach(put);

  // Seeded scatter beyond the fairway, so every machine builds the same world.
  const r = rng(hole.seed * 7919 + 13);
  const s = planet.scale;
  const len = hole.line[hole.line.length - 1][1];
  const bend = hole.line.reduce((m, p) => m + p[0], 0) / hole.line.length;
  const fen = planet.terrain.kind === 'fen', sc = planet.scatter;
  const stalky = sc ? sc.prop === 'stalk' : fen;
  const count = sc?.count ?? (fen ? 110 : 26);
  for (let i = 0, guard = 0; i < count && guard < count * 12; guard++) {
    const f = (r() * 1.3 - 0.12) * len + (r() - 0.5) * 20;
    const x = bend + (r() * 2 - 1) * 190 * s;
    const size = r(), rot = r();
    const e = edge(x, -f);
    if (e < (stalky ? 16 : 45) * s || e > 210 * s) continue;
    if (stalky) {
      if (ground(x, -f) < planet.liquidLevel - 3) continue;
      put({ kind: 'stalk', at: [x, f], rot: rot * 360, size: [0.5 + size * 0.5, 9 + size * 20, 0.5 + size * 0.5] });
    } else {
      if (fen && ground(x, -f) < planet.liquidLevel - 1) continue;
      put({ kind: 'monolith', at: [x, f], rot: rot > 0.5 ? 0 : 90, size: [3 + size * 12, 14 + size * size * 90, 1.5 + size * 2.5], y: sc?.lift ? sc.lift + size * 20 : -4 });
    }
    i++;
  }
  return out;
}

export function collidersFor(p: PlacedProp): Collider[] {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  // Local to world, matching a three.js rotation.y of yaw.
  const box = (lx: number, ly: number, lz: number, w: number, h: number, d: number): Collider => ({
    t: 'box', x: p.x + lx * c + lz * s, y: p.y + ly + h / 2, z: p.z - lx * s + lz * c,
    hx: w / 2, hy: h / 2, hz: d / 2, c, s,
  });
  const { w, h, d } = p;
  switch (p.kind) {
    case 'monolith': case 'door': case 'booth': case 'bench': return [box(0, 0, 0, w, h, d)];
    case 'house': return [box(0, 0, 0, w, h * 0.62, d), box(0, h * 0.62, 0, w, h * 0.2, d * 0.6)];
    case 'frame': return [box(-w / 2 + d / 2, 0, 0, d, h, d), box(w / 2 - d / 2, 0, 0, d, h, d), box(0, h - d, 0, w, d, d)];
    case 'stairs': {
      const n = 4;
      return Array.from({ length: n }, (_, i) => box(0, 0, d / 2 - (i + 0.5) * (d / n), w, (h * (i + 1)) / n, d / n));
    }
    case 'lamp': case 'stalk': case 'tripod':
      return [{ t: 'cyl', x: p.x, z: p.z, r: Math.max(0.14, w / 2), y0: p.y - 1, y1: p.y + h }];
    case 'lung': return [{ t: 'cyl', x: p.x, z: p.z, r: w * 0.36, y0: p.y - 2, y1: p.y + h }];
  }
}
