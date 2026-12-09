import * as THREE from 'three';
import { clamp, lerp } from '../sim/math';
import { glow, std } from './atmo';
import { loft } from './figure';

/** The cart. Nose points to -z. Two seats, two lift rings, a bag rack at the back. */
export class Ship {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private jets: THREE.Mesh[] = [];
  private rings: THREE.Object3D[] = [];
  readonly vel = new THREE.Vector3();
  yaw = 0;
  private bank = 0;
  private pitch = 0;
  thrust = 0;

  constructor(tint: { hull?: string; light?: string } = {}) {
    const hull = std({ color: tint.hull ?? '#a9aca8', roughness: 0.36, metalness: 0.65 });
    const dark = std({ color: '#17191e', roughness: 0.45, metalness: 0.6 });
    const glass = std({ color: '#06080c', roughness: 0.04, metalness: 1, envMapIntensity: 1.5 });
    const lamp = glow('#ffd9a0', 3.2), tail = glow('#ff5a36', 2.6);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = this.body) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; p.add(o); return o;
    };
    // Long flat hull.
    add(loft([
      { z: -2.7, w: 0.5, h: 0.08, y: 0.0, n: 3 }, { z: -2.45, w: 1.0, h: 0.2, y: 0.02, n: 3 }, { z: -1.4, w: 1.5, h: 0.42, y: 0.08, n: 3.2 }, { z: 0, w: 1.72, h: 0.56, y: 0.12, n: 3.4 },
      { z: 1.3, w: 1.66, h: 0.56, y: 0.16, n: 3.4 }, { z: 2.1, w: 1.34, h: 0.4, y: 0.22, n: 3.2 }, { z: 2.3, w: 1.2, h: 0.28, y: 0.24, n: 3 },
    ], 40), hull);
    add(loft([{ z: -2.2, w: 0.7, h: 0.1, y: -0.07, n: 4 }, { z: -1, w: 1.3, h: 0.22, y: -0.14, n: 4 }, { z: 1.4, w: 1.34, h: 0.24, y: -0.12, n: 4 }, { z: 2.15, w: 0.9, h: 0.1, y: 0.02, n: 4 }], 32), dark);
    // Canopy.
    add(loft([
      { z: -1.55, w: 0.5, h: 0.05, y: 0.3 }, { z: -1.2, w: 0.92, h: 0.36, y: 0.32 }, { z: -0.5, w: 1.16, h: 0.86, y: 0.36 }, { z: 0.2, w: 1.16, h: 0.98, y: 0.37 },
      { z: 0.85, w: 0.98, h: 0.74, y: 0.37 }, { z: 1.4, w: 0.6, h: 0.3, y: 0.38 }, { z: 1.6, w: 0.3, h: 0.08, y: 0.4 },
    ], 36), glass);
    const rib = add(new THREE.TorusGeometry(0.585, 0.022, 10, 48, Math.PI), dark, 0, 0.37, 0.22);
    rib.scale.y = 0.85;
    // Lift rings on short pylons.
    for (const sx of [-1, 1]) for (const z of [-1.05, 1.25]) {
      add(new THREE.BoxGeometry(0.46, 0.08, 0.34), dark, sx * 0.98, 0.06, z);
      const r = new THREE.Group();
      r.position.set(sx * 1.45, 0.04, z);
      add(new THREE.TorusGeometry(0.43, 0.075, 14, 44).rotateX(Math.PI / 2), hull, 0, 0, 0, r).scale.y = 1.5;
      const l = add(new THREE.TorusGeometry(0.345, 0.014, 8, 44).rotateX(Math.PI / 2), glow(tint.light ?? '#8fe8d0', 2.4), 0, -0.06, 0, r);
      l.castShadow = false;
      const fan = new THREE.Group();
      for (let i = 0; i < 5; i++) { const b = add(new THREE.BoxGeometry(0.33, 0.008, 0.07), dark, 0, 0, 0, fan); b.rotation.set(0.35, (i / 5) * Math.PI * 2, 0, 'YXZ'); b.translateX(0.17); }
      r.add(fan);
      this.rings.push(fan);
      this.body.add(r);
    }
    // Lights, jets, bag.
    add(new THREE.BoxGeometry(0.72, 0.018, 0.02), lamp, 0, 0.045, -2.62);
    add(new THREE.BoxGeometry(1.05, 0.02, 0.02), tail, 0, 0.34, 2.28);
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.13, 0.16, 0.3, 22).rotateX(Math.PI / 2), dark, sx * 0.36, 0.18, 2.35);
      const j = add(new THREE.ConeGeometry(0.1, 1.4, 18, 1, true).rotateX(Math.PI / 2), hookJet(tint.light), sx * 0.36, 0.18, 3.15);
      j.castShadow = false;
      this.jets.push(j);
      add(new THREE.BoxGeometry(0.012, 0.012, 2.5), glow('#ffd9a0', 0.9), sx * 0.8, 0.24, 0.2);
    }
    add(new THREE.CylinderGeometry(0.15, 0.13, 0.85, 18), std({ color: '#3a3d3a', roughness: 0.85 }), 0, 0.66, 1.85).rotation.x = 0.35;
    for (let i = 0; i < 7; i++) {
      const c = add(new THREE.CylinderGeometry(0.007, 0.007, 0.6, 6), std({ color: '#c9ced4', metalness: 1, roughness: 0.2 }), Math.sin(i * 2.4) * 0.08, 1.22, 2.02 + Math.cos(i * 2.4) * 0.07);
      c.rotation.x = 0.35;
      add(new THREE.SphereGeometry(0.035, 10, 8), i % 3 ? dark : hull, c.position.x, 1.5 + (i % 3) * 0.03, 2.13 + Math.cos(i * 2.4) * 0.07).scale.set(1, 0.7, 1.4);
    }
    this.root.add(this.body);
  }

  /** Arcade hover flight. Input axes are -1 to 1. ground(x, z) is the drawn surface or the liquid, whichever is higher. */
  fly(dt: number, inp: { fwd: number; turn: number; lift: number; boost: boolean }, top: number, ground: (x: number, z: number) => number) {
    const max = top * (inp.boost ? 1.9 : 1);
    this.yaw -= inp.turn * dt * 1.55;
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const want = inp.fwd * max * (inp.fwd < 0 ? 0.35 : 1);
    let vf = this.vel.dot(f), vr = this.vel.dot(r);
    vf = lerp(vf, want, 1 - Math.exp(-dt * (Math.abs(want) > Math.abs(vf) ? 1.1 : 1.7)));
    vr *= Math.exp(-dt * 2.4); // a little drift in the turns
    const p = this.root.position;
    const look = clamp(vf * 0.35, 0, 30);
    const floor = Math.max(ground(p.x, p.z), ground(p.x + f.x * look, p.z + f.z * look) - 1) + 1.5;
    let vy = this.vel.y;
    vy = lerp(vy, inp.lift * top * 0.45, 1 - Math.exp(-dt * 2.5));
    if (p.y < floor + 0.5) vy += (floor + 0.5 - p.y) * dt * 26 - vy * Math.min(1, dt * 5);
    else if (!inp.lift) vy -= Math.min(6, (p.y - floor) * 0.5) * dt * 2;
    this.vel.copy(f).multiplyScalar(vf).addScaledVector(r, vr);
    this.vel.y = vy;
    p.addScaledVector(this.vel, dt);
    const hard = ground(p.x, p.z) + 0.8;
    if (p.y < hard) { p.y = hard; this.vel.y = Math.max(0, this.vel.y); }
    this.thrust = lerp(this.thrust, Math.max(0, inp.fwd) * (inp.boost ? 1.5 : 1), 1 - Math.exp(-dt * 5));
    this.bank = lerp(this.bank, -inp.turn * clamp(vf / top, -0.3, 1) * 0.55, 1 - Math.exp(-dt * 4));
    this.pitch = lerp(this.pitch, clamp((vf - want) / top, -1, 1) * 0.16 + clamp(vy / top, -0.4, 0.4) * 0.5, 1 - Math.exp(-dt * 4));
  }

  update(dt: number, time: number) {
    this.root.rotation.y = this.yaw;
    this.body.rotation.set(this.pitch, 0, this.bank);
    this.body.position.y = Math.sin(time * 1.3) * 0.05;
    for (const j of this.jets) { const k = 0.15 + this.thrust * (0.9 + Math.sin(time * 60) * 0.06); j.scale.set(0.6 + k * 0.4, 0.6 + k * 0.4, k); j.position.z = 2.45 + 0.7 * k; }
    for (const r of this.rings) r.rotation.y += dt * (9 + this.thrust * 20);
  }

  dispose() {
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.root.removeFromParent();
  }

  park(x: number, y: number, z: number, yaw: number) {
    this.root.position.set(x, y, z);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    this.bank = this.pitch = this.thrust = 0;
  }
}

function hookJet(c = '#8fe8ff') {
  return glow(c, 1.8, { transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
}
