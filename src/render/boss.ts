import * as THREE from 'three';
import type { Field, Vec } from '../sim/field';
import { ventBreath } from '../sim/field';
import { clamp } from '../sim/math';
import type { BossDef } from '../sim/types';
import { glow, std, U } from './atmo';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** A soft edge-lit shell: brightest where the surface turns away from the camera. */
function fresnel(color: string, power: number, lines = 0) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color(color) }, uK: { value: power }, uLines: { value: lines } },
    vertexShader: 'varying vec3 vN,vV,vP; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); vP=position; gl_Position=projectionMatrix*m; }',
    fragmentShader: `varying vec3 vN,vV,vP; uniform float uTime,uK,uLines; uniform vec3 uCol;
      void main(){ float f=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),2.6);
        float l=uLines>0.?smoothstep(.92,1.,sin(vP.y*uLines-uTime*1.4))*.8+smoothstep(.97,1.,sin(atan(vP.z,vP.x)*24.))*.4:0.;
        gl_FragColor=vec4(uCol*uK*(f*.55+l*f*.9+.015),1.); }`,
  });
}

interface CoreView { root: THREE.Group; glowM: THREE.MeshBasicMaterial; halo: THREE.Mesh; tether: THREE.Line; dying: number; hp: number; flash: number }

/**
 * Draws a boss: its body, the cores circling over the hole, their tethers and the shield over the green. Positions come
 * from the field on the clock the game passes in, so what is drawn is what the ball will meet.
 */
export class BossView {
  readonly group = new THREE.Group();
  /** Where the boss fires from and where the tethers meet. */
  readonly anchor = V();
  private cores: CoreView[] = [];
  private shield: THREE.Mesh | null = null;
  private shieldOpen = 0;
  private body = new THREE.Group();
  private spin: THREE.Object3D[] = [];
  private eye: THREE.MeshBasicMaterial | null = null;
  private ribs: THREE.Object3D[] = [];
  private tmp: Vec = { x: 0, y: 0, z: 0 };
  private fen: boolean;

  constructor(private field: Field, private def: BossDef) {
    this.fen = field.planet.terrain.kind === 'fen';
    const sh = field.shield!;
    if (this.fen) this.buildVoice(); else this.buildAppraiser();
    this.group.add(this.body);

    // The dome over the green.
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(sh.r, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2), fresnel(def.coreCol, this.fen ? 1.4 : 1.1, this.fen ? 9 : 5));
    this.shield.position.set(sh.x, sh.y - 0.2, sh.z);
    this.group.add(this.shield);

    field.cores.forEach((c) => {
      const root = new THREE.Group();
      const glowM = glow(def.coreCol, 4);
      if (this.fen) {
        // A stolen streetlight: a lamp in a cage of dark ribs.
        root.add(new THREE.Mesh(new THREE.SphereGeometry(c.r * 0.42, 24, 16), glowM));
        const rib = std({ color: '#0e1414', roughness: 0.5, metalness: 0.6 });
        for (let k = 0; k < 6; k++) {
          const t = new THREE.Mesh(new THREE.TorusGeometry(c.r * 0.78, 0.07, 6, 40), rib);
          t.rotation.y = (k / 6) * Math.PI;
          root.add(t);
        }
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 0.25, c.r * 0.4, c.r * 0.3, 12), rib);
        cap.position.y = c.r * 0.82;
        root.add(cap);
      } else {
        // A lens: a polished disc with a lit rim, always turning to look at something.
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.r * 0.22, 48).rotateX(Math.PI / 2), std({ color: '#0a0d14', roughness: 0.02, metalness: 1, envMapIntensity: 1.4 }));
        lens.scale.z = 0.6;
        root.add(lens);
        root.add(new THREE.Mesh(new THREE.TorusGeometry(c.r, c.r * 0.06, 10, 72), glowM));
        const iris = new THREE.Mesh(new THREE.CircleGeometry(c.r * 0.28, 40), glowM);
        iris.position.z = c.r * 0.08;
        root.add(iris);
      }
      const halo = new THREE.Mesh(new THREE.SphereGeometry(c.r * 1.25, 32, 20), fresnel(def.coreCol, 1.2));
      root.add(halo);
      const tether = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: def.coreCol, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      tether.frustumCulled = false;
      this.group.add(root, tether);
      this.cores.push({ root, glowM, halo, tether, dying: 0, hp: def.hole.boss?.hp ?? 3, flash: 0 });
    });
  }

  private buildAppraiser() {
    const f = this.field, s = f.planet.scale, g = f.greenC, base = f.height(g.x, g.z);
    const R = 34 * s, y = base + 62 * s;
    this.body.position.set(g.x, y, g.z + 30 * s);
    this.anchor.copy(this.body.position);
    const stone = std({ color: '#d9d3ca', roughness: 0.4 }), dark = std({ color: '#07080c', roughness: 0.02, metalness: 1, envMapIntensity: 1.2 });
    // Gyroscope rings around a black pupil, turning on different axes.
    for (let k = 0; k < 4; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R * (1 - k * 0.16), 0.9 * s - k * 0.12 * s, 12, 160), k ? dark : stone);
      ring.rotation.set(Math.PI / 2 + k * 0.5, k * 0.7, 0);
      ring.userData.rate = [0.03, -0.05, 0.07, -0.09][k];
      ring.castShadow = true;
      this.spin.push(ring);
      this.body.add(ring);
    }
    const lens = new THREE.Mesh(new THREE.CircleGeometry(R * 0.95, 96), fresnel('#cfe8ff', 0.5, 2));
    lens.rotation.x = -0.25;
    this.body.add(lens);
    this.eye = glow('#000000', 1);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(6 * s, 40, 24), this.eye);
    this.body.add(pupil);
    // Hairline threads down to the ground, as if it were hung for display.
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R * 0.3;
      pts.push(V(x, 0, z), V(x * 1.6, base - y - 4, z * 3));
    }
    this.body.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#e9f3ff', transparent: true, opacity: 0.25 })));
  }

  private buildVoice() {
    const f = this.field, s = f.planet.scale, g = f.greenC;
    // A throat of ribs rising from the water behind the green, glowing at the seams.
    const dir = V(g.x - f.nodes[f.nodes.length - 6].x, 0, g.z - f.nodes[f.nodes.length - 6].z).normalize();
    const c = V(g.x, f.planet.liquidLevel, g.z).addScaledVector(dir, 48 * s);
    this.body.position.copy(c);
    this.body.rotation.y = Math.atan2(dir.x, dir.z);
    this.anchor.copy(c).add(V(0, 14 * s, 0));
    const hide = std({ color: '#0b1112', roughness: 0.35, metalness: 0.3, emissive: '#3fe0c0', emissiveIntensity: 0.08 });
    for (let k = 0; k < 9; k++) {
      const r = (26 - Math.abs(k - 4) * 2.2) * s;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(r, (1.1 + (k % 2) * 0.4) * s, 10, 64, Math.PI), hide);
      rib.position.z = (k - 4) * 6 * s;
      rib.position.y = -4 * s;
      rib.userData.k = k;
      rib.castShadow = true;
      this.ribs.push(rib);
      this.body.add(rib);
    }
    this.eye = glow('#ffb35c', 0.4, { transparent: true, opacity: 1 });
    const deep = new THREE.Mesh(new THREE.CircleGeometry(20 * s, 64).rotateX(-Math.PI / 2), fresnel('#ffb35c', 0.6));
    deep.position.y = 0.3;
    this.body.add(deep);
    const throat = new THREE.Mesh(new THREE.SphereGeometry(4 * s, 24, 16), this.eye);
    throat.position.y = 6 * s;
    this.body.add(throat);
  }

  /** coreClock is the hole clock the cores are on: the shot's clock plus flight time while a shot plays. */
  update(dt: number, coreClock: number, time: number, hp: number[]) {
    const f = this.field;
    for (const o of this.spin) { o.rotation.z += dt * (o.userData.rate as number); }
    const v = f.vents[0];
    const breath = v ? ventBreath(v, coreClock) : Math.sin(time * 0.6);
    for (const r of this.ribs) { const k = r.userData.k as number; r.scale.setScalar(1 + breath * 0.035 * Math.sin(k + time)); }
    const open = f.cupOpen;
    if (this.eye) {
      if (this.fen) this.eye.color.set('#ffb35c').multiplyScalar((open ? 0.3 : 1.6) * (1 + breath * 0.4));
      else this.eye.color.set(open ? '#ffffff' : '#000000').multiplyScalar(open ? 3 + Math.sin(time * 3) : 1);
    }
    this.body.position.y += Math.sin(time * 0.4) * 0.01;

    this.cores.forEach((c, i) => {
      const p = f.coreAt(i, coreClock, this.tmp);
      c.root.position.set(p.x, p.y, p.z);
      if (!this.fen) c.root.lookAt(this.anchor.x, p.y, this.anchor.z); else c.root.rotation.y = time * 0.3 + i;
      if (hp[i] < c.hp) c.flash = 1;
      c.hp = hp[i];
      c.flash = Math.max(0, c.flash - dt * 1.5);
      if (hp[i] <= 0) {
        // Shatter: the core swells and goes out.
        c.dying = Math.min(1.2, c.dying + dt);
        const k = c.dying;
        c.root.scale.setScalar(1 + k * 1.8);
        c.glowM.color.set(this.def.coreCol).multiplyScalar(Math.max(0, 6 * (1 - k)));
        (c.halo.material as THREE.ShaderMaterial).uniforms.uK.value = Math.max(0, 3 * (1 - k));
        c.root.visible = k < 1.1;
        c.tether.visible = false;
        return;
      }
      // Damage shows as a stutter in the light.
      const hurt = 1 - hp[i] / (f.hole.boss?.hp ?? 3);
      const flick = hurt > 0 ? 0.55 + 0.45 * Math.sign(Math.sin(time * (9 + hurt * 14) + i * 3)) * Math.sin(time * 31 + i) : 1;
      c.glowM.color.set(this.def.coreCol).multiplyScalar((3 + c.flash * 8) * clamp(flick, 0.2, 1));
      (c.halo.material as THREE.ShaderMaterial).uniforms.uK.value = 1 + c.flash * 3 + hurt;
      const pos = c.tether.geometry.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(0, p.x, p.y, p.z); pos.setXYZ(1, this.anchor.x, this.anchor.y, this.anchor.z);
      pos.needsUpdate = true;
    });

    if (this.shield) {
      this.shieldOpen = open ? Math.min(1, this.shieldOpen + dt * 0.5) : 0;
      const m = this.shield.material as THREE.ShaderMaterial;
      m.uniforms.uK.value = (this.fen ? 1.4 : 1.1) * (1 - this.shieldOpen) * (1 + 0.15 * Math.sin(time * 2));
      this.shield.scale.setScalar(1 + this.shieldOpen * 0.4);
      this.shield.visible = this.shieldOpen < 1;
    }
  }

  /** Where each core is now, for the gun. Broken cores are left out. */
  targets(coreClock: number, hp: number[]): { i: number; p: THREE.Vector3; r: number }[] {
    return this.field.cores.flatMap((c, i) => {
      if (hp[i] <= 0) return [];
      const p = this.field.coreAt(i, coreClock, this.tmp);
      return [{ i, p: V(p.x, p.y, p.z), r: c.r }];
    });
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    });
    this.group.removeFromParent();
  }
}
