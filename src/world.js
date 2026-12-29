import * as THREE from 'three';
import { n2, fbm, ridge, ss, lerp, clamp, rng } from './noise.js';
import { BIOMES, STAGE, blendAt, levelAt } from './biomes.js';
import { patch, ROCK_GLSL, U, FOG_GLSL } from './shared.js';
import { waterMat } from './water.js';
import { treeGeometry, leafMaterial, rockGeometry } from './nature.js';

/* ---------- řeka ---------- */
// Sklon řeky je dán vlnami, před každou přehradou se tok narovná, aby šlo mířit na jádro.
const slope0 = (d) => {
  const k = Math.max(1, Math.round((d + 400) / STAGE)), q = d - k * STAGE, straight = ss(-1250, -850, q) * (1 - ss(40, 420, q));
  return ((150 / 560) * Math.cos(d / 560 + 0.4) + (58 / 233) * Math.cos(d / 233 + 1.3) + (10 / 97) * Math.cos(d / 97)) * (1 - straight) * levelAt(d).bend; // u hráze je sklon nulový, takže změna úrovně nedělá skok
};
const TS = 4, TN = (STAGE * 100) / TS, CT = new Float64Array(TN + 2), O0 = 100; // tabulka začíná 400 m před startem
for (let i = 1; i < CT.length; i++) CT[i] = CT[i - 1] + slope0((i - 0.5 - O0) * TS) * TS;
const C0 = CT[O0];
export function riverC(d) { const q = clamp(d / TS + O0, 0, TN), i = Math.floor(q); return CT[i] + (CT[i + 1] - CT[i]) * (q - i) - C0; }
export const riverSlope = (d) => (d / TS + O0 >= TN || d < -390 ? 0 : slope0(d));
export function riverW(d) {
  let w = 56 + 13 * Math.sin(d / 410 + 2) + 9 * n2(d / 170, 3.3); w *= levelAt(d).wide;
  const k = Math.round(d / STAGE); if (k > 0) w = lerp(52, w, ss(40, 260, Math.abs(d - k * STAGE)));
  return w;
}

/* ---------- výška terénu ---------- */
const H = [
  (e, x, d) => {
    const lag = 1.3 + n2(x / 110, d / 110) * 3.4 + ss(0, 10, e) * 0.6;
    return Math.min(e * 0.3, lerp(lag, Math.max(lag, 2 + fbm(x / 40, d / 40, 2) * 3), ss(60, 200, e))) + ss(90, 520, e) * Math.pow(clamp(fbm(x / 270, d / 270, 4) * 0.6 + 0.55), 1.7) * 190;
  },
  (e, x, d) => {
    const q = e + fbm(x / 64, d / 64, 4) * 36 + n2(x / 13, d / 13) * 3, fl = n2(x / 9, d / 9) * 2;
    return Math.min(e * 0.6, 3 + n2(x / 30, d / 30) * 2) + ss(9, 24, q) * (33 + fl) + ss(44, 58, q) * (34 + fl) + ss(120, 146, q) * 36
      + ss(0.12, 0.26, n2(x / 170 + 5, d / 170)) * ss(150, 230, e) * 75 + n2(x / 50, d / 50) * 4 * ss(10, 60, e);
  },
  (e, x, d) => {
    const wx = x + n2(x / 60, d / 60) * 26, wd = d + n2(x / 60 + 9, d / 60) * 26;
    const t = n2(wx / 78, wd / 78) + 0.22 * n2(wx / 31, wd / 31);
    return Math.min(e * 0.4, 3 + fbm(x / 60, d / 60, 3) * 7 + ss(0, 200, e) * 8) + ss(0.02, 0.34, t) * ss(4, 34, e) * (74 + 70 * n2(x / 210, d / 210) + 14 * n2(x / 22, d / 22)) + ss(300, 700, e) * 60;
  },
  (e, x, d) => {
    const r = ridge(x / 360, d / 360, e > 330 ? 3 : 4), k = ridge(x / 95 + 4, d / 95, 3);
    return Math.min(e * 0.9, (1 - Math.exp(-e / 75)) * 118 * (0.4 + 0.75 * r) + ss(50, 480, e) * r * r * 270 * (1 - 0.35 * ss(300, 900, e)) + ss(8, 60, e) * k * 26 * (1 - ss(260, 480, e)));
  },
  (e, x, d) => {
    const r = ridge(x / 120, d / 120, 4);
    return Math.min(e * 0.5, 4 + n2(x / 20, d / 20) * 3) + ss(8, 90, e) * r * 62 + ss(6, 40, e) * Math.abs(n2(x / 17, d / 17)) * 13 + ss(90, 480, e) * ridge(x / 300, d / 300, 3) * 170;
  },
  (e, x, d) => { // duny: ostré hřebeny, jedna strana pozvolná
    const wx = x + n2(x / 120, d / 120) * 40, a = 1 - Math.abs(n2(wx / 105 + d / 260, d / 170)) * 1.7, b = 1 - Math.abs(n2(wx / 46 + 8, d / 80)) * 1.5;
    return Math.min(e * 0.22, 2.4) + ss(8, 80, e) * (Math.pow(clamp(a), 1.5) * 30 + clamp(b) * 5) + ss(130, 520, e) * Math.pow(clamp(1 - Math.abs(n2(x / 300, d / 330)) * 1.5), 1.6) * 85;
  },
  (e, x, d) => { // terasy
    const q = (3 + ss(4, 330, e) * 92 * clamp(0.62 + fbm(x / 190, d / 190, 3) * 1.1, 0.12, 1.4) + n2(x / 70, d / 70) * 5) / 6.5, f = Math.floor(q);
    return Math.min(e * 0.45, 6.5 * (f + ss(0.5, 0.92, q - f)) + 0.6) + ss(300, 700, e) * ridge(x / 280, d / 280, 3) * 120;
  },
  (e, x, d) => { // ledovec: kolmá stěna, nahoře trhliny
    const q = e + fbm(x / 38, d / 38, 3) * 26, c = Math.abs(n2(x / 34 + 2, d / 58));
    return Math.min(e * 0.5, 2.5) + ss(9, 20, q) * (30 + n2(x / 12, d / 12) * 5) + ss(38, 52, q) * (20 + n2(x / 60, d / 60) * 14) - ss(24, 60, e) * (1 - ss(0, 0.09, c)) * 17 + ss(150, 640, e) * ridge(x / 320, d / 320, 4) * 210;
  },
];
const hgt = (l, e, x, d) => { const B = BIOMES[l], h = H[B.k](e, x, d); return B.amp === 1 ? h : Math.min(h, 4) + Math.max(0, h - 4) * B.amp; };
export function shoreDist(x, d, c = riverC(d), w = riverW(d)) {
  return Math.abs(x - c) - w + n2(x / 45, d / 45) * 8 + n2(x / 14, d / 14) * 2.6;
}
export function height(x, d, c = riverC(d), w = riverW(d)) {
  const e = shoreDist(x, d, c, w);
  if (e <= 0) return Math.max(-7, e * 0.36);
  const b = blendAt(d);
  let h = hgt(b.i, e, x, d);
  if (b.t > 0) h = lerp(h, hgt(b.j, e, x, d), b.t);
  const k = Math.round(d / STAGE);
  if (k > 0) { // skalní opěry přehrady
    const g = Math.exp(-(((d - k * STAGE) / 62) ** 2)) * ss(0, 24, e);
    if (g > 0.01) h += (Math.max(h, 84 + n2(x / 24, d / 24) * 10) - h) * g;
  }
  return h;
}

/* ---------- materiály ---------- */
const TERR_F = /* glsl */`
  vec3 p_=vWPos; vec3 gN=normalize(vWNor); float h1,h2,h3;
  vec3 dx_=dFdx(p_), dy_=dFdy(p_); float cd_=length(p_-cameraPosition); vec3 d1=triDetail(p_*.011,dx_*.011,dy_*.011,gN,.55,h1); vec3 d2=triDetail(p_*.047,dx_*.047,dy_*.047,gN,.75,h2); vec3 d3=vec3(0.); h3=.5; if(uCheap<.5&&cd_<520.){ d3=triDetail(p_*.23,dx_*.23,dy_*.23,gN,.7,h3); float k_=1.-smoothstep(300.,520.,cd_); d3*=k_; h3=mix(.5,h3,k_); }
  vec3 tN=normalize(gN+d1+d2+d3*exp(-cd_*.004));
  float big=texture2D(uNoise,p_.xz*.0031).a;
  float rockM=1.-smoothstep(.60,.80,gN.y+(h2-.5)*.30+(h1-.5)*.18);
  vec3 grd=mix(vG,vT,smoothstep(.35,.68,big+(h3-.5)*.25)); grd*=.62+.62*h3+.18*h2;
  vec3 rk=vR*(.38+.72*h2+.62*h3*h3);
  float band=texture2D(uNoise,vec2(p_.y*.021+big*.12,.37)).b, band2=texture2D(uNoise,vec2(p_.y*.083+big*.2,.71)).b;
  rk=mix(rk,rk*mix(vec3(.62,.50,.50),vec3(1.55,1.38,1.2),smoothstep(.25,.75,band*.7+band2*.4)),vP.y);
  rk*=mix(1.,.55+.45*smoothstep(.15,.5,h2),.8);
  vec3 alb=mix(grd,rk,rockM); float tRough=mix(.96,.86,rockM);
  float sn=vP.x*smoothstep(.50,.72,tN.y+(h2-.5)*.25)*smoothstep(1.5,9.,p_.y+h2*5.); alb=mix(alb,vec3(.80,.87,.97)*(.85+.2*h3),sn); tRough=mix(tRough,.55,sn);
  float wet=1.-smoothstep(.1,2.6,p_.y+h2*1.2); alb*=mix(1.,.42,wet); tRough=mix(tRough,.35,wet*.8);
  float cav=clamp(h1*.45+h2*.75,0.,1.); alb*=.55+.6*cav;
  float lv=texture2D(uNoise,p_.xz*.0052+.13).b; float lv2=texture2D(uNoise,p_.xz*.031).b; float cr_=texture2D(uNoise,p_.xz*.055+vec2(uTime*.004)).b;
  float lava=0.,crust=0.,edge=0.; if(vP.z>.01){ lava=vP.z*smoothstep(.83,.93,lv+lv2*.10-.02)*smoothstep(.55,.85,gN.y)*smoothstep(.6,2.,p_.y);
  crust=smoothstep(.35,.75,cr_);
  edge=vP.z*smoothstep(.72,.9,lv+lv2*.10-.02)*smoothstep(.5,.85,gN.y); }
  alb=mix(alb,vec3(.02),lava);
  diffuseColor.rgb=alb;`;
export const terrainMat = patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
  key: 'terrain',
  vPars: 'attribute vec3 aG,aR,aT; attribute vec4 aP; varying vec3 vG,vR,vT; varying vec4 vP;', vMain: 'vG=aG;vR=aR;vT=aT;vP=aP;',
  fPars: 'varying vec3 vG,vR,vT; varying vec4 vP;\n' + ROCK_GLSL,
  fColor: TERR_F, fRough: 'roughnessFactor=tRough;', fNormal: 'normal=normalize(mat3(viewMatrix)*tN);',
  fEmis: 'totalEmissiveRadiance+=lava*mix(vec3(5.,1.1,.12),vec3(.5,.05,.01),crust)*(.8+.2*sin(uTime*1.7+p_.x*.05))+edge*vec3(.30,.045,.008);',
});
const rockMats = {};
/** Skála pro volně stojící objekty (oblouky, věže, balvany). */
export function rockMat(b) {
  return (rockMats[b] ||= patch(new THREE.MeshStandardMaterial({ color: BIOMES[b].rock, roughness: 0.9 }), {
    key: 'rock', uniforms: { uRP: { value: new THREE.Vector4(...BIOMES[b].par) }, uMoss: { value: BIOMES[b].ground.clone().multiplyScalar([1, 4, 5, 7].includes(BIOMES[b].k) ? 0 : 1) } },
    fPars: 'uniform vec4 uRP; uniform vec3 uMoss;\n' + ROCK_GLSL,
    fColor: /* glsl */`vec3 p_=vWPos,gN=normalize(vWNor); float h1,h2; vec3 dx_=dFdx(p_), dy_=dFdy(p_); vec3 d1=triDetail(p_*.033,dx_*.033,dy_*.033,gN,.8,h1), d2=triDetail(p_*.16,dx_*.16,dy_*.16,gN,.6,h2); vec3 tN=normalize(gN+d1+d2);
      vec3 alb=diffuseColor.rgb*(.4+.7*h1+.45*h2); float bd=texture2D(uNoise,vec2(p_.y*.03,.37)).b; alb*=mix(vec3(1.),mix(vec3(.62,.5,.5),vec3(1.5,1.35,1.2),smoothstep(.3,.7,bd)),uRP.y);
      if(uMoss.g>0.) alb=mix(alb,uMoss*(.5+.9*h2),smoothstep(.45,.75,tN.y+h1*.2)*(1.-uRP.x));
      alb=mix(alb,vec3(.8,.87,.97),uRP.x*smoothstep(.35,.65,tN.y+(h1-.5)*.4)); alb*=mix(.4,1.,smoothstep(.2,3.,p_.y)); diffuseColor.rgb=alb;`,
    fRough: 'roughnessFactor=mix(.45,.9,smoothstep(.2,3.,p_.y));', fNormal: 'normal=normalize(mat3(viewMatrix)*tN);',
  }));
}
export const fallMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec2 vU; varying vec3 vW; uniform float uTime; uniform sampler2D uNoise; ${FOG_GLSL}
    void main(){ float n=texture2D(uNoise,vec2(vU.x*.35,vU.y*.012-uTime*.30)).b*.6+texture2D(uNoise,vec2(vU.x*.9+.3,vU.y*.03-uTime*.55)).b*.5;
      float e=smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x); float a=e*smoothstep(.28,.75,n); vec3 c=(uFogCol*.65+uSunCol*.22+.06)*(.65+.7*n); gl_FragColor=vec4(applyFog(c,vW),a*.92); }`,
});

/* ---------- bloky krajiny ---------- */
export const CH = 160;
const ROWS = 40, AHEAD = 13;
const US = (() => {
  const a = [0, 12, 24]; let u = 30; for (; u < 190; u += 3.6) a.push(u);
  let s = 3.6; while (u < 1150) { a.push(u); s *= 1.13; u += s; }
  return [...a.slice(1).reverse().map((q) => -q), ...a];
})();
const NC = US.length;
const INDEX = (() => { const q = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < NC - 1; c++) { const a = r * NC + c, b = a + 1, e = a + NC, f = e + 1; if ((r + c) & 1) q.push(a, b, e, b, f, e); else q.push(a, b, f, a, f, e); } return q; })();
const ZC = new THREE.Color();

// [druh, počet na blok, dosah od břehu, měřítko, max. sklon, min. výška]
const FLORA = [
  [['palm', 70, 190, 1, 0.8, 0.5], ['broad', 90, 420, 0.95, 0.8, 1.6], ['reed', 230, 34, 1.1, 0.9, -0.35], ['bush', 70, 130, 0.8, 0.8, 0.6]],
  [['bush', 120, 260, 0.75, 0.75, 1.5], ['pine', 30, 420, 0.55, 0.6, 20], ['reed', 60, 12, 0.8, 0.9, -0.3]],
  [['broad', 210, 380, 1.15, 1.5, 0.6], ['palm', 60, 110, 1.15, 0.9, 0.5], ['bush', 110, 150, 1, 1.6, 0.5], ['reed', 90, 18, 1, 0.9, -0.3]],
  [['snowpine', 330, 420, 1, 1.15, 1.5]],
  [['dead', 60, 260, 1, 0.8, 2]],
  [['palm', 26, 60, 1, 0.7, 0.5], ['reed', 110, 20, 1, 0.9, -0.3], ['bush', 34, 160, 0.6, 0.6, 1]],
  [['broad', 70, 420, 0.9, 0.7, 2], ['palm', 34, 200, 0.95, 0.7, 1], ['bush', 130, 260, 0.7, 0.9, 0.8], ['reed', 200, 40, 1, 0.9, -0.35]],
  [['snowpine', 26, 300, 0.7, 0.7, 12]],
];
Object.assign(FLORA, { forest: [['broad', 250, 420, 1.05, 1.1, 1], ['bush', 130, 260, 0.8, 1.1, 0.6], ['reed', 90, 24, 1, 0.9, -0.3]], savanna: [['broad', 34, 420, 0.95, 0.7, 1.5], ['bush', 90, 300, 0.7, 0.7, 1], ['reed', 240, 60, 1, 0.9, -0.35]] });
const TINT = { palm: ['#7f9a3e', '#a8b050'], broad: ['#4d7a2c', '#8a9a3c'], reed: ['#8a9a45', '#c0b060'], bush: ['#5d7a34', '#9a9148'], pine: ['#3f5a30', '#5d6a38'], snowpine: ['#51706a', '#7f9a98'], dead: ['#2a2220', '#4a3a34'] };

export class World {
  constructor(scene) { this.scene = scene; this.chunks = new Map(); this.veg = 1; this.falls = []; this.treeLayer = []; this.water = []; this.job = null; }
  reset() { for (const c of this.chunks.values()) this.drop(c); this.chunks.clear(); this.job = null; this.falls = []; this.treeLayer = []; this.water = []; }
  drop(c) {
    this.scene.remove(c.group);
    c.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
    this.falls = this.falls.filter((f) => f.ci !== c.ci); this.treeLayer = this.treeLayer.filter((m) => m.parent !== c.group); this.water = this.water.filter((m) => m.parent !== c.group);
  }
  /** Doplní chybějící bloky; `ms` = kolik času na to smí jít v tomto snímku (Infinity = hotovo hned). */
  update(d, ms = 1.2) {
    const i0 = Math.floor((d - 90) / CH);
    for (const [k, c] of this.chunks) if (k < i0 || k > i0 + AHEAD + 2) { this.drop(c); this.chunks.delete(k); }
    const end = performance.now() + ms;
    for (let i = i0; i <= i0 + AHEAD; i++) {
      if (this.chunks.has(i)) continue; if (!this.job || this.job.ci !== i) this.job = { ci: i, run: this.build(i) };
      for (;;) { const q = this.job.run.next(); if (q.done) { this.chunks.set(i, q.value); this.job = null; break; } if (i > i0 + 8 && performance.now() > end) return; }
      if (performance.now() > end) return;
    }
  }
  /** Generátor jednoho bloku: průběžně se vzdává řízení, aby stavba nezdržela snímek. */
  *build(ci) {
    const g = new THREE.Group(), d0 = ci * CH, st = CH / ROWS, W = NC, R = ROWS + 3;
    // výšky s okrajovou řadou kvůli hladkým normálám
    const hs = new Float32Array(R * W), xs = new Float32Array(R * W);
    for (let r = 0; r < R; r++) { const d = d0 + (r - 1) * st, c = riverC(d), w = riverW(d); for (let k = 0; k < W; k++) { const x = c + US[k]; xs[r * W + k] = x; hs[r * W + k] = height(x, d, c, w); } if (r % 3 === 2) yield; }
    const n = (ROWS + 1) * W, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), aG = new Float32Array(n * 3), aR = new Float32Array(n * 3), aT = new Float32Array(n * 3), aP = new Float32Array(n * 4), dep = new Float32Array(n);
    let v = 0;
    for (let r = 0; r <= ROWS; r++) {
      const d = d0 + r * st, b = blendAt(d), A = BIOMES[b.i], B = BIOMES[b.j], par = A.par.map((q, i) => lerp(q, B.par[i], b.t));
      const cg = A.ground.clone().lerp(B.ground, b.t), cr = A.rock.clone().lerp(B.rock, b.t), ct = A.top.clone().lerp(B.top, b.t), sl = riverSlope(d);
      for (let k = 0; k < W; k++, v++) {
        const q = (r + 1) * W + k, l = k ? q - 1 : q, m = k < W - 1 ? q + 1 : q;
        pos[v * 3] = xs[q]; pos[v * 3 + 1] = hs[q]; pos[v * 3 + 2] = -(d - d0);
        const gx = (hs[m] - hs[l]) / (xs[m] - xs[l]), gd = (hs[q + W] - hs[q - W]) / (2 * st) - gx * sl, il = 1 / Math.hypot(gx, 1, gd);
        nor[v * 3] = -gx * il; nor[v * 3 + 1] = il; nor[v * 3 + 2] = gd * il;
        cg.toArray(aG, v * 3); cr.toArray(aR, v * 3); ct.toArray(aT, v * 3); aP.set(par, v * 4); dep[v] = -hs[q];
      }
      if (r % 10 === 9) yield;
    }
    const f = (a, s) => new THREE.BufferAttribute(a, s), P = f(pos, 3);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', P); tg.setAttribute('normal', f(nor, 3)); tg.setAttribute('aG', f(aG, 3)); tg.setAttribute('aR', f(aR, 3)); tg.setAttribute('aT', f(aT, 3)); tg.setAttribute('aP', f(aP, 4)); tg.setIndex(INDEX);
    const tm = new THREE.Mesh(tg, terrainMat); tm.castShadow = tm.receiveShadow = true; g.add(tm);
    // hladina jen tam, kde je terén nízko
    const wi = []; for (let i = 0; i < INDEX.length; i += 3) if (Math.max(dep[INDEX[i]], dep[INDEX[i + 1]], dep[INDEX[i + 2]]) > -0.6) wi.push(INDEX[i], INDEX[i + 1], INDEX[i + 2]);
    const wp = pos.slice(); for (let i = 1; i < wp.length; i += 3) wp[i] = 0;
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', f(wp, 3)); wg.setAttribute('aDepth', f(dep, 1)); wg.setIndex(wi);
    const wm = new THREE.Mesh(wg, waterMat); wm.renderOrder = 60; wm.name = 'water'; g.add(wm);
    g.position.z = -d0; yield;
    yield* this.flora(g, ci, d0); this.waterfall(g, ci, d0); yield;
    this.scene.add(g); for (const o of g.children) if (o.userData.kind) this.treeLayer.push(o); this.water.push(wm);
    return { ci, group: g };
  }
  *flora(g, ci, d0) {
    const r = rng(ci * 7919 + 13), b = blendAt(d0 + CH / 2), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), A = new THREE.Color(), B = new THREE.Color();
    const kinds = new Map();
    for (const [bi, w] of [[b.i, 1 - b.t], [b.j, b.t]]) if (w > 0.02) for (const f of FLORA[BIOMES[bi].flora]) { const k = kinds.get(f[0]); const c = f[1] * w * this.veg; if (!k || k.c < c) kinds.set(f[0], { f, c }); }
    for (const [kind, { f, c }] of kinds) {
      const max = Math.ceil(c), im = new THREE.InstancedMesh(treeGeometry(kind), leafMaterial, max); let n = 0;
      const tn = BIOMES[b.t > 0.5 ? b.j : b.i].leaf?.[kind] || TINT[kind]; A.set(tn[0]); B.set(tn[1]);
      for (let t = 0; t < max * 2 && n < max; t++) {
        const d = d0 + r() * CH, side = r() < 0.5 ? -1 : 1, w = riverW(d), cc = riverC(d), x = cc + side * (w - 6 + Math.pow(r(), 1.7) * f[2]);
        if (kind !== 'reed' && n2(x / 55 + 40, d / 55) < -0.12) continue;
        const h = height(x, d, cc, w); if (h < f[5] || (kind === 'reed' && h > 1.1)) continue;
        const sl = Math.hypot(height(x + 2, d, cc, w) - h, height(x, d + 2) - h) / 2; if (sl > f[4]) continue;
        const k = f[3] * (0.7 + r() * 0.75); p.set(x, h - 0.25 - sl * 0.8, -(d - d0)); q.setFromEuler(e.set((r() - 0.5) * 0.14, r() * 6.28, (r() - 0.5) * 0.14)); s.set(k, k * (0.85 + r() * 0.35), k);
        im.setMatrixAt(n, m.compose(p, q, s)); im.setColorAt(n, ZC.copy(A).lerp(B, r()).multiplyScalar(0.8 + r() * 0.4)); if (++n % 24 === 0) yield;
      }
      im.count = n; if (!n) { im.dispose(); continue; }
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.userData.kind = kind; g.add(im);
    }
    yield; // balvany u břehu
    const bi = b.t > 0.5 ? b.j : b.i, cnt = [6, 26, 14, 26, 34, 5, 12, 18][BIOMES[bi].k], im = new THREE.InstancedMesh(rockGeometry(), rockMat(bi), cnt);
    for (let i = 0; i < cnt; i++) {
      const d = d0 + r() * CH, x = riverC(d) + (r() < 0.5 ? -1 : 1) * (riverW(d) - 5 + Math.pow(r(), 2) * 70), h = height(x, d), k = 0.8 + Math.pow(r(), 3) * 5.5;
      im.setMatrixAt(i, m.compose(p.set(x, h - k * 0.2, -(d - d0)), q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)), s.set(k * (0.8 + r() * 0.6), k * (0.6 + r() * 0.5), k)));
    }
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
  }
  waterfall(g, ci, d0) {
    const r = rng(ci * 104729 + 5), b = blendAt(d0 + 80), bi = b.t > 0.5 ? b.j : b.i, ch = [0, 0.16, 0.5, 0.42, 0, 0, 0.3, 0.3][BIOMES[bi].k];
    for (const side of [-1, 1]) {
      if (r() > ch) continue;
      const d = d0 + 30 + r() * 100, c = riverC(d), w = riverW(d), pts = []; let top = 0;
      for (let u = w - 14; u < w + 120; u += 2.5) { const h = Math.max(0, height(c + side * u, d, c, w)); if (h < top - 5) break; top = Math.max(top, h); pts.push([u, top]); if (top > 95) break; }
      if (top < 34) continue;
      while (pts.length > 2 && pts[pts.length - 1][1] - pts[pts.length - 2][1] < 0.8) pts.pop();
      while (pts.length > 3 && pts[1][1] < 3) pts.shift(); pts[0][1] = -1; pts[0][0] = pts[1][0] - 0.8;
      const wd = 11 + r() * 10, N = pts.length, pos = [], uv = [], ix = []; let L = 0;
      pts.forEach(([u, h], i) => {
        if (i) L += Math.hypot(u - pts[i - 1][0], h - pts[i - 1][1]);
        for (let k = 0; k < 2; k++) { { const q = (k - 0.5) * wd * (1.3 - 0.45 * (i / N)); pos.push(c + side * (u - 2.6 - q * 0.45), h + 1.5, -(d - d0) - q); } uv.push(k, -L); }
        if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
      });
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(ix);
      const fm = new THREE.Mesh(fg, fallMat); fm.renderOrder = 61; g.add(fm);
      this.falls.push({ ci, d, x: c + side * (pts[0][0] - 4), w: wd });
    }
  }
}
