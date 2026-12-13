import * as THREE from 'three';

/** One set of uniforms drives the sky, the fog in every material, the liquid and the terrain. */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.8).normalize() },
  uSunCol: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() },
  uMid: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  /** density, base height, height falloff, maximum */
  uFog: { value: new THREE.Vector4(0.001, 0, 0.02, 1) },
  uStars: { value: 1 },
  uTrip: { value: 0.3 },
  /** Doorway hanging in the sky: direction xz, strength */
  uDoor: { value: new THREE.Vector3(0, -1, 0) },
  /** Neighbouring world: direction and angular radius */
  uMoon: { value: new THREE.Vector4(0.5, 0.3, -0.8, 0.12) },
  uMoonCol: { value: new THREE.Color() },
  uAurora: { value: 0 },
  uLiquid: { value: 0 },
  /** Ring travelling over the ground from an impact: x, z, radius, strength */
  uPulse: { value: new THREE.Vector4(0, 0, 0, 0) },
};

export interface Look {
  sun: [azimuth: number, elevation: number]; sunCol: string; sunPower: number;
  zenith: string; mid: string; horizon: string;
  fog: [number, number, number, number];
  stars: number; door: number; moon: [number, number, number]; moonCol: string; aurora: number;
  ambient: number; exposure: number;
  wild: [string, string]; rough: string; fair: [string, string]; green: string; sand: string;
  liquid: string; waves: number; glow: string; lamp: string;
  /** Drone root in Hz. */
  tone: number;
}

const VITRINE = {
  wild: ['#ece3dc', '#b9acba'], rough: '#cfc8c4', fair: ['#7fa692', '#6e9782'], green: '#3fb383', sand: '#2b2a33',
  liquid: '#05060a', waves: 0.1, glow: '#bfe9ff', lamp: '#ffe2b8', stars: 1,
} satisfies Partial<Look>;
const UNDERTOW = {
  wild: ['#27352d', '#172126'], rough: '#2f4436', fair: ['#356450', '#2b5644'], green: '#36a577', sand: '#6f6c5c',
  liquid: '#020708', waves: 1, glow: '#3fe0c0', lamp: '#ff9d45', stars: 0.25,
} satisfies Partial<Look>;

export const LOOKS: Record<string, Look> = {
  gallery: {
    ...VITRINE, sun: [38, 13], sunCol: '#ffe0c4', sunPower: 3.1, zenith: '#12183c', mid: '#6f6a9c', horizon: '#dcb3b0',
    fog: [0.00085, -6, 0.018, 0.97], door: 1, moon: [-46, 24, 0.07], moonCol: '#c99a9a', aurora: 0, ambient: 0.75, exposure: 1, tone: 55,
  } as Look,
  plumbline: {
    ...VITRINE, wild: ['#dcdcda', '#98a0b6'], sun: [-64, 24], sunCol: '#fff0dc', sunPower: 3.4, zenith: '#070b1e', mid: '#34507c', horizon: '#b8c4cf',
    fog: [0.0007, -6, 0.02, 0.96], door: 0, moon: [24, 21, 0.24], moonCol: '#93a7bd', aurora: 0, ambient: 0.7, exposure: 1, tone: 49,
  } as Look,
  lowtide: {
    ...UNDERTOW, sun: [-30, 8], sunCol: '#ffd3b4', sunPower: 1.5, zenith: '#08121d', mid: '#22394a', horizon: '#6d6a6c',
    fog: [0.0042, 0, 0.045, 0.98], door: 0, moon: [60, 14, 0.05], moonCol: '#e8cdb0', aurora: 0, ambient: 1.5, exposure: 1.6, tone: 41.2,
  } as Look,
  breathing: {
    ...UNDERTOW, wild: ['#20262c', '#121422'], sun: [110, 34], sunCol: '#a9c9e8', sunPower: 1.7, zenith: '#0b0a1e', mid: '#2a2f58', horizon: '#4d8a86',
    fog: [0.0046, 0, 0.04, 0.98], door: 0, moon: [-38, 30, 0.1], moonCol: '#bcd6dd', aurora: 1, ambient: 1.35, exposure: 1.4, lamp: '#7df0d8', tone: 46.2,
  } as Look,
  // Boss holes: the same worlds, later in the day and less willing.
  appraiser: {
    ...VITRINE, wild: ['#e4dcd8', '#8f8aa6'], fair: ['#76a091', '#628d7f'], sun: [12, 6], sunCol: '#ffc9b0', sunPower: 2.6, zenith: '#06071a', mid: '#3d3466', horizon: '#c88f96',
    fog: [0.0009, -6, 0.016, 0.97], door: 1, moon: [-20, 34, 0.32], moonCol: '#b7c2e6', aurora: 0, ambient: 0.65, exposure: 1.05, glow: '#cfe8ff', tone: 43.6,
  } as Look,
  lowvoice: {
    ...UNDERTOW, wild: ['#1d2722', '#10171a'], sun: [-150, 5], sunCol: '#ffb98a', sunPower: 1.2, zenith: '#04080f', mid: '#1b2534', horizon: '#4d3f45',
    fog: [0.0055, 0, 0.05, 0.985], door: 0, moon: [20, 9, 0.16], moonCol: '#ffcf9c', aurora: 0.4, ambient: 1.4, exposure: 1.6, lamp: '#ffb35c', tone: 36.7,
  } as Look,
};


// Expansion planets: one palette per planet, a different time of day per course.
const HEARTH = { wild: ['#1a1414', '#0b0809'], rough: '#241b19', fair: ['#3b2c27', '#33251f'], green: '#c9733a', sand: '#5a4a44', liquid: '#ff5a1c', waves: 0.2, glow: '#ff8a3c', lamp: '#ffb35c', stars: 0.8 } satisfies Partial<Look>;
const ORCHARD = { wild: ['#0d3a32', '#082520'], rough: '#14473b', fair: ['#2a7a5e', '#236b52'], green: '#5fd6a0', sand: '#d9b77a', liquid: '#2a1a08', waves: 0.6, glow: '#ffb070', lamp: '#ffd27a', stars: 0.5 } satisfies Partial<Look>;
const TETHER = { wild: ['#2a3038', '#191d24'], rough: '#343c46', fair: ['#4f5c6b', '#46525f'], green: '#3fc6d8', sand: '#7a8796', liquid: '#03121a', waves: 0.3, glow: '#5fe6ff', lamp: '#a98bff', stars: 1 } satisfies Partial<Look>;
const LULL = { wild: ['#e6e2ee', '#b9b6cc'], rough: '#d2cfe0', fair: ['#a9b8c9', '#9caebf'], green: '#8fd6c0', sand: '#efe9f6', liquid: '#cfcde0', waves: 0.05, glow: '#b7a6ff', lamp: '#d9cfff', stars: 0.6 } satisfies Partial<Look>;
const ALOFT = { wild: ['#7f8fa3', '#5c6b80'], rough: '#8fa0b2', fair: ['#6f9a7f', '#628d73'], green: '#5fc690', sand: '#e9dcc0', liquid: '#e8eef6', waves: 0.15, glow: '#ffcf5c', lamp: '#ffe2a8', stars: 0.2 } satisfies Partial<Look>;
const lk = (base: Partial<Look>, sun: [number, number], sunCol: string, zenith: string, mid: string, horizon: string, fog: [number, number, number, number], moonCol: string, tone: number, extra: Partial<Look> = {}): Look =>
  ({ ...base, sun, sunCol, sunPower: 2.6, zenith, mid, horizon, fog, door: 0, moon: [-40, 22, 0.12], moonCol, aurora: 0, ambient: 0.9, exposure: 1.1, tone, ...extra }) as Look;
Object.assign(LOOKS, {
  cinderfall: lk(HEARTH, [30, 10], '#ffb98a', '#0a0608', '#3a1a1a', '#a2452a', [0.0016, -3, 0.03, 0.97], '#ff9a6a', 38.9),
  glassworks: lk(HEARTH, [-60, 6], '#ff9a6a', '#07050a', '#2a1420', '#7a3222', [0.0019, -3, 0.03, 0.97], '#ffb08a', 36.7, { aurora: 0.2 }),
  ashfall: lk(HEARTH, [120, 18], '#ffd0a8', '#120a0a', '#4a2a24', '#b0624a', [0.0022, -3, 0.028, 0.97], '#e8b49a', 41.2),
  canopy: lk(ORCHARD, [40, 24], '#fff0c8', '#06201e', '#1f5a52', '#e0b98a', [0.0018, 0, 0.03, 0.97], '#ffd8a8', 49, { exposure: 1.15 }),
  terraces: lk(ORCHARD, [-30, 14], '#ffd8a8', '#0a1a22', '#2a5a5a', '#f0a87a', [0.002, 0, 0.03, 0.97], '#ffc8a0', 46.2),
  bloomvault: lk(ORCHARD, [150, 5], '#ffb880', '#04100f', '#123a36', '#8a5a4a', [0.0024, 0, 0.035, 0.98], '#ffd27a', 43.6, { aurora: 0.6, exposure: 1.3 }),
  drydock: lk(TETHER, [50, 20], '#e8f4ff', '#02040a', '#1a2440', '#5a6a8a', [0.0007, -6, 0.02, 0.96], '#a98bff', 55, { stars: 1, moon: [-30, 30, 0.3] }),
  relay: lk(TETHER, [-70, 12], '#d8e8ff', '#03030a', '#221c40', '#6a5a9a', [0.0008, -6, 0.02, 0.96], '#5fe6ff', 51.9, { moon: [20, 26, 0.22] }),
  ringyard: lk(TETHER, [140, 30], '#f4f8ff', '#010208', '#141c30', '#3a4a6a', [0.0006, -6, 0.02, 0.96], '#cfe8ff', 58.3, { moon: [-60, 18, 0.4] }),
  sanctum: lk(LULL, [30, 30], '#fff8f0', '#4a4870', '#9a96c0', '#e8e2f0', [0.0024, -5, 0.025, 0.95], '#ffffff', 61.7, { exposure: 0.95, ambient: 1.1 }),
  monoliths: lk(LULL, [-50, 18], '#f0e8ff', '#3a3868', '#8a86b8', '#ddd6ec', [0.0026, -5, 0.025, 0.95], '#e8f0ff', 58.3, { exposure: 0.95, ambient: 1.1 }),
  mistgarden: lk(LULL, [150, 12], '#ffe8f0', '#2e2c58', '#7a76aa', '#d0c8e4', [0.003, -5, 0.025, 0.96], '#d8f0e8', 55, { exposure: 1, ambient: 1.1 }),
  spireline: lk(ALOFT, [40, 34], '#fff6e0', '#1c3c6a', '#5a8ac0', '#e0ecf8', [0.0012, 0, 0.02, 0.95], '#ffffff', 65.4, { ambient: 1.1 }),
  clouddeck: lk(ALOFT, [-40, 20], '#ffe8c0', '#24406a', '#6a94c4', '#f4e4cc', [0.0014, 0, 0.02, 0.95], '#ffffff', 61.7, { ambient: 1.1 }),
  zenith: lk(ALOFT, [160, 10], '#ffc890', '#101c3a', '#40608a', '#f0b890', [0.0016, 0, 0.02, 0.95], '#ffe0c0', 55, { ambient: 1 }),
  annex: { ...LOOKS.gallery, sun: [-20, 18], sunCol: '#fff0e0', zenith: '#0a1030', mid: '#4a5a8c', horizon: '#c8c0d8', moon: [50, 28, 0.15], moonCol: '#b0c0e0', tone: 52 } as Look,
  floodgate: { ...LOOKS.lowtide, sun: [70, 12], sunCol: '#c8e0f0', zenith: '#06101a', mid: '#1c3444', horizon: '#5a7478', lamp: '#7df0d8', tone: 43.6 } as Look,
});

const dir = (az: number, el: number) => {
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

export function applyLook(L: Look) {
  U.uSunDir.value.copy(dir(...L.sun));
  U.uSunCol.value.set(L.sunCol);
  U.uZenith.value.set(L.zenith);
  U.uMid.value.set(L.mid);
  U.uHorizon.value.set(L.horizon);
  U.uFog.value.set(...L.fog);
  U.uStars.value = L.stars;
  U.uDoor.value.set(Math.sin(-0.16), -Math.cos(-0.16), L.door);
  const m = dir(L.moon[0], L.moon[1]);
  U.uMoon.value.set(m.x, m.y, m.z, L.moon[2]);
  U.uMoonCol.value.set(L.moonCol);
  U.uAurora.value = L.aurora;
  U.uPulse.value.w = 0;
}

export const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float vfbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
vec3 iris(float t){ return .5+.5*cos(6.28318*(t+vec3(0.,.33,.62))); }
`;

export const ATMO_GLSL = /* glsl */ `
uniform float uTime, uStars, uTrip, uAurora;
uniform vec3 uSunDir, uSunCol, uZenith, uMid, uHorizon, uDoor, uMoonCol;
uniform vec4 uFog, uMoon;
vec3 skyBase(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uHorizon,uMid,smoothstep(0.,.26,y));
  c=mix(c,uZenith,smoothstep(.12,.72,y));
  float s=max(dot(d,uSunDir),0.);
  c+=uSunCol*(pow(s,6.)*.16+pow(s,48.)*.4)*(1.-.5*y);
  return c;
}
vec3 applyFog(vec3 col, vec3 wp){
  vec3 v=wp-cameraPosition; float dist=length(v); vec3 d=v/max(dist,1e-4);
  float b=uFog.z, k=d.y*b;
  float path=abs(k)<1e-5 ? dist : (1.-exp(-clamp(dist*k,-30.,30.)))/k;
  float f=uFog.x*exp(-clamp((cameraPosition.y-uFog.y)*b,-1.,20.))*path;
  f=min(1.-exp(-f),uFog.w);
  f=mix(f,1.,smoothstep(.75,1.,dist/4200.));
  return mix(col,skyBase(normalize(vec3(d.x,max(d.y,0.)*.6,d.z))),f);
}
`;

THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogW;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogW = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;\n#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vFogW;\n${ATMO_GLSL}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW);\n#endif`;

type Patch = (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void;

/** Connects a built-in material to the shared atmosphere, with an optional shader patch. Every lit material goes through here. */
export function hook<T extends THREE.Material>(m: T, key = '', patch?: Patch): T {
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); patch?.(s); };
  m.customProgramCacheKey = () => `fg-${key}`;
  return m;
}

export const std = (o: THREE.MeshStandardMaterialParameters) => hook(new THREE.MeshStandardMaterial(o));
export const glow = (color: THREE.ColorRepresentation, power = 1, o: THREE.MeshBasicMaterialParameters = {}) => {
  const m = hook(new THREE.MeshBasicMaterial({ ...o, color }));
  m.color.multiplyScalar(power);
  return m;
};

export function makeSky(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: U,
      vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; ${ATMO_GLSL} ${NOISE_GLSL}
        void main(){
          vec3 d=normalize(vD); vec3 c=skyBase(d);
          float up=max(d.y,0.);
          vec2 q=d.xz/(up+.18);
          // Slow folded bands: barely there, never quite still.
          float w=vfbm(q*.9+vec2(uTime*.006,-uTime*.004));
          float f=vfbm(q*1.5+w*2.4+uTime*.008);
          float band=pow(abs(sin(f*9.+w*4.)),10.);
          c+=iris(f+w+uTime*.01)*band*uTrip*.11*smoothstep(.02,.3,up);
          c*=1.+(f-.5)*.22*smoothstep(0.,.2,up);
          if(uAurora>0.){
            float a=atan(d.x,-d.z);
            float n=vnoise(vec2(a*3.+uTime*.03,uTime*.05))*.35+vnoise(vec2(a*14.,uTime*.12))*.08;
            float s=smoothstep(.12+n,.2+n,up)*exp(-max(up-.16-n,0.)*6.)*(.4+.6*vnoise(vec2(a*42.,uTime*.4)));
            c+=mix(vec3(.05,.55,.42),vec3(.35,.15,.7),smoothstep(.1,.55,up))*s*.55*uAurora;
          }
          // Stars.
          vec3 ad=abs(d); vec2 uv=ad.y>ad.x&&ad.y>ad.z? d.xz/ad.y : ad.x>ad.z? d.yz/ad.x+9. : d.xy/ad.z+21.;
          vec2 g=uv*130.; vec2 id=floor(g); float h=hash12(id);
          if(h>.93){ vec2 o=.25+.5*vec2(hash12(id+7.),hash12(id+13.)); float r=length(fract(g)-o);
            float tw=.75+.25*sin(uTime*(1.+h*3.)+h*90.);
            c+=uStars*tw*smoothstep(.13,.0,r)*pow((h-.93)/.07,3.)*2.4*smoothstep(.05,.5,up); }
          // Neighbouring world with a thin ring.
          vec3 m=uMoon.xyz; vec3 mx=normalize(cross(m,vec3(0.,1.,0.))), my=cross(mx,m);
          vec2 p=vec2(dot(d,mx),dot(d,my))/uMoon.w; float front=step(0.,dot(d,m)); float r=length(p);
          if(r<1.&&front>0.){ vec3 n=normalize(vec3(p,sqrt(max(1.-r*r,0.)))); vec3 wn=n.x*mx+n.y*my-n.z*m;
            float l=smoothstep(-.12,.8,dot(wn,uSunDir)); float st=vfbm(vec2(p.y*7.+vnoise(p*4.)*.6,p.x*.7));
            vec3 mc=uMoonCol*(.55+.7*st)*l; c=mix(c,mc+c*.55,smoothstep(1.,.985,r)*.92); }
          vec2 rp=mat2(.95,.31,-.31,.95)*p; rp.y*=5.5; float rr=length(rp);
          float ring=smoothstep(1.35,1.4,rr)*smoothstep(2.2,2.1,rr)*(.35+.65*vnoise(vec2(rr*26.,3.)));
          if(r<1.&&rp.y>0.) ring=0.;
          c+=uMoonCol*ring*.22*front;
          // A doorway, very far away, opening on a different sky.
          if(uDoor.z>0.){ vec2 dd=normalize(uDoor.xy); float fr=dot(d.xz,dd); float sd=d.x*dd.y-d.z*dd.x;
            vec2 b=abs(vec2(sd/max(fr,.01),(d.y/max(fr,.01)-.25)))-vec2(.045,.14); float bx=max(b.x,b.y);
            if(fr>0.){ vec3 other=mix(vec3(.02,.06,.07),vec3(.55,.95,.82),pow(clamp((d.y/fr-.11)/.28,0.,1.),2.2)*.55);
              c=mix(c,other,smoothstep(.0012,-.0012,bx)*.82*uDoor.z);
              c+=vec3(.6,1.,.85)*.12*exp(-max(bx,0.)*42.)*step(0.,bx)*uDoor.z; } }
          float s=dot(d,uSunDir);
          c+=uSunCol*smoothstep(.99955,.9997,s)*9.;
          gl_FragColor=vec4(c,1.);
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** A flat, endless sheet of liquid that mirrors the sky analytically. No second render of the scene. */
export function makeLiquid(L: Look): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      fog: false,
      uniforms: { ...U, uDeep: { value: new THREE.Color(L.liquid) }, uWaves: { value: L.waves }, uGlow: { value: new THREE.Color(L.glow) } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform vec3 uDeep,uGlow; uniform float uWaves; uniform vec4 uPulse; ${ATMO_GLSL} ${NOISE_GLSL}
        float hgt(vec2 p){ return vnoise(p*.35+uTime*.12)*.55+vnoise(p*.9-uTime*vec2(.2,.13))*.28+vnoise(p*2.7+uTime*.35)*.1; }
        void main(){
          vec3 v=vW-cameraPosition; float dist=length(v); v/=dist;
          float fade=exp(-dist*.012); float e=.12+dist*.004;
          float h=hgt(vW.xz); vec2 g=vec2(hgt(vW.xz+vec2(e,0.))-h,hgt(vW.xz+vec2(0.,e))-h)/e;
          vec3 n=normalize(vec3(-g.x*uWaves*.34*(fade*.9+.1),1.,-g.y*uWaves*.34*(fade*.9+.1)));
          float pd=length(vW.xz-uPulse.xy)-uPulse.z; float ring=exp(-pd*pd*.12)*uPulse.w;
          n=normalize(n+vec3(sin(pd*3.))*vec3(.2,0.,.2)*ring);
          vec3 r=reflect(v,n); r.y=abs(r.y);
          float fr=.03+.97*pow(clamp(1.-dot(-v,n),0.,1.),5.);
          vec3 sky=skyBase(r);
          vec2 st=r.xz/(r.y+.25)*60.; float sh=hash12(floor(st));
          sky+=uStars*step(.985,sh)*smoothstep(.3,0.,length(fract(st)-.5))*.8*(1.-uWaves);
          sky+=iris(vfbm(vW.xz*.02+uTime*.02)+r.y)*uTrip*.06;
          vec3 c=mix(uDeep,sky,fr*.96);
          c+=uSunCol*pow(max(dot(r,uSunDir),0.),uWaves>.5?240.:1800.)*3.;
          float bio=pow(vnoise(vW.xz*.5+uTime*.05),8.)*uWaves; c+=uGlow*bio*.35*fade;
          c+=uGlow*ring*.5;
          gl_FragColor=vec4(applyFog(c,vW),1.);
        }`,
    }),
  );
  m.frustumCulled = false;
  return m;
}
