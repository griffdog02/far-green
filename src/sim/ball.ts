import { clamp, smooth } from './math';
import { newSample, ventBreath, type Field, type Vec } from './field';
import type { PlanetDef, SurfaceId } from './types';

export const BALL_R = 0.0213;
export const CUP_R = 0.13;
/** A rolling ball counts as in if its centre passes this close and it is slow enough. Wider than the cup, to forgive grazes. */
const LIP = CUP_R * 1.3;
const FUNNEL = CUP_R * 3;
const K = 0.01911; // 0.5 * air density * area / mass, at Earth density
const LIFT = 1.25; // exaggeration on spin, so that shaping a shot reads clearly
const MAX_T = 70;

export interface Launch {
  speed: number;
  /** Launch angle above horizontal, radians. 0 means the ball starts rolling. */
  loft: number;
  /** Heading, radians clockwise from -z. */
  dir: number;
  /** Backspin in rad/s. Negative is topspin. */
  back: number;
  /** Sidespin in rad/s. Positive curves right. */
  side: number;
}

export type HitKind = 'fracture' | 'cap' | 'flux' | 'dome' | 'bounce' | 'prop' | 'well' | 'skip' | 'splash' | 'holed' | 'rest' | 'land' | 'core' | 'shield';
export interface SimEvent { t: number; kind: HitKind; x: number; y: number; z: number; speed: number; surface: SurfaceId; core?: number }

export interface SimOptions {
  /** Hole clock at impact. Moving hazards are a function of this, so shots replay exactly. */
  clock: number;
  wind: boolean;
  vents: boolean;
  /** Stop at first contact with the ground. */
  carryOnly: boolean;
  dt: number;
  cupBonus: number;
  /** Golfer perks that change how the planet quirks treat the ball. */
  mods?: SimMods;
}
export interface SimMods {
  /** Multiplier on the impact a brittle crust can take. */
  crustTol: number;
  /** Multiplier on canopy pad restitution. */
  capBoost: number;
  /** Multiplier on flux ribbon pull. */
  fluxMul: number;
  /** Multiplier on all wind. */
  windMul: number;
  /** Altitude winds help more and hurt less. */
  jetAssist: boolean;
}
export const NO_MODS: SimMods = { crustTol: 1, capBoost: 1, fluxMul: 1, windMul: 1, jetAssist: false };
export const FULL_SIM: SimOptions = { clock: 0, wind: true, vents: true, carryOnly: false, dt: 1 / 240, cupBonus: 1 };

export interface ShotResult {
  /** x, y, z per frame at 60 Hz. */
  path: Float32Array;
  frames: number;
  duration: number;
  events: SimEvent[];
  outcome: 'rest' | 'holed' | 'liquid' | 'oob' | 'crust';
  end: Vec;
  /** Where play resumes after a penalty. */
  drop: { x: number; z: number };
  carry: number;
  total: number;
  apex: number;
  /** Boss cores the ball struck, in order. */
  cores: number[];
}

/** Advances a shot from strike to rest. Pure: the same inputs always give the same result. */
export function simulate(field: Field, from: { x: number; z: number }, L: Launch, opt: SimOptions): ShotResult {
  const P = field.planet;
  const g = P.gravity;
  const s = newSample();
  const n: Vec = { x: 0, y: 1, z: 0 };
  const path: number[] = [];
  const events: SimEvent[] = [];
  const h0 = field.height(from.x, from.z);
  let x = from.x, z = from.z, y = h0 + BALL_R;
  const cl = Math.cos(L.loft);
  const fx = Math.sin(L.dir), fz = -Math.cos(L.dir);
  let vx = fx * cl * L.speed, vz = fz * cl * L.speed, vy = Math.sin(L.loft) * L.speed;
  // Backspin turns about the right-hand vector (cos dir, 0, sin dir).
  let wx = Math.cos(L.dir) * L.back, wy = -L.side, wz = Math.sin(L.dir) * L.back;
  let grounded = L.loft <= 0;
  if (grounded) { wx = (fz * L.speed) / BALL_R; wy = 0; wz = (-fx * L.speed) / BALL_R; }
  let t = 0, frame = 0, apex = 0, carry = -1, bounces = 0, skips = 0, propHits = 0;
  let dropX = from.x, dropZ = from.z, safeT = 0;
  let outcome: ShotResult['outcome'] = 'rest';
  const ceiling = P.terrain.wildAmp * 2.6 + 30;
  const capture = 2 * CUP_R * Math.sqrt(g / (2 * BALL_R)) * 0.95 * opt.cupBonus;
  const ev = (kind: HitKind, speed: number, surface: SurfaceId) => { events.push({ t, kind, x, y, z, speed, surface }); };
  const bd = field.bounds, far = field.oob * 1.7;
  // The shield only matters while it is up, and never traps a ball that somehow starts inside it.
  const sh = field.cupOpen ? null : field.shield;
  const shield = sh && Math.hypot(from.x - sh.x, from.z - sh.z) > sh.r + 0.5 ? sh : null;
  const struck: number[] = [], cp: Vec = { x: 0, y: 0, z: 0 };
  const live = field.cores.map((_, i) => !field.broken[i]);
  const M = opt.mods ?? NO_MODS;
  const fluxed = new Set<number>(), domed = new Set<number>();
  let capHits = 0, stop = false;

  while (t < MAX_T) {
    if (t * 60 >= frame) { path.push(x, y, z); frame++; }
    const dt = grounded ? Math.max(opt.dt, 1 / 120) : opt.dt;

    if (!grounded) {
      let gMul = 1, slow = 0;
      if (opt.vents) for (let i = 0; i < field.domes.length; i++) {
        const D = field.domes[i];
        if ((x - D.x) ** 2 + (y - D.cy) ** 2 + (z - D.z) ** 2 < D.r * D.r) {
          gMul = D.grav; slow = D.drag;
          if (!domed.has(i)) { domed.add(i); ev('dome', Math.hypot(vx, vy, vz), 'wild'); }
        }
      }
      let windX = 0, windZ = 0;
      if (opt.wind && !slow) {
        const gust = 0.55 + 0.45 * clamp((y - h0) / (18 * P.scale), 0, 1.4);
        const J = field.jet, calm = J ? 0.45 : 1;
        windX = field.wind.x * gust * calm; windZ = field.wind.z * gust * calm;
        if (J) {
          const k = smooth(J.height - 3, J.height + 3, y - h0);
          let jx = J.x * k, jz = J.z * k;
          if (M.jetAssist) { const f = jx * fx + jz * fz > 0 ? 1.3 : 0.7; jx *= f; jz *= f; }
          windX += jx; windZ += jz;
        }
        windX *= M.windMul; windZ *= M.windMul;
      }
      const rx = vx - windX, rz = vz - windZ, ry = vy;
      const v = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-6;
      const w = Math.sqrt(wx * wx + wy * wy + wz * wz);
      const S = (BALL_R * w) / v;
      const q = K * P.density * v;
      const drag = q * (0.21 + 0.22 * Math.min(S, 0.6));
      let ax = -drag * rx, ay = -drag * ry - g * gMul, az = -drag * rz;
      if (w > 1) {
        const lift = (q * LIFT * (S / (2 * S + 1))) / w;
        ax += lift * (wy * rz - wz * ry);
        ay += lift * (wz * rx - wx * rz);
        az += lift * (wx * ry - wy * rx);
      }
      for (const W of field.wells) {
        const dx = W.x - x, dy = W.cy - y, dz = W.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < W.reach * W.reach) {
          const d = Math.sqrt(d2) + 1e-6;
          const a = (W.strength * (1 - d / W.reach)) / d;
          ax += dx * a; ay += dy * a; az += dz * a;
        }
      }
      if (opt.vents) for (const V of field.vents) {
        const dx = x - V.x, dz = z - V.z;
        const r2 = (dx * dx + dz * dz) / (V.r * V.r);
        const up = (y - V.base) / V.height;
        if (r2 < 1 && up < 1 && up > -0.1) {
          ay += V.lift * ventBreath(V, opt.clock + t) * (1 - r2 * r2) * (1 - Math.max(0, up) * 0.6);
        }
      }
      if (opt.vents) for (let i = 0; i < field.ribbons.length; i++) {
        const R = field.ribbons[i];
        const px = x - R.ax, py = y - R.ay, pz = z - R.az;
        const t = clamp(px * R.dx + py * R.dy + pz * R.dz, 0, R.len);
        const cx = R.ax + R.dx * t - x, cy = R.ay + R.dy * t - y, cz = R.az + R.dz * t - z;
        const d = Math.sqrt(cx * cx + cy * cy + cz * cz);
        if (d < R.r && t > 0 && t < R.len) {
          const k = (1 - (d / R.r) ** 2) * R.accel * M.fluxMul, c = (0.6 * k) / R.r;
          ax += R.dx * k + cx * c; ay += R.dy * k + cy * c; az += R.dz * k + cz * c;
          if (!fluxed.has(i)) { fluxed.add(i); ev('flux', Math.hypot(vx, vy, vz), 'wild'); }
        }
      }
      vx += ax * dt; vy += ay * dt; vz += az * dt;
      if (slow) { const k = Math.exp(-dt * slow); vx *= k; vy *= k; vz *= k; }
      const prevY = y;
      x += vx * dt; y += vy * dt; z += vz * dt;
      if (vy < 0) for (const C of field.caps) {
        if (prevY < C.cy || y >= C.cy || capHits >= 8 || Math.hypot(x - C.x, z - C.z) >= C.r) continue;
        y = C.cy;
        if (opt.carryOnly) { if (carry < 0) carry = Math.hypot(x - from.x, z - from.z); ev('land', 0, 'wild'); stop = true; break; }
        capHits++;
        ev('cap', -vy, 'wild');
        vy = -vy * C.e * M.capBoost + (capHits < 4 ? 1.5 : 0); vx *= 0.97; vz *= 0.97;
      }
      if (stop) break;
      const decay = 1 - dt / 22;
      wx *= decay; wy *= decay; wz *= decay;
      t += dt;
      if (y - h0 > apex) apex = y - h0;

      if (y < h0 + ceiling || y < ceiling) {
        field.sample(x, z, s);
        if (t - safeT > 0.04 && s.h > field.liquid + 0.25 && s.edge < field.oob && !field.crustAt(x, z)) { safeT = t; dropX = x; dropZ = z; }
        if (s.h < field.liquid && y < field.liquid) {
          const flat = Math.hypot(vx, vz);
          y = field.liquid;
          if (carry < 0) {
            carry = Math.hypot(x - from.x, z - from.z);
            if (opt.carryOnly) { ev('land', 0, 'liquid'); break; }
          }
          if (flat > 14 && -vy / flat < 0.24 && skips < 5) {
            // A flat, fast ball skips off the surface.
            skips++; ev('skip', flat, 'liquid');
            vy = -vy * 0.62; vx *= 0.8; vz *= 0.8; wx *= 0.5; wz *= 0.5;
          } else { ev('splash', Math.hypot(flat, vy), 'liquid'); outcome = 'liquid'; break; }
        } else if (y - BALL_R < s.h) {
          y = s.h + BALL_R;
          const surf = field.classify(s);
          if (carry < 0 && t > 0.1) {
            carry = Math.hypot(x - from.x, z - from.z);
            if (opt.carryOnly) { ev('land', 0, surf); break; }
          }
          if (vy < 0 && field.cupOpen && Math.hypot(x - field.pin.x, z - field.pin.z) < CUP_R * 0.75) {
            ev('holed', Math.hypot(vx, vy, vz), 'green'); outcome = 'holed'; break;
          }
          field.normal(x, z, n);
          const props = P.surfaces[surf];
          const vn = vx * n.x + vy * n.y + vz * n.z;
          if (vn < 0) {
            const lim = field.crust.length ? field.crustAt(x, z) : 0;
            if (lim && surf !== 'green' && -vn > lim * M.crustTol) { ev('fracture', -vn, surf); outcome = 'crust'; break; }
            const e = props.e * (1 - 0.4 * clamp(-vn / 40, 0, 1));
            [vx, vy, vz, wx, wy, wz] = strike(vx, vy, vz, wx, wy, wz, n, vn, e, props.mu);
            // Soft ground holds a landing ball: it loses some of its run, more the harder it comes down.
            const hold = props.grip * clamp(-vn / 6, 0.25, 1);
            const vt = vx * n.x + vy * n.y + vz * n.z;
            vx = (vx - vt * n.x) * (1 - hold) + vt * n.x; vy = (vy - vt * n.y) * (1 - hold) + vt * n.y; vz = (vz - vt * n.z) * (1 - hold) + vt * n.z;
            bounces++;
            if (-vn > 0.6) ev('bounce', -vn, surf);
            const out = e * -vn;
            if ((out * out) / (2 * g) < 0.035 || bounces > 60) {
              grounded = true;
              const r = vx * n.x + vy * n.y + vz * n.z;
              vx -= r * n.x; vy -= r * n.y; vz -= r * n.z;
            }
          }
        }
      }
    } else {
      field.sample(x, z, s);
      const surf = field.classify(s);
      if (surf === 'liquid') { ev('splash', Math.hypot(vx, vz), 'liquid'); outcome = 'liquid'; break; }
      if (s.h > field.liquid + 0.25 && s.edge < field.oob) { dropX = x; dropZ = z; }
      const props = P.surfaces[surf];
      field.normal(x, z, n);
      const N = g * n.y;
      let tx = N * n.x, ty = N * n.y - g, tz = N * n.z; // gravity along the slope
      // The ground falls away slightly into the cup, so a ball that grazes the edge is drawn in.
      const cx = field.pin.x - x, cz = field.pin.z - z, cd = Math.hypot(cx, cz);
      if (cd < FUNNEL && cd > 1e-4) { const a = g * 0.16 * (1 - cd / FUNNEL); tx += (cx / cd) * a; tz += (cz / cd) * a; }
      // Slip velocity of the contact point: v + w x (-R n).
      const ux = vx - BALL_R * (wy * n.z - wz * n.y);
      const uy = vy - BALL_R * (wz * n.x - wx * n.z);
      const uz = vz - BALL_R * (wx * n.y - wy * n.x);
      const u = Math.sqrt(ux * ux + uy * uy + uz * uz);
      const resist = props.roll * N * dt;
      const sliding = u > 0.06;
      if (sliding) {
        const j = Math.min(props.mu * N * dt, (2 / 7) * u) / u;
        const jx = -ux * j, jy = -uy * j, jz = -uz * j;
        vx += jx + tx * dt; vy += jy + ty * dt; vz += jz + tz * dt;
        const c = -2.5 / BALL_R;
        wx += c * (n.y * jz - n.z * jy); wy += c * (n.z * jx - n.x * jz); wz += c * (n.x * jy - n.y * jx);
        // Long grass also robs a slipping ball of its spin.
        const wk = 1 - Math.min(1, props.roll * 2.2 * dt);
        wx *= wk; wy *= wk; wz *= wk;
      } else {
        vx += (5 / 7) * tx * dt; vy += (5 / 7) * ty * dt; vz += (5 / 7) * tz * dt;
      }
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const slope = Math.sqrt(tx * tx + ty * ty + tz * tz) * (5 / 7);
      if (!sliding && sp <= resist * 1.5 && slope <= props.roll * N) { ev('rest', 0, surf); break; }
      const keep = sp > 1e-6 ? Math.max(0, 1 - resist / sp) : 0;
      vx *= keep; vy *= keep; vz *= keep;
      if (!sliding) {
        wx = (n.y * vz - n.z * vy) / BALL_R; wy = (n.z * vx - n.x * vz) / BALL_R; wz = (n.x * vy - n.y * vx) / BALL_R;
      }
      const px = x, pz = z;
      x += vx * dt; z += vz * dt;
      const fall = y + vy * dt;
      const h = field.height(x, z) + BALL_R;
      t += dt;
      if (fall - h > 0.03) { grounded = false; y = fall; } else {
        y = h;
        field.normal(x, z, n);
        const r = vx * n.x + vy * n.y + vz * n.z;
        vx -= r * n.x; vy -= r * n.y; vz -= r * n.z;
      }
      // Closest approach to the cup during this step.
      const sx = x - px, sz = z - pz, l2 = sx * sx + sz * sz;
      const k = l2 > 1e-12 ? clamp(((field.pin.x - px) * sx + (field.pin.z - pz) * sz) / l2, 0, 1) : 0;
      const miss = Math.hypot(px + sx * k - field.pin.x, pz + sz * k - field.pin.z);
      if (miss < LIP && field.cupOpen) {
        const v = Math.hypot(vx, vz);
        if (v < capture * 1.25 * Math.sqrt(1 - (miss / LIP) ** 2)) {
          x = field.pin.x; z = field.pin.z;
          ev('holed', v, 'green'); outcome = 'holed'; break;
        }
      }
    }

    // Objects.
    for (const C of field.colliders) {
      let nx = 0, ny = 0, nz = 0, depth = 0;
      if (C.t === 'box') {
        const dx = x - C.x, dy = y - C.y, dz = z - C.z;
        const oy = C.hy + BALL_R - Math.abs(dy);
        if (oy <= 0) continue;
        const lx = dx * C.c - dz * C.s, lz = dx * C.s + dz * C.c;
        const ox = C.hx + BALL_R - Math.abs(lx), oz = C.hz + BALL_R - Math.abs(lz);
        if (ox <= 0 || oz <= 0) continue;
        if (oy < ox && oy < oz) { ny = Math.sign(dy) || 1; depth = oy; } else {
          let ax = 0, az = 0;
          if (ox < oz) { ax = Math.sign(lx) || 1; depth = ox; } else { az = Math.sign(lz) || 1; depth = oz; }
          nx = ax * C.c + az * C.s; nz = -ax * C.s + az * C.c;
        }
      } else if (C.t === 'cyl') {
        if (y < C.y0 || y > C.y1) continue;
        const dx = x - C.x, dz = z - C.z, d = Math.sqrt(dx * dx + dz * dz);
        depth = C.r + BALL_R - d;
        if (depth <= 0 || d < 1e-6) continue;
        nx = dx / d; nz = dz / d;
      } else {
        const dx = x - C.x, dy = y - C.y, dz = z - C.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        depth = C.r + BALL_R - d;
        if (depth <= 0 || d < 1e-6) continue;
        nx = dx / d; ny = dy / d; nz = dz / d;
      }
      x += nx * depth; y += ny * depth; z += nz * depth;
      const vn = vx * nx + vy * ny + vz * nz;
      if (vn >= 0) continue;
      [vx, vy, vz, wx, wy, wz] = strike(vx, vy, vz, wx, wy, wz, { x: nx, y: ny, z: nz }, vn, 0.55, 0.2);
      if (++propHits < 24) ev(C.t === 'ball' ? 'well' : 'prop', -vn, 'wild');
      // A ball settling on top of an object comes off it rather than hanging there.
      if (ny > 0.5 && -vn < 1) { vx += fx * 1.5; vz += fz * 1.5; vy += 0.8; grounded = false; }
    }

    // Boss cores: a struck core shatters and the ball falls away from it, slowed.
    for (let i = 0; i < live.length; i++) {
      if (!live[i]) continue;
      field.coreAt(i, opt.clock + t, cp);
      const C = field.cores[i], dx = x - cp.x, dy = y - cp.y, dz = z - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= C.r + BALL_R || d < 1e-6) continue;
      const nx = dx / d, ny = dy / d, nz = dz / d, vn = vx * nx + vy * ny + vz * nz;
      x = cp.x + nx * (C.r + BALL_R); y = cp.y + ny * (C.r + BALL_R); z = cp.z + nz * (C.r + BALL_R);
      if (vn < 0) [vx, vy, vz, wx, wy, wz] = strike(vx, vy, vz, wx, wy, wz, { x: nx, y: ny, z: nz }, vn, 0.3, 0.3);
      vx *= 0.5; vz *= 0.5; grounded = false;
      live[i] = false; struck.push(i);
      events.push({ t, kind: 'core', x, y, z, speed: Math.abs(vn), surface: 'wild', core: i });
    }
    if (shield) {
      const dx = x - shield.x, dy = y - shield.y, dz = z - shield.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < shield.r + BALL_R && d > 1e-6) {
        const nx = dx / d, ny = dy / d, nz = dz / d;
        x = shield.x + nx * (shield.r + BALL_R); y = shield.y + ny * (shield.r + BALL_R); z = shield.z + nz * (shield.r + BALL_R);
        const vn = vx * nx + vy * ny + vz * nz;
        if (vn < 0) {
          [vx, vy, vz, wx, wy, wz] = strike(vx, vy, vz, wx, wy, wz, { x: nx, y: ny, z: nz }, vn, 0.45, 0.15);
          if (-vn > 0.8 && ++propHits < 24) ev('shield', -vn, 'wild');
        }
        // The dome sheds the ball outwards rather than letting it sit on top.
        const h = Math.hypot(nx, nz) || 1;
        vx += (nx / h) * 1.2; vz += (nz / h) * 1.2;
        grounded = false;
      }
    }

    if (x < bd.x0 - far || x > bd.x1 + far || z < bd.z0 - far || z > bd.z1 + far) { outcome = 'oob'; break; }
  }

  if (outcome === 'rest' && !opt.carryOnly && field.edge(x, z) > field.oob) outcome = 'oob';
  path.push(x, y, z);
  const total = Math.hypot(x - from.x, z - from.z);
  return {
    path: new Float32Array(path), frames: path.length / 3, duration: t, events, outcome,
    end: { x, y, z }, drop: opt.carryOnly ? from : safeDrop(field, from, dropX, dropZ),
    carry: carry < 0 ? total : carry, total, apex, cores: struck,
  };
}

/** Collision with a surface of normal n: restitution plus a friction impulse that trades spin for speed. */
function strike(
  vx: number, vy: number, vz: number, wx: number, wy: number, wz: number,
  n: Vec, vn: number, e: number, mu: number,
): [number, number, number, number, number, number] {
  const tx = vx - vn * n.x, ty = vy - vn * n.y, tz = vz - vn * n.z;
  const ux = tx - BALL_R * (wy * n.z - wz * n.y);
  const uy = ty - BALL_R * (wz * n.x - wx * n.z);
  const uz = tz - BALL_R * (wx * n.y - wy * n.x);
  const u = Math.sqrt(ux * ux + uy * uy + uz * uz) + 1e-9;
  const j = Math.min(mu * (1 + e) * -vn, (2 / 7) * u) / u;
  const jx = -ux * j, jy = -uy * j, jz = -uz * j;
  const c = -2.5 / BALL_R;
  return [
    tx + jx - e * vn * n.x, ty + jy - e * vn * n.y, tz + jz - e * vn * n.z,
    wx + c * (n.y * jz - n.z * jy), wy + c * (n.z * jx - n.x * jz), wz + c * (n.x * jy - n.y * jx),
  ];
}

/** Walks back from the crossing point towards the previous lie until the ground is dry, legal and fairly flat. */
function safeDrop(field: Field, from: { x: number; z: number }, x: number, z: number) {
  const s = newSample(), n: Vec = { x: 0, y: 1, z: 0 };
  const dx = from.x - x, dz = from.z - z, d = Math.hypot(dx, dz);
  const step = 1.5 * field.planet.scale;
  for (let k = step; k < d; k += step) {
    const px = x + (dx / d) * k, pz = z + (dz / d) * k;
    field.sample(px, pz, s);
    const h = s.h;
    if (h < field.liquid + 0.4 || s.edge > field.oob * 0.8 || s.sand < 0.5 || field.crustAt(px, pz)) continue;
    if (field.normal(px, pz, n).y > 0.95 && !blocked(field, px, h, pz)) return { x: px, z: pz };
  }
  return { x: from.x, z: from.z };
}

function blocked(field: Field, x: number, y: number, z: number): boolean {
  return field.colliders.some((C) => {
    if (C.t === 'ball' && C.y - C.r > y + 2) return false;
    const r = C.t === 'box' ? Math.hypot(C.hx, C.hz) : C.r;
    return Math.hypot(C.x - x, C.z - z) < r + 1.2;
  });
}

/** Distance over flat ground in still air. Used to space the bag and label clubs. */
export function flatCarry(planet: PlanetDef, L: Launch): { carry: number; apex: number; time: number } {
  let x = 0, y = 0.02, vx = Math.cos(L.loft) * L.speed, vy = Math.sin(L.loft) * L.speed, w = L.back, t = 0, apex = 0;
  const dt = 1 / 120;
  while (y > 0 && t < 60) {
    const v = Math.hypot(vx, vy) + 1e-6, S = (BALL_R * Math.hypot(w, L.side)) / v, q = K * planet.density * v;
    const drag = q * (0.21 + 0.22 * Math.min(S, 0.6));
    const lift = ((q * LIFT) / (2 * S + 1)) * ((BALL_R * w) / v);
    vx += (-drag * vx - lift * vy) * dt;
    vy += (-drag * vy + lift * vx - planet.gravity) * dt;
    x += vx * dt; y += vy * dt; w *= 1 - dt / 22; t += dt;
    if (y > apex) apex = y;
  }
  return { carry: x, apex, time: t };
}
