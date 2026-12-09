import * as THREE from 'three';
import { GOLFERS } from '../data/golfers';
import { NOISE_GLSL, U } from './atmo';
import { Figure } from './figure';
import { Ship } from './ship';

const planetShader = (kind: number, a: string, b: string, c: string, rim: string) => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uC: { value: new THREE.Color(c) }, uRim: { value: new THREE.Color(rim) }, uSun: { value: new THREE.Vector3(0.75, 0.32, 0.55).normalize() } },
  vertexShader: 'varying vec3 vP,vN,vV; void main(){ vP=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */ `
    varying vec3 vP,vN,vV; uniform float uTime; uniform vec3 uA,uB,uC,uRim,uSun; ${NOISE_GLSL}
    float tri(vec3 p,vec3 n){ vec3 w=abs(n); w/=w.x+w.y+w.z; return vfbm(p.yz)*w.x+vfbm(p.xz+5.)*w.y+vfbm(p.xy+11.)*w.z; }
    void main(){
      vec3 n=normalize(vP); float l=dot(vN,uSun); float day=smoothstep(-.12,.5,l);
      float f=clamp(1.-dot(normalize(vN),normalize(vV)),0.,1.); vec3 col; float spec=0.;
      ${kind === 0 ? `
        float w=tri(n*3.,n); float r=1.-abs(tri(n*5.+w*2.,n)*2.-1.); float lake=smoothstep(.43,.4,tri(n*2.3+9.,n));
        col=mix(uB,uA,pow(max(r,0.),3.)); col=mix(col,uC,lake); spec=lake*pow(max(dot(reflect(-vV,vN),uSun),0.),60.)*2.5;
        col=col*day*1.5+uA*.012;` : `
        float w=tri(n*2.+uTime*.006,n); float cl=tri(n*4.+w*3.-uTime*.01,n); float land=smoothstep(.5,.56,tri(n*3.4+4.,n));
        col=mix(uC,uB,land); col=mix(col,uA,smoothstep(.42,.72,cl)*.85); spec=(1.-land)*pow(max(dot(reflect(-vV,vN),uSun),0.),24.)*.5*(1.-smoothstep(.4,.6,cl));
        vec2 g=n.xy*90.+n.z*40.; float city=step(.93,hash12(floor(g)))*smoothstep(.35,.1,length(fract(g)-.5))*land*(1.-day);
        col=col*day*1.35+vec3(1.,.55,.2)*city*1.1+uA*.01;`}
      col+=uRim*pow(f,3.2)*(.12+1.2*smoothstep(-.25,.5,l))+spec*vec3(1.,.95,.85);
      gl_FragColor=vec4(col,1.);
    }`,
});

/** Orbit view used by the title, planet, course and golfer screens. */
export class StarMap {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
  private planets: Record<string, THREE.Object3D> = {};
  private ship = new Ship();
  private figures = new Map<string, Figure>();
  private stage = new THREE.Group();
  private view = 'title';
  private pos = new THREE.Vector3(0, 2, 60);
  private aim = new THREE.Vector3();
  private curAim = new THREE.Vector3(6, 0, 0);

  constructor() {
    this.scene.fog = new THREE.Fog('#000', 1, 2);
    const sphere = new THREE.SphereGeometry(1, 96, 64);
    const add = (id: string, r: number, x: number, y: number, z: number, m: THREE.Material) => {
      const p = new THREE.Mesh(sphere, m); p.scale.setScalar(r); p.position.set(x, y, z); this.scene.add(p); this.planets[id] = p;
    };
    add('vitrine', 9, 14, 1, -6, planetShader(0, '#e8cfb8', '#86707f', '#0a0a14', '#f2b59a'));
    add('undertow', 11.5, -38, -7, -62, planetShader(1, '#7f9c98', '#1d3a30', '#03090c', '#4fb7a0'));
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.35, 2.1, 160), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; ${NOISE_GLSL} void main(){ float r=length(p); float a=vnoise(vec2(r*46.,1.))*vnoise(vec2(r*11.,7.))*1.5*smoothstep(1.35,1.45,r)*smoothstep(2.1,1.95,r); gl_FragColor=vec4(vec3(.85,.72,.66)*.55,a*.75); }`,
    }));
    ring.rotation.set(1.28, 0.3, 0);
    this.planets.vitrine.add(ring);

    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uTime: U.uTime },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: /* glsl */ `varying vec3 d; uniform float uTime; ${NOISE_GLSL}
        void main(){ vec3 n=normalize(d); vec2 q=n.xy/(abs(n.z)+.5); float w=vfbm(q*1.7+uTime*.004); float f=vfbm(q*2.6+w*2.2);
          vec3 c=mix(vec3(.004,.006,.012),vec3(.03,.035,.06),f*w*2.); c+=vec3(.10,.045,.035)*pow(f,3.)*1.1; c+=vec3(.01,.05,.045)*pow(w,4.)*2.;
          vec3 a=abs(n); vec2 uv=a.y>a.x&&a.y>a.z?n.xz/a.y:a.x>a.z?n.yz/a.x+9.:n.xy/a.z+21.;
          for(int i=0;i<2;i++){ vec2 g=uv*(90.+float(i)*110.); vec2 id=floor(g); float h=hash12(id+float(i)*31.); if(h>.93){ vec2 o=.25+.5*vec2(hash12(id+7.),hash12(id+13.)); c+=mix(vec3(1.,.85,.7),vec3(.75,.9,1.),hash12(id+3.))*smoothstep(.12,0.,length(fract(g)-o))*pow((h-.93)/.07,4.)*2.6; } }
          gl_FragColor=vec4(c,1.); }`,
    }));
    this.scene.add(sky);
    const key = new THREE.DirectionalLight('#ffe9d2', 3.4), rim = new THREE.DirectionalLight('#6fd0c8', 1.6);
    key.position.set(7, 4, 6); rim.position.set(-6, 2, -5);
    this.scene.add(key, rim, new THREE.AmbientLight('#4a5670', 0.7), this.ship.root, this.stage);

    this.stage.position.set(120, 0, 120);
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
    const off = (o: THREE.Object3D) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material & { fog: boolean }).fog = false; };
    this.ship.root.traverse(off);
    this.stage.traverse(off);
    this.camera.position.copy(this.pos);
  }

  show(view: string) { this.view = view; }
  private ray = new THREE.Raycaster();
  /** The planet under a point in normalised device coordinates, if any. Rings are left out so the far planet can be picked through them. */
  pick(x: number, y: number): string | null {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObjects(Object.values(this.planets), false)[0];
    return hit ? Object.keys(this.planets).find((id) => this.planets[id] === hit.object) ?? null : null;
  }

  private frameCam = new THREE.PerspectiveCamera();
  /**
   * Hangs the chosen planet low on the right, clear of the side panel, with the other
   * planet up in the distance beyond it so it can be clicked.
   */
  private framePlanet(id: string, orbit: number) {
    const p = this.planets[id].position, r = this.planets[id].scale.x;
    const other = Object.values(this.planets).find((q) => q !== this.planets[id])!.position;
    const out = p.clone().sub(other).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.3 + Math.sin(orbit) * 0.015);
    this.pos.copy(p).addScaledVector(out, r * 4.5);
    this.pos.y += r * 2.8;
    const c = this.frameCam, tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    c.position.copy(this.pos);
    c.lookAt(p);
    c.rotateY(Math.atan(0.42 * tan * this.camera.aspect));
    c.rotateX(Math.atan(0.4 * tan));
    this.aim.copy(this.pos).add(c.getWorldDirection(new THREE.Vector3()).multiplyScalar(this.pos.distanceTo(p)));
  }
  private golferX = 0.35;
  /** x is where the figure should stand across the screen, in normalised device coordinates. */
  showGolfer(id: string, x: number) { this.view = 'golfer'; this.golferX = x; this.figures.forEach((f, k) => { f.root.visible = k === id; }); }

  update(dt: number, time: number) {
    for (const p of Object.values(this.planets)) p.rotation.y += dt * 0.012;
    const orbit = time * 0.05;
    if (this.view === 'golfer') {
      this.pos.set(120 + 3.9, 1.25, 120 + 1.4);
      const c = this.frameCam;
      c.position.copy(this.pos); c.lookAt(120, 0.98, 120);
      c.rotateY(Math.atan(this.golferX * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect));
      this.aim.copy(this.pos).add(c.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
      for (const f of this.figures.values()) if (f.root.visible) { f.root.rotation.y = -0.25 + Math.sin(time * 0.3) * 0.35; f.idle(time); }
    } else if (this.view === 'title') { this.pos.set(Math.sin(orbit) * 4 - 2, 1.5, 34); this.aim.set(3, 0, 0); } else this.framePlanet(this.view, orbit);
    const jump = this.camera.position.distanceTo(this.pos) > 80;
    const k = jump ? 1 : 1 - Math.exp(-dt * 1.9);
    this.camera.position.lerp(this.pos, k);
    this.curAim.lerp(this.aim, k);
    this.camera.lookAt(this.curAim);
    // The ship keeps station ahead of the camera.
    const s = this.ship;
    s.thrust = 0.5;
    // On a planet screen it holds in the open sky above the panel's edge, clear of both planets.
    const bob = Math.sin(time * 0.6) * 0.06;
    const anchor = (this.view === 'title' ? new THREE.Vector3(2.1, -1.35 + bob, -9) : new THREE.Vector3(1.2, 2.6 + bob, -17)).applyMatrix4(this.camera.matrixWorld);
    s.root.position.lerp(anchor, jump ? 1 : 1 - Math.exp(-dt * 3));
    // On planet screens the heading follows the camera, so the ship shows the same profile at either planet.
    const f = this.camera.getWorldDirection(new THREE.Vector3());
    s.yaw = (this.view === 'title' ? 0.62 : Math.atan2(-f.x, -f.z) - 0.68) + Math.sin(time * 0.25) * 0.05;
    s.update(dt, time);
    s.root.rotation.z = 0.12;
    s.root.visible = this.view !== 'golfer';
  }
}
