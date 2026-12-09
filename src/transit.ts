import * as THREE from 'three';
import { glow } from './render/atmo';
import { Ship } from './render/ship';
import type { Field } from './sim/field';
import { clamp, rng } from './sim/math';

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
type Surface = (x: number, z: number) => number;

function disposeAll(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  });
  g.removeFromParent();
}

/**
 * Signal motes scattered along the way to the ball. Collecting them charges a Glimpse, so the flight is worth flying
 * rather than skipping.
 */
export class Motes {
  readonly group = new THREE.Group();
  private items: { mesh: THREE.Mesh; p: V3; taken: number }[] = [];
  private r: number;

  constructor(from: V3, to: { x: number; z: number }, surface: Surface, scale: number, color: string, seed: number) {
    const R = rng(seed), d = Math.hypot(to.x - from.x, to.z - from.z);
    const n = clamp(Math.round(d / (17 * scale)), 3, 16);
    const fx = (to.x - from.x) / d, fz = (to.z - from.z) / d;
    this.r = 3.2 * Math.max(1, scale);
    const geo = new THREE.OctahedronGeometry(0.55 * Math.max(1, scale * 0.8), 0);
    const mat = glow(color, 3.4);
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.6) / (n + 0.4)) * d;
      // Weave across the direct line, wider in the middle of the trip, so collecting them all takes some flying.
      const side = Math.sin(i * 1.7 + seed) * Math.sin((Math.PI * (i + 0.5)) / n) * 16 * scale;
      const x = from.x + fx * t - fz * side, z = from.z + fz * t + fx * side;
      const y = surface(x, z) + (2.6 + 3.5 * R()) * Math.max(1, scale * 0.8);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      this.group.add(m);
      this.items.push({ mesh: m, p: V(x, y, z), taken: 0 });
    }
  }

  get total() { return this.items.length; }

  /** Returns how many were collected this frame. */
  update(dt: number, time: number, ship: V3): number {
    let got = 0;
    for (const m of this.items) {
      if (m.taken) {
        m.taken += dt;
        m.mesh.scale.setScalar(Math.max(0.001, 1 + m.taken * 5) * Math.max(0, 1 - m.taken * 3));
        m.mesh.position.y += dt * 6;
        if (m.taken > 0.4) m.mesh.visible = false;
        continue;
      }
      m.mesh.rotation.set(time * 1.3, time * 0.9 + m.p.x, 0);
      m.mesh.position.y = m.p.y + Math.sin(time * 2 + m.p.z) * 0.3;
      if (m.mesh.position.distanceTo(ship) < this.r) { m.taken = 1e-3; got++; }
    }
    return got;
  }

  dispose() { disposeAll(this.group); }
}

interface Gate { p: V3; n: V3; r: number; mesh: THREE.Group; state: 0 | 1 | 2 }
interface Obstacle { mesh: THREE.Object3D; p: V3; r: number; alive: boolean; phase: number; dying: number }
interface Bolt { mesh: THREE.Mesh; p: V3; v: V3; life: number; mine: boolean }
export type RaceEvent = 'count' | 'go' | 'gate' | 'miss' | 'crash' | 'shatter' | 'fire' | 'enemyFire' | 'stunRival' | 'stunned' | 'rivalDone' | 'finish';

export interface RaceInput { fwd: number; turn: number; lift: number; boost: boolean }

/**
 * A run to the next tee against the host, flown over the hole about to be played. Gates mark the line, obstacles sit
 * across it, both ships carry a gun that stuns the other, and boost is limited.
 */
export class Race {
  readonly group = new THREE.Group();
  readonly rival: Ship;
  readonly gates: Gate[] = [];
  readonly top: number;
  next = 0;
  /** Negative while counting down: long enough to read the host's opening line. */
  time = -6;
  energy = 1;
  penalty = 0;
  stunned = 0;
  rivalStun = 0;
  rivalTime: number | null = null;
  finished: { won: boolean; mine: number; theirs: number } | null = null;
  readonly start: { p: V3; yaw: number };

  private curve: V3[] = [];
  private cum: number[] = [];
  private length = 0;
  private rivalS = 0;
  private playerS = 0;
  private pIdx = 0;
  private obstacles: Obstacle[] = [];
  private bolts: Bolt[] = [];
  private reload = 0;
  private rivalReload = 3;
  private lastBeat = 4;
  private R: () => number;
  private boltGeo: THREE.BufferGeometry;
  private boltMine: THREE.Material;
  private boltTheirs: THREE.Material;
  private scale: number;

  constructor(field: Field, private surface: Surface, accent: string, coat: string, glowCol: string) {
    const s = field.planet.scale, fen = field.planet.terrain.kind === 'fen';
    this.scale = s;
    this.R = rng(field.hole.seed + 7);
    this.top = 30 + 16 * s;
    this.rival = new Ship({ hull: coat, light: accent });
    this.group.add(this.rival.root);

    // The route runs backwards over the hole, from beyond the green to the tee.
    const rev = [...field.nodes].reverse().map((n) => V(n.x, 0, n.z));
    const out = rev[0].clone().sub(rev[Math.min(6, rev.length - 1)]).setY(0).normalize();
    const route = [rev[0].clone().addScaledVector(out, 170 * s), ...rev];
    const at = (d: number) => {
      let acc = 0;
      for (let i = 0; i < route.length - 1; i++) {
        const l = route[i].distanceTo(route[i + 1]);
        if (acc + l >= d) return route[i].clone().lerp(route[i + 1], (d - acc) / l);
        acc += l;
      }
      return route[route.length - 1].clone();
    };
    let total = 0;
    for (let i = 0; i < route.length - 1; i++) total += route[i].distanceTo(route[i + 1]);
    const finishAt = total - 24 * s, gap = 82 * s;
    const count = Math.max(3, Math.round(finishAt / gap));
    const ctrl: V3[] = [];
    const lift = (p: V3, k: number) => p.setY(this.groundAround(p.x, p.z, 6 * s) + k * s);
    ctrl.push(lift(at(0), 16));
    for (let i = 1; i <= count; i++) {
      const d = (finishAt * i) / count;
      const p = at(d), q = at(Math.min(total, d + 4)), f = q.sub(p).setY(0).normalize();
      const last = i === count;
      const side = last ? 0 : Math.sin(i * 1.9 + field.hole.seed) * 13 * s;
      p.x += -f.z * side; p.z += f.x * side;
      lift(p, last ? 5 : 5 + 4 * (0.5 + 0.5 * Math.sin(i * 2.7)));
      ctrl.push(p);
    }
    // Sample the line smoothly; the rival flies it and the gates sit on it.
    const cr = (a: V3, b: V3, c: V3, d: V3, t: number) => V(
      0.5 * (2 * b.x + (c.x - a.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t * t + (3 * b.x - a.x - 3 * c.x + d.x) * t * t * t),
      0.5 * (2 * b.y + (c.y - a.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t * t + (3 * b.y - a.y - 3 * c.y + d.y) * t * t * t),
      0.5 * (2 * b.z + (c.z - a.z) * t + (2 * a.z - 5 * b.z + 4 * c.z - d.z) * t * t + (3 * b.z - a.z - 3 * c.z + d.z) * t * t * t),
    );
    const get = (i: number) => ctrl[clamp(i, 0, ctrl.length - 1)];
    for (let i = 0; i < ctrl.length - 1; i++) {
      for (let k = 0; k < 24; k++) {
        const p = cr(get(i - 1), get(i), get(i + 1), get(i + 2), k / 24);
        p.y = Math.max(p.y, this.groundAround(p.x, p.z, 4 * s) + 3.5 * s);
        this.curve.push(p);
      }
    }
    this.curve.push(ctrl[ctrl.length - 1].clone());
    this.cum.push(0);
    for (let i = 1; i < this.curve.length; i++) this.cum.push(this.cum[i - 1] + this.curve[i].distanceTo(this.curve[i - 1]));
    this.length = this.cum[this.cum.length - 1];

    // Gates.
    const ringMat = (c: string, p: number) => glow(c, p, { transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 1; i < ctrl.length; i++) {
      const idx = i * 24 >= this.curve.length ? this.curve.length - 1 : i * 24;
      const p = this.curve[idx], n = this.curve[Math.min(idx + 1, this.curve.length - 1)].clone().sub(this.curve[Math.max(0, idx - 1)]).normalize();
      const last = i === ctrl.length - 1;
      const r = (last ? 16 : 6.5) * s + 2;
      const g = new THREE.Group();
      g.position.copy(p);
      g.lookAt(p.clone().add(n));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.16 * s + 0.08, 8, 72), ringMat(last ? '#ffffff' : glowCol, 2.2));
      g.add(ring);
      for (let k = 0; k < 4; k++) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.25 * s + 0.1, r * 0.22, 0.25 * s + 0.1), ringMat(accent, 2.6));
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        t.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
        t.rotation.z = a + Math.PI / 2;
        g.add(t);
      }
      this.group.add(g);
      this.gates.push({ p: p.clone(), n, r, mesh: g, state: 0 });
    }

    // Obstacles across the line between gates.
    const glass = fen ? null : glow('#cfefff', 0.9, { transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const frame = glow(fen ? '#3fe0c0' : '#e8f6ff', 2.4);
    for (let i = 0; i < ctrl.length - 2; i++) {
      for (const f of [0.38, 0.7]) {
        const k = Math.floor((i + f) * 24), c = this.curve[k], d = this.curve[k + 1].clone().sub(c).setY(0).normalize();
        const off = (this.R() - 0.5) * 11 * s;
        const p = c.clone().add(V(-d.z * off, (this.R() - 0.4) * 3 * s, d.x * off));
        let mesh: THREE.Object3D, r: number;
        if (fen) {
          // Drifters: soft lights with a dark heart.
          const m = new THREE.Group();
          const shell = new THREE.Mesh(new THREE.SphereGeometry(1.7 * s + 0.6, 20, 14), glow('#3fe0c0', 1.1, { transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
          const core = new THREE.Mesh(new THREE.SphereGeometry(0.6 * s + 0.2, 14, 10), frame.clone());
          for (let t = 0; t < 5; t++) {
            const tend = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.01, 4 * s, 4).translate(0, -2 * s, 0), frame.clone());
            tend.position.set(Math.cos(t * 1.26) * 0.9 * s, -0.6 * s, Math.sin(t * 1.26) * 0.9 * s);
            m.add(tend);
          }
          m.add(shell, core);
          mesh = m; r = 2.3 * s + 0.6;
        } else {
          // Panes: tall sheets of glass turning slowly in place.
          const m = new THREE.Group();
          const w = 6 * s, h = 8 * s;
          m.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass!.clone()));
          for (const [x, y, sx, sy] of [[0, h / 2, w, 0.12], [0, -h / 2, w, 0.12], [w / 2, 0, 0.12, h], [-w / 2, 0, 0.12, h]]) {
            const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.12), frame.clone());
            b.position.set(x, y, 0);
            m.add(b);
          }
          mesh = m; r = 3.4 * s;
        }
        mesh.position.copy(p);
        this.group.add(mesh);
        this.obstacles.push({ mesh, p, r, alive: true, phase: this.R() * 6, dying: 0 });
      }
    }
    glass?.dispose();
    frame.dispose();

    this.boltGeo = new THREE.BoxGeometry(0.16, 0.16, 3.2);
    this.boltMine = glow('#ffffff', 4);
    this.boltTheirs = glow(accent, 4);

    // Both ships start side by side behind the first gate.
    const c0 = this.curve[0], dir = this.curve[6].clone().sub(c0).setY(0).normalize(), right = V(-dir.z, 0, dir.x);
    const yaw = Math.atan2(-dir.x, -dir.z);
    this.start = { p: c0.clone().addScaledVector(right, -4 * s), yaw };
    this.rival.park(c0.x + right.x * 4 * s, c0.y, c0.z + right.z * 4 * s, yaw);
  }

  /** Highest ground in a small cross around a point, so the line clears ridges. */
  private groundAround(x: number, z: number, r: number) {
    const g = this.surface;
    return Math.max(g(x, z), g(x + r, z), g(x - r, z), g(x, z + r), g(x, z - r));
  }

  private pointAt(d: number): { p: V3; t: V3 } {
    d = clamp(d, 0, this.length);
    let lo = 0, hi = this.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= d) lo = m; else hi = m; }
    const u = (d - this.cum[lo]) / Math.max(1e-6, this.cum[hi] - this.cum[lo]);
    return { p: this.curve[lo].clone().lerp(this.curve[hi], u), t: this.curve[hi].clone().sub(this.curve[lo]).normalize() };
  }

  /** Distance along the line nearest the ship, searched near where it last was. */
  private progress(p: V3) {
    let best = Infinity;
    const a = Math.max(0, this.pIdx - 30), b = Math.min(this.curve.length - 1, this.pIdx + 60);
    for (let i = a; i <= b; i++) { const d = this.curve[i].distanceToSquared(p); if (d < best) { best = d; this.pIdx = i; } }
    return this.cum[this.pIdx];
  }

  /** What the player sees on screen: their place in the race. */
  get standing() {
    const gap = this.playerS - this.rivalS;
    return { gate: Math.min(this.next + 1, this.gates.length), gates: this.gates.length, ahead: gap >= 0, gap: Math.abs(gap) };
  }

  /** Limits the input while counting down or shaken, and drains boost. */
  input(raw: RaceInput, dt: number): RaceInput {
    if (this.time < 0 || this.finished) return { fwd: this.finished ? 0.2 : 0, turn: 0, lift: 0, boost: false };
    const boost = raw.boost && this.energy > 0.02 && raw.fwd > 0;
    this.energy = clamp(this.energy + (boost ? -0.3 : 0.045) * dt, 0, 1);
    if (this.stunned > 0) return { fwd: raw.fwd * 0.3, turn: raw.turn * 0.4, lift: raw.lift, boost: false };
    return { ...raw, boost };
  }

  fire(ship: Ship): boolean {
    if (this.time < 0 || this.finished || this.reload > 0 || this.stunned > 0) return false;
    this.reload = 0.55;
    const f = V(-Math.sin(ship.yaw), 0, -Math.cos(ship.yaw));
    const from = ship.root.position.clone().addScaledVector(f, 3).add(V(0, 0.3, 0));
    // A little help: lock on to the rival if it is roughly ahead.
    const to = this.rival.root.position.clone().sub(from);
    if (to.length() < 160 * this.scale && to.clone().setY(0).normalize().dot(f) > 0.92) f.copy(to.normalize());
    this.shoot(from, f, true, ship.vel);
    return true;
  }

  private shoot(from: V3, dir: V3, mine: boolean, carry: V3) {
    const m = new THREE.Mesh(this.boltGeo, mine ? this.boltMine : this.boltTheirs);
    m.position.copy(from);
    m.lookAt(from.clone().add(dir));
    this.group.add(m);
    this.bolts.push({ mesh: m, p: from.clone(), v: dir.clone().multiplyScalar(this.top * 2.8).add(carry), life: 1.5, mine });
  }

  update(dt: number, clock: number, ship: Ship): RaceEvent[] {
    const ev: RaceEvent[] = [], s = this.scale, me = ship.root.position;
    const before = this.time;
    this.time += dt;
    if (this.time < 0) {
      const beat = Math.ceil(-this.time);
      if (beat !== this.lastBeat && beat <= 3) { this.lastBeat = beat; ev.push('count'); }
      ship.root.position.copy(this.start.p); ship.yaw = this.start.yaw; ship.vel.set(0, 0, 0);
      this.rival.update(dt, clock);
      return ev;
    }
    if (before < 0) ev.push('go');
    this.reload -= dt; this.rivalReload -= dt;
    this.stunned = Math.max(0, this.stunned - dt);
    this.rivalStun = Math.max(0, this.rivalStun - dt);
    this.playerS = this.progress(me);

    // Gates: crossing a gate's plane counts, inside the ring or not.
    while (this.next < this.gates.length && !this.finished) {
      const g = this.gates[this.next];
      const side = me.clone().sub(g.p).dot(g.n);
      if (side < 0) break;
      const off = me.clone().sub(g.p);
      const radial = off.addScaledVector(g.n, -off.dot(g.n)).length();
      const last = this.next === this.gates.length - 1;
      if (radial < g.r) {
        g.state = 1;
        if (!last) { ev.push('gate'); this.energy = Math.min(1, this.energy + 0.3); ship.vel.addScaledVector(g.n.clone().setY(0).normalize(), this.top * 0.25); }
      } else if (!last) { g.state = 2; this.penalty += 2; ev.push('miss'); }
      this.next++;
      if (last) {
        const mine = this.time + this.penalty;
        const theirs = this.rivalTime ?? this.time + (this.length - this.rivalS) / this.rivalSpeed();
        this.finished = { won: mine < theirs, mine, theirs };
        ev.push('finish');
      }
    }
    this.gates.forEach((g, i) => {
      const k = g.state === 1 ? 0.15 : g.state === 2 ? 0.05 : i === this.next ? 1 + 0.25 * Math.sin(this.time * 8) : 0.35;
      g.mesh.children.forEach((c) => { ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k; });
      g.mesh.rotation.z += dt * (i === this.next ? 0.6 : 0.1);
    });

    // The rival flies the line, kept close enough to make a race of it.
    if (this.rivalTime === null) {
      this.rivalS += this.rivalSpeed() * dt;
      if (this.rivalS >= this.length) { this.rivalS = this.length; this.rivalTime = this.time; ev.push('rivalDone'); }
    }
    const { p, t } = this.pointAt(this.rivalS);
    const sway = Math.sin(this.time * 0.9) * 2.2 * s;
    p.x += -t.z * sway; p.z += t.x * sway;
    const rv = this.rival;
    rv.root.position.lerp(p, 1 - Math.exp(-dt * 12));
    rv.yaw = Math.atan2(-t.x, -t.z);
    rv.thrust = this.rivalTime !== null ? 0.1 : this.rivalStun > 0 ? 0.2 : 1;
    rv.update(dt, clock);
    rv.root.rotation.z = this.rivalStun > 0 ? Math.sin(this.time * 30) * 0.25 : 0;

    // The rival shoots at you when you are ahead of it and in front of its nose.
    const toMe = me.clone().sub(rv.root.position);
    if (this.rivalTime === null && this.rivalStun <= 0 && this.rivalReload <= 0 && !this.finished && toMe.length() < 90 * s && toMe.length() > 8) {
      const fwd = V(-Math.sin(rv.yaw), 0, -Math.cos(rv.yaw));
      if (toMe.clone().setY(0).normalize().dot(fwd) > 0.8) {
        const lead = me.clone().addScaledVector(ship.vel, toMe.length() / (this.top * 2.8)).add(V((this.R() - 0.5) * 5, (this.R() - 0.5) * 2, (this.R() - 0.5) * 5));
        this.shoot(rv.root.position.clone().addScaledVector(fwd, 3), lead.sub(rv.root.position).normalize(), false, V());
        this.rivalReload = 3 + this.R() * 2;
        ev.push('enemyFire');
      }
    }

    // Obstacles move gently; ships that hit them lose their speed.
    for (const o of this.obstacles) {
      if (!o.alive) {
        if (o.dying < 1) { o.dying += dt * 2.5; o.mesh.scale.setScalar(1 + o.dying * 0.8); o.mesh.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m) { m.transparent = true; m.opacity = Math.max(0, 1 - o.dying) * 0.6; } }); }
        else o.mesh.visible = false;
        continue;
      }
      o.mesh.position.set(o.p.x + Math.sin(this.time * 0.4 + o.phase) * 2 * s, o.p.y + Math.sin(this.time * 0.7 + o.phase) * 1.2 * s, o.p.z);
      o.mesh.rotation.y = this.time * 0.35 + o.phase;
      if (o.mesh.position.distanceTo(me) < o.r + 1.6) {
        o.alive = false; ship.vel.multiplyScalar(0.35); this.stunned = Math.max(this.stunned, 0.5); ev.push('crash');
      }
    }

    // Bolts.
    for (const b of this.bolts) {
      b.life -= dt;
      b.p.addScaledVector(b.v, dt);
      b.mesh.position.copy(b.p);
      if (b.life <= 0) continue;
      if (b.p.y < this.surface(b.p.x, b.p.z)) { b.life = 0; continue; }
      for (const o of this.obstacles) {
        if (o.alive && o.mesh.position.distanceTo(b.p) < o.r + 0.8) { o.alive = false; b.life = 0; ev.push('shatter'); break; }
      }
      if (b.life <= 0) continue;
      if (b.mine && b.p.distanceTo(rv.root.position) < 3.4) { b.life = 0; this.rivalStun = 2.2; ev.push('stunRival'); }
      else if (!b.mine && b.p.distanceTo(me) < 3) { b.life = 0; this.stunned = 1.1; ship.vel.multiplyScalar(0.45); ev.push('stunned'); }
    }
    this.bolts = this.bolts.filter((b) => { if (b.life > 0) return true; b.mesh.removeFromParent(); return false; });
    return ev;
  }

  private rivalSpeed() {
    if (this.rivalStun > 0) return this.top * 0.3;
    // Rubber band: eases off well ahead, pushes when well behind.
    const gap = this.rivalS - this.playerS, s = this.scale;
    const k = gap > 110 * s ? 0.85 : gap < -70 * s ? 1.2 : 1;
    const climb = this.pointAt(this.rivalS).t.y;
    return this.top * 1.28 * k * (1 - clamp(climb, -0.2, 0.4) * 0.5);
  }

  dispose() {
    for (const b of this.bolts) b.mesh.removeFromParent();
    this.bolts = [];
    this.boltGeo.dispose(); this.boltMine.dispose(); this.boltTheirs.dispose();
    this.rival.dispose();
    disposeAll(this.group);
  }
}

export type GunEvent = { kind: 'fire' | 'enemyFire' | 'stunned' } | { kind: 'core'; core: number };
export interface GunTarget { i: number; p: V3; r: number }

/**
 * The ship's gun on a boss hole, used while flying between strokes. Bolts that reach a core are reported; whether they
 * count is for the rules to decide. The nearest core fires back.
 */
export class Gunnery {
  readonly group = new THREE.Group();
  stunned = 0;
  private bolts: Bolt[] = [];
  private reload = 0;
  private enemy = 2.5;
  private geo = new THREE.BoxGeometry(0.2, 0.2, 3.6);
  private mine: THREE.Material;
  private theirs: THREE.Material;
  private R = rng(4242);

  constructor(private scale: number, private top: number, color: string, private surface: Surface) {
    this.mine = glow('#ffffff', 4);
    this.theirs = glow(color, 5);
  }

  /** Fires along the nose, turning to a core that is roughly ahead. */
  fire(ship: Ship, targets: GunTarget[]): boolean {
    if (this.reload > 0 || this.stunned > 0) return false;
    this.reload = 0.4;
    const f = V(-Math.sin(ship.yaw), 0, -Math.cos(ship.yaw));
    const from = ship.root.position.clone().addScaledVector(f, 3).add(V(0, 0.3, 0));
    let best: V3 | null = null, bd = 260 * this.scale;
    for (const t of targets) {
      const to = t.p.clone().sub(from), d = to.length();
      if (d < bd && to.clone().setY(0).normalize().dot(f) > 0.88) { bd = d; best = to.normalize(); }
    }
    this.shoot(from, best ?? f, true, ship.vel);
    return true;
  }

  private shoot(from: V3, dir: V3, mine: boolean, carry: V3) {
    const m = new THREE.Mesh(this.geo, mine ? this.mine : this.theirs);
    m.position.copy(from);
    m.lookAt(from.clone().add(dir));
    this.group.add(m);
    this.bolts.push({ mesh: m, p: from.clone(), v: dir.clone().multiplyScalar(this.top * (mine ? 3.4 : 1.4)).add(carry), life: mine ? 1.6 : 3.5, mine });
  }

  update(dt: number, ship: Ship, targets: GunTarget[]): GunEvent[] {
    const ev: GunEvent[] = [], me = ship.root.position;
    this.reload -= dt;
    this.enemy -= dt;
    this.stunned = Math.max(0, this.stunned - dt);
    // The nearest core in range answers.
    if (this.enemy <= 0 && targets.length) {
      const t = targets.reduce((a, b) => (a.p.distanceTo(me) < b.p.distanceTo(me) ? a : b));
      const d = t.p.distanceTo(me);
      if (d < 150 * this.scale && d > 6) {
        const lead = me.clone().addScaledVector(ship.vel, d / (this.top * 1.4)).add(V((this.R() - 0.5) * 4, (this.R() - 0.5) * 2, (this.R() - 0.5) * 4));
        const from = t.p.clone().addScaledVector(lead.clone().sub(t.p).normalize(), t.r + 1);
        this.shoot(from, lead.sub(from).normalize(), false, V());
        ev.push({ kind: 'enemyFire' });
        this.enemy = 2.2 + this.R() * 1.6;
      } else this.enemy = 0.5;
    }
    for (const b of this.bolts) {
      b.life -= dt;
      b.p.addScaledVector(b.v, dt);
      b.mesh.position.copy(b.p);
      if (b.life <= 0) continue;
      if (b.p.y < this.surface(b.p.x, b.p.z)) { b.life = 0; continue; }
      if (b.mine) {
        const hit = targets.find((t) => t.p.distanceTo(b.p) < t.r + 1);
        if (hit) { b.life = 0; ev.push({ kind: 'core', core: hit.i }); }
      } else if (b.p.distanceTo(me) < 3) {
        b.life = 0; this.stunned = 1.2; ship.vel.multiplyScalar(0.4); ev.push({ kind: 'stunned' });
      }
    }
    this.bolts = this.bolts.filter((b) => { if (b.life > 0) return true; b.mesh.removeFromParent(); return false; });
    return ev;
  }

  dispose() {
    for (const b of this.bolts) b.mesh.removeFromParent();
    this.bolts = [];
    this.geo.dispose(); this.mine.dispose(); this.theirs.dispose();
    this.group.removeFromParent();
  }
}
