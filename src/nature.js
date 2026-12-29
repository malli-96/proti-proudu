import * as THREE from 'three';
import { rng, n2 } from './noise.js';
import { patch } from './shared.js';

/* Atlas listí kreslený za běhu: listy | jehličí / palmový list | rákos + plná kůra */
function atlas() {
  const S = 1024, h = S / 2, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(77);
  const leaf = (x, y, a, l, w, v) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${v},${v},${v * 0.92 | 0})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.5, -w, l, 0); g.quadraticCurveTo(l * 0.5, w, 0, 0); g.fill(); g.restore(); };
  for (let i = 0; i < 620; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 190, k = i / 620; leaf(256 + Math.cos(a) * q, 256 + Math.sin(a) * q, a + (r() - 0.5) * 2.2, 26 + r() * 30, 7 + r() * 7, 95 + k * 120 + r() * 40); }
  g.save(); g.beginPath(); g.rect(h, 0, h, h); g.clip();
  for (let b = 0; b < 26; b++) { const y = 20 + b * 18, len = (1 - b / 30) * 215; for (const s of [-1, 1]) for (let t = 0; t < 1; t += 0.035) { const X = h + 256 + s * t * len, Y = 512 - y - 20 + t * 46; for (let q = 0; q < 3; q++) leaf(X, Y, (s < 0 ? Math.PI : 0) + (r() - 0.5) * 2.1, 26 + r() * 14, 2.6, 90 + t * 110 + r() * 50); } }
  g.restore();
  for (let i = 0; i < 74; i++) { const t = i / 74, y = h + 505 - t * 490, l = 205 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.13)), 0.7); for (const s of [-1, 1]) leaf(256, y, s < 0 ? Math.PI + 0.62 : -0.62, l * (0.88 + r() * 0.2), 8, 120 + r() * 100); }
  g.fillStyle = 'rgb(190,185,150)'; g.fillRect(253, h + 10, 6, 498);
  for (let i = 0; i < 95; i++) { const x = h + 90 + r() * 400, l = 230 + r() * 250; g.strokeStyle = `rgb(${120 + r() * 120 | 0},${130 + r() * 110 | 0},${90 + r() * 70 | 0})`; g.lineWidth = 3 + r() * 5; g.beginPath(); g.moveTo(x, 1022); const X = x + (r() - 0.5) * 130; g.quadraticCurveTo(x, 1022 - l * 0.6, Math.max(h + 72, X), 1022 - l); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(h, h, 60, h);
  const im = g.getImageData(0, 0, S, S), D = new Uint8Array(im.data.buffer);
  for (let i = 0; i < D.length; i += 4) if (D[i + 3] < 8) { D[i] = D[i + 1] = 150; D[i + 2] = 135; }
  const t = new THREE.DataTexture(D, S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// řádek 0 textury = horní okraj plátna, v tedy roste směrem dolů
const UV = { leaf: [0, 0, 0.5, 0.5], pine: [0.5, 0, 1, 0.5], palm: [0, 0.5, 0.5, 1], reed: [0.565, 0.5, 1, 1], bark: [0.51, 0.6, 0.54, 0.9] };

export const leafMaterial = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.42 }), {
  key: 'leaf', noFlip: true,
  vMain: `{ vec3 o_=vec3(0.);
    #ifdef USE_INSTANCING
      o_=instanceMatrix[3].xyz;
    #endif
    float w_=max(position.y,0.); transformed.xz+=vec2(sin(uTime*1.6+o_.x*.11+w_*.35),cos(uTime*1.25+o_.z*.13+w_*.3))*.012*w_*sqrt(w_); }`,
  fEnd: 'gl_FragColor.rgb+=diffuseColor.rgb*uSunCol*.16*pow(max(dot(normalize(vWPos-cameraPosition),uSunDir),0.),3.);',
});
export function initNature() { leafMaterial.map = atlas(); leafMaterial.needsUpdate = true; }

class B {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  quad(a, b, c, d, uv, nor, col) { // a,b dole, c,d nahoře (d nad a)
    const [u0, v0, u1, v1] = uv, P = [a, b, c, a, c, d], T = [[u0, v1], [u1, v1], [u1, v0], [u0, v1], [u1, v0], [u0, v0]];
    P.forEach((q, i) => { this.p.push(q.x, q.y, q.z); const n = typeof nor === 'function' ? nor(q) : nor; this.n.push(n.x, n.y, n.z); this.u.push(...T[i]); const k = typeof col === 'function' ? col(q) : col; this.c.push(...k); });
  }
  trunk(pts, r0, r1, col, seg = 6) {
    for (let i = 1; i < pts.length; i++) for (let k = 0; k < seg; k++) {
      const R = (t) => r0 + (r1 - r0) * t, A = (k / seg) * 6.283, C = ((k + 1) / seg) * 6.283, a = pts[i - 1], b = pts[i], ra = R((i - 1) / (pts.length - 1)), rb = R(i / (pts.length - 1));
      const f = (p, q, r) => new THREE.Vector3(p.x + Math.cos(q) * r, p.y, p.z + Math.sin(q) * r);
      this.quad(f(a, C, ra), f(a, A, ra), f(b, A, rb), f(b, C, rb), UV.bark, new THREE.Vector3(Math.cos(A), 0.1, Math.sin(A)), col);
    }
  }
  geo() { const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.p, 3)); g.setAttribute('normal', new F(this.n, 3)); g.setAttribute('uv', new F(this.u, 2)); g.setAttribute('color', new F(this.c, 3)); return g; }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z), cache = {};
function blob(b, r, cx, cy, cz, rx, ry, n, size, base = 0) {
  const cen = V(cx, cy, cz);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, z = r() * 1.7 - 0.7, q = Math.sqrt(Math.max(0, 1 - z * z)), k = 0.62 + r() * 0.38, p = V(cx + Math.cos(a) * q * rx * k, cy + z * ry * k, cz + Math.sin(a) * q * rx * k);
    const s = size * (0.75 + r() * 0.5), R = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), T = V(r() - 0.5, r() * 0.8, r() - 0.5).normalize(), X = R.multiplyScalar(s), Y = T.cross(X).normalize().multiplyScalar(s);
    const nor = (v) => v.clone().sub(cen).normalize().add(V(0, 0.35, 0)).normalize(), col = (v) => { const h = 0.42 + 0.62 * Math.min(1, Math.max(0, (v.y - cy + ry) / (2 * ry))) + base; return [h, h, h * 0.92]; };
    b.quad(p.clone().sub(X).sub(Y), p.clone().add(X).sub(Y), p.clone().add(X).add(Y), p.clone().sub(X).add(Y), UV.leaf, nor, col);
  }
}
/** `far` = podoba do dálky: méně a větších listů, stejný obrys. */
export function treeGeometry(kind, far = false) {
  const key = kind + (far ? '-' : ''); if (cache[key]) return cache[key]; const few = (n) => (far ? Math.ceil(n * 0.42) : n), big = far ? 1.4 : 1, seg = far ? 3 : 5;
  const b = new B(), r = rng(kind.length * 991 + kind.charCodeAt(0));
  const bark = [0.42, 0.33, 0.26];
  if (kind === 'broad') { b.trunk([V(0, -1, 0), V(0.2, 3, 0.1), V(0, 7, 0)], 0.55, 0.25, bark, seg); blob(b, r, 0, 8.6, 0, 3.9, 3.1, few(24), 1.9 * big); blob(b, r, 2.4, 6.6, 1.1, 2.4, 1.9, few(9), 1.6 * big); blob(b, r, -2.1, 7, -1.5, 2.5, 2, few(9), 1.6 * big); }
  else if (kind === 'bush') blob(b, r, 0, 1.1, 0, 2, 1.5, few(13), 1.25 * big);
  else if (kind === 'reed') for (let i = 0; i < (far ? 2 : 4); i++) { const a = r() * 3.14, X = V(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7), o = V((r() - 0.5) * 2.4, 0, (r() - 0.5) * 2.4), U = V(0, 2.6 + r(), 0), k = 0.8 + r() * 0.4; b.quad(o.clone().sub(X), o.clone().add(X), o.clone().add(X).add(U), o.clone().sub(X).add(U), UV.reed, V(0, 1, 0), (v) => { const h = k * (0.35 + 0.25 * Math.max(0, v.y)); return [h, h, h * 0.8]; }); }
  else if (kind === 'palm') {
    const T = V(1.6, 9, 0.5); b.trunk([V(0, -1, 0), V(0.25, 3, 0.1), V(0.8, 6, 0.25), T], 0.42, 0.24, [0.55, 0.45, 0.34], seg); const NF = far ? 8 : 13;
    for (let i = 0; i < NF; i++) {
      const a = (i / NF) * 6.283 + r() * 0.4, D = V(Math.cos(a), 0, Math.sin(a)), S = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(far ? 1.5 : 1.15), up = 0.35 + r() * 0.75; let p = T.clone(), an = up; const N = 4, L = 1.35 + r() * 0.3, [u0, v0, u1, v1] = UV.palm;
      for (let k = 0; k < N; k++) { const q = p.clone().add(D.clone().multiplyScalar(Math.cos(an) * L)).add(V(0, Math.sin(an) * L, 0)); const h = 0.62 + 0.12 * k; b.quad(p.clone().sub(S), p.clone().add(S), q.clone().add(S), q.clone().sub(S), [u0, v1 - ((k + 1) / N) * (v1 - v0), u1, v1 - (k / N) * (v1 - v0)], V(D.x * 0.4, 0.9, D.z * 0.4), [h, h, h * 0.85]); p = q; an -= 0.52; }
    }
  } else if (kind === 'dead') {
    b.trunk([V(0, -1, 0), V(0.3, 2.5, 0), V(0, 5.5, 0.4), V(0.5, 8, 0.2)], 0.42, 0.06, bark, 5);
    for (let i = 0; i < 6; i++) { const y = 2.6 + i * 0.8, a = r() * 6.28, l = 2.6 - i * 0.28; b.trunk([V(0.1, y, 0.1), V(Math.cos(a) * l * 0.6, y + l * 0.35, Math.sin(a) * l * 0.6), V(Math.cos(a) * l, y + l * 0.95, Math.sin(a) * l)], 0.14, 0.03, bark, 4); }
  } else { // jehličnany
    const snow = kind === 'snowpine', HH = 13; b.trunk([V(0, -1, 0), V(0, HH * 0.8, 0)], 0.38, 0.08, bark, seg);
    const LV = far ? 5 : 8;
    for (let l = 0; l < LV; l++) {
      const t = l / LV, y = 1.5 + t * (HH - 2.2), R = 3.5 * (1 - t) + 0.55, k = far ? 4 : 6 - (l >> 2), o = r() * 6;
      for (let i = 0; i < k; i++) {
        const a = o + (i / k) * 6.283, D = V(Math.cos(a), 0, Math.sin(a)), S = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R * (far ? 0.95 : 0.62)), p = V(0, y + 0.7, 0), q = D.clone().multiplyScalar(R).add(V(0, y - R * 0.36, 0));
        const col = (v) => { const e = Math.hypot(v.x, v.z) / R, h = 0.38 + 0.5 * e, w = snow ? 0.55 * e + 0.35 * t : 0; return [h + w, h + w * 1.08, h * 0.9 + w * 1.2]; };
        b.quad(p.clone().sub(S), p.clone().add(S), q.clone().add(S), q.clone().sub(S), UV.pine, V(D.x * 0.75, 0.66, D.z * 0.75), col);
      }
    }
    b.quad(V(-0.7, HH - 2, 0), V(0.7, HH - 2, 0), V(0.7, HH + 0.6, 0), V(-0.7, HH + 0.6, 0), UV.pine, V(0, 1, 0), [0.8, 0.85, 0.85]);
    b.quad(V(0, HH - 2, -0.7), V(0, HH - 2, 0.7), V(0, HH + 0.6, 0.7), V(0, HH + 0.6, -0.7), UV.pine, V(0, 1, 0), [0.8, 0.85, 0.85]);
  }
  return (cache[key] = b.geo());
}

/** Zdeformuje geometrii šumem podél normál. */
export function displace(g, amp, f, seed = 0) {
  const p = g.attributes.position, n = g.attributes.normal, v = V(), q = V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.fromBufferAttribute(n, i); const k = (n2(v.x * f + seed, v.y * f + v.z * f * 0.7) + 0.5 * n2(v.z * f * 2 + seed, v.y * f * 1.3 - v.x * f)) * amp; p.setXYZ(i, v.x + q.x * k, v.y + q.y * k * 0.5, v.z + q.z * k); }
  g.computeVertexNormals(); return g;
}
let rg; export function rockGeometry() {
  if (rg) return rg; // ikosaedr se sdílenými vrcholy
  const s = new THREE.SphereGeometry(1, 10, 8); displace(s, 0.42, 1.3, 3); return (rg = s);
}
