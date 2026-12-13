import * as THREE from 'three';
import { clamp, lerp, smooth } from '../sim/math';
import type { HeadShape } from '../sim/types';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glow, std } from './atmo';

export interface Section { z: number; w: number; h: number; y?: number; n?: number }

/** Skins a smooth hull through superellipse cross-sections along z. Used for bodies and for the ship. */
export function loft(sections: Section[], around = 28): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const s of sections) for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), e = 2 / (s.n ?? 2);
    pos.push(Math.sign(c) * Math.abs(c) ** e * s.w * 0.5, (s.y ?? 0) + Math.sign(d) * Math.abs(d) ** e * s.h * 0.5, s.z);
  }
  for (let j = 0; j < sections.length - 1; j++) for (let i = 0; i < around; i++) {
    const a = j * around + i, b = j * around + ((i + 1) % around), c = a + around, d = b + around;
    idx.push(a, b, c, b, d, c);
  }
  for (const [j, flip] of [[0, true], [sections.length - 1, false]] as const) {
    const s = sections[j], k = pos.length / 3;
    pos.push(0, s.y ?? 0, s.z);
    for (let i = 0; i < around; i++) {
      const a = j * around + i, b = j * around + ((i + 1) % around);
      if (flip) idx.push(k, b, a); else idx.push(k, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

/** Stretches a unit-length limb between two points. */
function bone(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  v1.subVectors(b, a);
  const l = v1.length();
  m.position.copy(a).addScaledVector(v1, 0.5);
  m.quaternion.setFromUnitVectors(UP, v1.divideScalar(l || 1));
  m.scale.y = l;
}
function elbow(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const d = clamp(a.distanceTo(b), 0.05, l1 + l2 - 0.002);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  v2.subVectors(b, a).normalize();
  v3.copy(pole).addScaledVector(v2, -pole.dot(v2)).normalize();
  return out.copy(a).addScaledVector(v2, x).addScaledVector(v3, h);
}
const limb = (r0: number, r1: number) => new THREE.CylinderGeometry(r0, r1, 1, 14, 1);

export interface FigureStyle { head: HeadShape; suit: string; accent: string; coat?: boolean; height?: number }

/**
 * A person in the third-person sense only. Local frame: feet at the origin, facing +x, with the target line towards -z.
 * `pose` drives the swing: 0 is address, positive is backswing, negative is follow-through, in radians.
 */
export class Figure {
  readonly root = new THREE.Group();
  readonly head = new THREE.Group();
  private torso = new THREE.Group();
  private arms: { up: THREE.Mesh; lo: THREE.Mesh; hand: THREE.Mesh; joint: THREE.Mesh; cap: THREE.Mesh; cuff: THREE.Mesh }[] = [];
  private club = new THREE.Group();
  private shaft: THREE.Mesh;
  private clubHead: THREE.Mesh;
  private putterHead: THREE.Mesh;
  private reach = 0.75;
  private putting = false;
  private chest = new THREE.Vector3(0.16, 1.3, 0);
  private s1 = new THREE.Vector3();
  private s2 = new THREE.Vector3();
  private hands = new THREE.Vector3();
  private e = new THREE.Vector3();
  private D = new THREE.Vector3();

  constructor(st: FigureStyle) {
    const suit = std({ color: st.suit, roughness: 0.78 });
    const dark = std({ color: '#14151a', roughness: 0.5, metalness: 0.3 });
    const trim = std({ color: st.accent, roughness: 0.4, metalness: 0.4 });
    const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      p.add(o);
      return o;
    };
    // Torso, lofted upwards (z of the loft becomes y).
    const up = (s: Section[]) => loft(s).rotateX(-Math.PI / 2);
    this.torso.position.set(-0.06, 0.86, 0);
    this.root.add(this.torso);
    this.torso.rotation.z = -0.3;
    add(this.torso, up([
      { z: -0.06, w: 0.26, h: 0.32 }, { z: 0, w: 0.29, h: 0.36 }, { z: 0.16, w: 0.25, h: 0.31 }, { z: 0.32, w: 0.29, h: 0.38 },
      { z: 0.44, w: 0.29, h: 0.43 }, { z: 0.51, w: 0.2, h: 0.32 }, { z: 0.56, w: 0.13, h: 0.14 },
    ]), suit);
    add(this.torso, up([{ z: 0.14, w: 0.13, h: 0.26, n: 4 }, { z: 0.2, w: 0.17, h: 0.3, n: 4 }, { z: 0.42, w: 0.17, h: 0.3, n: 4 }, { z: 0.47, w: 0.11, h: 0.24, n: 4 }]), dark, -0.15);
    // Belt, harness and a chest unit.
    add(this.torso, up([{ z: 0.03, w: 0.3, h: 0.37 }, { z: 0.08, w: 0.295, h: 0.36 }]), dark);
    add(this.torso, up([{ z: 0.4, w: 0.305, h: 0.43 }, { z: 0.45, w: 0.3, h: 0.44 }, { z: 0.515, w: 0.215, h: 0.335 }, { z: 0.545, w: 0.15, h: 0.2 }]), dark);
    add(this.torso, new THREE.BoxGeometry(0.035, 0.09, 0.13), dark, 0.145, 0.3);
    add(this.torso, new THREE.BoxGeometry(0.01, 0.012, 0.09), glow(st.accent, 1.6), 0.165, 0.315);
    for (const z of [-0.12, 0.12]) { const b = add(this.torso, new THREE.BoxGeometry(0.02, 0.34, 0.04), dark, 0.135, 0.25, z); b.rotation.z = 0.04; }
    add(this.torso, new THREE.TorusGeometry(0.1, 0.022, 10, 28).rotateX(Math.PI / 2), trim, 0, 0.54);
    this.torso.add(this.head);
    this.head.position.set(0.02, 0.7, 0);
    this.buildHead(st, dark, trim, suit);

    // Legs, slightly bent.
    for (const z of [-0.2, 0.2]) {
      const hip = new THREE.Vector3(-0.06, 0.88, z * 0.45), knee = new THREE.Vector3(0.06, 0.47, z * 0.95), foot = new THREE.Vector3(-0.02, 0.07, z * 1.1);
      bone(add(this.root, limb(0.104, 0.074), suit), knee, hip);
      bone(add(this.root, limb(0.07, 0.058), suit), foot, knee);
      add(this.root, new THREE.SphereGeometry(0.076, 18, 12), suit).position.copy(knee);
      // Knee plate and boot shaft.
      const pad = add(this.root, new THREE.SphereGeometry(0.07, 18, 12), dark, knee.x + 0.028, knee.y + 0.005, knee.z);
      pad.scale.set(0.8, 1.15, 0.85);
      bone(add(this.root, limb(0.076, 0.066), dark), foot, foot.clone().lerp(knee, 0.48));
      bone(add(this.root, new THREE.CylinderGeometry(0.079, 0.079, 1, 18), trim), foot.clone().lerp(knee, 0.48), foot.clone().lerp(knee, 0.52));
      add(this.root, loft([{ z: -0.1, w: 0.07, h: 0.07, y: 0.04, n: 3 }, { z: -0.06, w: 0.1, h: 0.1, y: 0.05, n: 3 }, { z: 0.1, w: 0.11, h: 0.08, y: 0.04, n: 3 }, { z: 0.18, w: 0.07, h: 0.05, y: 0.028, n: 3 }], 18).rotateY(Math.PI / 2), dark, 0, 0, z * 1.1);
    }
    if (st.coat) {
      const coat = std({ color: st.suit, roughness: 0.85, side: THREE.DoubleSide });
      const pts = [[0.17, 0.52], [0.2, 0.36], [0.19, 0.14], [0.22, -0.1], [0.29, -0.45], [0.34, -0.72]].map(([r, y]) => new THREE.Vector2(r, y));
      const c = add(this.root, new THREE.LatheGeometry(pts, 36, Math.PI / 2 + 0.22, Math.PI * 2 - 0.44), coat, 0, 0.88, 0);
      c.scale.z = 1.15;
      this.torso.rotation.z = -0.02;
      this.torso.position.x = 0;
    }

    for (let i = 0; i < 2; i++) {
      const g = { up: add(this.root, limb(0.055, 0.048), suit), lo: add(this.root, limb(0.048, 0.038), suit), hand: add(this.root, new THREE.SphereGeometry(0.048, 12, 10), dark), joint: add(this.root, new THREE.SphereGeometry(0.05, 14, 10), suit), cap: add(this.root, new THREE.SphereGeometry(0.074, 18, 12), dark), cuff: add(this.root, new THREE.CylinderGeometry(0.05, 0.047, 1, 16), dark) };
      this.arms.push(g);
    }

    const steel = std({ color: '#b9bec4', roughness: 0.22, metalness: 1 });
    this.shaft = add(this.club, new THREE.CylinderGeometry(0.009, 0.006, 1, 8), steel);
    this.clubHead = add(this.club, loft([{ z: -0.05, w: 0.03, h: 0.035 }, { z: -0.03, w: 0.06, h: 0.055 }, { z: 0.03, w: 0.07, h: 0.06 }, { z: 0.055, w: 0.04, h: 0.04 }], 16).rotateY(Math.PI / 2), steel);
    this.putterHead = add(this.club, new THREE.BoxGeometry(0.11, 0.03, 0.035), trim);
    this.root.add(this.club);
    this.root.scale.setScalar((st.height ?? 1.78) / 1.78);
    this.setClub(0.7, false);
    this.pose(0);
    // Parts that never move relative to their group are merged per material: about a dozen draw calls per figure
    // instead of sixty. Arms and the club stay separate because the swing poses them every frame.
    const moving = new Set<THREE.Object3D>(this.arms.flatMap((a) => Object.values(a)));
    for (const g of [this.root, this.torso, this.head]) mergeStatic(g, moving);
  }

  private buildHead(st: FigureStyle, dark: THREE.Material, trim: THREE.Material, suit: THREE.Material) {
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; this.head.add(o); return o;
    };
    const glass = std({ color: '#0a0b10', roughness: 0.06, metalness: 0.9 });
    const light = glow(st.accent, 2.2);
    const helmet = (w: number, h: number) => loft([
      { z: -0.15, w: w * 0.55, h: w * 0.55 }, { z: -0.11, w: w * 0.86, h: w * 0.86 }, { z: 0, w, h: w }, { z: h * 0.5, w: w * 0.88, h: w * 0.88 }, { z: h * 0.75, w: w * 0.5, h: w * 0.5 }, { z: h * 0.82, w: 0.02, h: 0.02 },
    ]).rotateX(-Math.PI / 2);
    switch (st.head) {
      case 'visor': {
        add(helmet(0.27, 0.22), suit);
        const v = add(new THREE.SphereGeometry(0.137, 28, 16, -0.95, 1.9, 1.05, 0.85), glass);
        v.position.x = 0.008; v.rotation.y = Math.PI;
        break;
      }
      case 'slit': {
        add(loft([{ z: -0.15, w: 0.2, h: 0.2, n: 4 }, { z: -0.1, w: 0.27, h: 0.25, n: 4 }, { z: 0.1, w: 0.27, h: 0.25, n: 4 }, { z: 0.16, w: 0.16, h: 0.16, n: 4 }]).rotateX(-Math.PI / 2), suit);
        add(new THREE.BoxGeometry(0.02, 0.018, 0.17), light, 0.13, 0.02);
        break;
      }
      case 'orb': add(new THREE.SphereGeometry(0.155, 36, 24), glass); add(new THREE.TorusGeometry(0.157, 0.006, 8, 48), light).rotation.x = 1.2; break;
      case 'mono': {
        add(loft([{ z: -0.15, w: 0.17, h: 0.17 }, { z: -0.08, w: 0.23, h: 0.22 }, { z: 0.06, w: 0.24, h: 0.23 }, { z: 0.15, w: 0.17, h: 0.16 }, { z: 0.185, w: 0.02, h: 0.02 }]).rotateX(-Math.PI / 2), suit);
        add(new THREE.RingGeometry(0.03, 0.037, 36).rotateY(Math.PI / 2), light, 0.126, 0.02);
        break;
      }
      case 'frame': {
        const w = 0.5, h = 0.62, b = 0.045;
        for (const [x, y, sx, sy] of [[0, h / 2, w, b], [0, -h / 2, w, b], [-w / 2, 0, b, h + b], [w / 2, 0, b, h + b]]) add(new THREE.BoxGeometry(0.05, sy, sx), trim, 0, y + 0.24, x);
        const p = add(new THREE.PlaneGeometry(w, h).rotateY(Math.PI / 2), glow('#9fe0cf', 0.22, { side: THREE.DoubleSide, transparent: true, opacity: 0.45 }), 0, 0.24);
        p.castShadow = false;
        break;
      }
      case 'lantern': {
        add(new THREE.CylinderGeometry(0.15, 0.12, 0.05, 6), dark, 0, -0.1); add(new THREE.ConeGeometry(0.21, 0.13, 6), dark, 0, 0.3);
        for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.014, 0.34, 0.014), dark, Math.cos((i / 6) * 6.283) * 0.14, 0.08, Math.sin((i / 6) * 6.283) * 0.14);
        add(new THREE.SphereGeometry(0.07, 20, 14), glow(st.accent, 5), 0, 0.07);
        break;
      }
      case 'pipes': {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2, h = 0.25 + 0.32 * Math.abs(Math.sin(i * 1.7)), r = i === 0 ? 0 : 0.1;
          add(new THREE.CylinderGeometry(0.03, 0.022, h, 14, 1, true), std({ color: '#8f9aa5', metalness: 1, roughness: 0.25, side: THREE.DoubleSide }), Math.cos(a) * r, h / 2 - 0.12, Math.sin(a) * r);
          add(new THREE.CircleGeometry(0.027, 14).rotateX(-Math.PI / 2), light, Math.cos(a) * r, h - 0.15, Math.sin(a) * r);
        }
        break;
      }
      case 'plumb': {
        add(new THREE.ConeGeometry(0.15, 0.42, 4).rotateX(Math.PI), std({ color: '#b98a4a', metalness: 1, roughness: 0.3 }), 0, 0.2);
        add(new THREE.CylinderGeometry(0.004, 0.004, 1.1, 6), light, 0, 0.95);
        break;
      }
    }
  }

  /** length is 0.35 (putter) to 1 (driver); returns how far the ball sits from the feet. */
  setClub(length: number, putting: boolean): number {
    this.putting = putting;
    this.reach = putting ? 0.5 : lerp(0.56, 0.92, smooth(0.4, 1, length));
    this.chest.set(putting ? 0.2 : 0.16, 1.28, 0);
    this.clubHead.visible = !putting;
    this.putterHead.visible = putting;
    const big = length > 0.85 ? 1.7 : 1;
    this.clubHead.scale.set(big, big, big);
    return this.reach * this.root.scale.x;
  }

  hideClub() { this.club.visible = false; }

  /** Relaxed arms, no club. Used for hosts and menus. */
  idle(t: number) {
    this.club.visible = false;
    this.torso.rotation.set(0, Math.sin(t * 0.4) * 0.05, -0.04);
    this.torso.position.x = -0.02;
    this.head.rotation.z = 0;
    for (let i = 0; i < 2; i++) {
      const sgn = i ? 1 : -1, sway = Math.sin(t * 0.7 + i) * 0.012;
      this.s1.set(0, 1.34, 0.21 * sgn);
      this.hands.set(0.07 + sway, 0.79, 0.27 * sgn);
      this.arm(i, this.s1, this.hands, v1.set(-1, 0, 0.3 * sgn).clone());
    }
    this.head.rotation.y = Math.sin(t * 0.23) * 0.2;
  }

  pose(theta: number, lookUp = 0) {
    this.club.visible = true;
    const ballR = this.putting ? 0.5 : this.reach;
    this.D.set(ballR - this.chest.x, 0.02 - this.chest.y, 0);
    const full = this.D.length();
    this.D.divideScalar(full);
    const armLen = this.putting ? 0.56 : 0.6;
    const clubLen = full - armLen;
    const at = (a: number, out: THREE.Vector3) => out.copy(this.D).multiplyScalar(Math.cos(a)).addScaledVector(v3.set(0, 0, 1), Math.sin(a));
    const turn = clamp(theta * 0.42, -1.15, 1.0);
    this.torso.rotation.y = -turn;
    at(theta, this.hands).multiplyScalar(armLen).add(this.chest);
    const cock = this.putting ? 0 : theta > 0 ? smooth(0.3, 2, theta) * 1.35 : -smooth(0.5, 2.2, -theta) * 1.5;
    const dir = at(theta + cock, new THREE.Vector3());
    const tip = this.hands.clone().addScaledVector(dir, clubLen);
    const grip = this.hands.clone().addScaledVector(dir, -0.12);
    bone(this.shaft, grip, tip);
    const h = this.putting ? this.putterHead : this.clubHead;
    h.position.copy(tip);
    h.quaternion.setFromUnitVectors(v1.set(0, -1, 0), dir);
    // Shoulders ride the torso turn.
    const c = Math.cos(turn), s = Math.sin(turn);
    this.s1.set(0.09 + s * -0.2, 1.31, -0.2 * c); // lead
    this.s2.set(0.09 + s * 0.2, 1.31, 0.2 * c); // trail
    const h2 = this.hands.clone().addScaledVector(dir, 0.07);
    this.arm(0, this.s1, this.hands, new THREE.Vector3(-0.2, -1, -0.5));
    this.arm(1, this.s2, h2, new THREE.Vector3(-0.3, -1, 0.7));
    this.head.rotation.set(0, lookUp * 1.25, lerp(-0.35, 0.28, lookUp));
    this.head.rotation.y += turn * (1 - lookUp) * 0.8;
  }

  private arm(i: number, s: THREE.Vector3, h: THREE.Vector3, pole: THREE.Vector3) {
    const a = this.arms[i];
    const el = elbow(s, h, 0.31, 0.31, pole, this.e);
    bone(a.up, el, s);
    bone(a.lo, h, el);
    a.joint.position.copy(el);
    a.hand.position.copy(h);
    a.cap.position.copy(s);
    bone(a.cuff, h, v2.copy(h).lerp(el, 0.38).clone());
  }

  dispose() {
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.root.removeFromParent();
  }
}

/** Merges a group's direct, static mesh children by material, baking their local transforms into the geometry. */
function mergeStatic(group: THREE.Object3D, keep: Set<THREE.Object3D>) {
  const bins = new Map<THREE.Material, THREE.Mesh[]>();
  for (const o of group.children) {
    if (!(o instanceof THREE.Mesh) || keep.has(o) || Array.isArray(o.material) || o.children.length) continue;
    const list = bins.get(o.material);
    if (list) list.push(o); else bins.set(o.material, [o]);
  }
  for (const [m, list] of bins) {
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      o.updateMatrix();
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      return g;
    });
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = list.some((o) => o.castShadow);
    for (const o of list) { group.remove(o); o.geometry.dispose(); }
    group.add(mesh);
  }
}
