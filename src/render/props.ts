import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Field } from '../sim/field';
import { newSample, ventBreath } from '../sim/field';
import { rng } from '../sim/math';
import type { PlacedProp } from '../sim/props';
import { glow, hook, std, U, type Look } from './atmo';
import { terrainUniforms, type Slicer, type Terrain } from './terrain';

/** Builds the meshes for everything standing on a hole, and animates wells and vents. */
export class Props {
  readonly group = new THREE.Group();
  private lungs: THREE.Object3D[] = [];
  private halos: THREE.Mesh[] = [];
  private vents: { pts: THREE.Points; mat: THREE.ShaderMaterial; i: number }[] = [];
  /** Wells and vents, which a boss hole swaps as it changes phase. */
  private hazards = new THREE.Group();

  constructor(private field: Field, private look: Look, private density: number) {}

  async build(terrain: Terrain, slice: Slicer) {
    const stone = std({ color: this.field.planet.scatter?.stone ?? (this.field.planet.id === 'vitrine' ? '#0d0e13' : '#1a2024'), roughness: 0.16, metalness: 0.55 });
    const pale = std({ color: '#d8d2c6', roughness: 0.55 });
    const concrete = std({ color: '#8f8c86', roughness: 0.9 });
    const dark = std({ color: '#121418', roughness: 0.6, metalness: 0.4 });
    const wall = std({ color: '#58636a', roughness: 0.9 });
    const roof = std({ color: '#171b20', roughness: 0.8 });
    const wood = std({ color: '#4a5a58', roughness: 0.7 });
    const bulb = glow(this.look.lamp, 7);
    const windowLit = glow(this.look.lamp, 2.1), windowDark = std({ color: '#05080a', roughness: 0.1, metalness: 0.8 });
    const doorway = glow('#8ff0cf', 1.3);
    // Boxes of one material are merged: a whole hole of props is only a few draw calls.
    const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const put = (p: PlacedProp, m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
      g.translate(x, y, z);
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z));
      const n = g.index ? g.toNonIndexed() : g;
      n.deleteAttribute('uv');
      const list = bins.get(m);
      if (list) list.push(n); else bins.set(m, [n]);
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const lamps: THREE.Vector4[] = [];

    this.field.props.forEach((p, i) => {
      const { w, h, d } = p;
      switch (p.kind) {
        case 'monolith': put(p, stone, box(w, h + 4, d), 0, h / 2 - 2, 0); break;
        case 'frame':
          put(p, pale, box(d, h + 10, d), -w / 2 + d / 2, h / 2 - 5, 0); put(p, pale, box(d, h + 10, d), w / 2 - d / 2, h / 2 - 5, 0); put(p, pale, box(w, d, d), 0, h - d / 2, 0);
          put(p, bulb, box(w - d * 2, 0.07, 0.07), 0, h - d - 0.05, 0);
          break;
        case 'stairs': {
          const n = Math.round(h / 0.45);
          for (let k = 0; k < n; k++) put(p, concrete, box(w, 0.45, (d / n) * 1.6), 0, (k + 0.5) * (h / n), d / 2 - (k + 0.5) * (d / n));
          for (const s of [-1, 1]) {
            const rail = box(0.09, 0.09, Math.hypot(h, d)); rail.rotateX(Math.atan2(h, d)); put(p, dark, rail, (s * w) / 2, h / 2 + 1.3, 0);
            put(p, concrete, box(0.35, h, 0.5), s * (w / 2 - 0.2), h / 2 - 0.5, -d / 2 + 0.3);
          }
          break;
        }
        case 'lamp': {
          put(p, dark, new THREE.CylinderGeometry(0.06, 0.11, h + 2, 10), 0, h / 2 - 1, 0);
          put(p, dark, box(0.1, 0.08, 1.9), 0, h, -0.85); put(p, dark, box(0.26, 0.12, 0.66), 0, h + 0.02, -1.7); put(p, bulb, box(0.18, 0.03, 0.5), 0, h - 0.055, -1.7);
          lamps.push(new THREE.Vector4(p.x - Math.sin(p.yaw) * 1.7, p.y + h, p.z - Math.cos(p.yaw) * 1.7, 22));
          break;
        }
        case 'door':
          put(p, wood, box(0.1, h, 0.16), -w / 2, h / 2, 0); put(p, wood, box(0.1, h, 0.16), w / 2, h / 2, 0); put(p, wood, box(w + 0.1, 0.1, 0.16), 0, h, 0);
          put(p, doorway, box(w - 0.1, h - 0.05, 0.01), 0, h / 2, 0);
          { const leaf = box(w - 0.12, h - 0.08, 0.05); leaf.translate((w - 0.12) / 2, 0, 0); leaf.rotateY(0.75); put(p, wood, leaf, -w / 2 + 0.05, h / 2, 0.06); }
          lamps.push(new THREE.Vector4(p.x, p.y + 1.5, p.z, 4));
          break;
        case 'house': {
          const wh = h * 0.62;
          put(p, wall, box(w, wh + 5, d), 0, wh / 2 - 2.5, 0);
          put(p, roof, gable(w + 0.9, h * 0.42, d + 1), 0, wh, 0);
          const lit = (i * 7 + this.field.hole.seed) % 3;
          const winX = [-w * 0.3, 0, w * 0.3];
          winX.forEach((x, k) => {
            if (k === 1) { put(p, wood, box(0.95, 2, 0.08), x, 1, d / 2 + 0.02); put(p, lit === 1 ? windowLit : windowDark, box(0.5, 0.35, 0.04), x, 1.62, d / 2 + 0.06); return; }
            put(p, roof, box(1.3, 1.25, 0.06), x, wh * 0.58, d / 2 + 0.01);
            put(p, k === lit ? windowLit : windowDark, box(1.1, 1.05, 0.06), x, wh * 0.58, d / 2 + 0.04);
            put(p, roof, box(0.05, 1.05, 0.08), x, wh * 0.58, d / 2 + 0.05);
          });
          put(p, roof, box(0.7, 2, 0.7), w * 0.3, wh + h * 0.4, -d * 0.15);
          break;
        }
        case 'booth':
          for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(p, dark, box(0.08, h, 0.08), (x * w) / 2, h / 2, (z * d) / 2);
          put(p, dark, box(w + 0.1, 0.22, d + 0.1), 0, h, 0); put(p, bulb, box(w * 0.7, 0.03, d * 0.7), 0, h - 0.13, 0);
          put(p, dark, box(0.3, 0.5, 0.16), 0, 1.35, -d / 2 + 0.1);
          lamps.push(new THREE.Vector4(p.x, p.y + h, p.z, 7));
          break;
        case 'bench': put(p, pale, box(w, 0.1, d), 0, h, 0); put(p, pale, box(0.12, h, d), -w * 0.4, h / 2, 0); put(p, pale, box(0.12, h, d), w * 0.4, h / 2, 0); break;
        case 'tripod':
          for (let k = 0; k < 3; k++) { const l = new THREE.CylinderGeometry(0.018, 0.018, h * 1.05, 6); l.rotateZ(0.24); l.translate(0.19, h / 2, 0); l.rotateY((k / 3) * Math.PI * 2); put(p, wood, l); }
          put(p, dark, box(0.22, 0.2, 0.16), 0, h + 0.1, 0); put(p, doorway, box(0.03, 0.03, 0.01), 0, h + 0.1, 0.085);
          break;
        case 'lung': this.lung(p); break;
        case 'stalk': break;
      }
    });
    for (const [m, list] of bins) {
      const o = new THREE.Mesh(mergeGeometries(list)!, m);
      o.castShadow = !(m instanceof THREE.MeshBasicMaterial);
      o.receiveShadow = true;
      this.group.add(o);
      list.forEach((g) => g.dispose());
      await slice.tick();
    }
    terrainUniforms.uLamps.value.forEach((v, i) => { if (lamps[i]) v.copy(lamps[i]); else v.set(0, -999, 0, 0); });
    this.stalks();
    this.group.add(this.hazards);
    this.wells();
    this.buildVents();
    await this.scatter(terrain, slice);
    return this;
  }

  /** A ribbed, flared tower that swells as it breathes. */
  private lung(p: PlacedProp) {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const r = 0.5 - 0.3 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) + 0.2 * Math.max(0, t - 0.8) * 5 * 0.5 + Math.abs(Math.sin(t * 30)) * 0.018;
      pts.push(new THREE.Vector2(r * p.w, t * (p.h + 2) - 2));
    }
    const mat = std({ color: '#39324d', roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide, emissive: this.look.glow, emissiveIntensity: 0.02 });
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), mat);
    m.position.set(p.x, p.y, p.z);
    m.castShadow = m.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.CircleGeometry(p.w * 0.26, 40).rotateX(-Math.PI / 2), glow(this.look.glow, 1.2, { transparent: true, opacity: 0.8 }));
    ring.position.y = p.h * 0.86;
    m.add(ring);
    this.lungs.push(m);
    this.group.add(m);
  }

  private stalks() {
    const list = this.field.props.filter((p) => p.kind === 'stalk');
    if (!list.length) return;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.015, 0.4, 0), new THREE.Vector3(-0.02, 0.75, 0.01), new THREE.Vector3(0.05, 0.96, 0), new THREE.Vector3(0.14, 1, 0)]);
    const stem = new THREE.TubeGeometry(curve, 22, 0.011, 7);
    const pos = stem.attributes.position;
    for (let i = 0; i < pos.count; i++) { const k = 1.5 - pos.getY(i) * 1.25, c = curve.getPointAt(Math.min(1, Math.max(0, pos.getY(i) * 0.9))); pos.setX(i, c.x + (pos.getX(i) - c.x) * k); pos.setZ(i, pos.getZ(i) * k); }
    stem.computeVertexNormals();
    const bells: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 7; k++) {
      const at = curve.getPointAt(0.76 + k * 0.04), s = 0.005 + k * 0.0016;
      const b = new THREE.LatheGeometry([[0.06, 1.5], [0.08, 0], [0.5, -0.5], [0.8, -1.6], [0.75, -3.2], [0.4, -4.6]].map(([x, y]) => new THREE.Vector2(x * s, y * s * 1.5)), 12);
      b.translate(at.x, at.y - 0.012 - k * 0.003, at.z);
      bells.push(b);
    }
    const bellG = mergeGeometries(bells)!;
    const stemM = std({ color: '#1b2b2a', roughness: 0.6 }), bellM = std({ color: '#16302c', roughness: 0.5, side: THREE.DoubleSide, emissive: this.look.glow, emissiveIntensity: 0.55 });
    for (const [g, m] of [[stem, stemM], [bellG, bellM]] as const) {
      const inst = new THREE.InstancedMesh(g, m, list.length);
      const o = new THREE.Object3D();
      list.forEach((p, i) => { o.position.set(p.x, p.y - 0.4, p.z); o.rotation.y = p.yaw; const t = 0.8 + p.w * 1.2; o.scale.set(p.h * t, p.h, p.h * t); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); });
      inst.castShadow = m === stemM;
      inst.frustumCulled = false;
      this.group.add(inst);
    }
  }

  private wells() {
    for (const w of this.field.wells) {
      const pull = w.strength > 0;
      const core = new THREE.Mesh(new THREE.SphereGeometry(w.r, 48, 32), pull ? std({ color: '#000000', roughness: 0.02, metalness: 1, envMapIntensity: 0.35 }) : glow('#e9f3ff', 1.15));
      core.position.set(w.x, w.cy, w.z);
      core.castShadow = true;
      // The field is drawn as shells of fine lines drifting inwards or outwards.
      const halo = new THREE.Mesh(new THREE.SphereGeometry(w.reach, 48, 32), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color(pull ? '#7a8cff' : '#ffe6c2') } },
        vertexShader: 'varying vec3 vN,vV,vP; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); vP=normalize(position); gl_Position=projectionMatrix*m; }',
        fragmentShader: 'varying vec3 vN,vV,vP; uniform float uTime; uniform vec3 uCol; void main(){ float f=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),3.5); float l=smoothstep(.94,1.,sin(vP.y*70.)); gl_FragColor=vec4(uCol*(f*.16+l*f*.35),1.); }',
      }));
      halo.position.copy(core.position);
      this.hazards.add(core, halo);
      for (let k = 0; k < 3; k++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.004, 6, 120), glow(pull ? '#8f9dff' : '#ffe9c9', 1.6, { transparent: true, opacity: 0.6 }));
        ring.position.copy(core.position);
        ring.userData = { r: w.r, reach: w.reach * 0.55, k, pull };
        ring.rotation.set(Math.PI / 2 + 0.25 * k, 0.2 * k, 0);
        this.halos.push(ring);
        this.hazards.add(ring);
      }
    }
  }

  private buildVents() {
    this.field.vents.forEach((v, i) => {
      const n = Math.round(900 * this.density), r = rng(i + 5), seed = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) seed.set([Math.sqrt(r()) * v.r, r() * Math.PI * 2, r()], k * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uFlow: { value: 0 }, uBreath: { value: 0 }, uH: { value: v.height }, uCol: { value: new THREE.Color(this.look.glow) } },
        vertexShader: `uniform float uFlow,uBreath,uH; varying float vA; void main(){ float y=fract(position.z+uFlow);
          float a=position.y+y*2.2; float rad=position.x*(.55+.45*y); vec3 p=vec3(cos(a)*rad,y*uH,sin(a)*rad);
          vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(90./-m.z,1.,7.);
          vA=sin(y*3.1416)*(.18+.82*max(uBreath,0.)+.3*max(-uBreath,0.)); }`,
        fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(uCol*smoothstep(.5,0.,d)*vA*.9,1.); }',
      });
      const pts = new THREE.Points(g, mat);
      pts.position.set(v.x, v.base, v.z);
      pts.frustumCulled = false;
      this.hazards.add(pts);
      this.vents.push({ pts, mat, i });
    });
  }

  /** Rebuilds the wells and vents from the field, after a boss phase change. */
  rebuildHazards() {
    this.hazards.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.hazards.clear();
    this.halos = []; this.vents = [];
    this.wells();
    this.buildVents();
  }

  /** Instanced ground cover: glass shards on Vitrine, reeds on Undertow. */
  private async scatter(terrain: Terrain, slice: Slicer) {
    const f = this.field, s = f.planet.scale, sc = f.planet.scatter;
    if (sc?.cover === 'none') return;
    const fen = sc ? sc.cover === 'reed' : f.planet.terrain.kind === 'fen';
    const r = rng(f.hole.seed + 77), sm = newSample();
    const max = Math.round((fen ? 26000 : 3800) * this.density);
    const g = fen ? blade() : new THREE.OctahedronGeometry(0.5, 0).scale(0.35, 1.6, 0.35);
    const mat = fen
      ? hook(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide }), 'reed', (sh) => {
        sh.uniforms.uTip = { value: new THREE.Color(this.look.glow) };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vT;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=position.y; vec4 ip=instanceMatrix*vec4(0.,0.,0.,1.); float sw=sin(uTime*1.3+ip.x*.16+ip.z*.11)+.5*sin(uTime*2.7+ip.x*.5); transformed.x+=sw*.09*vT*vT; transformed.z+=sw*.05*vT*vT;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTip; varying float vT;')
          .replace('#include <emissivemap_fragment>', 'diffuseColor.rgb*=.25+.9*vT; totalEmissiveRadiance+=uTip*smoothstep(.86,1.,vT)*.5;');
      })
      : std({ color: sc?.coverCol ?? '#b7c4d6', roughness: 0.05, metalness: 0.85 });
    const inst = new THREE.InstancedMesh(g, mat, max);
    const o = new THREE.Object3D(), c = new THREE.Color();
    let n = 0;
    for (let k = 0; k < max * 6 && n < max; k++) {
      if (k % 400 === 0) await slice.tick();
      const node = f.nodes[Math.floor(r() * f.nodes.length)];
      const a = r() * Math.PI * 2, d = node.w + r() * r() * 75 * s;
      const x = node.x + Math.cos(a) * d + (r() - 0.5) * 18 * s, z = node.z + Math.sin(a) * d + (r() - 0.5) * 18 * s;
      const q = r(), rot = r() * 6.28;
      f.sample(x, z, sm);
      if (sm.fair < (fen ? 1.4 : 5) || sm.green < 5 || sm.sand < 1 || sm.mirror < 2 || Math.hypot(x, z) < 14) continue;
      if (fen ? sm.h < f.liquid - 0.7 : sm.h < f.liquid || Math.sin(x * 0.06) * Math.sin(z * 0.05) < 0.25) continue;
      o.position.set(x, terrain.meshHeight(x, z) - 0.05, z);
      if (fen) { const h = (0.35 + q * 0.9) * (0.6 + Math.min(1, sm.fair / 12)); o.rotation.set((r() - 0.5) * 0.5, rot, (r() - 0.5) * 0.4); o.scale.set(1, h, 1); } else { const h = 0.2 + q * q * q * 2.6; o.rotation.set((r() - 0.5) * 1.1, rot, (r() - 0.5) * 1.1); o.scale.setScalar(h); }
      o.updateMatrix();
      inst.setMatrixAt(n, o.matrix);
      if (fen) inst.setColorAt(n, c.setHSL(0.36 + q * 0.1, 0.24, 0.13 + r() * 0.11));
      n++;
    }
    inst.count = n;
    inst.frustumCulled = false;
    inst.receiveShadow = true;
    inst.castShadow = !fen;
    this.group.add(inst);
  }

  update(dt: number, clock: number, time: number) {
    for (const r of this.halos) {
      const u = r.userData as { r: number; reach: number; k: number; pull: boolean };
      let t = (time * 0.12 + u.k / 3) % 1;
      if (u.pull) t = 1 - t;
      r.scale.setScalar(u.r * 1.15 + (u.reach - u.r) * t);
      ((r as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.6;
    }
    for (const v of this.vents) {
      const b = ventBreath(this.field.vents[v.i], clock);
      v.mat.uniforms.uBreath.value = b;
      v.mat.uniforms.uFlow.value += dt * (b > 0 ? b * 0.75 : b * 0.5);
    }
    if (this.lungs.length) {
      const b = this.field.vents[0] ? ventBreath(this.field.vents[0], clock) : 0;
      for (const l of this.lungs) { const k = 1 - b * 0.07; l.scale.set(k, 1 + b * 0.02, k); ((l as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 0.03 + Math.max(0, b) * 0.22; }
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
  }
}

function blade(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.028, 0, 0, 0.028, 0, 0, -0.022, 0.5, 0.03, 0.022, 0.5, 0.03, 0, 1, 0.13], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.7, 0.7, 0, 0.7, 0.7, 0, 0.8, 0.6, 0, 0.8, 0.6, 0, 1, 0.3], 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  return g;
}

/** A pitched roof with its ridge along x. */
function gable(w: number, h: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2);
}
