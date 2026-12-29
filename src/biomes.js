import * as THREE from 'three';
import { ss, lerp } from './noise.js';

export const STAGE = 5200;          // délka jedné etapy v metrech
export const RADAR = 62;            // nad touto výškou tě vidí radar

const C = (h) => new THREE.Color(h);
const V = (elev, az) => {           // výška slunce nad obzorem a odchylka od směru letu (stupně)
  const e = (elev * Math.PI) / 180, a = (az * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

const BASE = [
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

// Tři další druhy terénu, světlo si berou z nejbližší příbuzné krajiny
BASE.push(
  { ...BASE[1], ground: C('#c99a58'), top: C('#dcb676'), rock: C('#b98a55'), par: [0, 0.2, 0, 0.5] },   // 5 duny
  { ...BASE[0], ground: C('#4f8a2e'), top: C('#7fa23c'), rock: C('#7a6648'), par: [0, 0.2, 0, 1] },     // 6 terasy
  { ...BASE[3], ground: C('#a9c6d6'), top: C('#c4dae4'), rock: C('#5f9fc0'), par: [1, 0.55, 0, 0.6] },  // 7 ledovec
);

/* Dvacet úrovní od moře k prameni. k = druh terénu, bend/wide = zákruty a šířka řeky, amp = výška krajiny,
   bag = z čeho se skládá provoz na řece, leaf = přebarvení rostlin, flora = rostliny z jiného terénu. */
const L = (k, name, note, bag, o = {}) => ({ ...BASE[k], k, name, note, bag: bag.split(' '), bend: 1, wide: 1, amp: 1, lava: k === 4 ? 1 : 0, storm: 0, tr: 0, flora: k, leaf: null, ...o });
const DAY = { sunCol: C('#fff0d2'), sunI: 5.4, zen: C('#2470c4'), hor: C('#b4dcee'), fog: C('#b4cbd2'), fogSun: C('#ffeccb'), cloudLit: C('#ffffff'), cloudDark: C('#93a8bd'), star: 0, aurora: 0, disc: 1, exp: 0.92 };
const NIGHT = { sunCol: C('#a9c8ff'), sunI: 2.5, zen: C('#060e2c'), hor: C('#1f4668'), fog: C('#1c3a54'), fogSun: C('#6f9ccc'), cloudLit: C('#6f8fc0'), cloudDark: C('#121d3a'), star: 1, aurora: 0, disc: 2.6, env: 1.25, exp: 1.35 };
const DUSK = { sunCol: C('#ff8f66'), sunI: 4.2, zen: C('#2a2a74'), hor: C('#f08a8c'), fog: C('#8f6488'), fogSun: C('#ff9a78'), cloudLit: C('#ffab98'), cloudDark: C('#54457c'), star: 0.45, aurora: 0, disc: 1.5, exp: 1.02 };

export const BIOMES = [
  L(0, 'Delta za úsvitu', 'Nauč se pít z řeky', 'boats boats helis barge mines bridge', { bend: 0.75, wide: 1.12 }),
  L(6, 'Rýžové terasy', 'Klidná voda, první minová pole', 'boats helis mines barge bridge boats', { ...DAY, sun: V(38, 40), fogD: 0.0009, fogK: 0.012, cloud: 0.42, deep: C('#125048'), shallow: C('#6fae84'), sat: 1.12, tr: 2, bend: 0.85, wide: 1.05 }),
  L(1, 'Rudý kaňon', 'Oblouky dávají bonus za průlet', 'arch boats helis barge arch mines boats', { wide: 1.05 }),
  L(5, 'Zlaté duny', 'Pozor na protiletadlové věže na břehu', 'boats sam helis barge boats bridge sam', { sun: V(24, -30), sunCol: C('#ffdca0'), hor: C('#f0d6a8'), fog: C('#d6b98e'), fogSun: C('#ffe0a6'), fogD: 0.001, cloud: 0.2, deep: C('#0d5560'), shallow: C('#63b7a4'), tr: 3, wide: 1.2, bend: 0.8 }),
  L(2, 'Mlžné věže', 'Kličkuj mezi skalami', 'rocks helis barge rocks boats arch mines'),
  L(0, 'Noční mokřady', 'Přilétají první stíhačky', 'jets boats helis mines barge boats', { ...NIGHT, sun: V(26, -22), ground: C('#3c5a34'), top: C('#5a6a3c'), fog: C('#1e4048'), hor: C('#2b5a62'), fogK: 0.018, cloud: 0.34, ptype: 2, music: 3, tr: 2, deep: C('#05262c'), shallow: C('#2f7a68'), bend: 1.15 }),
  L(6, 'Podzimní vrchy', 'Čluny s nádržemi jsou tu častější', 'barge boats helis arch barge jets mines', { sun: V(17, -24), sunCol: C('#ffcf90'), sunI: 5.2, zen: C('#3f7fbe'), hor: C('#f2cfa0'), fog: C('#c4a88c'), fogSun: C('#ffd59a'), ground: C('#8a6a26'), top: C('#a8562a'), cloud: 0.46, leaf: { broad: ['#d0661c', '#e0a428'], bush: ['#b8401e', '#d08a2c'], reed: ['#c8a04a', '#d8b868'], palm: ['#c0642a', '#d49a34'] }, flora: 'forest', tr: -2, sat: 1.12 }),
  L(1, 'Bouřkový kaňon', 'Úzká řeka a blesky nad hlavou', 'boats arch jets mines helis sam barge', { sun: V(40, 30), sunCol: C('#b8c8d8'), sunI: 2.6, zen: C('#28323f'), hor: C('#6f7f8c'), fog: C('#5e6b76'), fogSun: C('#8fa0ac'), fogD: 0.0014, fogK: 0.012, cloud: 0.86, cloudLit: C('#8a97a6'), cloudDark: C('#262d3a'), disc: 0.2, storm: 1, deep: C('#122c34'), shallow: C('#4a7068'), exp: 1.15, sat: 0.94, tr: -3, wide: 0.9, bend: 1.15 }),
  L(3, 'Fjord polární záře', 'Pozor na kry těsně nad hladinou', 'bergs boats jets bergs barge arch helis'),
  L(7, 'Ledová brána', 'Mezi ledovými útesy je málo místa', 'bergs helis arch barge jets bergs boats', { ...DAY, sun: V(22, -34), zen: C('#1d68c0'), hor: C('#c4e4f4'), fog: C('#b0cfe0'), fogSun: C('#fff0dc'), fogD: 0.0009, cloud: 0.3, deep: C('#0a4a66'), shallow: C('#62bccc'), exp: 0.8, env: 0.8, ptype: 3, tr: 4, wide: 0.92 }),
  L(5, 'Vyprahlá savana', 'Dlouhé rovinky, hodně lodí', 'boats boats helis sam jets barge mines', { sun: V(13, 26), sunCol: C('#ffb060'), sunI: 5.4, zen: C('#4a78a8'), hor: C('#f8b870'), fog: C('#cf9a68'), fogSun: C('#ffbe70'), fogD: 0.0013, ground: C('#a08038'), top: C('#b89a4c'), rock: C('#9a6a44'), amp: 0.55, wide: 1.25, bend: 0.7, flora: 'savanna', leaf: { broad: ['#7a8a34', '#a89a40'], reed: ['#c8a850', '#dcc070'], bush: ['#94883c', '#b8a04c'] }, music: 0, tr: 5 }),
  L(2, 'Smaragdové věže', 'Skály, miny a málo času', 'rocks mines rocks helis sam barge jets', { ...DAY, sun: V(30, 18), hor: C('#a8e4d8'), fog: C('#94c4b8'), fogSun: C('#f4ffd8'), fogD: 0.0016, fogK: 0.02, ground: C('#2c6a30'), top: C('#5a8f38'), rock: C('#70786c'), cloud: 0.5, deep: C('#06504e'), shallow: C('#4ec0a0'), ptype: 0, tr: 5, bend: 1.15 }),
  L(5, 'Duny za soumraku', 'Letky vrtulníků v protisvětle', 'helis helis sam barge jets boats helis', { ...DUSK, sun: V(5, -10), ground: C('#a8704e'), top: C('#c08860'), zen: C('#26307c'), hor: C('#d8889c'), fog: C('#7a6a98'), fogSun: C('#ffae88'), sunCol: C('#ffa880'), fogD: 0.0012, cloud: 0.4, deep: C('#1c2850'), shallow: C('#8a6a90'), ptype: 1, music: 2, tr: -3, amp: 1.35 }),
  L(1, 'Bílé útesy', 'Průlet pod mosty zvedá proud', 'bridge arch jets mines bridge helis barge', { ...DAY, sun: V(44, 46), ground: C('#8f9a5c'), top: C('#b4b07c'), rock: C('#fbf4e4'), par: [0, 0.2, 0, 0.6], hor: C('#bfe4ee'), fogD: 0.0007, cloud: 0.44, deep: C('#06607a'), shallow: C('#6fd0c4'), exp: 0.82, ptype: 0, tr: 5, bend: 1.2 }),
  L(6, 'Zimní terasy', 'Námraza, kry a stíhačky', 'jets bergs helis mines boats barge sam', { sun: V(9, 20), sunCol: C('#ffbfa0'), sunI: 4.4, zen: C('#4a78b8'), hor: C('#ffc8c0'), fog: C('#b8a8bc'), fogSun: C('#ffcbb4'), fogD: 0.0014, fogK: 0.014, ground: C('#7a8478'), top: C('#98a098'), rock: C('#6a6460'), par: [0.9, 0.2, 0, 1], flora: 3, cloud: 0.55, cloudLit: C('#ffe0d8'), cloudDark: C('#8a88ac'), deep: C('#123c50'), shallow: C('#5a98a0'), exp: 0.86, env: 0.85, ptype: 3, music: 3, tr: 3 }),
  L(3, 'Půlnoční slunce', 'Fjord, kde slunce nezapadá', 'bergs jets sam helis bergs barge arch mines', { ...DUSK, sun: V(4, 14), sunI: 4.8, sunCol: C('#ffa060'), zen: C('#3560a0'), hor: C('#ffb470'), fog: C('#a88890'), fogSun: C('#ffb06a'), star: 0, fogD: 0.0009, cloud: 0.44, deep: C('#0a2c48'), shallow: C('#5a90a0'), ptype: 3, exp: 0.9, tr: -4, bend: 1.2 }),
  L(2, 'Popelové věže', 'Vzduch je plný žhavého popela', 'rocks jets rocks sam mines helis barge', { sun: V(16, -18), sunCol: C('#ff9a6a'), sunI: 3.2, zen: C('#3a3438'), hor: C('#a07060'), fog: C('#6e5a58'), fogSun: C('#e08a60'), fogD: 0.0022, fogK: 0.016, ground: C('#4a4442'), top: C('#5e5650'), rock: C('#544e4c'), flora: 4, cloud: 0.74, cloudLit: C('#c09a88'), cloudDark: C('#3a3238'), deep: C('#1c2426'), shallow: C('#5a5a50'), exp: 1.12, sat: 0.96, ptype: 4, music: 4, tr: 2, wide: 0.95, bend: 1.2 }),
  L(7, 'Modrý ledovec', 'Noc, záře a ledové hradby', 'bergs jets helis arch sam bergs barge', { ...NIGHT, sun: V(24, 28), aurora: 1.2, zen: C('#0a0a30'), hor: C('#2c4a80'), fog: C('#263e66'), fogD: 0.0009, cloud: 0.22, rock: C('#4a90c8'), deep: C('#04203a'), shallow: C('#2f80a8'), tr: -2, wide: 0.9, bend: 1.2 }),
  L(1, 'Obsidiánová soutěska', 'Nejužší místo celé řeky', 'arch jets mines helis arch sam barge boats', { ...NIGHT, sun: V(20, 22), sunCol: C('#ffc0a0'), sunI: 3.6, zen: C('#1c1838'), hor: C('#7a4048'), fog: C('#4c3444'), fogSun: C('#d8785a'), cloudLit: C('#8a4a40'), cloudDark: C('#1a1420'), fogD: 0.0011, ground: C('#3a3338'), top: C('#4a4042'), rock: C('#4a4656'), par: [0, 0.5, 0.75, 0.4], flora: 4, lava: 0.7, cloud: 0.4, deep: C('#14141c'), shallow: C('#4a3436'), ptype: 4, music: 4, tr: -2, wide: 0.86, bend: 1.25 }),
  L(4, 'Pramen v ohni', 'Poslední přehrada chrání pramen', 'jets helis rocks sam barge arch jets mines boats', { bend: 1.1 }),
];
export const N = BIOMES.length;
export const biomeIndex = (s) => ((s % N) + N) % N;

export const levelAt = (d) => BIOMES[biomeIndex(Math.max(0, Math.floor(d / STAGE)))];
/** Obtížnost 0 až 1 podle pořadí úrovně. */
export const hard = (s) => Math.min(1, s / (N - 1));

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

const NUM = ['fogD', 'fogK', 'cloud', 'star', 'aurora', 'disc', 'env', 'exp', 'sat', 'sunI', 'lava', 'storm'];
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
