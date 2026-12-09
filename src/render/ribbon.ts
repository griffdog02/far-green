import * as THREE from 'three';

/** A screen-facing line of constant pixel width. Used for ball trails and shot previews. */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private nxt: Float32Array;
  private geo = new THREE.BufferGeometry();
  readonly mat: THREE.ShaderMaterial;
  private count = 0;

  constructor(private max: number, color: string, width: number, dashed: boolean) {
    this.pos = new Float32Array(max * 6);
    this.nxt = new Float32Array(max * 6);
    const side = new Float32Array(max * 4), idx: number[] = [];
    for (let i = 0; i < max; i++) {
      side.set([-1, i, 1, i], i * 4);
      if (i < max - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aNext', new THREE.BufferAttribute(this.nxt, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(side, 2));
    this.geo.setIndex(idx);
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        uCol: { value: new THREE.Color(color) }, uWidth: { value: width }, uRes: { value: new THREE.Vector2(1, 1) },
        uCount: { value: 1 }, uTail: { value: 1e9 }, uOpacity: { value: 1 }, uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aNext; attribute vec2 aSide; uniform vec2 uRes; uniform float uWidth; varying float vI; varying float vS;
        void main(){ vec4 a=projectionMatrix*viewMatrix*vec4(position,1.), b=projectionMatrix*viewMatrix*vec4(aNext,1.);
          vec2 d=(b.xy/max(b.w,.001)-a.xy/max(a.w,.001))*uRes; d=length(d)>1e-5?normalize(d):vec2(1.,0.);
          a.xy+=vec2(-d.y,d.x)*aSide.x*uWidth/uRes*a.w; vI=aSide.y; vS=aSide.x; gl_Position=a; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform float uCount,uTail,uOpacity,uTime; varying float vI,vS;
        void main(){ float a=uOpacity*(1.-vS*vS*.7)*smoothstep(uTail,0.,uCount-vI);
          ${dashed ? 'a*=smoothstep(.35,.45,abs(fract(vI*.25-uTime*.8)-.5)*2.)*smoothstep(0.,3.,vI);' : ''}
          gl_FragColor=vec4(uCol*a,1.); }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  set(points: ArrayLike<number>, n: number) {
    n = Math.min(n, this.max);
    for (let i = 0; i < n; i++) this.write(i, points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    this.finish(n);
  }
  push(x: number, y: number, z: number) {
    if (this.count >= this.max) return;
    this.write(this.count, x, y, z);
    this.finish(this.count + 1);
  }
  clear() { this.finish(0); }

  private write(i: number, x: number, y: number, z: number) {
    const p = this.pos, n = this.nxt;
    p.set([x, y, z, x, y, z], i * 6);
    n.set([x, y, z, x, y, z], i * 6);
    if (i > 0) {
      n.set([x, y, z, x, y, z], (i - 1) * 6);
      // The last point has no successor, so it extends the previous direction.
      const px = p[(i - 1) * 6], py = p[(i - 1) * 6 + 1], pz = p[(i - 1) * 6 + 2];
      n.set([2 * x - px, 2 * y - py, 2 * z - pz, 2 * x - px, 2 * y - py, 2 * z - pz], i * 6);
    }
  }
  private finish(n: number) {
    this.count = n;
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aNext.needsUpdate = true;
    this.mat.uniforms.uCount.value = n;
  }
}
