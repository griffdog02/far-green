import * as THREE from 'three';
import { clamp, lerp, smooth } from '../sim/math';
import type { HeadShape } from '../sim/types';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glow, hook } from './atmo';

export interface Section { z: number; w: number; h: number; y?: number; n?: number }

/** Skins a smooth hull through superellipse cross-sections along z. Used for bodies. */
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
/** Hexagonal limb: six flat faces read as a clean, deliberate shape at any size, and cost a fraction of a round one. */
const limb = (r0: number, r1: number) => new THREE.CylinderGeometry(r0, r1, 1, 6, 1);
/** A box with its four long edges chamfered: an octagonal prism along z, w across x and h up y. */
const cbox = (w: number, h: number, d: number, n = 3) => loft([{ z: -d / 2, w, h, n }, { z: d / 2, w, h, n }], 8);
const gem = (r: number) => new THREE.IcosahedronGeometry(r, 0);

/** Lit, flat-shaded and edged with a thin rim of light so the silhouette stays crisp against any ground. */
function hard(o: THREE.MeshStandardMaterialParameters, rim: THREE.Color, k = 0.32) {
  return hook(new THREE.MeshStandardMaterial({ flatShading: true, ...o }), 'figure-rim', (s) => {
    s.uniforms.uRim = { value: rim.clone().multiplyScalar(k) };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uRim*pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);');
  });
}

export interface FigureStyle { head: HeadShape; suit: string; accent: string; coat?: boolean; height?: number }

/** Silhouette kit per helmet: what makes each golfer recognisable from behind, where the camera usually sees them. */
type Kit = 'courier' | 'heavy' | 'cloak' | 'mono' | 'host';
const KIT: Partial<Record<HeadShape, Kit>> = { visor: 'courier', slit: 'heavy', orb: 'cloak', mono: 'mono', crown: 'heavy', petal: 'cloak', antenna: 'courier', halo: 'mono', fin: 'courier' };

/**
 * A person in the third-person sense only. Local frame: feet at the origin, facing +x, with the target line towards -z.
 * `pose` drives the swing: 0 is address, positive is backswing, negative is follow-through, in radians.
 *
 * Styled as a hard-surface astro-golfer: faceted shell, chamfered plates, a single emissive visor line in the
 * golfer's accent, and two-tone matte suit over obsidian armour. No surface texture at all, so it stays sharp on
 * any screen.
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
    const kit: Kit = st.coat ? 'host' : KIT[st.head] ?? 'courier';
    const rim = new THREE.Color(st.accent).lerp(new THREE.Color('#e6f2ff'), 0.55);
    const suit = hard({ color: st.suit, roughness: 0.74, metalness: 0.05 }, rim);
    const dark = hard({ color: '#121319', roughness: 0.46, metalness: 0.4 }, rim, 0.26);
    const metal = hard({ color: '#b4bbc3', roughness: 0.3, metalness: 0.92 }, rim, 0.2);
    const trim = hard({ color: st.accent, roughness: 0.38, metalness: 0.5 }, rim, 0.15);
    const light = glow(st.accent, 1.9);
    const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      p.add(o);
      return o;
    };
    // Torso, lofted upwards (z of the loft becomes y; w is depth front to back, h is shoulder width).
    const up = (sec: Section[], around = 8) => loft(sec, around).rotateX(-Math.PI / 2);
    this.torso.position.set(-0.06, 0.86, 0);
    this.root.add(this.torso);
    this.torso.rotation.z = -0.3;
    const broad = kit === 'heavy' ? 1.1 : kit === 'mono' ? 0.94 : 1;
    // A tapered V: narrow waist, broad chamfered chest and shoulder line.
    add(this.torso, up([
      { z: -0.06, w: 0.24, h: 0.31, n: 3 }, { z: 0.09, w: 0.22, h: 0.28, n: 3 }, { z: 0.3, w: 0.3, h: 0.42 * broad, n: 3 },
      { z: 0.44, w: 0.28, h: 0.5 * broad, n: 3 }, { z: 0.52, w: 0.19, h: 0.3, n: 3 }, { z: 0.57, w: 0.12, h: 0.13, n: 3 },
    ]), suit);
    // Obsidian chest plate with one accent line, and a belt.
    add(this.torso, up([{ z: 0.2, w: 0.05, h: 0.26, n: 4 }, { z: 0.27, w: 0.06, h: 0.34 * broad, n: 4 }, { z: 0.44, w: 0.06, h: 0.38 * broad, n: 4 }, { z: 0.49, w: 0.04, h: 0.24, n: 4 }]), dark, 0.13);
    add(this.torso, new THREE.BoxGeometry(0.008, 0.012, 0.2), light, 0.163, 0.37);
    add(this.torso, up([{ z: 0.0, w: 0.255, h: 0.33, n: 3 }, { z: 0.075, w: 0.24, h: 0.305, n: 3 }]), dark);
    add(this.torso, up([{ z: 0.03, w: 0.257, h: 0.332, n: 3 }, { z: 0.045, w: 0.256, h: 0.33, n: 3 }]), metal);
    // Collar ring.
    add(this.torso, new THREE.CylinderGeometry(0.105, 0.12, 0.05, 8), metal, 0, 0.555);
    // Back unit: what the gameplay camera sees most.
    const pack = kit === 'heavy' ? [0.14, 0.4, 0.33] : kit === 'mono' ? [0.07, 0.3, 0.2] : kit === 'cloak' ? [0.08, 0.3, 0.22] : [0.11, 0.34, 0.26];
    const px = -0.135 - pack[0] / 2;
    add(this.torso, cbox(pack[0], pack[1], pack[2]), dark, px, 0.31);
    for (const z of kit === 'mono' ? [0] : [-pack[2] * 0.28, pack[2] * 0.28]) add(this.torso, new THREE.BoxGeometry(0.006, pack[1] * 0.7, 0.012), light, px - pack[0] / 2 - 0.002, 0.31, z);
    if (kit === 'courier') add(this.torso, new THREE.CylinderGeometry(0.006, 0.006, 0.34, 6), metal, px, 0.31 + pack[1] / 2 + 0.16, pack[2] * 0.35);
    if (kit === 'heavy') {
      // Pauldrons, each with a lit edge.
      for (const z of [-0.27, 0.27]) {
        const pd = add(this.torso, cbox(0.24, 0.1, 0.17), dark, 0.0, 0.47, z);
        pd.rotation.x = z > 0 ? 0.28 : -0.28;
        add(this.torso, new THREE.BoxGeometry(0.2, 0.008, 0.008), light, 0.0, 0.415, z * 1.22);
      }
    }
    if (kit === 'cloak') {
      // Mantle: a stiff, folded panel from the shoulders down the back, with a raised collar.
      const pts = [[0.5, 0.2], [0.5, -0.2], [-0.62, -0.33], [-0.62, 0.33]];
      const g = new THREE.BufferGeometry();
      const v: number[] = [];
      const P = (y: number, z: number, bulge: number) => [-0.15 - bulge, y, z];
      // Three folds across: left, centre, right, each a flat quad, angled like pleats.
      const cols = [-1, -0.33, 0.33, 1];
      for (let i = 0; i < 3; i++) {
        const a = cols[i], b = cols[i + 1];
        const t = (y: number, k: number) => P(y, (y > 0 ? pts[0][1] : pts[3][1]) * k, (Math.abs(k) < 0.5 ? 0.03 : 0) + (y < 0 ? 0.1 : 0));
        const q = [t(0.5, a), t(0.5, b), t(-0.62, b), t(-0.62, a)];
        v.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      add(this.torso, g, hard({ color: st.suit, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide }, rim, 0.4));
      add(this.torso, new THREE.CylinderGeometry(0.15, 0.135, 0.11, 8, 1, true), dark, -0.02, 0.6);
    }
    if (kit === 'mono') {
      const halo = add(this.torso, new THREE.TorusGeometry(0.13, 0.006, 6, 40).rotateX(Math.PI / 2), light, 0.02, 0.97);
      halo.castShadow = false;
    }
    this.torso.add(this.head);
    this.head.position.set(0.02, 0.7, 0);
    this.buildHead(st, dark, trim, suit, metal, light);

    // Legs, slightly bent: hexagonal segments, chamfered knee plates and blocky boots with a lit band.
    for (const z of [-0.2, 0.2]) {
      const hip = new THREE.Vector3(-0.06, 0.88, z * 0.45), knee = new THREE.Vector3(0.06, 0.47, z * 0.95), foot = new THREE.Vector3(-0.02, 0.07, z * 1.1);
      bone(add(this.root, limb(0.105, 0.072), suit), knee, hip);
      bone(add(this.root, limb(0.068, 0.056), suit), foot, knee);
      add(this.root, gem(0.074), suit).position.copy(knee);
      bone(add(this.root, new THREE.BoxGeometry(0.008, 1, 0.008), light), knee.clone().lerp(hip, 0.15).add(new THREE.Vector3(-0.02, 0, z * 0.48)), knee.clone().lerp(hip, 0.8).add(new THREE.Vector3(-0.03, 0, z * 0.32)));
      const pad = add(this.root, cbox(0.07, 0.15, 0.1), dark, knee.x + 0.04, knee.y + 0.01, knee.z);
      pad.rotation.z = -0.25;
      const shin = foot.clone().lerp(knee, 0.46);
      bone(add(this.root, limb(0.078, 0.07), dark), foot, shin);
      bone(add(this.root, new THREE.CylinderGeometry(0.081, 0.081, 1, 6), light), shin, foot.clone().lerp(knee, 0.49));
      add(this.root, loft([{ z: -0.1, w: 0.075, h: 0.07, y: 0.04, n: 4 }, { z: -0.05, w: 0.105, h: 0.1, y: 0.05, n: 4 }, { z: 0.1, w: 0.115, h: 0.08, y: 0.04, n: 4 }, { z: 0.19, w: 0.08, h: 0.05, y: 0.028, n: 4 }], 8).rotateY(Math.PI / 2), dark, 0, 0, z * 1.1);
      add(this.root, new THREE.BoxGeometry(0.27, 0.012, 0.11), metal, 0.04, 0.006, z * 1.1);
    }
    if (st.coat) {
      const coat = hard({ color: st.suit, roughness: 0.85, side: THREE.DoubleSide }, rim, 0.25);
      const pts = [[0.17, 0.52], [0.2, 0.36], [0.19, 0.14], [0.22, -0.1], [0.29, -0.45], [0.34, -0.72]].map(([r, y]) => new THREE.Vector2(r, y));
      const c = add(this.root, new THREE.LatheGeometry(pts, 12, Math.PI / 2 + 0.22, Math.PI * 2 - 0.44), coat, 0, 0.88, 0);
      c.scale.z = 1.15;
      this.torso.rotation.z = -0.02;
      this.torso.position.x = 0;
    }

    for (let i = 0; i < 2; i++) {
      const g = {
        up: add(this.root, limb(0.058, 0.047), suit), lo: add(this.root, limb(0.049, 0.04), suit), hand: add(this.root, gem(0.05), dark),
        joint: add(this.root, gem(0.052), dark), cap: add(this.root, new THREE.IcosahedronGeometry(kit === 'heavy' ? 0.09 : 0.075, 1), dark), cuff: add(this.root, new THREE.CylinderGeometry(0.054, 0.049, 1, 6), dark),
      };
      this.arms.push(g);
    }

    this.shaft = add(this.club, new THREE.CylinderGeometry(0.011, 0.008, 1, 6), metal);
    this.clubHead = add(this.club, loft([{ z: -0.05, w: 0.032, h: 0.036, n: 4 }, { z: -0.03, w: 0.062, h: 0.056, n: 4 }, { z: 0.03, w: 0.072, h: 0.062, n: 4 }, { z: 0.056, w: 0.042, h: 0.042, n: 4 }], 8).rotateY(Math.PI / 2), dark);
    this.putterHead = add(this.club, cbox(0.11, 0.032, 0.036, 4).rotateY(Math.PI / 2), trim);
    this.root.add(this.club);
    this.root.scale.setScalar((st.height ?? 1.78) / 1.78);
    this.setClub(0.7, false);
    this.pose(0);
    // Parts that never move relative to their group are merged per material: a handful of draw calls per group.
    // Arms and the club stay separate because the swing poses them every frame.
    const moving = new Set<THREE.Object3D>(this.arms.flatMap((a) => Object.values(a)));
    for (const g of [this.root, this.torso, this.head]) mergeStatic(g, moving);
  }

  private buildHead(st: FigureStyle, dark: THREE.Material, trim: THREE.Material, suit: THREE.Material, metal: THREE.Material, light: THREE.Material) {
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; this.head.add(o); return o;
    };
    const glass = new THREE.MeshStandardMaterial({ color: '#07080c', roughness: 0.08, metalness: 0.95, flatShading: true });
    hook(glass);
    // Faceted shell: ten sides around, chamfered superellipse sections.
    const shell = (w: number, h: number, n = 3, around = 10) => loft([
      { z: -0.15, w: w * 0.6, h: w * 0.6, n }, { z: -0.1, w: w * 0.9, h: w * 0.88, n }, { z: 0.01, w, h: w, n }, { z: h * 0.5, w: w * 0.9, h: w * 0.9, n }, { z: h * 0.76, w: w * 0.55, h: w * 0.55, n }, { z: h * 0.84, w: 0.05, h: 0.05, n },
    ], around).rotateX(-Math.PI / 2);
    switch (st.head) {
      case 'visor': {
        // Courier: rounded-square helmet, a wide black faceplate with a full-width lit slit, and a dorsal fin.
        add(shell(0.28, 0.23), suit);
        add(cbox(0.05, 0.095, 0.22, 4), glass, 0.115, 0.03);
        add(new THREE.BoxGeometry(0.006, 0.022, 0.2), light, 0.142, 0.036);
        for (const z of [-1, 1]) { const w = add(new THREE.BoxGeometry(0.006, 0.02, 0.06), light, 0.105, 0.036, z * 0.118); w.rotation.y = -z * 0.75; }
        add(cbox(0.17, 0.05, 0.014, 5), metal, -0.03, 0.15);
        break;
      }
      case 'slit': {
        // Demolition diver: a squared, armoured helm with a crest and a narrow slit.
        add(loft([{ z: -0.15, w: 0.21, h: 0.21, n: 5 }, { z: -0.1, w: 0.29, h: 0.27, n: 5 }, { z: 0.1, w: 0.29, h: 0.27, n: 5 }, { z: 0.165, w: 0.18, h: 0.17, n: 5 }], 8).rotateX(-Math.PI / 2), suit);
        add(cbox(0.27, 0.045, 0.035, 4), dark, -0.01, 0.17);
        add(cbox(0.05, 0.035, 0.2, 4), dark, 0.135, 0.02);
        add(new THREE.BoxGeometry(0.008, 0.012, 0.17), light, 0.162, 0.022);
        add(cbox(0.08, 0.07, 0.22, 4), dark, 0.11, -0.085);
        break;
      }
      case 'orb': {
        // Orbit forger: a faceted black glass dome, an equator ring and a curved lit visor line.
        add(new THREE.IcosahedronGeometry(0.155, 1), glass);
        add(new THREE.TorusGeometry(0.159, 0.006, 4, 40).rotateX(Math.PI / 2), metal, 0, -0.035);
        const arc = add(new THREE.TorusGeometry(0.158, 0.008, 4, 20, 1.7).rotateX(Math.PI / 2), light, 0, 0.03);
        arc.rotation.y = 0.85;
        add(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 8), dark, 0, -0.14);
        break;
      }
      case 'mono': {
        // Null: a clean pale egg with one lit ring for an eye, and a hairline seam.
        add(shell(0.245, 0.2, 2.2, 12), suit);
        add(new THREE.RingGeometry(0.028, 0.04, 24).rotateY(Math.PI / 2), light, 0.124, 0.02);
        add(new THREE.TorusGeometry(0.124, 0.004, 4, 40), metal, 0, 0.0);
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
        add(new THREE.IcosahedronGeometry(0.07, 1), glow(st.accent, 4), 0, 0.07);
        break;
      }
      case 'pipes': {
        const pipe = hard({ color: '#8f9aa5', metalness: 1, roughness: 0.25, side: THREE.DoubleSide }, new THREE.Color(st.accent), 0.2);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2, h = 0.25 + 0.32 * Math.abs(Math.sin(i * 1.7)), r = i === 0 ? 0 : 0.1;
          add(new THREE.CylinderGeometry(0.03, 0.022, h, 6, 1, true), pipe, Math.cos(a) * r, h / 2 - 0.12, Math.sin(a) * r);
          add(new THREE.CircleGeometry(0.027, 6).rotateX(-Math.PI / 2), light, Math.cos(a) * r, h - 0.15, Math.sin(a) * r);
        }
        break;
      }
      case 'crown': {
        // Seam walker: a squat obsidian helm ringed by five ember spikes, with a lit brow slit.
        add(loft([{ z: -0.15, w: 0.22, h: 0.22, n: 4 }, { z: -0.08, w: 0.3, h: 0.28, n: 4 }, { z: 0.09, w: 0.28, h: 0.27, n: 4 }, { z: 0.14, w: 0.2, h: 0.2, n: 4 }], 6).rotateX(-Math.PI / 2), dark);
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const k = add(new THREE.ConeGeometry(0.025, 0.12, 4), light, Math.cos(a) * 0.1, 0.19, Math.sin(a) * 0.1); k.rotation.z = -Math.cos(a) * 0.3; k.rotation.x = Math.sin(a) * 0.3; }
        add(new THREE.BoxGeometry(0.008, 0.016, 0.2), light, 0.145, 0.04);
        add(cbox(0.06, 0.05, 0.2, 4), glass, 0.12, 0.03);
        break;
      }
      case 'petal': {
        // Canopy grafter: a faceted dome with four petal plates folded back over the crown.
        add(new THREE.IcosahedronGeometry(0.14, 1), suit);
        for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; const p = add(new THREE.ConeGeometry(0.08, 0.2, 3).rotateX(Math.PI / 2), trim, Math.cos(a) * 0.06 - 0.03, 0.12, Math.sin(a) * 0.08); p.rotation.y = -a; p.rotation.z = 0.9; }
        add(new THREE.TorusGeometry(0.07, 0.008, 4, 24, 2.2).rotateY(Math.PI / 2), light, 0.13, 0.02);
        break;
      }
      case 'antenna': {
        // Relay rigger: a narrow wedge helm with twin swept antennae and a lit chin bar.
        add(shell(0.24, 0.22, 4, 6), suit);
        add(cbox(0.05, 0.08, 0.2, 4), glass, 0.11, 0.03);
        for (const z of [-0.07, 0.07]) { const a = add(new THREE.CylinderGeometry(0.006, 0.006, 0.36, 5), metal, -0.06, 0.28, z); a.rotation.z = 0.5; add(new THREE.OctahedronGeometry(0.018, 0), light, -0.15, 0.43, z); }
        add(new THREE.BoxGeometry(0.008, 0.01, 0.16), light, 0.135, -0.03);
        break;
      }
      case 'halo': {
        // Monolith keeper: a smooth pale capsule under a floating double ring.
        add(shell(0.23, 0.24, 2.4, 12), suit);
        add(new THREE.BoxGeometry(0.006, 0.012, 0.15), light, 0.118, 0.03);
        for (const [r, y] of [[0.17, 0.25], [0.12, 0.29]]) add(new THREE.TorusGeometry(r, 0.006, 4, 48).rotateX(Math.PI / 2), light, -0.01, y);
        break;
      }
      case 'fin': {
        // Spire courier: a streamlined helm with a tall swept dorsal fin and wide goggles.
        add(shell(0.25, 0.22, 3, 8), suit);
        add(cbox(0.05, 0.07, 0.24, 4), glass, 0.11, 0.035);
        add(new THREE.BoxGeometry(0.006, 0.016, 0.22), light, 0.138, 0.04);
        const fin = new THREE.Shape([new THREE.Vector2(0.06, 0), new THREE.Vector2(-0.16, 0), new THREE.Vector2(-0.2, 0.2)]);
        add(new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: false }).translate(0, 0, -0.007), trim, 0, 0.14);
        break;
      }
      case 'plumb': {
        add(new THREE.ConeGeometry(0.15, 0.42, 4).rotateX(Math.PI), hard({ color: '#b98a4a', metalness: 1, roughness: 0.3 }, new THREE.Color(st.accent), 0.2), 0, 0.2);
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
