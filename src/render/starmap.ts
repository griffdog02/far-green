import * as THREE from 'three';
import { GOLFERS } from '../data/golfers';
import { COURSES } from '../data/courses';
import { dailyChallenge, dateKey } from '../sim/daily';
import { phone } from '../device';
import { U } from './atmo';
import { Figure } from './figure';

/** World-space sun shared by every body in orbit view. */
const SUN = new THREE.Vector3(0.82, 0.34, 0.46).normalize();

const NOISE3 = /* glsl */ `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*n3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
float fbm3(vec3 p){ float s=0.,a=.5; for(int i=0;i<3;i++){ s+=a*n3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s/.875; }
float ridge(vec3 p){ float s=0.,a=.5,w=1.; for(int i=0;i<5;i++){ float n=1.-abs(n3(p)*2.-1.); n*=n; s+=a*n*w; w=clamp(n*1.6,0.,1.); p=p*2.11+vec3(4.1,1.3,7.7); a*=.5; } return s; }
vec2 vor(vec3 p){ vec3 i=floor(p), f=fract(p); float d1=8., d2=8.;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 g=vec3(float(x),float(y),float(z)); vec3 o=vec3(h13(i+g),h13(i+g+17.3),h13(i+g+41.7)); vec3 r=g+o-f; float d=dot(r,r); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; }
  return vec2(sqrt(d1), sqrt(d2)-sqrt(d1)); }
`;

const VERT = 'varying vec3 vObj,vW; void main(){ vObj=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }';

interface BodyLook {
  id: string; radius: number; atmo: string; atmo2: string; shell: number; haze: number;
  surface: string; bake: string; glowCol?: string; single?: boolean; ring?: { tilt: THREE.Euler; inner: number; outer: number }; clouds?: boolean; moon?: boolean;
}

const COMMON = /* glsl */ `
uniform float uTime, uRad, uRingIn, uRingOut; uniform vec3 uSun, uCenter, uAtm, uAtm2, uRingN; uniform mat3 uRot;
varying vec3 vObj, vW;
float ringD(float r){ if(r<uRingIn||r>uRingOut) return 0.; float t=(r-uRingIn)/(uRingOut-uRingIn);
  float b=.72+.28*sin(t*48.+sin(t*9.)*2.); float g=smoothstep(.0,.04,abs(t-.62)); return b*g*smoothstep(0.,.08,t)*smoothstep(1.,.8,t)*(.55+.45*h13(vec3(floor(t*90.),1.,1.))); }
float ringShadow(vec3 p){ if(uRingOut<=0.) return 0.; float dn=dot(uSun,uRingN); if(abs(dn)<1e-3) return 0.; float t=dot(uCenter-p,uRingN)/dn; if(t<=0.) return 0.; return ringD(length(p+uSun*t-uCenter)/uRad); }
`;

/**
 * Planet surfaces are baked once at start into equirectangular maps (see StarMap.bake): the many-octave noise,
 * Voronoi cracks and finite-difference bump normals run for each texel a single time, and the spinning planet only
 * looks them up and lights them. Bake shaders write one of two maps, chosen by uOut.
 */
const BAKE_VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const BAKE_HEAD = /* glsl */ `
uniform float uOut; varying vec2 vUv;
vec3 dirOf(vec2 uv){ float lon=(uv.x-.5)*6.2831853, lat=(uv.y-.5)*3.1415927; return vec3(cos(lat)*cos(lon), sin(lat), cos(lat)*sin(lon)); }
`;
/** Equirectangular lookup matching dirOf. */
const EQ = /* glsl */ `
uniform sampler2D tA, tB;
vec2 eq(vec3 n){ return vec2(atan(n.z,n.x)*.15915494+.5, asin(clamp(n.y,-1.,1.))*.31830989+.5); }
`;

const VITRINE_BAKE = /* glsl */ `
float H(vec3 p){ return fbm(p*2.4)*.55+ridge(p*3.3+2.)*.55; }
void main(){
  vec3 n=dirOf(vUv); vec3 t1=normalize(cross(n,vec3(.01,1.,.02))), t2=cross(n,t1);
  float e=.0035, h0=H(n), h1=H(normalize(n+t1*e)), h2=H(normalize(n+t2*e));
  float f0=fbm3(n*2.9+7.); float basin=smoothstep(.335,.315,f0);
  vec3 nb=normalize(n-(1.-basin)*1.1*((h1-h0)*t1+(h2-h0)*t2)/e*.06);
  vec2 v=vor(n*5.2), v2=vor(n*15.+3.);
  float crack=1.-smoothstep(0.,.03,v.y), crack2=1.-smoothstep(0.,.022,v2.y);
  vec3 alab=mix(vec3(.50,.49,.47),vec3(.95,.93,.89),smoothstep(.25,.85,h0));
  alab=mix(alab,vec3(.80,.84,.88),smoothstep(.55,.9,ridge(n*7.))*.6);
  vec3 col=mix(alab,vec3(.02,.024,.03),max(crack*.8,crack2*.4)*(1.-basin));
  float rim=smoothstep(.315,.335,f0)*smoothstep(.38,.34,f0);
  col=mix(col,vec3(1.,.99,.97),rim*.7);
  // Inside the glass basins the albedo is unused, so it carries the fine cracks seen through the glass instead.
  col=mix(col,vec3(crack2),step(.999,basin));
  gl_FragColor=uOut<.5?vec4(col,basin):vec4(nb*.5+.5,crack);
}`;

const VITRINE = /* glsl */ `
void main(){
  vec3 n=normalize(vObj); vec2 uv=eq(n); vec4 A=texture2D(tA,uv), B=texture2D(tB,uv);
  float basin=A.a, crack=B.a; vec3 col=A.rgb, nb=normalize(B.xyz*2.-1.);
  float crack2=basin>.999?col.r:0.;
  vec3 N=normalize(uRot*nb), Ns=normalize(uRot*n), V=normalize(cameraPosition-vW), L=uSun;
  float ls=dot(Ns,L), day=smoothstep(-.02,.14,ls);
  float dif=max(dot(N,L),0.)*day;
  vec3 lit=col*dif*1.2;
  vec3 R=reflect(-V,N); float rl=max(dot(R,L),0.);
  float fr=pow(1.-max(dot(Ns,V),0.),4.);
  vec3 glass=vec3(.004,.006,.009)+mix(vec3(.006,.008,.012),uAtm*.12,smoothstep(.2,.9,dot(R,vec3(0.,1.,0.))))*day+uAtm*fr*.5*day+vec3(1.,.97,.92)*(pow(rl,600.)*40.+pow(rl,40.)*.5)*day;
  glass+=vec3(.6,.8,.9)*crack2*.04*day;
  lit=mix(lit,glass,basin);
  lit+=vec3(1.,.98,.95)*pow(rl,160.)*1.2*crack*day*(1.-basin);
  lit*=1.-.65*ringShadow(vW);
  lit+=uAtm2*exp(-pow(ls/.07,2.))*.05;
  lit+=col*.006*(1.-basin);
  float limb=pow(1.-max(dot(Ns,V),0.),2.6);
  lit=mix(lit,uAtm*1.1,limb*smoothstep(-.25,.5,ls)*.55);
  gl_FragColor=vec4(lit,1.);
}`;

const UNDERTOW_BAKE = /* glsl */ `
void main(){
  vec3 n=dirOf(vUv);
  float c=fbm(n*1.9+3.); float land=smoothstep(.585,.6,c); float shelf=smoothstep(.47,.585,c)*(1.-land);
  float cont=fbm3(n*7.);
  float lines=pow(.5+.5*sin(c*150.+cont*7.),10.)*shelf;
  vec3 deep=mix(vec3(.002,.018,.026),vec3(.006,.06,.075),fbm3(n*4.+1.));
  vec3 shal=mix(deep,vec3(.012,.13,.13),shelf*.8);
  vec3 ground=mix(vec3(.018,.026,.03),vec3(.07,.08,.065),fbm3(n*11.));
  vec3 col=mix(shal,ground,land);
  gl_FragColor=uOut<.5?vec4(col,land):vec4(lines,cont,shelf,c);
}`;

const UNDERTOW = /* glsl */ `
void main(){
  vec3 n=normalize(vObj); vec2 uv=eq(n); vec4 A=texture2D(tA,uv), B=texture2D(tB,uv);
  vec3 col=A.rgb; float land=A.a, lines=B.x, cont=B.y, shelf=B.z, c=B.w;
  vec3 Ns=normalize(uRot*n), V=normalize(cameraPosition-vW), L=uSun;
  vec3 t1=normalize(cross(n,vec3(.01,1.,.02))), t2=cross(n,t1);
  float w0=n3(n*60.+uTime*.05), w1=n3((n+t1*.004)*60.+uTime*.05), w2=n3((n+t2*.004)*60.+uTime*.05);
  vec3 N=normalize(uRot*normalize(n-(1.-land)*((w1-w0)*t1+(w2-w0)*t2)*.35));
  float ls=dot(Ns,L), day=smoothstep(-.03,.16,ls);
  vec3 lit=col*max(dot(Ns,L),0.)*day*1.7;
  vec3 R=reflect(-V,N); float rl=max(dot(R,L),0.);
  float fr=pow(1.-max(dot(Ns,V),0.),5.);
  lit+=(1.-land)*day*(vec3(1.,.96,.86)*(pow(rl,300.)*16.+pow(rl,14.)*.22)+uAtm*fr*.35);
  vec3 bio=mix(vec3(.05,1.,.72),vec3(.3,.45,1.),smoothstep(.3,.7,cont));
  lit+=bio*lines*(.08+.9*(1.-day))*(.75+.25*sin(uTime*.6+c*40.));
  lit+=bio*shelf*(1.-day)*.03;
  lit+=uAtm2*exp(-pow(ls/.09,2.))*.06;
  float limb=pow(1.-max(dot(Ns,V),0.),3.);
  lit=mix(lit,uAtm*1.1,limb*smoothstep(-.3,.55,ls)*.5);
  gl_FragColor=vec4(lit,1.);
}`;

const CLOUDS_BAKE = /* glsl */ `
void main(){
  vec3 n=dirOf(vUv);
  vec3 q=n+.28*vec3(fbm3(n*2.2),fbm3(n*2.2+5.),fbm3(n*2.2+9.));
  float d=fbm(vec3(q.x*3.,q.y*11.,q.z*3.));
  float band=.5+.5*sin(n.y*13.+fbm3(n*2.)*5.);
  float streak=fbm3(vec3(q.x*2.,q.y*30.,q.z*2.));
  float al=smoothstep(.5,.8,d*.7+band*.25+streak*.2)*.62;
  gl_FragColor=vec4(al,d,0.,1.);
}`;

const CLOUDS = /* glsl */ `
void main(){
  vec3 n=normalize(vObj); float a=uTime*.006; n=vec3(cos(a)*n.x-sin(a)*n.z,n.y,sin(a)*n.x+cos(a)*n.z);
  vec2 T=texture2D(tA,eq(n)).rg; float al=T.x, d=T.y;
  vec3 Ns=normalize(uRot*normalize(vObj)), V=normalize(cameraPosition-vW);
  float ls=dot(Ns,uSun), day=smoothstep(-.05,.2,ls);
  vec3 c=mix(vec3(.32,.46,.5),vec3(.78,.86,.88),d)*max(ls,0.)*day*1.05+uAtm2*exp(-pow(ls/.1,2.))*.12;
  al*=1.-pow(1.-max(dot(Ns,V),0.),6.)*.6;
  gl_FragColor=vec4(c,al*(.35+.65*day));
}`;

const SKY_BAKE = /* glsl */ `
void main(){ vec3 n=dirOf(vUv);
  float band=exp(-pow(dot(n,normalize(vec3(.3,1.,-.2)))/.22,2.));
  float f=fbm(n*2.6), g=fbm(n*7.+f*2.);
  vec3 c=vec3(.003,.004,.008)+vec3(.012,.016,.03)*band*g*1.6+vec3(.02,.008,.014)*pow(f,4.)*1.5*band;
  float dust=smoothstep(.55,.75,fbm(n*5.+3.))*band; c*=1.-dust*.6;
  gl_FragColor=vec4(c,1.); }`;

const ATMO = /* glsl */ `
uniform float uShell, uHaze;
void main(){
  vec3 rd=normalize(vW-cameraPosition); vec3 oc=uCenter-cameraPosition; float tt=dot(oc,rd); vec3 P=cameraPosition+rd*tt;
  float b=length(P-uCenter)/uRad; if(b<1.) discard;
  float h=(b-1.)/(uShell-1.);
  float dens=exp(-h*uHaze)*smoothstep(1.,.75,h);
  float s=dot(normalize(P-uCenter),uSun);
  float light=smoothstep(-.4,.5,s)+pow(max(dot(rd,uSun),0.),6.)*.6;
  vec3 c=mix(uAtm2,uAtm,smoothstep(.0,.6,h)*0.+smoothstep(-.2,.6,s))*dens*light;
  gl_FragColor=vec4(c*1.15,1.);
}`;

const RING = /* glsl */ `
varying vec2 vR; varying vec3 vW2;
void main(){
  float r=length(vR); float d=ringD(r); if(d<=0.) discard;
  vec3 o=vW2-uCenter; float b=dot(o,uSun); float c=dot(o,o)-uRad*uRad; float disc=b*b-c;
  float sh=(disc>0. && -b-sqrt(disc)>0.)?0.:1.;
  vec3 V=normalize(cameraPosition-vW2); float edge=1.-abs(dot(V,uRingN));
  vec3 col=mix(vec3(.62,.7,.78),vec3(.93,.95,.97),d)*(.08+1.1*sh)*(.7+.6*edge);
  gl_FragColor=vec4(col*d*.7,d*.26*(.6+.4*edge));
}`;


/** One equirectangular map per expansion planet: albedo in rgb, a glow mask in alpha (ember seams, blooms, relay lines). */
const v3 = (h: string) => { const c = new THREE.Color(h); return 'vec3(' + [c.r, c.g, c.b].map((x) => x.toFixed(4)).join(',') + ')'; };
interface Palette { a: string; b: string; c: string; kind: 'seams' | 'terraces' | 'grid' | 'pale' | 'clouds' }
const PALETTES: Record<string, Palette> = {
  hearth: { a: '#0b0809', b: '#2a1f1d', c: '#ff7a2c', kind: 'seams' },
  orchard: { a: '#06302a', b: '#1f6a52', c: '#ffb070', kind: 'terraces' },
  tether: { a: '#1b2129', b: '#4d5a68', c: '#5fe6ff', kind: 'grid' },
  lull: { a: '#a9a6bd', b: '#ece8f2', c: '#b7a6ff', kind: 'pale' },
  aloft: { a: '#3c5a78', b: '#f2f5fa', c: '#ffcf5c', kind: 'clouds' },
};
function genericBake(p: Palette): string {
  const glow = {
    seams: 'vec2 v=vor(n*6.); float g=1.-smoothstep(0.,.05,v.y); g*=smoothstep(.35,.6,fbm3(n*3.)); float m=fbm(n*3.);',
    terraces: 'float m=fbm(n*2.5); float g=pow(.5+.5*sin(m*90.),14.)*smoothstep(.45,.6,m);',
    grid: 'float m=fbm(n*3.); vec2 q=vec2(atan(n.z,n.x)*12.,asin(n.y)*12.); vec2 f=abs(fract(q)-.5); float g=(1.-smoothstep(.0,.03,min(f.x,f.y)))*smoothstep(.5,.6,fbm3(n*4.));',
    pale: 'float m=fbm(n*2.2); vec2 v=vor(n*4.); float g=(1.-smoothstep(0.,.025,v.y))*.6;',
    clouds: 'float m=fbm(vec3(n.x*3.,n.y*9.,n.z*3.)); float g=0.;',
  }[p.kind];
  return 'void main(){ vec3 n=dirOf(vUv); ' + glow + ' vec3 col=mix(' + v3(p.a) + ',' + v3(p.b) + ',smoothstep(.3,.75,m)); gl_FragColor=vec4(col,g); }';
}
const GENERIC = 'uniform vec3 uGlowCol;\nvoid main(){\n  vec3 n=normalize(vObj); vec4 A=texture2D(tA,eq(n));\n  vec3 Ns=normalize(uRot*n), V=normalize(cameraPosition-vW), L=uSun;\n  float ls=dot(Ns,L), day=smoothstep(-.03,.16,ls);\n  vec3 lit=A.rgb*max(ls,0.)*day*1.5+A.rgb*.012;\n  lit+=uGlowCol*A.a*(.25+1.4*(1.-day))*(.8+.2*sin(uTime*.7+n.x*20.));\n  lit+=uAtm2*exp(-pow(ls/.09,2.))*.06;\n  float limb=pow(1.-max(dot(Ns,V),0.),2.8);\n  lit=mix(lit,uAtm*1.1,limb*smoothstep(-.3,.55,ls)*.5);\n  gl_FragColor=vec4(lit,1.);\n}';

/** Orbit view used by the title, planet, course and golfer screens. */
export class StarMap {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 20000);
  private bodies: Record<string, THREE.Mesh> = {};
  private groups: Record<string, THREE.Group> = {};
  private radius: Record<string, number> = {};
  private rots: { mesh: THREE.Object3D; u: { value: THREE.Matrix3 } }[] = [];
  private spin: { o: THREE.Object3D; s: number }[] = [];
  /**
   * Free spin from dragging: a world-space orientation laid over each body's own idle turn, so the planet can be
   * turned any way. Kept per body, and eased back towards a slow drift after release.
   */
  private free = new Map<string, { q: THREE.Quaternion; w: THREE.Vector3; idle: number }>();
  private reticle = new THREE.Group();
  /** Sky and stars, kept centred on the camera so far bodies never see the star sphere up close. */
  private skyRoot = new THREE.Group();
  /** Course pins on each surface, and the pin a planet is turning to face. */
  private pins = new Map<string, { course: string; dir: THREE.Vector3; group: THREE.Group; ring: THREE.Mesh; core: THREE.Mesh; stem: THREE.Mesh; k: number }[]>();
  private pinTarget = new Map<string, THREE.Vector3>();
  private selected = new Map<string, string>();
  private reticleMats: THREE.LineBasicMaterial[] = [];
  private tickRing = new THREE.Group();
  private figures = new Map<string, Figure>();
  private stage = new THREE.Group();
  private view = 'title';
  private camDir = new THREE.Vector3(0.35, 0.18, 1).normalize();
  private cur = { c: new THREE.Vector3(), d: 60, x: 0, y: 0, ret: 0 };
  private snap = true;
  private golferPos = new THREE.Vector3();
  private golferAim = new THREE.Vector3();
  private moon?: THREE.Mesh;
  private moonA = 0;
  private sat?: THREE.Mesh;
  private survey?: THREE.Group;
  /** Maps still to be baked, filled once by bake() as soon as there is a renderer. */
  private bakes: { frag: string; rt: THREE.WebGLRenderTarget; out: number }[] = [];
  /** Bake resolution: 2048x1024 keeps Vitrine's cracks sharp on a desktop screen; phones use half. */
  private texW = phone ? 1024 : 2048;

  constructor() {
    this.scene.fog = new THREE.Fog('#000', 1, 2);
    // Camera looks at each body from about sixty degrees off the sun, so it reads as a lit face with a hard terminator.
    this.camDir.copy(SUN).applyAxisAngle(new THREE.Vector3(0, 1, 0), -1.12);
    this.camDir.y += 0.2; this.camDir.normalize();
    const right = new THREE.Vector3().crossVectors(this.camDir.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
    // The moon starts on the open side of the planet, away from the chart panel.
    this.moonA = Math.atan2(right.z, right.x) - 0.35;
    const vit = new THREE.Vector3(14, 1, -6);
    const und = vit.clone().addScaledVector(this.camDir, -170).addScaledVector(right, -105).add(new THREE.Vector3(0, 46, 0));
    this.addBody({ id: 'vitrine', radius: 9, atmo: '#bfe6ff', atmo2: '#7fd6ff', shell: 1.035, haze: 3.2, surface: VITRINE, bake: VITRINE_BAKE, ring: { tilt: new THREE.Euler(1.2, 0.25, 0.32), inner: 1.6, outer: 2.15 } }, vit);
    this.addBody({ id: 'undertow', radius: 11.5, atmo: '#3fe0b4', atmo2: '#4a52ff', shell: 1.055, haze: 3.6, surface: UNDERTOW, bake: UNDERTOW_BAKE, clouds: true, moon: true }, und);
    // The expansion bodies stand further out along the view, each well off to one side so none crosses another's frame.
    const up = new THREE.Vector3(0, 1, 0);
    const far: [string, number, string, string, number, number, number, boolean?][] = [
      ['hearth', 8.5, '#ff8a4c', '#ff3c1c', -330, 120, -40],
      ['orchard', 10, '#7ff0c8', '#ffb070', -480, -150, 70],
      ['tether', 8, '#8fe8ff', '#a98bff', -640, 170, 90],
      ['lull', 9.5, '#e2dcff', '#9ff0d0', -800, -190, -60],
      ['aloft', 10.5, '#bfe2ff', '#ffd88a', -960, 60, 140, true],
    ];
    for (const [id, radius, atmo, atmo2, d, r, u, clouds] of far) {
      const at = vit.clone().addScaledVector(this.camDir, d).addScaledVector(right, r).addScaledVector(up, u);
      this.addBody({ id, radius, atmo, atmo2, shell: 1.045, haze: 3.4, surface: GENERIC, bake: genericBake(PALETTES[id]), glowCol: PALETTES[id].c, single: true, clouds }, at);
    }
    for (const c of COURSES) this.addPin(c.planet, c.id, c.pin.lat, c.pin.lon);
    this.arrangeSystem();
    this.buildReticle();
    this.buildSky();

    const key = new THREE.DirectionalLight('#ffe9d2', 3.4), rim = new THREE.DirectionalLight('#6fd0c8', 1.6);
    key.position.set(7, 4, 6); rim.position.set(-6, 2, -5);
    this.scene.add(key, rim, new THREE.AmbientLight('#4a5670', 0.7), this.stage);
    this.stage.position.set(420, 0, 420);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.12, 72), new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.35, metalness: 0.6, fog: false }));
    plinth.position.y = -0.06;
    this.stage.add(plinth);
    for (const g of GOLFERS) {
      const f = new Figure({ head: g.head, suit: g.suit, accent: g.accent });
      f.setClub(0.75, false);
      f.root.visible = false;
      this.figures.set(g.id, f);
      this.stage.add(f.root);
    }
    // Materials here share the course atmosphere hook; switch fog off so they stay crisp in space.
    this.stage.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material & { fog: boolean }).fog = false; });
  }

  private uniforms(id: string, look: BodyLook, center: THREE.Vector3, rot: { value: THREE.Matrix3 }, ringN: THREE.Vector3) {
    return {
      uTime: U.uTime, uRad: { value: look.radius }, uSun: { value: SUN }, uCenter: { value: center }, uRot: rot,
      uAtm: { value: new THREE.Color(look.atmo) }, uAtm2: { value: new THREE.Color(look.atmo2) },
      uRingIn: { value: look.ring?.inner ?? 0 }, uRingOut: { value: look.ring?.outer ?? 0 }, uRingN: { value: ringN },
      uShell: { value: look.shell }, uHaze: { value: look.haze },
    };
  }

  private addBody(look: BodyLook, at: THREE.Vector3) {
    const g = new THREE.Group(); g.position.copy(at); this.scene.add(g);
    this.groups[look.id] = g; this.radius[look.id] = look.radius;
    const ringN = new THREE.Vector3(0, 0, 1).applyEuler(look.ring?.tilt ?? new THREE.Euler()).normalize();
    const rot = { value: new THREE.Matrix3() };
    const u = this.uniforms(look.id, look, at, rot, ringN);
    const rtA = this.target(look.single ? this.texW / 2 : this.texW), rtB = look.single ? rtA : this.target(this.texW);
    this.bakes.push({ frag: look.bake, rt: rtA, out: 0 });
    if (!look.single) this.bakes.push({ frag: look.bake, rt: rtB, out: 1 });
    const surf = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ uniforms: { ...u, tA: { value: rtA.texture }, tB: { value: rtB.texture }, uGlowCol: { value: new THREE.Color(look.glowCol ?? '#ffffff') } }, vertexShader: VERT, fragmentShader: NOISE3 + COMMON + EQ + look.surface }));
    surf.scale.setScalar(look.radius); surf.rotation.z = 0.12; g.add(surf);
    this.bodies[look.id] = surf; this.rots.push({ mesh: surf, u: rot }); this.spin.push({ o: surf, s: 0.01 });
    if (look.clouds) {
      const crot = { value: new THREE.Matrix3() };
      const rtC = this.target(this.texW);
      this.bakes.push({ frag: CLOUDS_BAKE, rt: rtC, out: 0 });
      const cl = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ uniforms: { ...u, uRot: crot, tA: { value: rtC.texture }, tB: { value: rtC.texture } }, vertexShader: VERT, fragmentShader: NOISE3 + COMMON + EQ + CLOUDS, transparent: true, depthWrite: false }));
      cl.scale.setScalar(look.radius * 1.012); cl.renderOrder = 1; g.add(cl);
      this.rots.push({ mesh: cl, u: crot }); this.spin.push({ o: cl, s: 0.016 });
    }
    const atm = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: NOISE3 + COMMON + ATMO, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    atm.scale.setScalar(look.radius * look.shell); atm.renderOrder = 2; g.add(atm);
    if (look.ring) {
      const rg = new THREE.Mesh(new THREE.RingGeometry(look.ring.inner, look.ring.outer, 360, 1), new THREE.ShaderMaterial({
        uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: 'varying vec2 vR; varying vec3 vW2; varying vec3 vObj,vW; void main(){ vR=position.xy; vObj=position; vec4 w=modelMatrix*vec4(position,1.); vW2=w.xyz; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: NOISE3 + COMMON + RING,
      }));
      rg.scale.setScalar(look.radius); rg.rotation.copy(look.ring.tilt); rg.renderOrder = 3; g.add(rg);
      // A survey orbit: a thin tilted arc with a single satellite riding it.
      const sv = new THREE.Group(); sv.rotation.set(0.42, 0.9, -0.5);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 200; i++) { const a = -0.4 + (i / 200) * Math.PI * 1.55; pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(look.radius * 2.45)); }
      const m = this.lineMat('#a9e8ff', 0.18);
      sv.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m));
      this.sat = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#e8fbff', fog: false }));
      sv.add(this.sat); g.add(sv); this.survey = sv;
    }
    if (look.moon) {
      this.moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
        uniforms: { ...u, uAtm: { value: new THREE.Color('#9aa3ad') } }, vertexShader: 'varying vec3 vObj,vW,vN; void main(){ vObj=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: NOISE3 + 'uniform vec3 uSun,uAtm; varying vec3 vObj,vW,vN; void main(){ vec3 n=normalize(vObj); float f=fbm(n*4.); vec2 v=vor(n*3.); float cr=smoothstep(.2,.32,v.x); float l=max(dot(normalize(vN),uSun),0.); vec3 c=uAtm*(.35+.65*f)*(.75+.25*cr); gl_FragColor=vec4(c*l*smoothstep(0.,.12,l)*1.4,1.); }',
      }));
      this.moon.scale.setScalar(look.radius * 0.11); g.add(this.moon);
    }
  }

  private target(w: number) {
    return new THREE.WebGLRenderTarget(w, w / 2, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    });
  }

  /** Runs the expensive surface, cloud and sky noise once per texel into the maps the orbit view samples. */
  bake(renderer: THREE.WebGLRenderer) {
    if (!this.bakes.length) return;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(), cam = new THREE.Camera();
    quad.frustumCulled = false;
    scene.add(quad);
    const prev = renderer.getRenderTarget();
    for (const b of this.bakes) {
      const m = new THREE.ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: NOISE3 + BAKE_HEAD + b.frag, uniforms: { uOut: { value: b.out } }, depthTest: false, depthWrite: false });
      quad.material = m;
      renderer.setRenderTarget(b.rt);
      renderer.render(scene, cam);
      m.dispose();
    }
    renderer.setRenderTarget(prev);
    quad.geometry.dispose();
    this.bakes = [];
  }

  private lineMat(color: string, opacity: number) {
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false });
    this.reticleMats.push(m); m.userData.base = opacity; return m;
  }

  /** Telemetry rings drawn flat to the screen around the focused body. Unit radius, scaled per body. */
  private buildReticle() {
    const circle = (r: number, a0 = 0, a1 = Math.PI * 2, n = 256) => { const p: THREE.Vector3[] = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); p.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); } return new THREE.BufferGeometry().setFromPoints(p); };
    this.reticle.add(new THREE.Line(circle(1.2), this.lineMat('#dfe9ee', 0.1)));
    const ticks: THREE.Vector3[] = [];
    for (let i = 0; i < 180; i++) { const a = (i / 180) * Math.PI * 2, long = i % 15 === 0, mid = i % 5 === 0; const r0 = 1.255, r1 = long ? 1.31 : mid ? 1.285 : 1.272; ticks.push(new THREE.Vector3(Math.cos(a) * r0, Math.sin(a) * r0, 0), new THREE.Vector3(Math.cos(a) * r1, Math.sin(a) * r1, 0)); }
    this.tickRing.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), this.lineMat('#dfe9ee', 0.2)));
    this.reticle.add(this.tickRing);
    for (const a of [Math.PI * 0.18, Math.PI * 1.18]) this.reticle.add(new THREE.Line(circle(1.42, a, a + 0.5, 48), this.lineMat('#6bf0a8', 0.55)));
    // Cross-hair stubs at the four compass points.
    const st: THREE.Vector3[] = [];
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; st.push(new THREE.Vector3(Math.cos(a) * 1.36, Math.sin(a) * 1.36, 0), new THREE.Vector3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0)); }
    this.reticle.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(st), this.lineMat('#dfe9ee', 0.35)));
    this.reticle.renderOrder = 4;
    this.reticle.traverse((o) => { o.renderOrder = 4; });
    this.scene.add(this.reticle);
  }

  private buildSky() {
    const rtS = this.target(this.texW);
    this.bakes.push({ frag: SKY_BAKE, rt: rtS, out: 0 });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { tA: { value: rtS.texture }, tB: { value: rtS.texture } },
      vertexShader: 'varying vec3 vObj; void main(){ vObj=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: EQ + 'varying vec3 vObj; void main(){ gl_FragColor=vec4(texture2D(tA,eq(normalize(vObj))).rgb,1.); }',
    }));
    this.skyRoot.add(sky);
    const N = 6000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), ph = new Float32Array(N);
    const temps = [[0.7, 0.8, 1], [0.88, 0.93, 1], [1, 1, 1], [1, 0.93, 0.82], [1, 0.8, 0.62]];
    const v = new THREE.Vector3(), bandN = new THREE.Vector3(0.3, 1, -0.2).normalize();
    for (let i = 0; i < N; i++) {
      // Bias some stars into the galactic band.
      do { v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1); } while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
      v.normalize();
      if (i % 3 === 0) { v.addScaledVector(bandN, -v.dot(bandN) * (0.85 + Math.random() * 0.15)).normalize(); }
      v.multiplyScalar(1200); pos.set([v.x, v.y, v.z], i * 3);
      const m = Math.pow(Math.random(), 9);
      size[i] = 1 + m * 5.2;
      const t = temps[Math.min(4, Math.floor(Math.pow(Math.random(), 0.8) * 5))];
      const b = 0.35 + m * 3.2 + Math.random() * 0.25;
      col.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
      ph[i] = Math.random() * 6.28;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const stars = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uPx: { value: Math.min(2, devicePixelRatio || 1) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 aCol; attribute float aSize, aPh; uniform float uTime, uPx; varying vec3 vC; varying float vS; void main(){ vC=aCol*(.86+.14*sin(uTime*(.6+aPh*.3)+aPh*9.)); vS=aSize; gl_PointSize=aSize*uPx*(aSize>4.?2.2:1.); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 vC; varying float vS; void main(){ vec2 p=gl_PointCoord-.5; float big=step(4.,vS); float k=mix(1.,3.,big); float d=length(p)*2.*k; float a=exp(-d*d*3.5); if(big>0.){ vec2 q=abs(p)*2.; a+=(exp(-q.x*55.)*exp(-q.y*5.)+exp(-q.y*55.)*exp(-q.x*5.))*.55; } gl_FragColor=vec4(vC*a,1.); }',
    }));
    stars.frustumCulled = false;
    this.skyRoot.add(stars);
    this.scene.add(this.skyRoot);
  }

  /** The body the title screen frames: today's daily planet. */
  private get daily() { return dailyChallenge(dateKey()).planet.id; }

  private freeOf(id: string) {
    let f = this.free.get(id);
    if (!f) { f = { q: new THREE.Quaternion(), w: new THREE.Vector3(), idle: 1 }; this.free.set(id, f); }
    return f;
  }
  private get focusId() { return this.view === 'title' || !this.groups[this.view] ? this.daily : this.view; }

  /** Turns the focused planet by a drag of (dx, dy) screen pixels: sideways about the view's up axis, up and down about its right axis. */
  spinBy(dx: number, dy: number, dt: number) {
    if (this.view === 'golfer') return;
    const f = this.freeOf(this.focusId), k = 0.0065;
    this.pinTarget.delete(this.focusId);
    const cam = this.camera;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const axis = up.multiplyScalar(dx).addScaledVector(right, dy);
    const ang = axis.length() * k;
    if (ang > 1e-6) f.q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis.normalize(), ang));
    // Velocity for the fling on release, in the same view-relative terms, capped so a flick never sends it racing.
    const v = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).multiplyScalar(dx).addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), dy).multiplyScalar(k / Math.max(dt, 1 / 120));
    f.w.lerp(v, 0.6);
    if (f.w.length() > 7) f.w.setLength(7);
    f.idle = 0;
  }

  releaseSpin() { /* inertia carries on in stepFree */ }

  private stepFree(dt: number) {
    for (const [id, f] of this.free) {
      const speed = f.w.length();
      if (speed > 1e-4) {
        f.q.premultiply(new THREE.Quaternion().setFromAxisAngle(f.w.clone().normalize(), speed * dt));
        f.w.multiplyScalar(Math.exp(-dt * 2.4));
      }
      const tgt = this.pinTarget.get(id);
      if (tgt) { f.idle = 0; f.w.multiplyScalar(Math.exp(-dt * 8)); f.q.slerp(this.facing(id, tgt), 1 - Math.exp(-dt * 4.5)); } else f.idle = Math.min(1, f.idle + dt * 0.8);
      const g = this.groups[id];
      if (g) g.quaternion.copy(f.q);
    }
    // Idle turn slows while the player is spinning the planet and eases back afterwards.
    void dt;
  }

  /** A course pin: a thin radial beacon with a ring and a lit cap, parented to the surface so it turns with it. */
  /** Centre of the orbital system the galaxy view looks down on. */
  readonly systemCentre = new THREE.Vector3();
  systemRadius = 1;
  private orbits = new THREE.Group();
  private orbitMats: THREE.LineBasicMaterial[] = [];
  private galaxyK = 0;
  /** Lays the seven planets out on concentric orbits around a central star, far enough apart for clean close-ups. */
  private arrangeSystem() {
    const ids = ['vitrine', 'undertow', 'hearth', 'orchard', 'tether', 'lull', 'aloft'].filter((id) => this.groups[id]);
    const radii = [120, 160, 200, 240, 280, 320, 360];
    const start = Math.atan2(this.camDir.x, this.camDir.z) + Math.PI; // first planet on the far side of the star from the close-up camera
    ids.forEach((id, i) => {
      const a = start + i * 2.399963, R = radii[i];
      this.groups[id].position.set(this.systemCentre.x + Math.cos(a) * R, this.systemCentre.y + ((i % 3) - 1) * 5, this.systemCentre.z + Math.sin(a) * R);
    });
    this.systemRadius = radii[ids.length - 1] + 30;
    const line = (pts: THREE.Vector3[], opacity: number, color: string) => {
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      m.userData.base = opacity;
      this.orbitMats.push(m);
      return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), m);
    };
    const circle = (R: number, n = 192) => Array.from({ length: n }, (_, k) => new THREE.Vector3(Math.cos(k / n * Math.PI * 2) * R, 0, Math.sin(k / n * Math.PI * 2) * R));
    ids.forEach((_, i) => this.orbits.add(line(circle(radii[i]), 0.22, i % 2 ? '#7fd6ff' : '#6bf0a8')));
    // Radial spokes and a tick ring give it the feel of a chart without clutter.
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      const m = new THREE.LineBasicMaterial({ color: '#9fc6d8', transparent: true, opacity: 0, depthWrite: false, fog: false });
      m.userData.base = 0.07; this.orbitMats.push(m);
      this.orbits.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(Math.cos(a) * 40, 0, Math.sin(a) * 40), new THREE.Vector3(Math.cos(a) * (this.systemRadius - 10), 0, Math.sin(a) * (this.systemRadius - 10))]), m));
    }
    // Central star: a small bright core with a soft halo.
    const core = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), new THREE.MeshBasicMaterial({ color: '#fff4dc', fog: false }));
    const haloC = document.createElement('canvas'); haloC.width = haloC.height = 128;
    const ctx = haloC.getContext('2d')!; const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,240,210,0.9)'); g.addColorStop(0.25, 'rgba(255,210,150,0.28)'); g.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(haloC), transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(120); halo.material.userData.base = 0.9;
    this.orbitMats.push(halo.material as unknown as THREE.LineBasicMaterial);
    this.orbits.add(core, halo, line(circle(26, 64), 0.5, '#ffe2b0'));
    this.orbits.position.copy(this.systemCentre);
    this.orbits.visible = false;
    this.scene.add(this.orbits);
  }

  /** Screen positions (CSS px) and apparent radii of every planet, for the galaxy labels. */
  galaxyLabels(): { id: string; x: number; y: number; r: number }[] {
    this.camera.updateMatrixWorld();
    const W = innerWidth, H = innerHeight, right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    return ['vitrine', 'undertow', 'hearth', 'orchard', 'tether', 'lull', 'aloft'].filter((id) => this.groups[id]).map((id) => {
      const c = this.groups[id].getWorldPosition(new THREE.Vector3());
      const v = c.clone().project(this.camera), e = c.clone().addScaledVector(right, this.radius[id]).project(this.camera);
      return { id, x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, r: Math.abs(e.x - v.x) * 0.5 * W * this.groups[id].scale.x };
    });
  }
  get galaxyAmount() { return this.galaxyK; }

  private addPin(planetId: string, courseId: string, lat: number, lon: number) {
    const body = this.bodies[planetId];
    if (!body) return;
    const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon);
    const dir = new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo));
    const group = new THREE.Group();
    group.position.copy(dir);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const mat = (c: string, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6).translate(0, 0.08, 0), mat('#dffcff', 0.85));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.038, 40).rotateX(-Math.PI / 2).translate(0, 0.004, 0), mat('#6bf0a8', 0.9));
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0).translate(0, 0.17, 0), mat('#ffffff', 1));
    group.add(stem, ring, core);
    body.add(group);
    const list = this.pins.get(planetId) ?? [];
    list.push({ course: courseId, dir, group, ring, core, stem, k: 0 });
    this.pins.set(planetId, list);
  }

  /** Orientation that turns a planet so a surface direction faces the camera, north up and no roll. */
  private facing(id: string, dirObj: THREE.Vector3): THREE.Quaternion {
    const body = this.bodies[id], g = this.groups[id];
    body.updateMatrix();
    const local = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(body.matrix));
    const a = dirObj.clone().applyQuaternion(local).normalize(), n = new THREE.Vector3(0, 1, 0).applyQuaternion(local);
    const F = this.camera.position.clone().sub(g.position).normalize();
    const U0 = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const basis = (f: THREE.Vector3, up: THREE.Vector3) => {
      const r = new THREE.Vector3().crossVectors(up, f);
      if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
      r.normalize();
      const u = new THREE.Vector3().crossVectors(f, r).normalize();
      return new THREE.Matrix4().makeBasis(r, u, f);
    };
    const src = basis(a, n), dst = basis(F, U0);
    return new THREE.Quaternion().setFromRotationMatrix(dst.multiply(src.transpose()));
  }

  /** Lights a course's pin and turns its planet so the pin faces the camera. */
  focusCourse(planetId: string, courseId: string) {
    this.selected.set(planetId, courseId);
    const pin = this.pins.get(planetId)?.find((p) => p.course === courseId);
    if (pin) { this.freeOf(planetId); this.pinTarget.set(planetId, pin.dir.clone()); }
  }
  /** Angle in degrees between the selected pin and the direction to the camera. */
  pinError(planetId: string): number {
    const id = this.selected.get(planetId), pin = this.pins.get(planetId)?.find((p) => p.course === id);
    if (!pin) return 180;
    const w = pin.group.getWorldPosition(new THREE.Vector3()).sub(this.groups[planetId].position).normalize();
    return THREE.MathUtils.radToDeg(w.angleTo(this.camera.position.clone().sub(this.groups[planetId].position).normalize()));
  }

  /** Screen position (CSS px) of a course pin's lit cap, and how squarely it faces the camera (1 = dead centre, < 0 = far side). */
  pinScreen(planetId: string, courseId: string): { x: number; y: number; facing: number; cx: number; cy: number; r: number } | null {
    const pin = this.pins.get(planetId)?.find((q) => q.course === courseId), g = this.groups[planetId];
    if (!pin || !g) return null;
    this.camera.updateMatrixWorld();
    const pos = pin.core.getWorldPosition(new THREE.Vector3());
    const centre = g.getWorldPosition(new THREE.Vector3());
    const n = pos.clone().sub(centre).normalize();
    const facing = n.dot(this.camera.position.clone().sub(pos).normalize());
    const v = pos.clone().project(this.camera), c = centre.clone().project(this.camera);
    const W = innerWidth, H = innerHeight;
    // Apparent radius in px from a point on the limb towards the camera's right.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const edge = centre.clone().addScaledVector(right, this.radius[planetId]).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, facing, cx: (c.x * 0.5 + 0.5) * W, cy: (-c.y * 0.5 + 0.5) * H, r: Math.abs(edge.x - c.x) * 0.5 * W };
  }

  show(view: string) { if (view !== this.view) this.pinTarget.clear(); if (this.view === 'golfer' && view !== 'golfer') this.snap = true; this.view = view; }
  private ray = new THREE.Raycaster();
  /** The planet under a point in normalised device coordinates, if any. */
  pick(x: number, y: number): string | null {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObjects(Object.values(this.bodies), false)[0];
    return hit ? Object.keys(this.bodies).find((id) => this.bodies[id] === hit.object) ?? null : null;
  }

  private golferX = 0.35;
  /** x is where the figure should stand across the screen, in normalised device coordinates. */
  showGolfer(id: string, x: number) { this.view = 'golfer'; this.golferX = x; this.snap = true; this.figures.forEach((f, k) => { f.root.visible = k === id; }); }

  /**
   * Where the focused body sits on screen for the current layout: centre in NDC and radius as a share of half the
   * screen height. Kept in step with the breakpoints in orbit.css so the planet never sits under the panels.
   */
  private layout(): { x: number; y: number; r: number } {
    const w = innerWidth, h = innerHeight, a = w / h, chart = this.view !== 'title';
    if (a < 0.9) {
      // Phones and narrow windows, portrait: planet up top, panels below.
      const pw = Math.min(1, a / 0.62);
      // Planet select now floats its controls over the starfield, so the globe sits centred and a little larger.
      return chart ? { x: 0, y: 0.12, r: 0.34 * pw } : { x: 0, y: 0.28, r: 0.4 * pw };
    }
    if (h <= 500) return chart ? { x: 0.42, y: 0.02, r: 0.56 } : { x: 0.4, y: 0.02, r: 0.6 };
    const wide = Math.min(1, (a - 0.9) / 0.7);
    return chart ? { x: 0.02 * wide, y: 0.03, r: 0.58 } : { x: 0.24 * wide, y: 0.06, r: 0.64 };
  }

  update(dt: number, time: number) {
    for (const s of this.spin) {
      let k = 1;
      for (const [id, g] of Object.entries(this.groups)) if (s.o.parent === g) k = this.free.get(id)?.idle ?? 1;
      s.o.rotation.y += dt * s.s * k;
    }
    this.stepFree(dt);
    for (const [id, list] of this.pins) {
      const sel = this.selected.get(id), vis = this.view === id;
      for (const p of list) {
        p.k += ((vis ? (p.course === sel ? 1 : 0.35) : 0) - p.k) * (1 - Math.exp(-dt * 6));
        p.group.visible = p.k > 0.02;
        const on = p.course === sel ? 1 : 0, pulse = 1 + on * 0.25 * Math.sin(time * 3);
        p.group.scale.setScalar((0.75 + 0.6 * on) * Math.max(0.3, p.k));
        p.ring.scale.setScalar(pulse);
        (p.ring.material as THREE.MeshBasicMaterial).opacity = p.k * (0.5 + 0.5 * on);
        (p.core.material as THREE.MeshBasicMaterial).opacity = p.k;
        (p.stem.material as THREE.MeshBasicMaterial).opacity = p.k * 0.8;
        (p.ring.material as THREE.MeshBasicMaterial).color.set(on ? '#6bf0a8' : '#9fb4c2');
      }
    }
    // In the galaxy view the planets are drawn a few times larger than life so each reads as a small globe.
    for (const [id, g] of Object.entries(this.groups)) g.scale.setScalar(1 + 2.4 * this.galaxyK * (id ? 1 : 1));
    for (const g of Object.values(this.groups)) g.updateMatrixWorld();
    for (const r of this.rots) r.u.value.setFromMatrix4(r.mesh.matrixWorld);
    if (this.moon) { const a = this.moonA - time * 0.01, R = this.radius.undertow * 1.9; this.moon.position.set(Math.cos(a) * R, Math.sin(a) * R * 0.22, Math.sin(a) * R); }
    if (this.sat && this.survey) { const a = -0.4 + ((time * 0.02) % 1) * Math.PI * 1.55, R = this.radius.vitrine * 2.45; this.sat.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); }
    const cam = this.camera;
    const wantGalaxy = this.view === 'galaxy' ? 1 : 0;
    this.galaxyK += (wantGalaxy - this.galaxyK) * (1 - Math.exp(-dt * 3));
    if (Math.abs(wantGalaxy - this.galaxyK) < 0.003) this.galaxyK = wantGalaxy;
    this.orbits.visible = this.galaxyK > 0.01;
    for (const m of this.orbitMats) m.opacity = (m.userData.base as number) * this.galaxyK;
    if (this.view === 'galaxy') {
      cam.clearViewOffset();
      this.reticle.visible = false;
      const a = cam.aspect, tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      // Fit the whole system: limited by whichever screen axis is narrower, with room for labels.
      const fit = Math.min(tanV, tanV * a) * 0.78;
      const dist = this.systemRadius / fit;
      const elev = THREE.MathUtils.degToRad(74);
      const az = new THREE.Vector3(this.camDir.x, 0, this.camDir.z).normalize();
      const dir = new THREE.Vector3(az.x * Math.cos(elev), Math.sin(elev), az.z * Math.cos(elev));
      const k = this.snap ? 1 : 1 - Math.exp(-dt * 2.1);
      this.snap = false;
      const c = this.cur;
      c.c.lerp(this.systemCentre, k); c.d += (dist - c.d) * k;
      cam.position.copy(c.c).addScaledVector(dir, c.d);
      cam.up.set(0, 1, 0);
      cam.lookAt(c.c);
      // Portrait: nudge the system down a touch so the top chrome and hint don't crowd it.
      if (a < 0.9) { const W = 1000 * a; cam.setViewOffset(W, 1000, 0, 0.03 * 1000, W, 1000); }
      cam.updateMatrixWorld();
      this.skyRoot.position.copy(cam.position);
      return;
    }
    if (this.view === 'golfer') {
      cam.clearViewOffset();
      this.reticle.visible = false;
      const st = this.stage.position, tall = cam.aspect < 0.9;
      // The golfer is kept small so the course panel gets the room. Portrait phones step well back and lift the figure
      // into the strip above the dock; wide screens step back a little.
      const back = tall ? 3.2 : 1.35;
      this.golferPos.set(st.x + 3.9 * back, tall ? 1.15 : 1.25, st.z + 1.4 * back);
      cam.position.copy(this.golferPos); cam.lookAt(st.x, tall ? 0.92 : 0.98, st.z);
      if (!tall) {
        cam.rotateY(Math.atan(this.golferX * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect));
        this.golferAim.copy(this.golferPos).add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
        cam.lookAt(this.golferAim);
      } else {
        const W = 1000 * cam.aspect, Hh = 1000;
        cam.setViewOffset(W, Hh, 0, 0.32 * Hh, W, Hh);
      }
      for (const f of this.figures.values()) if (f.root.visible) { f.root.rotation.y = -0.25 + Math.sin(time * 0.3) * 0.35; f.idle(time); }
      return;
    }
    const id = this.view === 'title' || !this.groups[this.view] ? this.daily : this.view;
    const L = this.layout(), R = this.radius[id];
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dist = R / Math.sin(Math.atan(L.r * tanH));
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 3.6);
    this.snap = false;
    const c = this.cur;
    c.c.lerp(this.groups[id].position, k); c.d += (dist - c.d) * k; c.x += (L.x - c.x) * k; c.y += (L.y - c.y) * k;
    c.ret += ((this.view === 'title' ? 0.55 : 1) - c.ret) * (1 - Math.exp(-dt * 3));
    const sway = new THREE.Vector3().copy(this.camDir).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(time * 0.045) * 0.07);
    cam.position.copy(c.c).addScaledVector(sway, c.d);
    cam.lookAt(c.c);
    this.skyRoot.position.copy(cam.position);
    const W = 1000 * cam.aspect, Hh = 1000;
    cam.setViewOffset(W, Hh, -c.x * W / 2, c.y * Hh / 2, W, Hh);
    cam.updateMatrixWorld();
    // Telemetry rings ride the focused body, flat to the screen.
    this.reticle.visible = true;
    this.reticle.position.copy(c.c);
    this.reticle.quaternion.copy(cam.quaternion);
    this.reticle.scale.setScalar(R);
    this.tickRing.rotation.z = time * 0.012;
    // Fade the rings while the camera is still travelling between bodies.
    const settle = THREE.MathUtils.clamp(1 - c.c.distanceTo(this.groups[id].position) / 20, 0, 1);
    for (const m of this.reticleMats) m.opacity = (m.userData.base as number) * (m.userData.base === 0.18 ? 1 : c.ret * settle);
  }
}
