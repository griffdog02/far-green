import * as THREE from 'three';
import { MAX_TOUCH_DPR, touch } from '../device';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Field } from '../sim/field';
import type { BossDef, GolferDef, HostDef } from '../sim/types';
import { BossView } from './boss';
import { applyLook, glow, LOOKS, makeLiquid, makeSky, NOISE_GLSL, std, U, type Look } from './atmo';
import { Figure } from './figure';
import { Props } from './props';
import { Ribbon } from './ribbon';
import { Ship } from './ship';
import { StarMap } from './starmap';
import { Slicer, Terrain, terrainUniforms } from './terrain';
import { PerfHud, Scaler } from './perf';

/** A soft round darkening laid on the ground, used where there is no shadow map. */
let blobTex: THREE.Texture | null = null;
function contactShadow(size: number, strength = 0.55): THREE.Mesh {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: blobTex, transparent: true, opacity: strength, depthWrite: false, color: '#000', fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  m.renderOrder = 1;
  m.userData.base = strength;
  return m;
}

export type Quality = 'low' | 'medium' | 'high';
/**
 * The same tone curve the composer's final pass applies (ACES fit, then gamma), so a frame drawn straight to the
 * screen matches one that went through the composer. Output colour space is left linear because the curve already
 * encodes for display.
 */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { color = max( color * toneMappingExposure * .82, 0. ); color = clamp( ( color * ( 2.51 * color + .03 ) ) / ( color * ( 2.43 * color + .59 ) + .14 ), 0., 1. ); return pow( color, vec3( 1. / 2.2 ) ); }',
);
const TONE = '#include <tonemapping_fragment>';
/**
 * Hand-written shaders write linear HDR colour. Through the composer that is what the passes expect; straight to the
 * screen it needs the tone curve too. The include is a no-op when drawing into a render target, so it is safe either way.
 */
function toneReady(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const x of [m].flat()) {
      if (!(x instanceof THREE.ShaderMaterial) || x.fragmentShader.includes('tonemapping_fragment')) continue;
      const i = x.fragmentShader.lastIndexOf('}');
      x.fragmentShader = x.fragmentShader.slice(0, i) + '\n' + TONE + '\n' + x.fragmentShader.slice(i);
      x.needsUpdate = true;
    }
  });
}
const QUALITY = {
  // Low (phones) has no shadow map: contact shadows under the ball, pin and golfer carry the depth instead.
  // Low draws straight to the screen with native MSAA at up to 2x pixel ratio: sharp edges are worth more than effects.
  low: { px: 2, msaa: 0, bloom: false, shadow: 0, detail: 2.4, density: 0.35 },
  medium: { px: 1.25, msaa: 4, bloom: true, shadow: 2048, detail: 1.6, density: 0.8 },
  high: { px: 2, msaa: 4, bloom: true, shadow: 4096, detail: 1.1, density: 1.25 },
};

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: U.uTime, uTripFx: { value: 0 }, uWarp: { value: 0 }, uFade: { value: 1 }, uExposure: { value: 1 }, uAspect: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime,uTripFx,uWarp,uFade,uExposure,uAspect; varying vec2 vUv; ${NOISE_GLSL}
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 c=vUv-.5; float r2=dot(c,c);
      vec2 uv=vUv+c*r2*uTripFx*.05*sin(uTime*.7)+vec2(sin(vUv.y*9.+uTime*.8),cos(vUv.x*8.+uTime*.6))*.0016*uTripFx;
      float ca=.008*uTripFx*r2*4.+uWarp*.02;
      vec3 col=vec3(texture2D(tDiffuse,uv+c*ca).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-c*ca).b);
      if(uWarp>0.){
        // Transit: a corridor of doorways, seen from inside the jump.
        vec2 p=c*vec2(uAspect,1.); p+=vec2(sin(uTime*.9),cos(uTime*.7))*.03; float tw=sin(uTime*.35)*.25; p=mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*p;
        vec2 q=abs(p)*vec2(1.5,1.); float m=max(q.x,q.y)+1e-3; float z=.35/m+uTime*3.2;
        float id=floor(z), f=fract(z); float edge=smoothstep(.0,.05,f)*smoothstep(.2,.06,f);
        float h=hash12(vec2(id,3.)); float side=q.x>q.y?p.y:p.x;
        float streak=pow(vnoise(vec2(side/m*26.,id*.5)),9.)*1.6;
        vec3 w=iris(id*.031+uTime*.05)*edge*(.4+h)*.95+vec3(.55,.8,.85)*streak*smoothstep(.02,.4,m);
        w*=smoothstep(.015,.2,m); w+=vec3(.75,1.,.9)*exp(-m*22.)*1.6;
        col=mix(col,w,smoothstep(0.,1.,uWarp));
      }
      col=aces(col*uExposure*.82);
      col=pow(col,vec3(1./2.2));
      col*=1.-r2*.55;
      gl_FragColor=vec4(col*uFade,1.);
    }`,
};

/**
 * Runs before bloom. A single invalid pixel would be blurred over the whole frame and turn it black, so those are
 * removed here. The ceiling also keeps tiny specular glints from flaring.
 */
const GuardShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: FinalShader.vertexShader,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; float ok(float v){ return v>=0.?min(v,12.):0.; }
    void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; gl_FragColor=vec4(ok(c.r),ok(c.g),ok(c.b),1.); }`,
};

/** Owns the renderer and everything visible. Knows nothing about rules or input. */
export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.1, 9000);
  readonly scene = new THREE.Scene();
  readonly ship = new Ship();
  readonly map: StarMap;
  readonly trail = new Ribbon(5000, '#d9fff0', 2.2, false);
  readonly preview = new Ribbon(700, '#7dffc0', 1.7, true);
  golfer: Figure | null = null;
  host: Figure | null = null;
  boss: BossView | null = null;
  /** Hole clock the boss cores are drawn on, and the gun hits each core can still take. Set by the game. */
  coreClock = 0;
  bossHp: number[] = [];
  terrain: Terrain | null = null;
  look: Look = LOOKS.gallery;
  reduceFx = false;
  /** Extra hallucination, eased towards by the game while the ball is high. */
  trip = 0;
  /** Tighter, sharper shadows while the camera is near the golfer. */
  closeUp = false;

  private composer!: EffectComposer;
  private renderPass!: RenderPass;
  private bloom: UnrealBloomPass | null = null;
  private final = new ShaderPass(FinalShader);
  private sun = new THREE.DirectionalLight('#fff', 3);
  private focus = new THREE.Vector3();
  private sky = makeSky();
  private hole = new THREE.Group();
  private props: Props | null = null;
  private liquid: THREE.Mesh | null = null;
  private field: Field | null = null;
  private ball: THREE.Mesh;
  private ballPos = new THREE.Vector3();
  private pinTop: THREE.Object3D | null = null;
  private env: THREE.WebGLRenderTarget | null = null;
  private q: Quality = 'medium';
  private pulseR = 0;
  private pulseOn = 0;
  private ballBlob = contactShadow(1, 0.6);
  private blobs: THREE.Mesh[] = [];
  private scaler = new Scaler();
  private hud = PerfHud.fromUrl();
  /** True when the tier has no bloom: frames go straight to the default framebuffer, antialiased by the GPU. */
  private direct = false;
  private vignette: HTMLElement | null = null;
  private toneCheck = 0;
  time = 0;
  showMap = true;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    // Direct frames have no final pass, so the vignette is a CSS layer just above the canvas.
    this.vignette = document.createElement('div');
    this.vignette.id = 'vignette';
    this.vignette.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none;background:radial-gradient(ellipse farthest-corner at 50% 50%,rgba(0,0,0,0) 0%,rgba(0,0,0,.07) 50%,rgba(0,0,0,.155) 75%,rgba(0,0,0,.275) 100%)';
    canvas.after(this.vignette);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog('#000', 1, 2);
    // The composer renders several passes a frame; count them all, reset once per frame in render().
    this.renderer.info.autoReset = false;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), std({ color: '#ffffff', roughness: 0.35, emissive: '#dffff0', emissiveIntensity: 0.35 }));
    this.ball.castShadow = true;
    this.ballBlob.visible = false;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.015;
    this.scene.add(this.sky, this.hole, this.sun, this.sun.target, this.ball, this.trail.mesh, this.preview.mesh, this.ship.root, this.ballBlob);
    this.map = new StarMap();
    this.map.bake(this.renderer);
    toneReady(this.scene);
    toneReady(this.map.scene);
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
  }

  setQuality(q: Quality) {
    this.q = q;
    const Q = QUALITY[q];
    this.composer?.dispose();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: Q.msaa }));
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    // The guard only protects bloom from invalid pixels; without bloom it would be a wasted full-screen pass.
    if (Q.bloom) this.composer.addPass(new ShaderPass(GuardShader));
    this.bloom = Q.bloom ? new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.6, 1) : null;
    if (this.bloom) this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.direct = !Q.bloom;
    if (this.vignette) this.vignette.style.display = this.direct ? 'block' : 'none';
    if (this.direct) {
      // A warp still runs through the composer; compile the orbit view for that path now rather than mid-transit.
      this.renderer.setRenderTarget(this.composer.readBuffer);
      this.renderer.compile(this.map.scene, this.map.camera);
      this.renderer.setRenderTarget(null);
    }
    const shadows = Q.shadow > 0;
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      // Materials compile with or without shadow code, so they must rebuild.
      for (const s of [this.scene, this.map?.scene]) s?.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) m.needsUpdate = true; });
    }
    this.sun.castShadow = shadows;
    if (shadows) this.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    for (const b of [this.ballBlob, ...this.blobs]) b.material instanceof THREE.Material && (b.material.visible = !shadows);
    this.scaler.reset();
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const base = Math.min(devicePixelRatio, QUALITY[this.q].px, touch ? MAX_TOUCH_DPR : Infinity);
    // The scaler never takes a sharp screen below about 1.35x: past that, softness costs more than a few frames.
    this.scaler.floor = Math.min(1, Math.max(0.75, 1.35 / base));
    const px = base * this.scaler.scale;
    this.renderer.setPixelRatio(px);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(px);
    this.composer.setSize(w, h);
    this.camera.aspect = this.map.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.map.camera.updateProjectionMatrix();
    for (const r of [this.trail, this.preview]) r.mat.uniforms.uRes.value.set(w, h);
    this.final.uniforms.uAspect.value = w / h;
  }

  set warp(v: number) { this.final.uniforms.uWarp.value = v; }
  set fade(v: number) { this.final.uniforms.uFade.value = v; }

  /** lookId is a key into LOOKS: the course's, or a boss hole's own. */
  async loadHole(field: Field, lookId: string, golfer: GolferDef, host: HostDef, boss?: BossDef) {
    const slice = new Slicer(), Q = QUALITY[this.q];
    this.unload();
    this.field = field;
    this.look = LOOKS[lookId];
    applyLook(this.look);
    U.uLiquid.value = field.liquid;
    this.final.uniforms.uExposure.value = this.look.exposure;
    this.sun.color.set(this.look.sunCol);
    this.sun.intensity = this.look.sunPower;

    const pm = new THREE.PMREMGenerator(this.renderer), es = new THREE.Scene();
    es.add(makeSky());
    this.env = pm.fromScene(es, 0.02, 0.1, 10);
    pm.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = this.look.ambient;

    this.terrain = await new Terrain(field, this.look, Q.detail).build(slice);
    this.hole.add(this.terrain.group);
    this.props = await new Props(field, this.look, Q.density).build(this.terrain, slice);
    this.hole.add(this.props.group);
    this.liquid = makeLiquid(this.look);
    this.hole.add(this.liquid);
    this.buildPin(field);
    if (boss) { this.boss = new BossView(field, boss); this.hole.add(this.boss.group); }

    this.golfer = new Figure({ head: golfer.head, suit: golfer.suit, accent: golfer.accent });
    this.host = new Figure({ head: host.head, suit: host.coat, accent: host.accent, coat: true, height: 2.05 });
    this.hole.add(this.golfer.root, this.host.root);
    for (const f of [this.golfer, this.host]) { const b = contactShadow(1.5, 0.5); b.position.y = 0.03; f.root.add(b); this.blobs.push(b); }
    const noShadow = QUALITY[this.q].shadow === 0;
    for (const b of [this.ballBlob, ...this.blobs]) (b.material as THREE.Material).visible = noShadow;
    const hx = 5.2, hz = -6.5;
    this.host.root.position.set(hx, this.ground(hx, hz), hz);
    this.host.root.rotation.y = Math.atan2(-(0 - hz), 0 - hx);
    this.trail.clear();
    this.preview.clear();
    // Compile now, while the transit still covers the screen.
    this.camera.position.set(0, field.tee.y + 2, 6);
    this.camera.lookAt(0, field.tee.y, -20);
    toneReady(this.scene);
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.direct) {
      // The arrival warp and auto-flight warps draw this scene through the composer: compile that variant too.
      this.renderer.setRenderTarget(this.composer.readBuffer);
      await this.renderer.compileAsync(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
    }
  }

  private unload() {
    this.boss?.dispose();
    this.boss = null;
    this.terrain?.dispose();
    this.props?.dispose();
    this.golfer?.dispose();
    this.host?.dispose();
    this.env?.dispose();
    this.hole.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.hole.clear();
    this.terrain = null; this.props = null; this.golfer = null; this.host = null;
    for (const b of this.blobs) (b.material as THREE.Material).dispose();
    this.blobs = [];
  }

  private buildPin(f: Field) {
    const g = new THREE.Group(), s = f.planet.scale, h = 2 + s * 1.3;
    const y = this.ground(f.pin.x, f.pin.z);
    g.position.set(f.pin.x, y, f.pin.z);
    const n = f.normal(f.pin.x, f.pin.z, { x: 0, y: 1, z: 0 });
    const cup = new THREE.Group();
    cup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.x, n.y, n.z));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.13, 40).rotateX(-Math.PI / 2), glow('#000000'));
    disc.position.y = 0.012;
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.15, 48).rotateX(-Math.PI / 2), glow('#9dffd0', 1.4));
    rim.position.y = 0.014;
    cup.add(disc, rim);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, h, 10), std({ color: '#e8ece8', roughness: 0.3 }));
    pole.position.y = h / 2;
    pole.castShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.02).translate(0, -0.31, 0), glow('#57ffa6', 3));
    top.position.y = h;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 150 * s, 10, 1, true).translate(0, 75 * s, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime, uH: { value: 150 * s } },
      vertexShader: 'varying float y,vD; uniform float uH; void main(){ y=position.y/uH; vec4 m=modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m; }',
      fragmentShader: 'varying float y,vD; uniform float uTime; void main(){ float a=(.12+.88*smoothstep(15.,130.,vD))*pow(clamp(1.-y,0.,1.),2.2)*.34*smoothstep(0.,.03,y)*(.75+.25*sin(y*60.-uTime*2.)); gl_FragColor=vec4(vec3(.2,1.,.55)*a,1.); }',
    }));
    const blob = contactShadow(0.7, 0.45); blob.position.y = 0.02; this.blobs.push(blob);
    g.add(cup, pole, top, beam, blob);
    this.pinTop = g;
    this.hole.add(g);
  }

  /** A boss hole changed phase: its wells and vents are different now. */
  rebuildHazards() { this.props?.rebuildHazards(); }

  /** Height of the visible ground. */
  ground(x: number, z: number): number { return this.terrain ? this.terrain.meshHeight(x, z) : 0; }
  /** Ground or liquid, whichever is higher. Used by the ship and cameras. */
  surface(x: number, z: number): number { return Math.max(this.ground(x, z), U.uLiquid.value); }

  setBall(x: number, y: number, z: number, visible = true) {
    this.ball.visible = visible;
    if (this.field && this.terrain) {
      // Near the ground, shift from the ideal surface to the drawn one.
      const h = this.field.height(x, z), k = Math.max(0, 1 - (y - h) / 0.8);
      y += (this.terrain.meshHeight(x, z) - h) * k;
    }
    this.ballPos.set(x, y, z);
  }
  get ballAt() { return this.ballPos; }

  setFocus(x: number, y: number, z: number) { this.focus.set(x, y, z); }
  setTarget(x: number, z: number, r: number, on: number) { terrainUniforms.uTarget.value.set(x, z, r, on); }
  setRead(v: number) { terrainUniforms.uRead.value = v; }
  setLiquid(level: number, dt: number) { U.uLiquid.value += (level - U.uLiquid.value) * (1 - Math.exp(-dt * 0.9)); }

  /** Sends a contour ring over the land from an impact. */
  pulse(x: number, z: number, strength: number) {
    if (this.reduceFx) strength *= 0.35;
    U.uPulse.value.x = x; U.uPulse.value.y = z;
    this.pulseR = 0;
    this.pulseOn = strength;
  }

  render(dt: number, clock: number) {
    this.renderer.info.reset();
    this.time += dt;
    U.uTime.value = this.time;
    const fx = this.reduceFx ? 0 : 1;
    U.uTrip.value = fx * (0.45 + this.trip * 1.4);
    this.final.uniforms.uTime.value = this.time; // ShaderPass clones its uniforms
    this.final.uniforms.uTripFx.value = fx * this.trip;
    const s = this.field?.planet.scale ?? 1;
    this.pulseR += dt * 34 * s;
    this.pulseOn *= Math.exp(-dt * 0.75);
    U.uPulse.value.z = this.pulseR;
    U.uPulse.value.w = this.pulseOn < 0.01 ? 0 : this.pulseOn;
    for (const r of [this.trail, this.preview]) r.mat.uniforms.uTime.value = this.time;

    if (this.showMap) {
      this.map.update(dt, this.time);
      this.renderPass.scene = this.map.scene;
      this.renderPass.camera = this.map.camera;
      this.final.uniforms.uExposure.value = 1;
    } else {
      this.renderPass.scene = this.scene;
      this.renderPass.camera = this.camera;
      this.final.uniforms.uExposure.value = this.look.exposure;
      if (this.liquid) { this.liquid.position.set(this.camera.position.x, U.uLiquid.value, this.camera.position.z); }
      this.props?.update(dt, clock, this.time);
      this.boss?.update(dt, this.coreClock, this.time, this.bossHp);
      this.ship.update(dt, this.time);
      this.host?.idle(this.time);
      const d = this.camera.position.distanceTo(this.ballPos);
      const r = Math.max(0.034, Math.min(1.2, d * 0.0029));
      this.ball.scale.setScalar(r);
      this.ball.position.copy(this.ballPos);
      this.ball.position.y += r - 0.0213;
      if ((this.ballBlob.material as THREE.Material).visible) {
        // Contact shadow: tight and dark on the ground, fading as the ball climbs.
        const g = this.ground(this.ballPos.x, this.ballPos.z), up = Math.max(0, this.ballPos.y - g);
        this.ballBlob.visible = this.ball.visible && up < 6;
        this.ballBlob.position.set(this.ballPos.x, g + 0.015, this.ballPos.z);
        this.ballBlob.scale.setScalar(r * 2.6 * (1 + up * 0.25));
        (this.ballBlob.material as THREE.MeshBasicMaterial).opacity = 0.6 * Math.max(0, 1 - up / 6);
      }
      if (this.pinTop) this.pinTop.children[3].visible = d > 9 || this.camera.position.distanceTo(this.pinTop.position) > 14;
      const span = this.closeUp ? 30 + 12 * s : 42 + 34 * s;
      const c = this.sun.shadow.camera;
      if (c.right !== span) { c.left = -span; c.right = span; c.top = span; c.bottom = -span; c.near = 1; c.far = 900; c.updateProjectionMatrix(); }
      // Snap to whole texels so shadows do not shimmer as the focus moves.
      const t = (span * 2) / this.sun.shadow.mapSize.x * 8;
      this.sun.target.position.set(Math.round(this.focus.x / t) * t, Math.round(this.focus.y / t) * t, Math.round(this.focus.z / t) * t);
      this.sun.position.copy(this.sun.target.position).addScaledVector(U.uSunDir.value, 420);
    }
    if (++this.toneCheck % 60 === 0) toneReady(this.scene); // late additions, such as the boss gunnery
    if (this.direct && this.final.uniforms.uWarp.value <= 0.001) {
      // Straight to the default framebuffer: native MSAA, no offscreen resolve, one pass.
      this.renderer.toneMappingExposure = this.final.uniforms.uExposure.value;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.renderPass.scene, this.renderPass.camera);
    } else {
      this.composer.render(dt);
    }
    if (this.scaler.update(dt)) this.resize();
    this.hud?.update(dt, this.renderer, this.scaler.scale);
  }
}
