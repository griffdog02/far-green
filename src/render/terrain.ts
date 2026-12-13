import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { newSample, type Field } from '../sim/field';
import { clamp, smooth } from '../sim/math';
import { hook, NOISE_GLSL, U, type Look } from './atmo';

const N = 32; // cells per tile edge

interface Tile { x: number; z: number; size: number; kids?: Tile[]; h?: Float32Array; n?: number }
/** Far tiles, which only ever show as distant silhouette, use half as many cells per edge. */
const FAR_TILE = 200;

export const terrainUniforms = {
  /** Green-reading overlay strength */
  uRead: { value: 0 },
  /** Landing zone: x, z, radius, strength */
  uTarget: { value: new THREE.Vector4(0, 0, 1, 0) },
  uLamps: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uLampCol: { value: new THREE.Color() },
};

/** Lets long work run in slices so the transit animation keeps moving. */
export class Slicer {
  private last = performance.now();
  async tick() {
    if (performance.now() - this.last > 9) {
      await new Promise<void>((r) => setTimeout(r, 0));
      this.last = performance.now();
    }
  }
}

export class Terrain {
  readonly group = new THREE.Group();
  private root: Tile;
  private mat: THREE.Material;
  private index: THREE.BufferAttribute;
  private indexFar: THREE.BufferAttribute;
  private shadeGrid!: Float32Array;
  private G = 220;
  /** Leaf tiles built, for the perf readout. */
  tiles = 0;

  constructor(private field: Field, private look: Look, private detail: number) {
    const b = field.bounds, s = field.planet.scale;
    const size = Math.max(b.x1 - b.x0, b.z1 - b.z0) + 1700 * s;
    this.root = { x: (b.x0 + b.x1) / 2 - size / 2, z: (b.z0 + b.z1) / 2 - size / 2, size };
    this.mat = this.material();
    this.index = this.makeIndex(N);
    this.indexFar = this.makeIndex(N / 2);
  }

  async build(slice: Slicer) {
    await this.coarse(slice);
    const leaves: Tile[] = [];
    const split = (t: Tile) => {
      if (t.size / N <= this.cellFor(t)) { leaves.push(t); return; }
      const h = t.size / 2;
      t.kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => ({ x: t.x + i * h, z: t.z + j * h, size: h }));
      t.kids.forEach(split);
    };
    split(this.root);
    // Tiles are merged into a 4x4 grid of chunks: a handful of draw calls for the whole ground instead of one per
    // tile, while chunks behind the camera are still culled.
    const K = 4, cs = this.root.size / K, quads: THREE.BufferGeometry[][] = Array.from({ length: K * K }, () => []);
    for (const t of leaves) {
      const q = clamp(Math.floor((t.x + t.size / 2 - this.root.x) / cs), 0, K - 1) + clamp(Math.floor((t.z + t.size / 2 - this.root.z) / cs), 0, K - 1) * K;
      quads[q].push(this.tile(t));
      await slice.tick();
    }
    for (const list of quads) {
      if (!list.length) continue;
      const g = mergeGeometries(list)!;
      list.forEach((x) => x.dispose());
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.mat);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
    this.tiles = leaves.length;
    return this;
  }

  /** Target cell size for a tile: fine on the green and tee, coarser with distance from play. */
  private cellFor(t: Tile): number {
    const f = this.field, s = f.planet.scale, cx = t.x + t.size / 2, cz = t.z + t.size / 2, r = t.size * 0.71;
    const near = (x: number, z: number) => Math.max(0, Math.hypot(cx - x, cz - z) - r);
    // Fine where the ball is played; away from the line of play the cells grow quickly, since far ground only
    // shows as silhouette and shading.
    const green = 0.42 + Math.max(0, near(f.greenC.x, f.greenC.z) - 16) * 0.09;
    const tee = 0.6 + Math.max(0, near(0, 0) - 10) * 0.1;
    const line = 0.95 * s + Math.max(0, f.edge(cx, cz) - r) * 0.075;
    // The green keeps most of its resolution on every tier: its slopes are what a putt is read from.
    return Math.min(green * Math.min(this.detail, 2.1), Math.min(tee, line) * this.detail);
  }

  /** Low-resolution height grid, marched towards the sun for soft baked dune shadows. */
  private async coarse(slice: Slicer) {
    const { G, root, field } = this;
    const H = new Float32Array(G * G), S = new Float32Array(G * G * 2), c = root.size / (G - 1);
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) H[j * G + i] = field.height(root.x + i * c, root.z + j * c);
      await slice.tick();
    }
    const d = U.uSunDir.value, hl = Math.hypot(d.x, d.z) + 1e-5, dx = d.x / hl, dz = d.z / hl, rise = d.y / hl;
    const at = (i: number, j: number) => H[clamp(Math.round(j), 0, G - 1) * G + clamp(Math.round(i), 0, G - 1)];
    const lerpAt = (i: number, j: number) => {
      i = clamp(i, 0, G - 1.001); j = clamp(j, 0, G - 1.001);
      const a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * G + a;
      return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + G] * (1 - u) + H[k + G + 1] * u) * v;
    };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const h = H[j * G + i];
      let lit = 1;
      for (let k = 1; k < 34; k++) {
        const t = k * 0.8, over = lerpAt(i + dx * t, j + dz * t) - (h + 0.6 + t * c * rise);
        lit = Math.min(lit, 1 - smooth(-0.1 - t * c * 0.02, 0.5 + t * c * 0.03, over));
      }
      const avg = (at(i - 3, j) + at(i + 3, j) + at(i, j - 3) + at(i, j + 3)) / 4;
      S[(j * G + i) * 2] = lit;
      S[(j * G + i) * 2 + 1] = clamp(1 - (avg - h) * 0.05, 0.45, 1.1);
    }
    this.shadeGrid = S;
  }

  private shade(x: number, z: number, ch: 0 | 1) {
    const { G, root, shadeGrid: S } = this, c = root.size / (G - 1);
    const i = clamp((x - root.x) / c, 0, G - 1.001), j = clamp((z - root.z) / c, 0, G - 1.001);
    const a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b;
    const g = (p: number, q: number) => S[((b + q) * G + a + p) * 2 + ch];
    return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v;
  }

  private tile(t: Tile): THREE.BufferGeometry {
    const N = t.size >= FAR_TILE ? 16 : 32, V = N + 1;
    t.n = N;
    const c = t.size / N, s = newSample(), W = V + 2;
    const H = new Float32Array(W * W);
    const total = V * V + V * 4;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), sdf = new Float32Array(total * 4), mis = new Float32Array(total * 3);
    const hs = new Float32Array(V * V);
    const cl = (v: number) => clamp(v, -30, 30);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = t.x + (i - 1) * c, z = t.z + (j - 1) * c;
      this.field.sample(x, z, s);
      H[j * W + i] = s.h;
      if (i > 0 && j > 0 && i <= V && j <= V) {
        const k = (j - 1) * V + i - 1;
        hs[k] = s.h;
        pos.set([x, s.h, z], k * 3);
        sdf.set([cl(Math.min(s.fair, s.tee)), cl(s.green), cl(s.sand), cl(s.mirror)], k * 4);
        mis.set([this.shade(x, z, 0), this.shade(x, z, 1), s.edge], k * 3);
      }
    }
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = (j + 1) * W + i + 1;
      const nx = H[k - 1] - H[k + 1], nz = H[k - W] - H[k + W], l = 1 / Math.hypot(nx, nz, 2 * c);
      nor.set([nx * l, 2 * c * l, nz * l], (j * V + i) * 3);
    }
    // Skirts hide the seams between tiles of different resolution.
    let q = V * V;
    for (let e = 0; e < 4; e++) for (let i = 0; i < V; i++, q++) {
      const k = e === 0 ? i : e === 1 ? (V - 1) * V + i : e === 2 ? i * V : i * V + V - 1;
      pos.set([pos[k * 3], pos[k * 3 + 1] - c * 1.2 - 0.2, pos[k * 3 + 2]], q * 3);
      nor.copyWithin(q * 3, k * 3, k * 3 + 3);
      sdf.copyWithin(q * 4, k * 4, k * 4 + 4);
      mis.copyWithin(q * 3, k * 3, k * 3 + 3);
    }
    t.h = hs;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aSdf', new THREE.BufferAttribute(sdf, 4));
    g.setAttribute('aMis', new THREE.BufferAttribute(mis, 3));
    g.setIndex(N === 32 ? this.index : this.indexFar);
    return g;
  }

  private makeIndex(N: number): THREE.BufferAttribute {
    const V = N + 1, ix: number[] = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
      ix.push(a, c, b, b, c, d);
    }
    for (let e = 0; e < 4; e++) for (let i = 0; i < N; i++) {
      const at = (n: number) => (e === 0 ? n : e === 1 ? (V - 1) * V + n : e === 2 ? n * V : n * V + V - 1);
      const a = at(i), b = at(i + 1), c = V * V + e * V + i, d = c + 1;
      if (e === 0 || e === 3) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d);
    }
    return new THREE.BufferAttribute(new Uint16Array(ix), 1);
  }

  /** Height of the drawn surface, so objects sit on the mesh rather than on the ideal field. */
  meshHeight(x: number, z: number): number {
    let t = this.root;
    if (x < t.x || z < t.z || x >= t.x + t.size || z >= t.z + t.size) return this.field.height(x, z);
    while (t.kids) {
      const h = t.size / 2;
      t = t.kids[(x >= t.x + h ? 1 : 0) + (z >= t.z + h ? 2 : 0)];
    }
    const H = t.h!, N = t.n ?? 32, V = N + 1;
    const u = clamp(((x - t.x) / t.size) * N, 0, N - 1e-4), v = clamp(((z - t.z) / t.size) * N, 0, N - 1e-4);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * V + i;
    return a + b < 1
      ? H[k] + (H[k + 1] - H[k]) * a + (H[k + V] - H[k]) * b
      : H[k + V + 1] + (H[k + V] - H[k + V + 1]) * (1 - a) + (H[k + 1] - H[k + V + 1]) * (1 - b);
  }

  private material(): THREE.Material {
    const L = this.look, col = (c: string) => ({ value: new THREE.Color(c) });
    const fen = this.field.planet.terrain.kind === 'fen';
    terrainUniforms.uLampCol.value.set(L.lamp);
    const own = {
      ...terrainUniforms, uWildA: col(L.wild[0]), uWildB: col(L.wild[1]), uRough: col(L.rough), uFairA: col(L.fair[0]), uFairB: col(L.fair[1]),
      uGreen: col(L.green), uSand: col(L.sand), uGlow: col(L.glow), uScale: { value: this.field.planet.scale }, uOob: { value: this.field.oob },
    };
    return hook(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), `terrain-${fen}`, (s) => {
      Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aSdf; attribute vec3 aMis; varying vec4 vSdf; varying vec3 vMis;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSdf=aSdf; vMis=aMis;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec4 vSdf; varying vec3 vMis; ${NOISE_GLSL}
          ${fen ? '#define FEN' : ''}
          uniform vec3 uWildA,uWildB,uRough,uFairA,uFairB,uGreen,uSand,uGlow,uLampCol;
          uniform vec4 uTarget,uPulse,uLamps[16]; uniform float uRead,uScale,uOob,uLiquid;
          float gRough, gMetal, gFair, gGreen, gSand, gMirror; vec2 gBump;
          float aa(float d){ float f=fwidth(d)*.8+.02; return clamp(.5-d/f*.5,0.,1.); }
          float line(float d,float w){ float f=max(fwidth(d),1e-3); return (1.-smoothstep(w,w+f,abs(d)))*clamp(w*2./f,0.,1.); }
          vec2 nGrad(vec2 p){ float e=.06; float h=vnoise(p); return vec2(vnoise(p+vec2(e,0.))-h,vnoise(p+vec2(0.,e))-h)/e; }`)
        .replace('#include <color_fragment>', /* glsl */ `
          vec3 wp=vFogW; float cd=length(wp-cameraPosition); float near=exp(-cd*.02/uScale), mid=exp(-cd*.004/uScale);
          float n1=vfbm(wp.xz*.05), n2=vnoise(wp.xz*1.7), n3=vnoise(wp.xz*9.);
          gFair=aa(vSdf.x+(n2-.5)*.5); gGreen=aa(vSdf.y); gSand=aa(vSdf.z+(n2-.5)*.35); gMirror=aa(vSdf.w);
          float wild=smoothstep(8.,42.,vMis.z/uScale+(n1-.5)*26.);
          vec3 ground=mix(uRough,mix(uWildB,uWildA,smoothstep(.25,.75,n1)),wild);
          ground*=mix(1.,.82+.36*n3,near)*(.9+.2*n2);
          gRough=.92; gMetal=0.; gBump=vec2(0.);
          #ifndef FEN
            // Wind ripples on the dunes.
            float rp=wp.x*1.3+wp.z*.5+vnoise(wp.xz*.12)*9.; float rip=sin(rp*2.1);
            gBump+=vec2(.93,.36)*cos(rp*2.1)*.2*wild*mid; ground*=1.+rip*.05*mid;
            float fleck=step(.985,hash12(floor(wp.xz*14.)))*near; gRough=mix(gRough,.18,fleck);
          #else
            ground=mix(ground,ground*.45,smoothstep(1.2,.1,wp.y-uLiquid)); gRough=mix(gRough,.35,smoothstep(.9,.05,wp.y-uLiquid));
          #endif
          gBump+=nGrad(wp.xz*2.2)*.16*mid+nGrad(wp.xz*11.)*.1*near;
          float mow=smoothstep(-.12,.12,sin(wp.z*.42/uScale)*sin(wp.x*.42/uScale));
          vec3 fair=mix(uFairA,uFairB,mow)*(.92+.16*mix(.5,n3,near));
          ground=mix(ground,fair,gFair); gRough=mix(gRough,.72,gFair); gBump*=mix(1.,.3,gFair);
          float gm=step(0.,sin(wp.x*3.1/uScale));
          ground=mix(ground,uGreen*(.94+.08*gm)*(.96+.08*mix(.5,n3,near)),gGreen); gRough=mix(gRough,.6,gGreen); gBump*=mix(1.,.15,gGreen);
          #ifndef FEN
            float sh=hash12(floor(wp.xz*5.)+floor(wp.zx*3.)); vec3 sc=uSand*(.6+1.5*sh*sh);
            gBump=mix(gBump,(vec2(hash12(floor(wp.xz*4.)),hash12(floor(wp.zx*4.)+5.))-.5)*1.1*mid,gSand); gRough=mix(gRough,.16,gSand);
          #else
            vec3 sc=uSand*(.85+.3*n3);
          #endif
          ground=mix(ground,sc,gSand);
          vec2 tl=abs(fract(wp.xz/6.)-.5); float seam=smoothstep(.49-fwidth(wp.x)*.2,.498,max(tl.x,tl.y))*mid;
          ground=mix(ground,vec3(.50,.54,.58)*(1.-.7*seam),gMirror); gRough=mix(gRough,.045+.3*seam,gMirror); gMetal=gMirror*(1.-seam); gBump*=1.-gMirror;
          diffuseColor.rgb=ground;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMetal;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal-(viewMatrix*vec4(gBump.x,0.,gBump.y,0.)).xyz);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.directDiffuse*=vMis.x; reflectedLight.directSpecular*=vMis.x; reflectedLight.indirectDiffuse*=vMis.y*(.75+.25*vMis.x);`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          vec3 em=vec3(0.);
          float edgeGlow=line(vSdf.y,.07)*.9+line(vSdf.x,.035)*.2*(1.-gGreen)*(1.-gSand); em+=uGlow*edgeGlow*mid;
          float ndv=clamp(1.-abs(dot(normalize(vViewPosition),normal)),0.,1.);
          em+=iris(n1*2.+ndv+uTime*.015)*pow(ndv,5.)*uTrip*.1*(1.-gGreen);
          // Contours revealed by the ring that leaves an impact.
          float pd=length(wp.xz-uPulse.xy)-uPulse.z; float wake=uPulse.w*smoothstep(0.,-1.,pd)*exp(pd*.055/uScale);
          float ch=wp.y/(.35*uScale); float cl=(.5-abs(fract(ch)-.5))/max(fwidth(ch),1e-4); float contour=smoothstep(1.3,.2,cl)*step(fwidth(ch),.45);
          em+=iris(pd*.012+ch*.06)*(contour*.9+.05)*wake*1.1;
          // Green reading: fine contours that slide downhill.
          if(uRead>0.){ float rh=wp.y/.045; float rl=fract(rh+uTime*.55); float w=fwidth(rh);
            float ln=smoothstep(w*1.6,0.,min(rl,1.-rl))*smoothstep(.6,.2,w); em+=uGlow*ln*.42*uRead*smoothstep(2.,-1.,vSdf.y); }
          // Landing zone.
          float td=length(wp.xz-uTarget.xy); if(uTarget.w>0.){ float tw=.05+cd*.0016;
            em+=vec3(.45,1.,.72)*uTarget.w*(line(td-uTarget.z,tw)+.1*step(td,uTarget.z)+line(td,tw*1.6)); }
          em+=vec3(1.,.3,.2)*line(vMis.z-uOob,.16)*step(.5,fract((wp.x+wp.z)*.12))*.5;
          #ifdef FEN
            float shore=wp.y-uLiquid; em+=uGlow*.16*smoothstep(.32,.0,shore)*step(0.,shore)*(.4+.6*vnoise(wp.xz*1.2+uTime*.3));
            float sp=step(.994,hash12(floor(wp.xz*3.)))*smoothstep(.3,0.,length(fract(wp.xz*3.)-.5)); em+=uGlow*sp*near*(1.-gFair)*(1.-gGreen)*.7*(.5+.5*sin(uTime+wp.x*3.));
          #endif
          for(int i=0;i<16;i++){ vec3 l=uLamps[i].xyz-wp; float a=uLamps[i].w; if(a<=0.) continue; float d2=dot(l,l);
            em+=diffuseColor.rgb*uLampCol*a*max(dot(normalize(l),vec3(0.,1.,0.)),0.)/(1.+d2*.055)*smoothstep(1600.,200.,d2); }
          totalEmissiveRadiance+=em;`);
    });
  }

  dispose() {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.mat.dispose();
  }
}
