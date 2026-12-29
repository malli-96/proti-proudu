import * as THREE from 'three';
import { rng, clamp, lerp, ss } from './noise.js';
import { BIOMES, STAGE, RADAR, N, biomeIndex, blendAt, hard } from './biomes.js';
import { riverC, riverW, riverSlope, height, shoreDist, rockMat, fallMat } from './world.js';
import { GEO, mesh, makeHeli, makeJet, makeVolcano, flameMat } from './models.js';
import { Ribbon } from './fx.js';

const R = (a = 1) => (Math.random() - 0.5) * 2 * a;
const TOP = 112, SEE = 1500, GAP = 28, MUZZLE = 620;
const DRIFT = 0.9, ICE = BIOMES.findIndex((b) => b.k === 3); // jak ochotně letoun sám sleduje zákruty; kámen pro kry
/** Obtížnost: n = počet protivníků, rate = jak často střílejí, gap = rozestupy skupin, pts = násobek skóre. */
export const DIFF = [
  { name: 'Klidná', n: 0.65, rate: 0.6, gap: 1.2, pts: 0.7, note: 'Málo protivníků, střílejí zřídka. Skóre ×0,7' },
  { name: 'Normální', n: 1, rate: 1, gap: 1, pts: 1, note: 'Vyvážený let' },
  { name: 'Těžká', n: 1.6, rate: 1.5, gap: 0.88, pts: 1.4, note: 'Víc protivníků, střílejí o polovinu častěji. Skóre ×1,4' },
  { name: 'Nelítostná', n: 2.3, rate: 2.2, gap: 0.76, pts: 2, note: 'Plná řeka protivníků a palba bez oddechu. Skóre ×2' },
];
export const stageName = (s) => `${biomeIndex(s) + 1}. ${BIOMES[biomeIndex(s)].name}`;

export class Game {
  constructor(scene, fx, birds, snd, hud) {
    Object.assign(this, { scene, fx, birds, snd, hud }); this.mode = 'menu'; this.ents = []; this.pb = []; this.eb = []; this.rk = [];
    this.jet = makeJet(); scene.add(this.jet);
    this.trL = new Ribbon(scene, 60, 0.12, '#ffffff', 0.55, { grow: 0.35 }); this.trR = new Ribbon(scene, 60, 0.12, '#ffffff', 0.55, { grow: 0.35 });
    this.wake = new Ribbon(scene, 90, 2.4, '#ffffff', 0.95, { flat: true, add: false, grow: 5.5, order: 62 });
    const inst = (g, c, n) => { const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) }), n); m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
    this.pbM = inst(new THREE.BoxGeometry(0.16, 0.16, 7), [3, 7, 9], 120); this.ebM = inst(new THREE.SphereGeometry(0.75, 10, 8), [9, 1.5, 0.45], 160);
    this.volcano = makeVolcano(); scene.add(this.volcano); this.O = new THREE.Object3D(); this.V = new THREE.Vector3();
    this.df = DIFF[1]; this.p = {}; this.best = +(localStorage.getItem('pp_best') || 0); this.maxStage = +(localStorage.getItem('pp_stage') || 0); this.cam = { x: 0, y: 12, z: 0, yaw: 0, roll: 0, shake: 0, fov: 62 };
    this.reset(0, false);
  }
  reset(stage, play) {
    for (const e of this.ents) this.kill(e); this.ents = []; this.pb.length = this.eb.length = 0; for (const r of this.rk) { this.scene.remove(r.o); r.tr.dispose(); } this.rk = [];
    const d = stage * STAGE + (stage ? 420 : 60);
    this.p = { d, x: riverC(d), y: 20, vx: 0, vy: 0, sx: 0, sp: 70, hull: 100, en: 100, rk: 6, inv: 2, flow: 0, bank: 0, pitch: 0, yaw: 0, boost: 0, cool: 0, side: 1, skim: 0, hurt: 0, dead: 0, wet: 0 };
    this.score = 0; this.kills = 0; this.radar = 0; this.stage = stage; this.gen = stage; this.queue = []; this.startStage = stage; this.t = 0; this.dam = null; this.heliT = this.foeT = 0; this.warnT = 0; this.lowT = 0; this.tgt = null; this.told = {};
    if (play) { this.generate(stage, d + 500); this.gen = stage + 1; this.hud.title(stageName(stage), BIOMES[biomeIndex(stage)].note); }
    this.trL.clear(); this.trR.clear(); this.wake.clear(); this.fx.clear(); this.cam.x = this.p.x; this.cam.y = 26; this.cam.z = -d + 20; this.jet.visible = true;
  }
  play(stage = 0, diff = 1) { this.mode = 'play'; this.df = DIFF[diff]; this.reset(stage, true); }
  get mult() { return 1 + Math.min(7, Math.floor(this.p.flow / 14)); }

  /* ---------- plán etapy ---------- */
  generate(s, from) {
    const r = rng((Math.random() * 1e9) | 0), b = biomeIndex(s), end = (s + 1) * STAGE, D = hard(s), q = this.queue, df = this.df, much = (a, b) => Math.max(1, Math.floor((1 + ((r() * (a + D * b)) | 0)) * df.n + r())); let d = Math.max(from, s * STAGE + 420), last = '';
    const bag = BIOMES[b].bag;
    const add = (t, dd, u, o = {}) => q.push({ t, d: dd, u, ...o });
    while (d < end - 760) {
      let t; do t = bag[(r() * bag.length) | 0]; while (t === last); last = t; const w = riverW(d) - 14, sg = r() < 0.5 ? -1 : 1;
      if (t === 'boats') { const n = much(1.6, 2.4), st = Math.min(55, 190 / n); for (let i = 0; i < n; i++) add('boat', d + i * st, (r() - 0.5) * 1.6 * w); }
      else if (t === 'helis') { const n = much(1.5, 2.5), st = Math.min(50, 190 / n); for (let i = 0; i < n; i++) add('heli', d + i * st, (r() - 0.5) * 1.5 * w, { y: 14 + r() * 32 }); }
      else if (t === 'jets') { const n = much(1.5, 2); for (let i = 0; i < n; i++) add('foe', d + 260 + i * 60, sg * (i % 2 ? -1 : 1) * w * (0.5 - 0.14 * ((i >> 1) % 3)), { y: 18 + r() * 28 }); }
      else if (t === 'mines') { const gap = (r() - 0.5) * 1.3 * w; for (let i = 0; i < 3; i++) for (let u = -w; u <= w; u += 13) if (Math.abs(u - gap) > 13) add('mine', d + i * 42 + r() * 12, u + r() * 5); d += 70; }
      else if (t === 'barge') { add('barge', d, (r() - 0.5) * w, { gift: r() < 0.5 ? 'H' : 'R' }); if (D > 0.2) add('boat', d + 45, -sg * w * 0.6); }
      else if (t === 'sam') add('sam', d, sg * (riverW(d) + 10));
      else if (t === 'rocks') { const n = 3 + (r() * 3 | 0); for (let i = 0; i < n; i++) add('rock', d + i * 78, (i % 2 ? 1 : -1) * sg * w * (0.15 + r() * 0.6), { k: 0.7 + r() * 0.45 }); d += n * 66; add('heli', d - 60, 0, { y: 24 }); }
      else if (t === 'bergs') { for (let i = 0; i < 8; i++) add('berg', d + i * 32, (r() - 0.5) * 1.9 * w, { k: 0.6 + r() * 0.8 }); d += 150; }
      else if (t === 'arch') add('arch', d, 0); else if (t === 'bridge') { add('bridge', d, 0); add('boat', d + 60, sg * w * 0.5); }
      if (df.n > 1 && !['boats', 'helis', 'jets'].includes(t) && r() < (df.n - 1) * 0.65) add('heli', d + 30, (r() - 0.5) * w, { y: 20 + r() * 24 }); // doprovod překážek na vyšší obtížnosti
      d += (lerp(165, 95, D) + r() * 70) * df.gap;
    }
    add('dam', end, 0); q.sort((a, c) => a.d - c.d);
  }
  spawn(q) {
    const df = this.df, c = riverC(q.d), w = riverW(q.d), b = blendAt(q.d), bi = b.t > 0.5 ? b.j : b.i, s = Math.floor(q.d / STAGE); let o, e = { t: q.t, d: q.d, x: c + q.u, y: 0, r: 3, ph: Math.random() * 6.28, cd: 0.8 + Math.random() * 1.5, sc: 0 };
    const hp = 1 + hard(s);
    if (q.t === 'boat') { o = mesh(GEO.boat); Object.assign(e, { hp: 5 * hp, r: 5.5, sc: 150, y: 2.2, oy: -2.2, v: 6.5 }); }
    else if (q.t === 'barge') { o = mesh(GEO.barge); Object.assign(e, { hp: 8 * hp, r: 8, sc: 120, y: 2.4, oy: -2.4, v: 3, gift: q.gift }); }
    else if (q.t === 'heli') { o = makeHeli(); Object.assign(e, { hp: 4 * hp, r: 4.5, sc: 200, y: q.y, y0: q.y, x0: q.u, v: 20 }); }
    else if (q.t === 'foe') { o = mesh(GEO.foe); Object.assign(e, { hp: 3 * hp, r: 4.5, sc: 300, y: q.y, y0: q.y, x0: q.u, v: -42, cd: 0.8 }); }
    else if (q.t === 'mine') { o = mesh(GEO.mine); Object.assign(e, { hp: 1, r: 2.6, sc: 40, y: 0.7 }); }
    else if (q.t === 'sam') { const h = Math.max(2, height(e.x, q.d)); o = mesh(GEO.sam); Object.assign(e, { hp: 6 * hp, r: 6, sc: 250, y: h + 3, oy: -2.4, cd: 1.6 }); }
    else if (q.t === 'rock') { o = mesh(GEO.rock[(Math.random() * 3) | 0], rockMat(bi)); o.rotation.y = Math.random() * 6; o.scale.set(q.k, q.k * (0.9 + Math.random() * 0.35), q.k); Object.assign(e, { solid: 11.5 * q.k, top: 58 * o.scale.y, r: 0 }); }
    else if (q.t === 'berg') { o = mesh(GEO.berg[(Math.random() * 3) | 0], rockMat(ICE)); o.rotation.y = Math.random() * 6; o.scale.setScalar(q.k); Object.assign(e, { solid: 8.5 * q.k, top: 5.6 * q.k, r: 0 }); }
    else if (q.t === 'arch') { o = mesh(GEO.arch[(Math.random() * 2) | 0], rockMat(bi)); const k = (w + 10) / 66; o.scale.set(k, 1, 1); Object.assign(e, { gate: 1, k, y: -2 }); }
    else if (q.t === 'bridge') { o = mesh(GEO.bridge); Object.assign(e, { gate: 1 }); }
    else if (q.t === 'gift') { o = mesh(q.k === 'H' ? GEO.crateH : GEO.crateR, undefined, false); Object.assign(e, { gift: q.k, y: 9 }); }
    else if (q.t === 'dam') {
      o = new THREE.Group(); for (const x of [-59, 59]) { const m = mesh(GEO.damSide); m.position.x = x; o.add(m); } e.mid = mesh(GEO.damMid); o.add(e.mid); e.falls = [];
      for (const x of [-41, 41]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(9, 62), fallMat); const uv = f.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, (1 - uv.getY(i)) * 62); f.position.set(x, 29, 14); f.renderOrder = 61; o.add(f); }
      Object.assign(e, { gate: 1, cores: 1, x: c }); this.dam = e;
      let k; do k = (Math.random() * 9) | 0; while (k === this.slot); this.slot = k; // jedno jádro, pokaždé v jiném poli hráze
      this.put({ t: 'core', d: q.d - 9, x: c + ((k % 3) - 1) * 18, y: [15, 30, 47][(k / 3) | 0], r: 5.6, hp: 14 + 8 * hard(s), sc: 500, ph: 0, dam: e }, mesh(GEO.core));
      for (const u of s > (df.n < 1 ? 5 : df.n > 1 ? 0 : 2) ? (df.n > 2 ? [-46, -34, 34, 46] : [-34, 34]) : []) this.put({ t: 'turret', d: q.d - 3, x: c + u, y: 77, oy: -1, r: 4, hp: 6, sc: 200, cd: 1 + Math.random(), ph: 0 }, mesh(GEO.turret));
    }
    this.put(e, o);
  }
  put(e, o) { e.o = o; e.hp0 = e.hp; o.position.set(e.x, e.y + (e.oy || 0), -e.d); this.scene.add(o); this.ents.push(e); return e; }
  kill(e) { this.scene.remove(e.o); e.gone = 1; }

  /* ---------- body, zásahy ---------- */
  gain(n, e, txt) { const v = Math.round((n * this.mult * this.df.pts) / 10) * 10; this.score += v; if (e) this.hud.pop((txt ? txt + ' ' : '') + '+' + v, e.x, e.y + 4, -e.d); }
  destroy(e, quiet) {
    if (e.gone) return; const z = -e.d, k = { barge: 2.1, boat: 1.25, heli: 1.1, foe: 1.1, mine: 0.75, sam: 1.4, core: 1.6, turret: 1 }[e.t] || 1;
    this.fx.explode(e.x, e.y, z, k, e.v ? -e.v * 0.4 : 0); this.snd.play('boom', k * clamp(1.4 - (e.d - this.p.d) / 700, 0.25, 1)); this.cam.shake = Math.max(this.cam.shake, k * clamp(1 - (e.d - this.p.d) / 260, 0, 1) * 0.8);
    if (!quiet) { this.gain(e.sc, e); this.p.flow = Math.min(112, this.p.flow + (e.t === 'mine' ? 4 : 10)); this.kills++; if (this.kills % 6 === 0) this.p.rk = Math.min(9, this.p.rk + 1); }
    if (e.t === 'core') { e.o.geometry = GEO.coreDead; e.hp = 0; e.gone = 2; const D = e.dam; D.cores = 0; this.breach(D); return; }
    this.kill(e);
    if (e.t === 'barge') { this.spawn({ t: 'gift', d: e.d + 40, u: e.x - riverC(e.d + 40), k: this.p.hull < 45 ? 'H' : e.gift }); for (const q of this.ents) if (!q.gone && q.hp && q !== e && Math.hypot(q.x - e.x, q.d - e.d) < 34) this.hit(q, 6); }
  }
  breach(D) {
    D.open = 0.01; this.gain(3000, { x: D.x, y: 52, d: D.d }, 'Průtrž!'); this.p.hull = Math.min(100, this.p.hull + 35); this.p.rk = Math.min(9, this.p.rk + 2); this.p.flow = 112; this.hud.say('Přehrada padá, prolétni průrvou'); this.snd.play('boom', 2.4);
  }
  hit(e, n) { if (e.gone || !e.hp) return; e.hp -= n; if (e.hp <= 0) this.destroy(e); }
  hurt(n, why) {
    const p = this.p; if (p.inv > 0 || this.mode !== 'play' || p.dead) return; p.hull -= n; p.inv = 0.9; p.hurt = 1; p.flow *= 0.5; this.cam.shake = Math.max(this.cam.shake, 1.2); this.snd.play('hurt');
    if (p.hull <= 0) { p.hull = 0; this.die(why); }
  }
  die(why) { const p = this.p; if (p.dead) return; p.hull = 0; p.dead = 0.01; this.why = why; this.jet.visible = false; this.fx.explode(p.x, p.y, -p.d, 2, -p.sp * 0.5); this.snd.play('boom', 2); this.cam.shake = 2; }

  /* ---------- hlavní krok ---------- */
  update(dt, inp) {
    this.t += dt; const p = this.p, demo = this.mode === 'menu'; if (demo || this.bot) inp = this.autopilot(demo);
    if (p.dead) { p.dead += dt; p.sp *= Math.exp(-1.6 * dt); p.d += p.sp * dt; if (p.dead > 2.2 && this.mode === 'play') { this.mode = 'over'; this.finish(); } }
    else this.fly(dt, inp, demo);
    if (!demo) {
      while (this.gen * STAGE < p.d + SEE + 700) { this.generate(this.gen, 0); this.gen++; }
      while (this.queue.length && this.queue[0].d < p.d + SEE) this.spawn(this.queue.shift());
    }
    this.entities(dt); this.shots(dt); this.rockets(dt); this.visuals(dt, inp, demo);
  }
  fly(dt, inp, demo) {
    const p = this.p, s = this.stage, sl = riverSlope(p.d), empty = p.en <= 0 && !demo; p.inv = Math.max(0, p.inv - dt); p.cool -= dt;
    const bst = inp.boost && !empty && p.en > 2 ? 1 : 0; p.boost += (bst - p.boost) * Math.min(1, dt * 4);
    const base = demo ? 56 : 69 + 21 * hard(s) + 5 * Math.min(3, Math.floor(s / N)); p.sp += ((empty ? 50 : base * (1 + 0.55 * p.boost)) - p.sp) * Math.min(1, dt * 1.6);
    const tx = inp.x * (36 + p.sp * 0.1); let ty = inp.y * 26; if (empty && p.y > 5) ty = Math.min(ty, -13);
    if (p.y > TOP - 12) ty = Math.min(ty, (TOP - p.y) * 2); if (p.y < 12 && ty < 0) ty = Math.max(ty, -(p.y - 2.2) * 4.2);
    p.sx += (tx - p.sx) * Math.min(1, dt * 3); p.vx = p.sx + sl * p.sp * DRIFT; p.vy += (ty - p.vy) * Math.min(1, dt * 3.4);
    p.x += p.vx * dt; p.y = Math.max(2.2, p.y + p.vy * dt); p.pd = p.d; p.d += p.sp * dt;
    // okraj letové oblasti
    const c = riverC(p.d), u = p.x - c, lim = riverW(p.d) + 34; if (Math.abs(u) > lim) { p.x -= (u - Math.sign(u) * lim) * Math.min(1, dt * 4); if (!demo && this.once('edge', 9)) this.hud.say('Drž se řeky'); }
    // terén
    if (height(p.x, p.d) > p.y - 1.3) {
      for (let i = 0; i < 40 && height(p.x, p.d) > p.y - 1.6; i++) p.x += (c - p.x > 0 ? 1 : -1) * 2; p.sx = p.vx = Math.sign(c - p.x) * 34; p.vy = Math.max(p.vy, 9);
      if (!demo) { if (p.inv <= 0) for (let i = 0; i < 4; i++) this.fx.spark(p.x + R(4), p.y, -p.d); this.hurt(24, 'Náraz do břehu'); }
    }
    // energie z vody
    p.skim = p.y < 7 && shoreDist(p.x, p.d) < 0 ? 1 - ss(3.4, 7, p.y) : 0;
    if (!demo) {
      p.en = clamp(p.en - dt * (1.6 + 4.4 * p.boost) + p.skim * dt * 30, 0, 100); p.flow = Math.max(0, p.flow - dt * (2.6 + p.flow * 0.025) + p.skim * dt * 5.5); this.score += dt * p.sp * 0.1 * this.mult * this.df.pts;
      if (empty && this.once('empty', 5)) this.hud.say('Nádrž je prázdná, klesni k hladině'); else if (p.en < 25 && this.once('low', 12)) { this.hud.say('Dochází energie, napij se z řeky'); this.snd.play('warn'); }
      // radar
      const seen = p.y > RADAR; this.radar = clamp(this.radar + dt * (seen ? 0.42 : -0.5), 0, 1); if (seen && this.once('radar', 2.4)) { this.snd.play('warn'); this.hud.say('Radar tě vidí, klesni pod 62 m'); }
      if (this.radar >= 1) { this.radar = 0.3; this.missile(riverC(p.d + 560) + (Math.random() < 0.5 ? -1 : 1) * (riverW(p.d) + 20), 14, p.d + 560); }
      if (this.dam && !this.dam.open && !this.dam.passed && this.dam.d - p.d < 900 && this.once('dam', 60)) this.hud.say('Přehrada! Znič modré jádro, nebo ji přeleť');
      this.aim(); if (inp.fire && !empty && p.cool <= 0) this.gun(); if (inp.rocket) { inp.rocket = false; this.launch(); }
      const ns = Math.floor((p.d - 260) / STAGE); if (ns > this.stage) { this.stage = ns; this.snd.play('stage'); const n = ns - this.startStage; this.score += 1000 * n; this.hud.title(biomeIndex(ns) === 0 ? 'Dobyl jsi pramen!' : stageName(ns), biomeIndex(ns) === 0 ? 'Řeka začíná znovu a je rychlejší' : BIOMES[biomeIndex(ns)].note); if (ns > this.maxStage) { this.maxStage = ns; localStorage.setItem('pp_stage', Math.min(ns, N - 1)); } }
    }
  }
  once(k, every) { if ((this.told[k] || -1e9) + every > this.t) return false; this.told[k] = this.t; return true; }
  // směr přídě: tudy letí střely z kanónu a sem míří zaměřovač
  nose() { const p = this.p, c = Math.cos(p.pitch); return { x: -Math.sin(p.yaw) * c, y: Math.sin(p.pitch), d: Math.cos(p.yaw) * c }; }
  // cíl pro raketu (kanón se nenavádí) a kontrola, zda má kanón něco v ráně
  aim() {
    const p = this.p, n = this.nose(); let best = null, bs = 1; this.hot = false;
    for (const e of this.ents) {
      if (e.gone || !e.hp) continue; const f = e.d - p.d; if (f < 30 || f > 900) continue;
      const T = f / (MUZZLE * n.d), hx = Math.abs(p.x + n.x * MUZZLE * T - e.x - (e.wx || 0) * T), hy = Math.abs(p.y + n.y * MUZZLE * T - e.y - (e.wy || 0) * T); if (f < 650 && hx < e.r + 2 && hy < e.r + 2.5) this.hot = true;
      if (f < 60 || this.rk.some((r) => r.e === e)) continue; const dx = Math.abs((e.x - p.x) / f - n.x * 0.5) / 0.42, dy = Math.abs((e.y - p.y) / f) / 0.5, s = dx * 0.7 + dy * 0.2 + f / 1800 + (e.t === 'mine' ? 0.4 : 0) - (e === this.tgt ? 0.08 : 0); if (dx < 1 && dy < 1 && s < bs) { bs = s; best = e; }
    }
    this.tgt = best;
  }
  gun() {
    const p = this.p, n = this.nose(); p.cool = 0.072; p.en = Math.max(0, p.en - 0.1); p.side *= -1; const x = p.x + p.side * 1.9, y = p.y - 0.1, d = p.d + 5;
    this.pb.push({ x, y, d, dx: n.x * MUZZLE + R(3), dy: n.y * MUZZLE + R(2.5), v: n.d * MUZZLE, t: 0 }); this.fx.gl(x, y, -d - 1, p.vx, p.vy, -p.sp, 0.05, 2.4, 1.2, [2, 4, 5], 0.8); this.snd.play('gun');
  }
  launch() {
    const p = this.p; if (p.rk <= 0) { this.hud.say('Nemáš rakety, hledej čluny s nádržemi'); return; } p.rk--; this.snd.play('rocket'); const e = this.tgt;
    this.addRocket(p.x, p.y - 1, p.d, p.vx + p.side * 16, -6, p.sp + 60, e, false);
  }
  missile(x, y, d) { this.addRocket(x, Math.max(y, height(x, d) + 4), d, 0, 40, -30, null, true); if (this.once('mis', 3)) { this.hud.say('Řízená střela! Stáhni se těsně nad vodu'); this.snd.play('warn'); } }
  addRocket(x, y, d, vx, vy, vd, e, foe) { const o = mesh(GEO.rocket); o.scale.setScalar(foe ? 2 : 1.3); this.scene.add(o); this.rk.push({ o, x, y, d, vx, vy, vd, e, foe, t: 0, tr: new Ribbon(this.scene, 46, foe ? 1.2 : 0.8, foe ? '#ffb8a0' : '#ffffff', 0.7, { add: false, grow: 1.6 }) }); }
  rockets(dt) {
    const p = this.p;
    for (const r of this.rk) {
      r.t += dt; const sp = r.foe ? 135 : Math.min(330, 150 + r.t * 260); let tx, ty, td;
      if (r.foe) { if (!p.dead && p.y > 17 && r.d > p.d) { const T = (r.d - p.d) / (sp + p.sp); tx = p.x + p.vx * T; ty = p.y + p.vy * T; td = p.d + p.sp * T; } } else if (r.e && !r.e.gone) { tx = r.e.x; ty = r.e.y; td = r.e.d; }
      let k = Math.min(1, dt * (r.foe ? 2.1 : 5.5) * Math.min(1, r.t * 2.4)); if (tx !== undefined) { const a = tx - r.x, b = ty - r.y, c = td - r.d, l = Math.hypot(a, b, c) || 1; r.vx += ((a / l) * sp - r.vx) * k; r.vy += ((b / l) * sp - r.vy) * k; r.vd += ((c / l) * sp - r.vd) * k; } else if (!r.foe) r.vd += (sp - r.vd) * k;
      r.x += r.vx * dt; r.y += r.vy * dt; r.d += r.vd * dt; r.o.position.set(r.x, r.y, -r.d); r.o.lookAt(r.x - r.vx, r.y - r.vy, -r.d + r.vd); r.tr.push(r.x, r.y, -r.d); this.fx.gl(r.x, r.y, -r.d, 0, 0, 0, 0.08, r.foe ? 5 : 3.4, 1, [4, 1.7, 0.5], 0.9);
      if (r.foe && !p.dead && Math.hypot(r.x - p.x, r.y - p.y, r.d - p.d) < 6) { this.hurt(28, 'Sestřelen řízenou střelou'); r.end = 1; }
      if (!r.foe && r.e && !r.e.gone && Math.hypot(r.x - r.e.x, r.y - r.e.y, r.d - r.e.d) < r.e.r + 5 + r.vd * dt) { this.hit(r.e, 13); r.end = 1; }
      if (r.t > 5 || r.y < 0 || (r.foe && r.d < p.d - 30) || (r.t > 0.4 && height(r.x, r.d) > r.y)) r.end = 1;
      if (r.end) { if (r.d > p.d) this.fx.explode(r.x, Math.max(1, r.y), -r.d, 0.8); this.scene.remove(r.o); r.tr.dispose(); } else r.tr.update(dt, this.camPos, 0.9);
    }
    this.rk = this.rk.filter((r) => !r.end);
  }
  shoot(e, y = e.y, sp = 62, err = 4) { const p = this.p, dd = e.d - p.d, T = Math.max(0.3, dd / (sp + p.sp)), l = Math.hypot(p.x + p.vx * T - e.x, p.y + p.vy * T - y); if (dd < 90) return; this.eb.push({ x: e.x, y, d: e.d - 6, vx: (p.x + (p.vx * 0.85) * T - e.x + R(err)) / T, vy: (p.y + p.vy * 0.6 * T - y + R(err * 0.7)) / T, vd: -sp, t: 0 }); this.fx.gl(e.x, y, -e.d + 7, 0, 0, 0, 0.09, 5, 2, [5, 1.8, 0.6], 1); return l; }
  entities(dt) {
    const p = this.p, D = hard(this.stage), live = this.mode === 'play' && !p.dead, rate = this.df.rate;
    for (const e of this.ents) {
      if (e.gone === 1) continue; const f = e.d - p.d; if (f < -70) { if (e.t === 'dam') this.dam = null; this.kill(e); continue; } e.ph += dt; const o = e.o; e.cd -= dt * rate;
      const ox = e.x, oy = e.y;
      if (e.t === 'boat' || e.t === 'barge') { e.d += e.v * dt; const c = riverC(e.d), w = riverW(e.d) - 13; e.x += riverSlope(e.d) * e.v * dt + (e.t === 'boat' ? Math.sin(e.ph * 0.5) * 5 * dt : 0); e.x = clamp(e.x, c - w, c + w); o.rotation.set(Math.sin(e.ph * 1.7) * 0.03, 0, Math.sin(e.ph * 1.3) * 0.045); if (e.t === 'boat' && live && f < 620 && e.cd < 0) { e.cd = lerp(2, 1.1, D) * (0.8 + Math.random() * 0.5); this.shoot(e, 6, 54); } }
      else if (e.t === 'heli') {
        // pluje pomalu ze strany na stranu; střílí krátkou dávku a vždy jen jeden vrtulník naráz, zblízka už ne
        if (f < 480) e.d += e.v * dt; const c = riverC(e.d); e.x = c + e.x0 + Math.sin(e.ph * 0.42) * 11; e.y = e.y0 + Math.sin(e.ph * 0.8) * 1.6; o.rotation.set(-0.06, Math.sin(e.ph * 0.4) * 0.2, -Math.cos(e.ph * 0.42) * 0.16); o.userData.rotor.rotation.y += dt * 34;
        if (live && f < 560 && f > 170 && e.cd < 0) { if (e.n) { e.n = 0; e.cd = lerp(3, 1.7, D) * (0.85 + Math.random() * 0.3); this.shoot(e, e.y - 0.8, 62); } else if (this.t > this.heliT) { this.heliT = this.t + lerp(1.1, 0.6, D) / rate; e.n = 1; e.cd = 0.2; this.shoot(e, e.y - 0.8, 62); } else e.cd = 0.15; }
      }
      else if (e.t === 'foe') { if (f < 900) e.d += e.v * dt; e.x = riverC(e.d) + e.x0 * Math.cos(e.ph * 0.8); e.y = e.y0 + Math.sin(e.ph * 1.6) * 7; o.rotation.set(0, 0, Math.sin(e.ph * 0.8) * 0.8); /* dvě střely s velkým rozptylem, vždy jen jedna stíhačka naráz a zblízka už ne */ if (live && f < 700 && f > 210 && e.cd < 0) { if (e.n) { e.n = 0; e.cd = lerp(3.2, 2, D); this.shoot(e, e.y, 82, lerp(15, 9, D)); } else if (this.t > this.foeT) { this.foeT = this.t + lerp(1.4, 0.8, D) / rate; e.n = 1; e.cd = 0.22; this.shoot(e, e.y, 82, lerp(15, 9, D)); } else e.cd = 0.2; } if (Math.random() < dt * 40) this.fx.gl(e.x, e.y, -e.d - 6, 0, 0, 0, 0.3, 2.5, 0.5, [3, 1, 0.3], 0.5); }
      else if (e.t === 'mine') { e.y = 0.6 + Math.sin(e.ph * 1.5) * 0.35; o.rotation.set(Math.sin(e.ph) * 0.14, e.ph * 0.3, Math.cos(e.ph * 0.8) * 0.14); }
      else if (e.t === 'sam') { if (live && f < 640 && f > 170 && e.cd < 0 && p.y > 26) { e.cd = lerp(3.6, 2, D); this.missile(e.x, e.y + 5, e.d); } }
      else if (e.t === 'turret') { if (live && f < 640 && e.cd < 0) { e.cd = lerp(1.9, 1.1, D); this.shoot(e, e.y + 1.5, 72, 6); } }
      else if (e.t === 'core') { o.rotation.z += dt * (e.gone ? 0 : 0.8); if (e.gone && Math.random() < dt * 7) this.fx.sm(e.x, e.y, -e.d + 5, 0, 9, 4, 1.6, 4, 13, [0.18, 0.16, 0.15], 0.6); if (e.dam.open) { o.position.y = e.y - 95 * e.dam.open; } }
      else if (e.t === 'gift') { e.y = 9 + Math.sin(e.ph * 2) * 0.8; o.rotation.y += dt * 1.4; e.d += dt * 14; e.x += riverSlope(e.d) * 14 * dt; if (f < 130 && f > 0) { e.x += (p.x - e.x) * dt * 3.2; e.y += 0; } if (live && Math.abs(f) < 6 && Math.hypot(e.x - p.x, e.y - p.y) < 13) { this.snd.play('pick'); this.gain(100, e, e.gift === 'H' ? 'Trup +30' : 'Rakety +3'); if (e.gift === 'H') p.hull = Math.min(100, p.hull + 30); else p.rk = Math.min(9, p.rk + 3); this.kill(e); continue; } }
      else if (e.t === 'dam') { if (e.open) { if (e.open < 1) { e.open = Math.min(1, e.open + dt * 0.75); if (Math.random() < dt * 16) this.fx.explode(e.x + R(26), Math.random() * 60, -e.d + 9, 1.1 + Math.random()); this.cam.shake = Math.max(this.cam.shake, 0.55); } e.mid.position.y = -95 * e.open * e.open; e.mid.rotation.x = -e.open * 0.35; } if (f < 500 && Math.random() < dt * 14) this.fx.sm(e.x + (Math.random() < 0.5 ? -41 : 41) + R(5), 1, -e.d + 17, R(6), 7, 8, 1.5, 5, 17, [1.5, 1.5, 1.5], 0.4); }
      e.wx = (e.x - ox) / Math.max(dt, 1e-3); e.wy = (e.y - oy) / Math.max(dt, 1e-3);
      if (e.t !== 'core' || !e.dam.open) o.position.set(e.x, e.y + (e.oy || 0), -e.d);
      if (e.hp && e.hp < e.hp0 * 0.5 && Math.random() < dt * 14) this.fx.sm(e.x + R(2), e.y + 1, -e.d, R(3), 6, 0, 1.2, 2, 8, [0.2, 0.19, 0.18], 0.55);
      if (!live) continue;
      // srážky
      if (e.solid) { const h = Math.hypot(p.x - e.x, f); if (p.y < e.top && h < e.solid + 3.2) { this.hurt(26, e.t === 'berg' ? 'Náraz do kry' : 'Náraz do skály'); const s = Math.sign(p.x - e.x) || 1; p.x = e.x + s * (e.solid + 3.4); p.sx = p.vx = s * 30; e.near = 1; } else if (!e.near && f < 0) { e.near = 1; if (e.t === 'rock' && Math.abs(p.x - e.x) < e.solid + 13 && p.y < e.top) { this.gain(60, { x: p.x, y: p.y, d: p.d + 20 }, 'Těsně!'); p.flow = Math.min(112, p.flow + 8); } } }
      else if (e.gate && !e.passed && f <= 0) { e.passed = 1; this.gate(e); }
      else if (e.r && !e.gate && e.t !== 'core' && Math.hypot(p.x - e.x, (p.y - e.y) * 1.2, f) < e.r + 2.6) { this.hurt(e.t === 'mine' ? 24 : 34, { mine: 'Zasáhl jsi minu', boat: 'Srážka s lodí', barge: 'Srážka s člunem' }[e.t] || 'Srážka ve vzduchu'); this.destroy(e, true); }
    }
    this.ents = this.ents.filter((e) => e.gone !== 1);
  }
  gate(e) {
    const p = this.p, u = p.x - e.x;
    if (e.t === 'arch') { const r = Math.hypot(u / (66 * e.k), (p.y + 2) / 54); if (Math.abs(r - 1) < 0.2) { this.hurt(34, 'Náraz do skalního oblouku'); } else if (r < 1) { this.gain(250, { x: p.x, y: p.y, d: p.d + 26 }, 'Průlet'); p.flow = Math.min(112, p.flow + 22); this.snd.play('arch'); } }
    else if (e.t === 'bridge') { if ((p.y > 33 && p.y < 40) || (Math.abs(Math.abs(u) - 30) < 3.4 && p.y < 78)) this.hurt(36, 'Náraz do mostu'); else if (p.y <= 33) { this.gain(200, { x: p.x, y: p.y, d: p.d + 26 }, 'Pod mostem'); p.flow = Math.min(112, p.flow + 18); this.snd.play('arch'); } }
    else if (e.t === 'dam') { if (p.y > 77) return; if (e.open && Math.abs(u) < GAP) { this.gain(500, { x: p.x, y: p.y, d: p.d + 26 }, 'Průrva'); this.snd.play('arch'); return; } p.inv = 0; if (e.open) { this.hurt(45, 'Náraz do trosek přehrady'); p.x = e.x + Math.sign(u) * 20; } else this.die('Náraz do přehrady'); }
  }
  shots(dt) {
    const p = this.p, O = this.O; let n = 0; O.scale.setScalar(1);
    for (const b of this.pb) {
      b.t += dt; const d0 = b.d, x0 = b.x, y0 = b.y; b.x += b.dx * dt; b.y += b.dy * dt; b.d += b.v * dt; if (b.t > 1.5) { b.end = 1; continue; }
      for (const e of this.ents) { if (e.gone || e.d < d0 - 8 || e.d > b.d + (e.solid || e.r)) continue; const k = clamp((e.d - d0) / (b.d - d0), 0, 1), hx = lerp(x0, b.x, k), hy = lerp(y0, b.y, k); if (e.solid) { if (hy < e.top && Math.abs(hx - e.x) < e.solid) { b.end = 1; this.fx.spark(b.x, b.y, -e.d + e.solid); break; } } else if (e.hp && Math.abs(hx - e.x) < e.r + 1.5 && Math.abs(hy - e.y) < e.r + 2) { b.end = 1; this.fx.spark(hx, hy, -e.d + 3); this.snd.play('hit'); this.hit(e, 1); break; } else if (e.t === 'dam' && !e.open && b.d > e.d && b.y < 74) { b.end = 1; this.fx.spark(b.x, b.y, -e.d + 9); break; } }
      if (!b.end) for (const r of this.rk) if (r.foe && Math.abs(r.d - b.d) < 14 && Math.hypot(r.x - b.x, r.y - b.y) < 4) { r.end = 1; b.end = 1; this.fx.explode(r.x, r.y, -r.d, 0.9); this.scene.remove(r.o); r.tr.dispose(); this.gain(120, r); break; }
      if (!b.end && b.y < 0) { b.end = 1; for (let i = 0; i < 3; i++) this.fx.sm(b.x, 0.3, -b.d, R(3), 9 + R(4), R(3), 0.55, 1, 3.4, [1.5, 1.5, 1.6], 0.55, { g: 24 }); }
      if (!b.end && height(b.x, b.d) > b.y && b.y > 0) { b.end = 1; this.fx.spark(b.x, b.y, -d0); this.fx.sm(b.x, b.y, -d0, 0, 4, 6, 0.8, 1.5, 6, [0.8, 0.7, 0.6], 0.5); }
      if (!b.end && n < 120) { O.position.set(b.x, b.y, -b.d); O.lookAt(b.x + b.dx, b.y + b.dy, -b.d - b.v); O.updateMatrix(); this.pbM.setMatrixAt(n++, O.matrix); }
    }
    this.rk = this.rk.filter((r) => !r.end); this.pb = this.pb.filter((b) => !b.end); this.pbM.count = n; this.pbM.instanceMatrix.needsUpdate = true; n = 0; O.rotation.set(0, 0, 0);
    for (const b of this.eb) {
      b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.d += b.vd * dt; if (b.t > 7 || b.d < p.d - 15 || b.y < 0) { b.end = 1; continue; }
      if (!p.dead && Math.abs(b.d - p.d) < 4 + p.sp * dt && Math.abs(b.x - p.x) < 4.2 && Math.abs(b.y - p.y) < 1.9) { b.end = 1; this.fx.spark(b.x, b.y, -b.d); this.hurt(11, 'Sestřelen nepřátelskou palbou'); continue; }
      if (n < 160) { O.position.set(b.x, b.y, -b.d); O.scale.set(1, 1, 1.8); O.updateMatrix(); this.ebM.setMatrixAt(n++, O.matrix); }
    }
    this.eb = this.eb.filter((b) => !b.end); this.ebM.count = n; this.ebM.instanceMatrix.needsUpdate = true;
  }

  /* ---------- vzhled letounu a kamera ---------- */
  visuals(dt, inp, demo) {
    const p = this.p, j = this.jet, fx = this.fx, sl = riverSlope(p.d + 20), k = Math.min(1, dt * 6), z = -p.d;
    const rel = p.sx; p.bank += ((clamp(-rel / 44, -1.1, 1.1) * 0.95 - sl * 0.3) * lerp(0.38, 1, ss(3, 12, p.y)) - p.bank) * k; p.pitch += (clamp(p.vy / p.sp, -0.5, 0.5) * 0.95 - p.pitch) * k; p.yaw += (-Math.atan(p.vx / p.sp) * 0.75 - p.yaw) * k;
    j.position.set(p.x, p.y + Math.sin(this.t * 2.1) * 0.12, z); j.rotation.set(p.pitch, p.yaw, p.bank, 'YXZ'); if (this.mode === 'play' && !p.dead) j.visible = p.inv <= 0 || p.inv > 1 || Math.sin(p.inv * 50) > -0.4;
    const sc = j.userData.scoop, so = 1 - ss(6, 13, p.y); sc.scale.set(1, 0.15 + 0.85 * so, 1); sc.visible = so > 0.03; flameMat.uniforms.uK.value = p.en <= 0 && !demo ? 0 : 0.18 + p.boost * 0.82;
    j.updateMatrixWorld();
    if (!p.dead) {
      const load = clamp(Math.abs(p.bank) * 1.1 + p.boost * 0.6 - 0.25, 0, 1); for (const [t, s] of [[this.trL, -1], [this.trR, 1]]) { const v = this.V.set(s * 7.4, 0.2, 5).applyMatrix4(j.matrixWorld); t.push(v.x, v.y, v.z, load); }
      if (p.skim > 0) {
        this.wake.push(p.x, 0.12, z + 2, p.skim); const n = p.skim * dt * 150; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; fx.sm(p.x + s * 1.5 + R(0.6), 0.5, z + 1 + R(3), p.vx * 0.5 + s * (4 + Math.random() * 13), 5 + Math.random() * 11, -p.sp * (0.25 + Math.random() * 0.45), 0.35 + Math.random() * 0.5, 0.6, 4.2, [1.5, 1.95, 2.25], 0.3 * p.skim, { f: i % 5 ? 0 : 2, g: 19 }); } p.wet = Math.min(1, p.wet + dt * 0.6);
      } else { if (this.wake.pts.length && this.wake.pts[0].a > 0) this.wake.push(p.x, 0.12, z + 2, 0); if (p.y < 20 && Math.random() < dt * 24 && shoreDist(p.x, p.d) < 0) fx.sm(p.x + R(5), 0.4, z + 12, R(8), 2.5, -15, 1, 3, 11, [1.4, 1.4, 1.4], 0.22 * (1 - p.y / 20)); }
      if (p.hull < 40 && !demo && Math.random() < dt * 26) fx.sm(p.x, p.y + 0.4, z + 5, R(2), 2, -p.sp * 0.6, 1.1, 1.4, 6, [0.16, 0.15, 0.15], 0.5);
    }
    p.wet = Math.max(0, p.wet - dt * 0.28); p.hurt = Math.max(0, p.hurt - dt * 1.7);
    // kamera
    const c = this.cam, a = Math.min(1, dt * 5.5); let bk = (this.narrow ? 29 : 21) - p.boost * 3 + p.dead * 7, up = 5.6 + p.dead * 3, sx = 0;
    if (demo) { const q = this.t * 0.11; bk = 25 + 5 * Math.sin(q * 1.3); sx = Math.sin(q * 2) * 16; up = 4.4 + 3.2 * Math.sin(q * 1.7 + 1); }
    const cc = riverC(p.d - bk), px = lerp(p.x - Math.sin(-p.yaw) * bk * 0.5, cc, 0.14) + sx; c.x += (px + p.vx * 0.07 - c.x) * a; c.y += (Math.max(3.4, p.y * 0.93 + up) - c.y) * a; c.z = z + bk;
    const gh = height(c.x, p.d - bk) + 3.5; if (c.y < gh) c.y = gh; c.shake = Math.max(0, c.shake - dt * 2.2); const sh = c.shake * c.shake * 1.1 + p.boost * 0.05;
    c.roll += (-p.bank * 0.2 - c.roll) * a; c.fov += (62 + p.boost * 17 - c.fov) * a; this.camPos.set(c.x + R(sh), c.y + R(sh), c.z); this.look.set(p.x + p.vx * 0.26, p.y * 0.9 + 3 + p.vy * 0.12, z - 48);
    this.trL.update(dt, this.camPos, 0.75); this.trR.update(dt, this.camPos, 0.75); this.wake.update(dt, this.camPos, 1.9);
    if (!demo && this.once('bird', 9) && Math.random() < 0.5 && !BIOMES[blendAt(p.d).i].lava) this.birds.spawn(riverC(p.d + 700) + R(20), 9 + Math.random() * 14, z - 700); this.birds.update(dt, z);
    // sopka
    const b = blendAt(p.d + 150, -200, 750), LV = N - 1, wv = (b.i === LV ? 1 - b.t : 0) + (b.j === LV ? b.t : 0), v = this.volcano; v.visible = wv > 0.01;
    if (v.visible) { const f = (((p.d / STAGE) % N) + N) % N - LV, s = 560 + 330 * clamp(f, -0.1, 1); v.position.set(c.x * 0.9 + riverC(p.d + 1500) * 0.1 - 160, -20, z - 1750); v.scale.set(s * 1.5, s, s * 1.5); v.material.uniforms.uA.value = Math.min(1, wv); if (Math.random() < dt * 9) fx.sm(v.position.x + R(60), s - 20, v.position.z, R(10) + 14, 46, 0, 9, 150, 420, [0.14, 0.09, 0.09], 0.5, { in: 0.15 }); }
  }
  camPos = new THREE.Vector3(); look = new THREE.Vector3();

  autopilot(demo) {
    const p = this.p; let u = Math.sin(this.t * 0.31) * 12, y = demo ? 11 + 8 * Math.sin(this.t * 0.23) : p.en < 60 ? 3 : 20;
    for (const e of this.ents) { const f = e.d - p.d; if (f < 0 || f > 230) continue; if (e.solid && p.y < e.top + 6) { const eu = e.x - riverC(e.d); if (Math.abs(eu - u) < e.solid + 12) u = eu + (eu > 0 ? -1 : 1) * (e.solid + 17); } else if (e.gate) { if (e.t === 'dam') { u = 0; y = e.open ? 25 : 90; } else { u = 0; y = 18; } } else if (e.t === 'mine') y = Math.max(y, 14); else if (e.t === 'boat' || e.t === 'barge') y = Math.max(y, 18); }
    if (this.dam && this.dam.d - p.d < 900 && this.dam.d > p.d) { if (this.dam.d - p.d > 230) { const c = this.ents.find((e) => e.t === 'core' && !e.gone); if (c) { u = c.x - riverC(c.d); y = c.y; } } }
    if (!demo && p.en > 50 && !(this.dam && this.dam.d > p.d && this.dam.d - p.d < 900)) { let m = 420; for (const e of this.ents) { const f = e.d - p.d; if (e.gone || !e.hp || e.t === 'sam' || e.t === 'mine' || f < 110 || f > m) continue; m = f; u = clamp(e.x - riverC(e.d), -45, 45); y = Math.max(e.y, 6); } }
    return { x: clamp((riverC(p.d + 25) + u - p.x) / 14, -1, 1), y: clamp((y - p.y) / 9, -1, 1), fire: !demo, boost: false, rocket: !demo && !!this.tgt && (this.tgt.t === 'core' ? this.once('botR', 1) : p.rk > 3 && Math.random() < 0.004) };
  }
  finish() { this.score = Math.round(this.score); this.newBest = this.score > this.best; if (this.newBest) { this.best = this.score; localStorage.setItem('pp_best', this.best); } this.hud.over(this); }
}
