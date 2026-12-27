import * as THREE from 'three';
import { ss, lerp } from './noise.js';

export const STAGE = 5200;          // délka jedné etapy v metrech
export const RADAR = 62;            // nad touto výškou tě vidí radar

const C = (h) => new THREE.Color(h);
const V = (elev, az) => {           // výška slunce nad obzorem a odchylka od směru letu (stupně)
  const e = (elev * Math.PI) / 180, a = (az * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

export const BIOMES = [
  {
    name: 'Delta za úsvitu', note: 'Nauč se pít z řeky',
    ground: C('#5d7a2c'), top: C('#8d8a45'), rock: C('#8a7257'), par: [0, 0.15, 0, 1],
    sun: V(8, 17), sunCol: C('#ffb273'), sunI: 5.2, zen: C('#2f6fae'), hor: C('#ffc08a'), fog: C('#d9a58c'), fogSun: C('#ffc27d'),
    fogD: 0.00125, fogK: 0.012, cloud: 0.52, cloudLit: C('#ffd9b8'), cloudDark: C('#8a83a6'), star: 0, aurora: 0, disc: 1,
    deep: C('#0d3a40'), shallow: C('#4f8a72'), env: 0.95, exp: 0.95, tint: C('#fff4ea'), sat: 1.1, ptype: 0, music: 0,
  },
  {
    name: 'Rudý kaňon', note: 'Oblouky dávají bonus za průlet',
    ground: C('#a5754f'), top: C('#c29a6a'), rock: C('#a8694a'), par: [0, 1, 0, 0.6],
    sun: V(34, -52), sunCol: C('#ffe2b8'), sunI: 5.6, zen: C('#1d63b8'), hor: C('#a9d0e6'), fog: C('#b9b1ad'), fogSun: C('#ffdcae'),
    fogD: 0.00075, fogK: 0.006, cloud: 0.36, cloudLit: C('#ffffff'), cloudDark: C('#93a5bd'), star: 0, aurora: 0, disc: 1,
    deep: C('#0c4a4c'), shallow: C('#5aa38a'), env: 0.85, exp: 0.92, tint: C('#fff6ec'), sat: 1.02, ptype: 1, music: 1,
  },
  {
    name: 'Mlžné věže', note: 'Kličkuj mezi skalami',
    ground: C('#2f5a26'), top: C('#4c7a33'), rock: C('#6d6a66'), par: [0, 0.25, 0, 1],
    sun: V(7, -13), sunCol: C('#ff8a5c'), sunI: 4.6, zen: C('#3a3f8f'), hor: C('#ff9a86'), fog: C('#a9749a'), fogSun: C('#ff9f72'),
    fogD: 0.0024, fogK: 0.021, cloud: 0.6, cloudLit: C('#ffb59a'), cloudDark: C('#5d4a80'), star: 0.12, aurora: 0, disc: 1.5,
    deep: C('#0f3540'), shallow: C('#3f7f70'), env: 0.95, exp: 1.0, tint: C('#fff0f4'), sat: 1.14, ptype: 2, music: 2,
  },
  {
    name: 'Fjord polární záře', note: 'Pozor na kry těsně nad hladinou',
    ground: C('#4c5a5e'), top: C('#76858c'), rock: C('#4a5260'), par: [1, 0.2, 0, 1],
    sun: V(21, 24), sunCol: C('#a9c8ff'), sunI: 2.5, zen: C('#050d2a'), hor: C('#1f4a6e'), fog: C('#1c3c5c'), fogSun: C('#6f9ccc'),
    fogD: 0.0007, fogK: 0.007, cloud: 0.3, cloudLit: C('#6f8fc0'), cloudDark: C('#121d3a'), star: 1, aurora: 1, disc: 2.6,
    deep: C('#04202f'), shallow: C('#2b7f8c'), env: 1.25, exp: 1.3, tint: C('#eef6ff'), sat: 1.1, ptype: 3, music: 3,
  },
  {
    name: 'Pramen v ohni', note: 'Poslední přehrada chrání pramen',
    ground: C('#2a2322'), top: C('#3b302c'), rock: C('#332b2b'), par: [0, 0.3, 1, 0.4],
    sun: V(11, 33), sunCol: C('#ff7a45'), sunI: 3.6, zen: C('#2a1a38'), hor: C('#d8562e'), fog: C('#5b3038'), fogSun: C('#ff7a38'),
    fogD: 0.00105, fogK: 0.009, cloud: 0.68, cloudLit: C('#ff8a55'), cloudDark: C('#2b2036'), star: 0, aurora: 0, disc: 1.3,
    deep: C('#1c1a22'), shallow: C('#5a3a34'), env: 1.0, exp: 1.12, tint: C('#fff0e6'), sat: 1.1, ptype: 4, music: 4,
  },
];
const N = BIOMES.length;
export const biomeIndex = (s) => ((s % N) + N) % N;

/** Prolnutí krajiny ve vzdálenosti d: indexy dvou krajin a váha té druhé. */
export function blendAt(d, a = -250, b = 650) {
  const k = Math.round(d / STAGE);
  if (k > 0) {
    const t = ss(a, b, d - k * STAGE);
    if (d - k * STAGE < b) return { i: biomeIndex(k - 1), j: biomeIndex(k), t };
  }
  const i = biomeIndex(Math.max(0, Math.floor(d / STAGE)));
  return { i, j: i, t: 0 };
}

const NUM = ['fogD', 'fogK', 'cloud', 'star', 'aurora', 'disc', 'env', 'exp', 'sat', 'sunI'];
const COL = ['sunCol', 'zen', 'hor', 'fog', 'fogSun', 'cloudLit', 'cloudDark', 'deep', 'shallow', 'tint'];
export const look = { sun: new THREE.Vector3(), i: 0, j: 0, t: 0 };
NUM.forEach((k) => (look[k] = 0)); COL.forEach((k) => (look[k] = new THREE.Color()));
/** Aktuální osvětlení a atmosféra. */
export function updateLook(d) {
  const { i, j, t } = blendAt(d + 150, -200, 750), A = BIOMES[i], B = BIOMES[j];
  look.i = i; look.j = j; look.t = t;
  for (const k of NUM) look[k] = lerp(A[k], B[k], t);
  for (const k of COL) look[k].copy(A[k]).lerp(B[k], t);
  look.sun.copy(A.sun).lerp(B.sun, t).normalize();
  if (i !== j) { const dip = 1 - 0.75 * Math.sin(Math.PI * t); look.sunI *= dip; look.disc *= dip; }
  return look;
}
