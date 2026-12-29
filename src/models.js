import * as THREE from 'three';
import { patch, U, FOG_GLSL } from './shared.js';
import { displace } from './nature.js';
import { rng } from './noise.js';

/* Jeden materiál pro všechny stroje: barva, svit, kov a drsnost jsou uložené ve vrcholech. */
const machine = (key, lag) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
  key, lag, vPars: 'attribute vec3 aM; varying vec3 vM; varying vec3 vLP;', vMain: 'vM=aM; vLP=position;', fPars: 'varying vec3 vM; varying vec3 vLP;',
  fColor: `vec2 pl=abs(fract(vLP.xz*vec2(.55,.42)+.5)-.5); float ln=smoothstep(.012,.03,min(pl.x,pl.y)); float pn=texture2D(uNoise,vLP.xz*.09+vLP.y*.05).a;
    float hard=step(.05,vM.y)*(1.-step(.001,vM.x)); diffuseColor.rgb*=mix(1.,(.62+.38*ln)*(.80+.36*pn),hard);`,
  fRough: 'metalnessFactor=vM.y; roughnessFactor=clamp(vM.z+(pn-.5)*.25*hard,.04,1.);', fEmis: 'totalEmissiveRadiance+=vColor.rgb*vM.x;',
});
export const modelMat = machine('model', false); const jetMat = machine('jet', true);
export const glassMat = patch(new THREE.MeshStandardMaterial({ color: '#0a1420', roughness: 0.04, metalness: 0.9, envMapIntensity: 2 }), { key: 'glass', lag: true });

const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), CC = new THREE.Color();
/** Sloučí díly do jedné geometrie. Díl: [geometrie, {c,g,m,r,p,ro,s}] */
export function assemble(parts) {
  const P = [], N = [], C = [], M = [];
  for (let [g, o = {}] of parts) {
    g = g.index ? g.toNonIndexed() : g.clone();
    const s = o.s === undefined ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
    g.applyMatrix4(M4.compose(new THREE.Vector3(...(o.p || [0, 0, 0])), QQ.setFromEuler(EE.set(...(o.ro || [0, 0, 0]))), new THREE.Vector3(...s)));
    if (o.mx) g.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
    const p = g.attributes.position, n = g.attributes.normal; CC.set(o.c || '#888');
    const flip = !!o.mx;
    for (let i = 0; i < p.count; i += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { P.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); N.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k)); C.push(CC.r, CC.g, CC.b); M.push(o.g || 0, o.m ?? 0.35, o.r ?? 0.5); }
  }
  const G = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
  G.setAttribute('position', new F(P, 3)); G.setAttribute('normal', new F(N, 3)); G.setAttribute('color', new F(C, 3)); G.setAttribute('aM', new F(M, 3)); G.computeBoundingSphere(); return G;
}
/** Potáhne řadu stejně dlouhých prstenců bodů povrchem. */
function loft(rings, flat = false) {
  const n = rings[0].length, p = [], ix = [];
  rings.forEach((r) => r.forEach((v) => p.push(...v)));
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n), c = a + n, d = b + n; ix.push(a, b, d, a, d, c); }
  for (const [i, f] of [[0, 1], [rings.length - 1, 0]]) { const s = p.length / 3; rings[i].forEach((v) => p.push(...v)); const m = rings[i].reduce((q, v) => [q[0] + v[0] / n, q[1] + v[1] / n, q[2] + v[2] / n], [0, 0, 0]); p.push(...m); for (let k = 0; k < n; k++) f ? ix.push(s + n, s + ((k + 1) % n), s + k) : ix.push(s + n, s + k, s + ((k + 1) % n)); }
  let vol = 0; const g3 = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [g3(ix[i]), g3(ix[i + 1]), g3(ix[i + 2])]; vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  if (vol < 0) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); if (flat) g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}
/** Trup z příčných řezů [z, šířka, výška, y, exponent, x] */
const body = (secs, n = 22) => loft(secs.map(([z, w, h, y = 0, e = 2, x = 0]) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [x + Math.sign(c) * Math.abs(c) ** (2 / e) * w, y + Math.sign(s) * Math.abs(s) ** (2 / e) * h, z]; })));
/** Křídlo: řezy [[x,y,z náběžné hrany], hloubka, tloušťka]; osa rozpětí libovolná, `up` = směr tloušťky */
const PROF = [[0, 0], [0.04, 0.5], [0.18, 0.95], [0.4, 1], [0.7, 0.6], [1, 0.04], [1, -0.04], [0.7, -0.5], [0.4, -0.8], [0.18, -0.7], [0.04, -0.4]];
const wing = (secs, up = [0, 1, 0]) => loft(secs.map(([[x, y, z], ch, th]) => PROF.map(([u, v]) => [x + up[0] * v * th, y + up[1] * v * th, z + u * ch])), true);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
const mir = (g, o) => [[g, o], [g, { ...o, mx: 1 }]];

const W = '#e9e6dc', TEAL = '#0f5a66', OR = '#ff6a1f', DK = '#23282d', RD = '#7d1f1c', OL = '#3d443b', ST = '#6d757a';
export const GEO = {};
let blur, disc;
export function initModels() {
  GEO.jet = assemble([
    [body([[-9.2, 0.03, 0.03, -0.15], [-8.2, 0.26, 0.2, -0.12], [-6.6, 0.56, 0.46, 0, 2.2], [-4.6, 0.82, 0.78, 0.12, 2.3], [-2.4, 1.02, 0.98, 0.16, 2.6], [0.5, 1.35, 0.85, 0.06, 3], [3.6, 1.45, 0.72, 0.02, 3.2], [6, 1.2, 0.56, 0.02, 3], [7, 0.8, 0.35, 0.02, 2.6]], 28), { c: W, m: 0.35, r: 0.36 }],
    [body([[-9.7, 0.02, 0.02, -0.15], [-9.1, 0.045, 0.045, -0.15]], 8), { c: DK }],
    ...mir(body([[-3.2, 0.5, 0.62, -0.22, 5, 1.5], [-1.6, 0.6, 0.72, -0.2, 4, 1.52], [2, 0.66, 0.68, -0.08, 3, 1.4], [6, 0.62, 0.62, 0, 2.2, 1.05]], 18), { c: W, m: 0.35, r: 0.38 }),
    ...mir(box(0.86, 1.1, 0.1), { c: '#050607', m: 0, r: 1, p: [1.5, -0.22, -3.22] }),
    ...mir(wing([[[1.2, 0, -2.6], 8.6, 0.3], [[2.6, 0, -0.4], 6.6, 0.22], [[6.6, 0.12, 3.1], 2.6, 0.12], [[7.4, 0.2, 4.6], 0.9, 0.06]]), { c: W, m: 0.35, r: 0.36 }),
    ...mir(wing([[[5.2, 0.15, 1.92], 0.5, 0.17], [[6.62, 0.19, 3.12], 0.5, 0.13]]), { c: OR, m: 0.2, r: 0.4 }),
    ...mir(wing([[[2.4, 0.02, 4.9], 1.35, 0.13], [[6.4, 0.13, 5], 0.9, 0.09]]), { c: TEAL, m: 0.35, r: 0.4 }),
    ...mir(wing([[[0.85, 0.35, -5.2], 1.7, 0.12], [[2.9, 0.62, -3.9], 0.7, 0.05]]), { c: TEAL, m: 0.35, r: 0.4 }),
    ...mir(wing([[[1.55, 0.35, 2.6], 3.6, 0.13], [[2.55, 2.9, 5], 1.5, 0.06]], [1, -0.35, 0]), { c: TEAL, m: 0.35, r: 0.38 }),
    ...mir(wing([[[2.36, 2.42, 4.55], 1.9, 0.09], [[2.56, 2.94, 5.03], 1.52, 0.07]], [1, -0.35, 0]), { c: OR, m: 0.2, r: 0.4 }),
    ...mir(cyl(0.6, 0.5, 1.3, 20), { c: '#4a4038', m: 0.95, r: 0.32, p: [1.02, 0, 6.5], ro: [-Math.PI / 2, 0, 0] }),
    ...mir(new THREE.CircleGeometry(0.46, 20), { c: '#8fd8ff', g: 6, m: 0, p: [1.02, 0, 7.16] }),
    [body([[-3.2, 0.1, 0.05, 0.98], [-1.5, 0.42, 0.34, 0.92, 2.4], [2.6, 0.3, 0.18, 0.8, 2.4], [5, 0.06, 0.05, 0.62]], 14), { c: TEAL, m: 0.35, r: 0.4 }],
    ...mir(new THREE.SphereGeometry(0.1, 8, 6), { c: '#ff2418', g: 9, p: [7.42, 0.2, 4.9] }),
  ]);
  GEO.canopy = body([[-5.9, 0.08, 0.05, 0.5], [-5, 0.42, 0.42, 0.68], [-3.9, 0.56, 0.62, 0.82], [-2.7, 0.5, 0.5, 0.9], [-1.7, 0.2, 0.15, 0.95]], 20);
  // chladicí plováky/lžíce, kterými letoun pije
  GEO.scoop = assemble([...mir(wing([[[1.1, -0.5, -0.2], 1.2, 0.09], [[1.35, -2.1, 0.8], 0.7, 0.06]], [1, 0.2, 0]), { c: OR, m: 0.4, r: 0.35 }), ...mir(body([[0.4, 0.05, 0.05, -2.1, 2, 1.35], [0.9, 0.15, 0.13, -2.12, 3, 1.36], [1.9, 0.1, 0.1, -2.1, 2, 1.36]], 10), { c: DK })]);

  GEO.boat = assemble([
    [loft([[0, 0.9, 9.6], [1.6, 1.1, 6.6], [2.5, 1.2, 2], [2.6, 1.2, -7]].map(([w, , z]) => [[-w, 2 + z * 0.06, z], [-w * 0.75, -0.6, z * 0.94], [w * 0.75, -0.6, z * 0.94], [w, 2 + z * 0.06, z]]), true), { c: OL, m: 0.4, r: 0.55 }],
    [box(3.6, 1.6, 5), { c: '#59625a', p: [0, 2.6, -1.8] }], [box(2.8, 1.3, 2.6), { c: '#6b746b', p: [0, 4, -1.2] }], [box(2.85, 0.45, 2.65), { c: '#0b1116', m: 0.8, r: 0.1, p: [0, 4.15, -1.15] }],
    [cyl(0.08, 0.12, 3.6, 6), { c: DK, p: [0, 6.2, -2] }], [box(2.2, 0.35, 0.2), { c: DK, p: [0, 6.6, -2] }], [new THREE.SphereGeometry(0.22, 8, 6), { c: '#ff3a20', g: 10, p: [0, 8.1, -2] }],
    [cyl(0.9, 1.1, 0.9, 12), { c: OL, p: [0, 2.9, 3.8] }], ...mir(cyl(0.13, 0.13, 3.2, 8), { c: DK, p: [0.35, 3.3, 5.4], ro: [Math.PI / 2 - 0.2, 0, 0] }),
    [box(5.1, 0.12, 0.3), { c: RD, p: [0, 1.95, 5] }], [cyl(0.5, 0.6, 1.4, 10), { c: DK, p: [0, 3.6, -5] }],
  ]);
  GEO.barge = assemble([
    [loft([[2.2, 12.5], [4, 10.5], [4, -11]].map(([w, z]) => [[-w, 1.6, z], [-w * 0.86, -0.6, z * 0.95], [w * 0.86, -0.6, z * 0.95], [w, 1.6, z]]), true), { c: '#4b2f26', m: 0.3, r: 0.7 }],
    ...[-1.9, 1.9].flatMap((x) => [6, 1, -4].map((z) => [cyl(1.6, 1.6, 4.4, 16), { c: z === 1 ? '#c9882a' : '#a33422', m: 0.4, r: 0.45, p: [x, 2.7, z], ro: [Math.PI / 2, 0, 0] }])),
    [box(4.5, 3.4, 2.6), { c: '#b9b4a4', p: [0, 3.2, -8.8] }], [box(4.6, 0.8, 2.7), { c: '#0b1116', m: 0.8, r: 0.1, p: [0, 4, -8.8] }], [new THREE.SphereGeometry(0.25, 8, 6), { c: '#ffb020', g: 10, p: [0, 5.3, -8.8] }],
  ]);
  GEO.heli = assemble([
    [body([[4.6, 0.1, 0.1, -0.3], [3.9, 0.7, 0.7, -0.25], [2.2, 1.15, 1.2, 0, 2.6], [-0.6, 1.2, 1.3, 0.1, 2.8], [-2.6, 0.6, 0.7, 0.45, 2.4], [-7.6, 0.18, 0.24, 0.9]], 18), { c: '#3a3f36', m: 0.4, r: 0.5 }],
    [body([[4.1, 0.2, 0.15, 0.1], [3.2, 0.72, 0.6, 0.35], [1.8, 0.85, 0.7, 0.6], [1.1, 0.4, 0.4, 0.8]], 14), { c: '#0a1118', m: 0.9, r: 0.06 }],
    [body([[1.4, 0.3, 0.2, 1.4], [0.4, 0.7, 0.5, 1.5, 3], [-1.8, 0.4, 0.3, 1.3]], 12), { c: '#2c302a' }], [cyl(0.16, 0.2, 0.9, 8), { c: DK, p: [0, 2.2, 0] }],
    [wing([[[0, 0.9, -8.2], 1.1, 0.1], [[0, 2.8, -8.8], 0.7, 0.06]], [1, 0, 0]), { c: RD, r: 0.5 }], ...mir(wing([[[0.8, 0.1, -0.9], 1.4, 0.14], [[2.5, -0.1, -0.7], 1, 0.09]]), { c: '#3a3f36' }),
    ...mir(cyl(0.34, 0.34, 1.9, 12), { c: DK, p: [2.3, -0.45, -0.2], ro: [Math.PI / 2, 0, 0] }), ...mir(new THREE.CircleGeometry(0.26, 12), { c: '#ff4a20', g: 5, p: [2.3, -0.45, 0.77] }),
    [new THREE.SphereGeometry(0.14, 8, 6), { c: '#ff2a18', g: 12, p: [0, -1.3, 1] }], ...mir(cyl(0.06, 0.06, 4, 6), { c: DK, p: [1, -1.8, 0.4], ro: [Math.PI / 2, 0, 0] }),
  ]);
  GEO.rotor = assemble([[box(12.4, 0.05, 0.4), { c: '#15181a' }], [box(0.4, 0.05, 12.4), { c: '#15181a' }]]);
  GEO.foe = assemble([
    [body([[8, 0.03, 0.03], [6, 0.45, 0.4, 0, 2.2], [2.5, 0.85, 0.75, 0.05, 2.6], [-3, 1.1, 0.6, 0, 3.4], [-6, 0.8, 0.45, 0, 3]], 18), { c: '#34383f', m: 0.55, r: 0.35 }],
    ...mir(wing([[[0.7, 0, -4.8], 6.2, 0.22], [[5.8, -0.35, -7], 1.6, 0.06]]), { c: RD, m: 0.45, r: 0.38 }), ...mir(wing([[[0.8, 0.3, -6.6], 2.6, 0.1], [[1.7, 2.5, -7.4], 1.1, 0.05]], [1, -0.3, 0]), { c: '#34383f' }),
    [body([[4.6, 0.1, 0.05, 0.4], [3.4, 0.4, 0.4, 0.6], [1.6, 0.25, 0.2, 0.75]], 12), { c: '#ff8a1e', g: 0.25, m: 0.9, r: 0.08 }], [new THREE.CircleGeometry(0.62, 16), { c: '#ff5a20', g: 9, p: [0, 0, -6.05], ro: [0, Math.PI, 0] }],
  ]);
  const spikes = []; { const r = rng(5); for (let i = 0; i < 14; i++) { const v = new THREE.Vector3(r() - 0.5, r() * 0.8 - 0.1, r() - 0.5).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)); spikes.push([cyl(0.09, 0.15, 0.7, 6), { c: '#8d8f90', m: 0.8, p: v.multiplyScalar(1.85).toArray(), ro: [e.x, e.y, e.z] }]); } }
  GEO.mine = assemble([[new THREE.SphereGeometry(1.6, 20, 14), { c: '#1c2024', m: 0.6, r: 0.4 }], [new THREE.TorusGeometry(1.62, 0.12, 8, 28), { c: '#ff2a14', g: 5, ro: [Math.PI / 2, 0, 0] }], [new THREE.SphereGeometry(0.3, 10, 8), { c: '#ff3a1a', g: 14, p: [0, 1.8, 0] }], ...spikes]);
  GEO.sam = assemble([[cyl(5, 6.4, 3, 8), { c: '#7a7a72', m: 0.05, r: 0.9, p: [0, 0.4, 0] }], [box(3.4, 1.4, 4.6), { c: OL, p: [0, 2.6, 0] }], ...[-1.1, 0, 1.1].map((x) => [cyl(0.42, 0.42, 5, 10), { c: W, p: [x, 4.6, 0.6], ro: [0.85, 0, 0] }]), ...[-1.1, 0, 1.1].map((x) => [new THREE.ConeGeometry(0.42, 1, 10), { c: '#d6301c', p: [x, 6.57, 2.85], ro: [0.85, 0, 0] }]), [cyl(0.15, 0.2, 5, 6), { c: DK, p: [3.4, 4, -2] }], [new THREE.SphereGeometry(0.4, 10, 8), { c: '#ff2a14', g: 12, p: [3.4, 6.7, -2] }]]);
  GEO.rocket = assemble([[body([[-1.6, 0.02, 0.02], [-1, 0.2, 0.2], [1.3, 0.2, 0.2], [1.5, 0.14, 0.14]], 10), { c: W }], [box(1.1, 0.05, 0.5), { c: OR, p: [0, 0, 1.1] }], [box(0.05, 1.1, 0.5), { c: OR, p: [0, 0, 1.1] }], [new THREE.CircleGeometry(0.18, 10), { c: '#ffb060', g: 14, p: [0, 0, 1.52] }]]);
  GEO.crateR = assemble([[new THREE.TorusGeometry(3.4, 0.16, 8, 40), { c: '#ff8a2a', g: 5 }], [GEO.rocket, {}], ...[-0.9, 0.9].map((x) => [body([[-1.6, 0.05, 0.05], [-0.9, 0.36, 0.36], [1.4, 0.36, 0.36]], 10), { c: OR, g: 0.8, p: [x, 0, 0] }])]);
  GEO.crateH = assemble([[new THREE.TorusGeometry(3.4, 0.16, 8, 40), { c: '#3dffb0', g: 4 }], [box(2.6, 0.85, 0.85), { c: '#3dffb0', g: 1.6 }], [box(0.85, 2.6, 0.85), { c: '#3dffb0', g: 1.6 }]]);

  // přehrada: bok (délka 1 na osu x, natahuje se), střed, jádro
  const CO = '#9a948a', cw = { c: CO, m: 0.05, r: 0.92 };
  GEO.damSide = assemble([[box(60, 82, 13), { ...cw, p: [0, 33, 0] }], [box(60, 4, 17), { c: '#857f76', m: 0.05, r: 0.9, p: [0, 73, 0] }], ...[-24, -8, 8, 24].map((x) => [box(3.4, 80, 8), { c: '#8a847a', m: 0.05, r: 0.9, p: [x, 30, 9] }]), ...[-28, -20, -12, -4, 4, 12, 20, 28].map((x) => [box(0.5, 1.8, 0.5), { c: '#ffcf80', g: 7, p: [x, 76, 7.5] }]), [box(56, 0.7, 0.4), { c: '#ff4020', g: 3.5, p: [0, 62, 6.8] }]]);
  GEO.damMid = assemble([[box(58, 82, 11), { ...cw, c: '#8a857c', p: [0, 32, 0] }], [box(58, 5, 17), { c: '#7a756c', m: 0.05, r: 0.9, p: [0, 73, 0] }], ...[-27, -9, 9, 27].map((x) => [box(4, 84, 9), { c: '#6e6a63', m: 0.05, r: 0.9, p: [x, 31, 8] }]), ...[-18, 0, 18].map((x) => [box(13, 15, 2), { c: '#24282c', m: 0.7, r: 0.4, p: [x, 28, 6] }]), ...[-18, 0, 18].map((x) => [box(13, 9, 1.5), { c: '#24282c', m: 0.7, r: 0.4, p: [x, 7, 6] }]), ...[-20, 0, 20].map((x) => [cyl(1.8, 2.4, 9, 10), { c: '#5d5a55', p: [x, 79, 0] }])]);
  GEO.core = assemble([[new THREE.TorusGeometry(5.2, 0.9, 12, 30), { c: '#59606a', m: 0.9, r: 0.3 }], [new THREE.SphereGeometry(3.6, 24, 16), { c: '#30c8ff', g: 3.2 }], ...[0, 1, 2, 3, 4, 5].map((i) => [box(1, 3, 1.6), { c: '#59606a', m: 0.9, r: 0.3, p: [Math.cos(i * 1.047) * 5, Math.sin(i * 1.047) * 5, 0], ro: [0, 0, i * 1.047 + 1.57] }])]);
  GEO.coreDead = assemble([[new THREE.TorusGeometry(5.2, 0.9, 12, 30), { c: '#1a1a1a', m: 0.6 }], [new THREE.SphereGeometry(3.2, 12, 8), { c: '#ff5a14', g: 0.7, r: 0.9 }]]);
  GEO.turret = assemble([[cyl(1.8, 2.3, 1.6, 12), { c: '#4a5055' }], [box(2.4, 1.6, 3), { c: '#5a6167', p: [0, 1.5, 0] }], ...[-0.6, 0.6].map((x) => [cyl(0.2, 0.2, 4.4, 8), { c: DK, p: [x, 1.6, 3], ro: [Math.PI / 2, 0, 0] }]), [new THREE.SphereGeometry(0.25, 8, 6), { c: '#ff2a14', g: 12, p: [0, 2.7, 0] }]]);
  // silniční most: pilíře, mostovka, lana
  const cab = []; for (const s of [-1, 1]) for (let i = 1; i <= 7; i++) for (const q of [-1, 1]) { const x0 = s * 30, x1 = s * 30 + q * i * 4.1, y0 = 74 - i * 1.6, L = Math.hypot(x1 - x0, y0 - 37); for (const z of [-4.4, 4.4]) cab.push([box(0.16, L, 0.16), { c: '#d8d2c4', p: [(x0 + x1) / 2, (y0 + 37) / 2, z], ro: [0, 0, Math.atan2(x1 - x0, y0 - 37) * 1] }]); }
  GEO.bridge = assemble([[box(760, 2.6, 11), { c: '#a9a296', m: 0.1, r: 0.8, p: [0, 36, 0] }], [box(760, 1.1, 0.4), { c: '#c7502a', p: [0, 37.8, 5.4] }], [box(760, 1.1, 0.4), { c: '#c7502a', p: [0, 37.8, -5.4] }], ...[-30, 30].flatMap((x) => [-4.6, 4.6].map((z) => [cyl(1.1, 1.9, 86, 10), { c: '#b8b0a2', m: 0.1, r: 0.8, p: [x, 33, z] }])), ...[-30, 30].flatMap((x) => [55, 74].map((y) => [box(1.6, 2, 10), { c: '#b8b0a2', p: [x, y, 0] }])), ...[-30, 30].map((x) => [new THREE.SphereGeometry(0.6, 8, 6), { c: '#ff2a14', g: 12, p: [x, 77.5, 0] }]), ...cab]);
  GEO.rock = [1, 2, 3].map((s) => { // skalní věže
    const g = new THREE.CylinderGeometry(0.72, 1.15, 1, 26, 22, false); g.translate(0, 0.5, 0); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = (1 - 0.28 * Math.pow(y, 3)) * (1 + 0.16 * Math.sin(y * 7 + s * 2)) * (y > 0.995 && Math.hypot(p.getX(i), p.getZ(i)) < 0.05 ? 1 : 1); p.setX(i, p.getX(i) * k * 12); p.setZ(i, p.getZ(i) * k * 12); p.setY(i, (y + (y > 0.9 ? 0.09 * (1 - Math.hypot(p.getX(i), p.getZ(i)) / 9) : 0)) * 62 - 5); }
    g.computeVertexNormals(); return displace(g, 3.4, 0.09, s * 11);
  });
  GEO.arch = [1, 2].map((s) => { const g = new THREE.TorusGeometry(1, 0.21, 20, 60, Math.PI * 1.12); g.rotateZ(-Math.PI * 0.06); g.scale(66, 54, 62); return displace(g, 6.5, 0.045, s * 7); });
  GEO.berg = [1, 2, 3].map((s) => { const g = new THREE.SphereGeometry(1, 18, 12); displace(g, 0.42, 1.5, s * 5); g.scale(9, 6.5, 9); return g; });
  GEO.debris = displace(new THREE.IcosahedronGeometry(0.6, 0), 0.4, 2, 4); 

  disc = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 q; uniform vec3 uFogCol; void main(){ float r=length(q)/6.2; float a=.20*smoothstep(1.,.93,r)*(.6+.8*smoothstep(.75,.98,r)); gl_FragColor=vec4(uFogCol*.25,a); }' });
  blur = new THREE.CircleGeometry(6.4, 36).rotateX(-Math.PI / 2);
}
export const mesh = (g, m = modelMat, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
export function makeHeli() { const g = new THREE.Group(); g.add(mesh(GEO.heli)); const r = mesh(GEO.rotor); r.position.y = 2.65; g.add(r); const d = new THREE.Mesh(blur, disc); d.position.y = 2.65; g.add(d); g.userData.rotor = r; return g; }

/* Plamen trysky */
export const flameMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uK: { value: 0.5 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 q; varying vec3 vn; varying vec3 vv; uniform float uK,uTime; void main(){ q=position; vec3 p=position; float t=p.z; p.xy*=1.-t*.55+.05*sin(uTime*90.+t*20.); p.z*=(2.+uK*6.5)*(1.+.06*sin(uTime*71.)); vec4 m=modelViewMatrix*vec4(p,1.); vv=normalize(-m.xyz); vn=normalize(normalMatrix*vec3(position.xy,.0)); gl_Position=projectionMatrix*m; }',
  fragmentShader: 'varying vec3 q; varying vec3 vn; varying vec3 vv; uniform float uK,uTime; void main(){ float t=clamp(q.z,0.,1.); float f=abs(dot(normalize(vn),vv)); float a=pow(1.-t,1.6)*(.25+f*f); float dia=.65+.6*pow(max(0.,.5+.5*sin(t*34.-1.)),4.)*(1.-t); vec3 c=mix(mix(vec3(.55,.85,1.),vec3(1.),.4),mix(vec3(.12,.35,1.),vec3(1.,.42,.10),uK),smoothstep(0.,.55,t)); gl_FragColor=vec4(c*a*dia*(2.4+uK*3.),1.); }',
});
export function makeJet() {
  const g = new THREE.Group(); g.add(mesh(GEO.jet, jetMat)); g.add(mesh(GEO.canopy, glassMat));
  const sc = mesh(GEO.scoop, jetMat); g.add(sc); const fg = new THREE.CylinderGeometry(0.42, 0.42, 1, 18, 14, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  for (const x of [-1.02, 1.02]) { const f = new THREE.Mesh(fg, flameMat); f.position.set(x, 0, 7.05); f.renderOrder = 70; f.frustumCulled = false; g.add(f); }
  g.userData.scoop = sc; g.traverse((o) => o.layers.set(1)); return g; // vlastní vrstva kvůli odrazu ve vodě
}

/* Sopka na obzoru poslední etapy */
export function makeVolcano() {
  const g = new THREE.ConeGeometry(1, 1, 90, 40, true); g.translate(0, 0.5, 0); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), r = 0.11 + 0.95 * Math.pow(1 - y, 1.75) + 0.035 * Math.sin(a * 13 + y * 5) * (1 - y) + 0.02 * Math.sin(a * 29); p.setXYZ(i, Math.cos(a) * r, y - (y > 0.99 ? 0.02 * Math.sin(a * 5) : 0), Math.sin(a) * r); }
  g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uA: { value: 0 } }, transparent: true, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 q,n_,w_; void main(){ q=position; n_=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); w_=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 q,n_,w_; uniform float uTime,uA; uniform sampler2D uNoise; ${FOG_GLSL}
      void main(){ float a=atan(q.z,q.x)/6.2832; vec4 t=texture2D(uNoise,vec2(a*3.,q.y*.9)); float l=max(dot(n_,uSunDir),0.); vec3 c=vec3(.045,.03,.032)*(.5+t.b)+uSunCol*.03*l*t.b;
        float s=texture2D(uNoise,vec2(a*2.+.04*sin(q.y*20.),q.y*.22)).b; float lava=smoothstep(.74,.86,s+q.y*.13)*smoothstep(.12,.6,q.y); float fl=.6+.4*texture2D(uNoise,vec2(a*8.,q.y*2.+uTime*.05)).b;
        c+=lava*vec3(5.,.9,.10)*fl+vec3(3.,.5,.06)*smoothstep(.93,1.,q.y); vec3 f=fogColor3(normalize(w_-cameraPosition)); float h=mix(.88,.30,smoothstep(0.,.55,q.y)); gl_FragColor=vec4(mix(c,f,h),uA); }` });
  const o = new THREE.Mesh(g, m); o.renderOrder = 51; o.visible = false; o.frustumCulled = false; return o;
}
