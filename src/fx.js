import * as THREE from 'three';
import { BIOMES } from './biomes.js';
import { U, FOG_GLSL } from './shared.js';
import { rng } from './noise.js';

function puffAtlas() { // 2×2: kouř, záře, jiskra, prstenec
  const S = 512, h = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(9);
  const rad = (x, y, R, a, v = 255) => { const q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(${v},${v},${v},${a})`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2); };
  for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 72; rad(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 22 + r() * 32, 0.2, 150 + r() * 105 | 0); }
  g.save(); g.beginPath(); g.rect(h, 0, h, h); g.clip(); rad(384, 128, 126, 0.55); rad(384, 128, 60, 0.7); rad(384, 128, 22, 1); g.restore();
  for (let i = 0; i < 130; i++) { const a = r() * 6.28, d = Math.pow(r(), 0.8) * 108; rad(128 + Math.cos(a) * d, 384 + Math.sin(a) * d, 1.5 + r() * r() * 11, 0.25 + r() * 0.5); } rad(128, 384, 100, 0.28);
  g.save(); g.beginPath(); g.rect(h, h, h, h); g.clip(); const q = g.createRadialGradient(384, 384, 70, 384, 384, 126); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.75, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(h, h, h, h); g.restore();
  const t = new THREE.CanvasTexture(c); t.flipY = false; return t;
}
const VS = /* glsl */`
  attribute vec3 iP; attribute vec4 iD; attribute vec4 iC; varying vec2 vU,vQ; varying vec4 vC; varying float vF; varying vec3 vW; varying float vT;
  ${FOG_GLSL}
  void main(){ float s=sin(iD.y),c=cos(iD.y); vec2 q=mat2(c,s,-s,c)*position.xy*iD.x; vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
    vec3 w=iP; if(iD.w>.5) w+=vec3(q.x,0.,q.y); else w+=R*q.x+Up*q.y;
    vW=w; vQ=q/max(iD.x,.001)*2.; vT=iD.z; vU=(position.xy+.5)*.5*.98+.005+vec2(mod(iD.z,2.),floor(iD.z*.5))*.5; vC=iC; vF=fogAmount(w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
class Pool {
  constructor(scene, tex, add, max) {
    this.max = max; this.list = []; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const a = (n) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('iP', (this.P = a(3))); g.setAttribute('iD', (this.D = a(4))); g.setAttribute('iC', (this.C = a(4))); this.g = g; g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: tex } }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: VS,
      fragmentShader: `varying vec2 vU,vQ; varying vec4 vC; varying float vF; varying vec3 vW; varying float vT; uniform sampler2D map; ${FOG_GLSL}
        void main(){ vec4 t=texture2D(map,vU); float a=t.a*vC.a; if(a<.004) discard; ${add ? 'gl_FragColor=vec4(vC.rgb*t.rgb,a*(1.-vF));' : `
          vec3 n=vec3(vQ,sqrt(max(0.,1.-dot(vQ,vQ)))); vec3 wn=n.x*vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])+n.y*vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])+n.z*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
          float l=.35+.65*max(dot(wn,uSunDir)*.6+.4,0.); float bk=pow(max(dot(normalize(vW-cameraPosition),uSunDir),0.),4.)*(1.-t.a*.7);
          vec3 c=vC.rgb*(.45+.75*t.r)*(uSunCol*.24*(l+bk)+uFogCol*.55+.04); vec3 f=fogColor3(normalize(vW-cameraPosition)); gl_FragColor=vec4(mix(c,f,vF),a);`} }` });
    this.m = new THREE.Mesh(g, m); this.m.frustumCulled = false; this.m.renderOrder = add ? 81 : 80; scene.add(this.m);
  }
  add(o) { if (this.list.length < this.max) this.list.push(o); }
  update(dt) {
    const L = this.list, P = this.P.array, D = this.D.array, C = this.C.array; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.t += dt; if (p.t >= p.life) continue; L[n] = p;
      const k = p.t / p.life, dr = Math.exp(-(p.drag || 0) * dt); p.vx *= dr; p.vy = p.vy * dr - (p.g || 0) * dt; p.vz *= dr; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += (p.vr || 0) * dt;
      if (p.y < 0.1 && p.g) { p.y = 0.1; p.vy = 0; }
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; D[n * 4] = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k)); D[n * 4 + 1] = p.r; D[n * 4 + 2] = p.f; D[n * 4 + 3] = p.flat ? 1 : 0;
      const a = p.a * Math.min(1, (1 - k) * 1.6) * (p.in ? Math.min(1, k / p.in) : 1); C[n * 4] = p.cr; C[n * 4 + 1] = p.cg; C[n * 4 + 2] = p.cb; C[n * 4 + 3] = a; n++;
    }
    L.length = n; this.g.instanceCount = n; for (const b of [this.P, this.D, this.C]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize); b.needsUpdate = true; }
  }
}
/** Pás natočený ke kameře (kondenzační stopy, kouř raket) nebo ležící na vodě. */
export class Ribbon {
  constructor(scene, n, width, color, alpha, { flat = false, add = true, grow = 0, order = 79 } = {}) {
    Object.assign(this, { n, width, flat, grow, pts: [], alpha }); this.scene = scene;
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 6); this.a = new Float32Array(n * 2); const uv = new Float32Array(n * 4), ix = [];
    for (let i = 0; i < n; i++) { uv.set([0, i, 1, i], i * 4); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.a, 1)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, c: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float aA; varying float A; varying vec2 vU; varying vec3 vW; void main(){ A=aA; vU=uv; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: `varying float A; varying vec2 vU; varying vec3 vW; uniform vec3 c; uniform sampler2D uNoise; ${FOG_GLSL} void main(){ float e=1.-abs(vU.x*2.-1.); ${flat ? 'float n=texture2D(uNoise,vW.xz*.09).b*.6+texture2D(uNoise,vW.xz*.31).b*.5; float a=A*smoothstep(0.,.9,e)*smoothstep(.40,.88,n+A*.16)*.85;' : 'float a=A*e*e;'} gl_FragColor=vec4(c*(uSunCol*.12+uFogCol*.6+.15),a*(1.-fogAmount(vW))); }` }));
    this.m.frustumCulled = false; this.m.renderOrder = order; scene.add(this.m);
  }
  push(x, y, z, a = 1) { this.pts.unshift({ x, y, z, a, t: 0 }); if (this.pts.length > this.n) this.pts.pop(); }
  update(dt, cam, life) {
    const q = this.pts; for (const p of q) p.t += dt; while (q.length && q[q.length - 1].t > life) q.pop();
    const n = q.length, P = this.p, D = Ribbon.D, S = Ribbon.S;
    for (let i = 0; i < n; i++) {
      const p = q[i], b = q[Math.min(n - 1, i + 1)], a = q[Math.max(0, i - 1)]; D.set(a.x - b.x, a.y - b.y, a.z - b.z);
      if (this.flat) S.set(-D.z, 0, D.x); else S.set(cam.x - p.x, cam.y - p.y, cam.z - p.z).cross(D); S.normalize().multiplyScalar(this.width * 0.5 + this.grow * p.t);
      P[i * 6] = p.x - S.x; P[i * 6 + 1] = p.y - S.y; P[i * 6 + 2] = p.z - S.z; P[i * 6 + 3] = p.x + S.x; P[i * 6 + 4] = p.y + S.y; P[i * 6 + 5] = p.z + S.z; this.a[i * 2] = this.a[i * 2 + 1] = this.alpha * p.a * (1 - p.t / life) * (this.flat ? Math.min(1, p.t * 7) : 1);
    }
    this.m.geometry.setDrawRange(0, Math.max(0, n - 1) * 6); this.m.geometry.attributes.position.needsUpdate = true; this.m.geometry.attributes.aA.needsUpdate = true;
  }
  clear() { this.pts.length = 0; }
  dispose() { this.scene.remove(this.m); this.m.geometry.dispose(); this.m.material.dispose(); }
}
Ribbon.D = new THREE.Vector3(); Ribbon.S = new THREE.Vector3();

const R = (a = 1) => (Math.random() - 0.5) * 2 * a, r01 = Math.random;
export class FX {
  constructor(scene, debrisGeo, debrisMat) {
    this.scene = scene; const t = puffAtlas(); this.smoke = new Pool(scene, t, false, 1400); this.glow = new Pool(scene, t, true, 1600);
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight('#ffa050', 0, 170, 1.6); scene.add(l); return l; }); this.li = 0;
    this.deb = new THREE.InstancedMesh(debrisGeo, debrisMat, 160); this.deb.frustumCulled = false; this.deb.castShadow = true; scene.add(this.deb); this.dl = []; this.o = new THREE.Object3D();
    // částice prostředí: pyl, prach, světlušky, sníh, žhavý popel
    const N = 1500, p = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) p[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.amb = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, uB: { value: 0 }, uA: { value: 0 }, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime,uB,uPx; varying float a; varying vec3 c; ${FOG_GLSL} void main(){ vec3 B=vec3(130.,52.,170.); vec3 d=uB<2.5?vec3(1.2,.5,0.):uB<3.5?vec3(-3.,-7.,2.):vec3(3.,5.,0.); vec3 p=position*B+d*uTime+vec3(sin(uTime*.9+position.y*40.),cos(uTime*.7+position.x*50.),sin(uTime+position.z*30.))*1.6; vec3 o=cameraPosition-vec3(65.,22.,155.); p=mod(p-o,B)+o; vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; float z=-m.z; float s=uB<.5?.14:uB<1.5?.12:uB<2.5?.22:uB<3.5?.20:.18; gl_PointSize=clamp(s*uPx/z,1.,14.); a=smoothstep(2.,14.,z)*smoothstep(150.,70.,z)*step(.1,p.y);
        if(uB<.5) c=uSunCol*.22; else if(uB<1.5) c=uSunCol*.035; else if(uB<2.5) c=vec3(1.6,2.2,.35)*(.15+pow(max(0.,sin(uTime*2.+position.x*99.)),3.)*2.); else if(uB<3.5) c=vec3(.5,.62,.8); else c=vec3(4.,1.,.15)*(.55+.45*sin(uTime*6.+position.y*80.)); }`,
      fragmentShader: 'varying float a; varying vec3 c; uniform float uA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(c,a*uA*smoothstep(.5,.1,d)); }' }));
    this.amb.frustumCulled = false; this.amb.renderOrder = 78; scene.add(this.amb);
  }
  sm(x, y, z, vx, vy, vz, life, s0, s1, c, a, o = {}) { this.smoke.add({ x, y, z, vx, vy, vz, life, s0, s1, r: r01() * 6.28, vr: R(0.8), f: 0, cr: c[0], cg: c[1], cb: c[2], a, t: 0, ...o }); }
  gl(x, y, z, vx, vy, vz, life, s0, s1, c, a, o = {}) { this.glow.add({ x, y, z, vx, vy, vz, life, s0, s1, r: r01() * 6.28, f: 1, cr: c[0], cg: c[1], cb: c[2], a, t: 0, ...o }); }
  light(x, y, z, i, c = '#ffa050') { const l = this.lights[this.li++ % 2]; l.position.set(x, y, z); l.color.set(c); l.intensity = i; }
  explode(x, y, z, k = 1, vz = 0) {
    this.light(x, y + 3, z, 3500 * k); this.gl(x, y, z, 0, 0, vz, 0.22, 10 * k, 38 * k, [6, 4, 2.2], 1); this.gl(x, y, z, 0, 0, vz, 0.5, 5 * k, 34 * k, [2, 0.9, 0.4], 0.6, { f: 3 });
    for (let i = 0; i < 16 * k + 5; i++) { const s = 15 * k; this.gl(x + R(2 * k), y + R(2 * k), z + R(2 * k), R(s), R(s) + 5, R(s) + vz, 0.35 + r01() * 0.6, 3 * k, (7 + r01() * 7) * k, i % 3 ? [3.4, 1.15, 0.22] : [4, 2.4, 0.9], 0.8, { f: 0, drag: 2.4, vr: R(2) }); }
    for (let i = 0; i < 13 * k + 4; i++) { const s = 9 * k, b = 0.12 + r01() * 0.25; this.sm(x + R(3 * k), y + R(2 * k), z + R(3 * k), R(s), 5 + r01() * 9, R(s) + vz * 0.6, 1.3 + r01() * 1.9, 4 * k, (13 + r01() * 12) * k, [b, b * 0.95, b * 0.9], 0.75, { drag: 1.3, in: 0.12 }); }
    for (let i = 0; i < 22 * k; i++) { const s = 48 * Math.sqrt(k); this.gl(x, y, z, R(s), R(s) + 14, R(s) + vz, 0.5 + r01() * 0.9, 0.9, 0.3, [6, 3, 0.8], 1, { g: 34, drag: 0.6 }); }
    for (let i = 0; i < 9 * k; i++) this.dl.push({ x, y, z, vx: R(26), vy: 8 + r01() * 24, vz: R(26) + vz, a: r01() * 6, b: r01() * 6, w: R(12), s: (0.5 + r01() * 1.3) * k, t: 0 });
    if (y < 9) this.splash(x, z, 1.5 * k);
  }
  splash(x, z, k = 1) {
    this.sm(x, 0.35, z, 0, 0, 0, 1.6, 5 * k, 30 * k, [1.4, 1.4, 1.4], 0.5, { f: 3, flat: 1, vr: 0 });
    for (let i = 0; i < 12 * k; i++) this.sm(x + R(2 * k), 0.5, z + R(2 * k), R(7 * k), (10 + r01() * 19) * Math.sqrt(k), R(7 * k), 0.8 + r01() * 0.7, 1.6 * k, 6.5 * k, [1.5, 1.55, 1.6], 0.65, { f: i % 3 ? 0 : 2, g: 28, drag: 0.5 });
  }
  spark(x, y, z, c = [5, 3.2, 1.2]) { this.gl(x, y, z, 0, 0, 0, 0.09, 4.5, 6, c, 1); for (let i = 0; i < 5; i++) this.gl(x, y, z, R(24), R(24) + 6, R(24), 0.25 + r01() * 0.25, 0.7, 0.2, c, 1, { g: 30 }); }
  update(dt, look) {
    this.smoke.update(dt); this.glow.update(dt); for (const l of this.lights) l.intensity *= Math.exp(-7 * dt);
    let n = 0; const o = this.o; this.dl = this.dl.filter((d) => (d.t += dt) < 2.6 && d.y > -2); if (this.dl.length > 160) this.dl.splice(0, this.dl.length - 160);
    for (const d of this.dl) { d.vy -= 30 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.a += d.w * dt; d.b += d.w * 0.7 * dt; o.position.set(d.x, d.y, d.z); o.rotation.set(d.a, d.b, 0); o.scale.setScalar(d.s); o.updateMatrix(); this.deb.setMatrixAt(n++, o.matrix); }
    this.deb.count = n; this.deb.instanceMatrix.needsUpdate = true;
    const u = this.amb.material.uniforms, B = BIOMES[look.t > 0.5 ? look.j : look.i].ptype; u.uB.value = B; u.uA.value = Math.min(1, Math.abs(look.t - 0.5) * 3) * (look.i === look.j ? 1 : 1);
  }
  clear() { this.smoke.list.length = this.glow.list.length = 0; this.dl.length = 0; }
}

/* Hejno volavek */
export class Birds {
  constructor(scene) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1.3, 0, 0, 0.7, 2.6, 0, 0.1, 0, 0, -1.3, -2.6, 0, 0.1, 0, 0, 0.7, -0.14, 0, 0.4, 0.14, 0, 0.4, 0, 0, 2], 3));
    const N = 22, off = new Float32Array(N * 4); for (let i = 0; i < N; i++) off.set([R(26), R(7), R(24), r01() * 6.28], i * 4);
    const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', g.attributes.position); ig.setAttribute('o', new THREE.InstancedBufferAttribute(off, 4)); ig.instanceCount = N;
    this.m = new THREE.Mesh(ig, new THREE.ShaderMaterial({ uniforms: { ...U, uP: { value: new THREE.Vector3(0, -99, 0) } }, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 o; uniform vec3 uP; uniform float uTime; varying vec3 vW; varying float s; void main(){ vec3 p=position; float f=sin(uTime*9.+o.w); p.y+=abs(p.x)*f*.55; p.x*=1.-.15*abs(f); s=.75+.25*f; vW=p+uP+o.xyz+vec3(sin(uTime*.6+o.w)*3.,sin(uTime*.8+o.w*2.)*1.5,0.); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
      fragmentShader: `varying vec3 vW; varying float s; ${FOG_GLSL} void main(){ gl_FragColor=vec4(applyFog((uFogCol*.6+uSunCol*.16+.05)*s,vW),1.); }` }));
    this.m.frustumCulled = false; scene.add(this.m); this.p = this.m.material.uniforms.uP.value; this.v = new THREE.Vector3(); this.on = false;
  }
  spawn(x, y, z) { this.p.set(x, y, z); this.v.set(R(8), 1.5, -18); this.on = true; }
  update(dt, pz) { if (!this.on) return; this.p.addScaledVector(this.v, dt); const near = pz - this.p.z; if (near < 170) { this.v.y += 14 * dt; this.v.x += Math.sign(this.v.x || 1) * 16 * dt; } if (near < -60) this.on = false; }
}
