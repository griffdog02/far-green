import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Field } from '../sim/field';
import { std, U, type Look } from './atmo';

const additive = (col: string, opacity: number, side: THREE.Side = THREE.FrontSide) =>
  new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side, fog: false });

/**
 * The planet quirks, drawn in the same graphic language as the terrain: thin glowing outlines, flat fills and a few
 * merged meshes per hole. Brittle crust, canopy pads, flux ribbons, slow-time domes and the jetstream line.
 */
export class Quirks {
  readonly group = new THREE.Group();
  private mats: THREE.ShaderMaterial[] = [];
  private caps: THREE.Mesh[] = [];

  constructor(private field: Field, private look: Look, private ground: (x: number, z: number) => number) {
    this.crust();
    this.capsMesh();
    this.ribbons();
    this.domes();
    this.jet();
  }

  /** Crust patches: a draped cracked plate whose seams glow ember-orange. */
  private crust() {
    const list = this.field.crust;
    if (!list.length) return;
    const geos: THREE.BufferGeometry[] = [];
    for (const k of list) {
      const n = 28, g = new THREE.CircleGeometry(1, 48, 0, Math.PI * 2);
      g.rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      // Densify by subdividing radially: rebuild as a polar grid for a better drape.
      const pos: number[] = [], idx: number[] = [], uv: number[] = [];
      for (let i = 0; i <= n; i++) for (let j = 0; j <= 48; j++) {
        const r = i / n, a = (j / 48) * Math.PI * 2, u = Math.cos(a) * r * k.rx, v = Math.sin(a) * r * k.rz;
        const x = k.x + u * k.c - v * k.s, z = k.z + u * k.s + v * k.c;
        pos.push(x, this.ground(x, z) + 0.06, z); uv.push(r, 0);
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 48; j++) { const a = i * 49 + j, b = a + 49; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      void p;
      const m = new THREE.BufferGeometry();
      m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      m.setIndex(idx);
      geos.push(m);
    }
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color(this.look.glow) } },
      vertexShader: 'varying vec3 vW; varying float vR; void main(){ vR=uv.x; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform float uTime; uniform vec3 uCol; varying vec3 vW; varying float vR; vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); } float vor(vec2 p){ vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=h2(i+g); float d=length(g+o-f); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; } return d2-d1; } void main(){ float e=vor(vW.xz*.22); float w=fwidth(e); float seam=1.-smoothstep(w*.6,w*2.2,e); float rim=smoothstep(.9,.98,vR); float a=.42*(1.-rim)+seam*.95+rim*.9; vec3 base=vec3(.05,.03,.03); vec3 c=mix(base,uCol*(1.6+.4*sin(uTime*1.3+vW.x*.2)),max(seam,rim)); gl_FragColor=vec4(c,a*smoothstep(1.,.97,vR)); }',
    });
    this.mats.push(mat);
    const o = new THREE.Mesh(mergeGeometries(geos)!, mat);
    o.renderOrder = 2;
    this.group.add(o);
  }

  /** Canopy pads: a glowing disc on a slender stalk, with a lit rim. */
  private capsMesh() {
    if (!this.field.caps.length) return;
    const stems: THREE.BufferGeometry[] = [], pads: THREE.BufferGeometry[] = [], rims: THREE.BufferGeometry[] = [];
    for (const c of this.field.caps) {
      const g = this.ground(c.x, c.z), h = c.cy - g;
      stems.push(new THREE.CylinderGeometry(0.18, 0.32, h + 1, 8).translate(c.x, g + (h - 1) / 2, c.z));
      pads.push(new THREE.CylinderGeometry(c.r, c.r * 0.82, 0.35, 32).translate(c.x, c.cy - 0.2, c.z));
      rims.push(new THREE.TorusGeometry(c.r, 0.09, 6, 64).rotateX(Math.PI / 2).translate(c.x, c.cy, c.z));
    }
    this.group.add(new THREE.Mesh(mergeGeometries(stems)!, std({ color: '#0e2a26', roughness: 0.6 })));
    const pad = new THREE.Mesh(mergeGeometries(pads)!, std({ color: '#16473e', roughness: 0.4, emissive: this.look.glow, emissiveIntensity: 0.35 }));
    this.group.add(pad, new THREE.Mesh(mergeGeometries(rims)!, additive(this.look.glow, 0.95)));
    this.caps.push(pad);
  }

  /** Flux ribbons: a flat translucent band along the corridor with chevrons streaming in its direction. */
  private ribbons() {
    for (const R of this.field.ribbons) {
      const len = R.len, w = R.r * 1.6;
      const g = new THREE.PlaneGeometry(w, len, 1, 1).rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color(this.look.glow) }, uLen: { value: len } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float uTime,uLen; uniform vec3 uCol; varying vec2 vUv; void main(){ float x=abs(vUv.x-.5)*2.; float y=vUv.y*uLen/6.; float chev=fract(y+x*.6-uTime*1.4); float c=smoothstep(.0,.08,chev)*smoothstep(.22,.1,chev); float edge=smoothstep(.9,.98,x)*smoothstep(1.,.98,x); float fade=smoothstep(0.,.05,vUv.y)*smoothstep(1.,.95,vUv.y); gl_FragColor=vec4(uCol*(c*.55*(1.-x*.6)+edge*.9+.05)*fade,1.); }',
      });
      this.mats.push(mat);
      const m = new THREE.Mesh(g, mat);
      m.position.set((R.ax + R.bx) / 2, (R.ay + R.by) / 2, (R.az + R.bz) / 2);
      // Plane's length runs along -z after the rotation (uv.y grows toward -z): point it from a to b.
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(R.dx, R.dy, R.dz));
      this.group.add(m);
      // Pylons under each end.
      for (const [x, y, z] of [[R.ax, R.ay, R.az], [R.bx, R.by, R.bz]]) {
        const gh = this.ground(x, z), p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.5, y - gh + 2, 6).translate(0, (y - gh) / 2, 0), std({ color: '#2a3038', roughness: 0.3, metalness: 0.8 }));
        p.position.set(x, gh, z);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(R.r * 0.8, 0.12, 6, 48), additive(this.look.glow, 0.9));
        ring.position.set(x, y, z);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(R.dx, R.dy, R.dz));
        this.group.add(p, ring);
      }
    }
  }

  /** Slow-time domes: a crystalline shell drawn as faint latitude lines and a fresnel rim. */
  private domes() {
    for (const D of this.field.domes) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color(this.look.glow) } },
        vertexShader: 'varying vec3 vN,vV,vP; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); vP=position; gl_Position=projectionMatrix*m; }',
        fragmentShader: 'uniform float uTime; uniform vec3 uCol; varying vec3 vN,vV,vP; void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),3.); float y=normalize(vP).y; float l=fract(y*9.-uTime*.05); float w=fwidth(y*9.); float ln=1.-smoothstep(0.,w*1.5,min(l,1.-l)); gl_FragColor=vec4(uCol*(f*.35+ln*.18+.015),1.); }',
      });
      this.mats.push(mat);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(D.r, 3), mat);
      m.position.set(D.x, D.cy, D.z);
      this.group.add(m);
    }
  }

  /** The jetstream: a sheet of thin streaks at the height where it starts, along the hole. */
  private jet() {
    const J = this.field.jet;
    if (!J) return;
    const N = this.field.nodes, pos: number[] = [];
    const a = Math.atan2(J.x, -J.z), sx = Math.sin(a), sz = -Math.cos(a);
    for (let i = 0; i < N.length; i += 2) for (let k = -3; k <= 3; k++) {
      const n = N[i], ox = n.x + k * 14 + Math.sin(i * 7.1 + k) * 6, oz = n.z + Math.cos(i * 3.3 + k) * 6;
      const y = this.field.tee.y + J.height + Math.sin(i + k) * 0.6, L = 8 + (i * 13 + k * 7) % 10;
      pos.push(ox - sx * L / 2, y, oz - sz * L / 2, ox + sx * L / 2, y, oz + sz * L / 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uDir: { value: new THREE.Vector2(sx, sz) } },
      vertexShader: 'uniform float uTime; uniform vec2 uDir; varying float vA; void main(){ vec3 p=position; float s=mod(dot(p.xz,uDir)+uTime*14.,60.); p.xz+=uDir*(s-30.)*.15; vA=.5+.5*sin(dot(p.xz,uDir)*.1+uTime); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(vec3(.85,.93,1.)*.35*vA,1.); }',
    });
    this.mats.push(mat);
    const lines = new THREE.LineSegments(g, mat);
    lines.frustumCulled = false;
    this.group.add(lines);
  }

  update(time: number) {
    for (const c of this.caps) (c.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + 0.12 * Math.sin(time * 2);
  }

  dispose() {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  }
}
