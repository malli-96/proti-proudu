import * as THREE from 'three';
import { initShared, U } from './shared.js';
import { updateLook, look, BIOMES, STAGE, N, biomeIndex } from './biomes.js';
import { makeSky } from './sky.js';
import { Reflection } from './water.js';
import { Post } from './post.js';
import { initNature, treeGeometry, leafMaterial, rockGeometry } from './nature.js';
import { World, riverC, rockMat, fallMat } from './world.js';
import { initModels, GEO, modelMat, mesh, makeHeli } from './models.js';
import { FX, Birds } from './fx.js';
import { Sound } from './audio.js';
import { HUD } from './hud.js';
import { Game, DIFF } from './game.js';
import { GpuTimer, Pacer } from './perf.js';

const $ = (i) => document.getElementById(i), Q = new URLSearchParams(location.search), body = document.body;
const store = { get: (k, d) => localStorage.getItem('pp_' + k) ?? d, set: (k, v) => localStorage.setItem('pp_' + k, v) };
const touch = matchMedia('(pointer:coarse)').matches; if (touch) body.classList.add('touch');

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) { body.dataset.ui = 'nogl'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false; renderer.setClearColor(0x000000, 1);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.6, 5000);
initShared(); initNature(); initModels();
const sun = new THREE.DirectionalLight('#fff', 4); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 190, bottom: -190, near: 10, far: 900 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.9; scene.add(sun, sun.target);
const sky = makeSky(renderer, scene), refl = new Reflection(), post = new Post(renderer), world = new World(scene), fx = new FX(scene, GEO.debris, modelMat), birds = new Birds(scene), snd = new Sound(), hud = new HUD(camera);
{ const n = GEO.debris.attributes.position.count, c = new Float32Array(n * 3).fill(0.12), m = new Float32Array(n * 3); for (let i = 0; i < n; i++) m.set([0, 0.5, 0.6], i * 3); GEO.debris.setAttribute('color', new THREE.BufferAttribute(c, 3)); GEO.debris.setAttribute('aM', new THREE.BufferAttribute(m, 3)); }
const game = new Game(scene, fx, birds, snd, hud), timer = new GpuTimer(renderer.getContext());
camera.layers.enable(1); scene.traverse((o) => { if (o.isLight) o.layers.enable(1); }); // vrstva 1 = letoun

/* ---------- kvalita ---------- */
const QL = {
  low: { px: 0.8, refl: 0.3, sh: 1024, veg: 0.4, msaa: 0, trees: 0, lod: 160, an: 1 }, medium: { px: 1, refl: 0.4, sh: 2048, veg: 0.7, msaa: 0, trees: 320, lod: 280, an: 2 },
  high: { px: 1.5, refl: 0.5, sh: 2048, veg: 1, msaa: 0, trees: 700, lod: 420, an: 2 }, ultra: { px: 2, refl: 0.6, sh: 4096, veg: 1, msaa: 4, trees: 1100, lod: 800, an: 8 },
};
let auto = !Q.get('q') && !store.get('q', ''), quality = Q.get('q') || store.get('q', touch ? 'low' : 'high'); if (!QL[quality]) quality = 'high';
const setScale = (k) => { post.setScale(k); fx.amb.material.uniforms.uPx.value = post.h; };
const pacer = new Pacer(setScale, () => { if (auto && quality !== 'low') setQuality(quality === 'ultra' ? 'high' : quality === 'high' ? 'medium' : 'low'); });
function resize() {
  const q = QL[quality], pr = Math.min(devicePixelRatio || 1, q.px), w = Math.max(2, Math.round(innerWidth * pr)), h = Math.max(2, Math.round(innerHeight * pr));
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h); sky.setSize(w, h); refl.setSize(w * q.refl, h * q.refl); camera.aspect = w / h; game.narrow = w < h; camera.updateProjectionMatrix(); setScale(pacer.k); tick = 0;
}
/** Změna od hráče přestaví i porost, automatická ho nechá doběhnout, aby se let nezasekl. */
function setQuality(k, user, all = user) { quality = k; if (user) { auto = false; store.set('q', k); } const q = QL[k]; post.setSamples(q.msaa); for (const [t, a] of [[U.uNoise.value, q.an], [leafMaterial.map, Math.min(4, q.an)]]) if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; } if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.mapSize.set(q.sh, q.sh); pacer.fresh(performance.now()); if (world.veg !== q.veg) { world.veg = q.veg; if (all) { world.reset(); world.update(game.p.d, Infinity); } } resize(); $('q').value = k; }
addEventListener('resize', resize);

/* ---------- ovládání ---------- */
const K = {}, inp = { x: 0, y: 0, fire: false, boost: false, rocket: false }, mouse = { x: 0, y: 0, l: false }, tch = { id: null, x0: 0, y0: 0, x: 0, y: 0, boost: false }, pad = { on: false, i: -1, b: [], x: 0, y: 0, fire: false, boost: false };
let inv = store.get('inv', '0') === '1', sens = { mouse: +store.get('sens', 1) || 1, pad: +store.get('psens', 1) || 1 }, pausedAt = 0; const one = (v) => Math.max(-1, Math.min(1, v)), playing = () => game.mode === 'play' && !paused, mouseOn = () => playing() && !pad.on && !touch;
addEventListener('keydown', (e) => {
  if (/SELECT|INPUT/.test(e.target.tagName)) return; if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && game.mode === 'play') e.preventDefault(); if (e.repeat) return; K[e.code] = 1;
  if (e.code === 'KeyX' || e.code === 'ControlLeft' || e.code === 'ControlRight') inp.rocket = true; if (e.code === 'KeyP' || (e.code === 'Escape' && performance.now() - pausedAt > 300)) pause(); if (e.code === 'KeyM') setMute(!snd.muted);
});
addEventListener('keyup', (e) => (K[e.code] = 0)); addEventListener('blur', () => { for (const k in K) K[k] = 0; mouse.l = false; if (playing() && !Q.has('bot')) pause(true); });
// Myš řídí pohybem, ne polohou kurzoru: posun vychýlí řízení a to se samo vrací na střed. Kurzor je za letu zamčený.
const cv = $('gl'); cv.addEventListener('contextmenu', (e) => e.preventDefault());
function lock() { mouse.x = mouse.y = 0; mouse.l = false; if (!mouseOn() || document.pointerLockElement || Q.has('bot')) return; try { cv.requestPointerLock?.()?.catch?.(() => {}); } catch { /* bez zámku se řídí dál, jen kurzor může dojet na okraj */ } }
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing() && !pad.on) pause(true); });
addEventListener('mousemove', (e) => { if (!mouseOn()) return; const c = (v) => Math.max(-120, Math.min(120, v)); mouse.x = one(mouse.x + (c(e.movementX) / 160) * sens.mouse); mouse.y = one(mouse.y - (c(e.movementY) / 120) * sens.mouse); });
cv.addEventListener('mousedown', (e) => { if (!mouseOn()) return; if (e.button === 0) mouse.l = true; if (e.button === 2) inp.rocket = true; if (!document.pointerLockElement) { const l = mouse.l; lock(); mouse.l = l; } }); addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; });
addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' && e.pointerId === tch.id) { tch.x = one((e.clientX - tch.x0) / 62); tch.y = one((e.clientY - tch.y0) / 62); $('stick').style.transform = `translate(${tch.x0}px,${tch.y0}px)`; $('knob').style.transform = `translate(${tch.x * 40}px,${tch.y * 40}px)`; } });
cv.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && tch.id === null) { Object.assign(tch, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 }); $('stick').style.transform = `translate(${e.clientX}px,${e.clientY}px)`; $('stick').classList.add('on'); $('knob').style.transform = ''; } });
const pu = (e) => { if (e.pointerId === tch.id) { tch.id = null; tch.x = tch.y = 0; $('stick').classList.remove('on'); } }; addEventListener('pointerup', pu); addEventListener('pointercancel', pu);
$('tR').addEventListener('pointerdown', () => (inp.rocket = true)); $('tB').addEventListener('pointerdown', () => (tch.boost = true)); for (const v of ['pointerup', 'pointercancel', 'pointerleave']) $('tB').addEventListener(v, () => (tch.boost = false));
const dz = (v, k) => (Math.abs(v) < k ? 0 : (v - Math.sign(v) * k) / (1 - k));
// Páka je kolem středu jemná a plnou výchylku má až na dorazu; citlivost mění tvar křivky i maximum.
const curve = (v) => { const a = dz(v, 0.1), s = sens.pad; return Math.sign(a) * Math.abs(a) ** (1 + 0.7 / s) * Math.min(1, 0.45 + 0.55 * s); };
// Gamepad nebo joystick: dokud je připojený, myš za letu neřídí. Čte se i v pauze a v nabídkách.
function pollPad() {
  const all = [...(navigator.getGamepads?.() || [])].filter((g) => g && g.connected && g.axes.length > 1), g = all.find((q) => q.buttons.some((b) => b.pressed)) || all.find((q) => q.index === pad.i) || all[0];
  if (!g) { if (pad.on) { Object.assign(pad, { on: false, i: -1, b: [], x: 0, y: 0, fire: false, boost: false }); body.classList.remove('pad', 'joy'); if (playing()) pause(true); } return; }
  if (!pad.on) { pad.on = true; mouse.x = mouse.y = 0; mouse.l = false; body.classList.add('pad'); body.classList.toggle('joy', g.mapping !== 'standard'); if (document.pointerLockElement) document.exitPointerLock(); }
  pad.i = g.index; const B = (i) => !!g.buttons[i]?.pressed, std = g.mapping === 'standard', now = g.buttons.map((b) => b.pressed), hit = (i) => now[i] && !pad.b[i];
  pad.x = curve(g.axes[0] || 0); /* přitáhnout = stoupat */ pad.y = curve(g.axes[1] || 0); if (std) { pad.x = one(pad.x + B(15) - B(14)); pad.y = one(pad.y + B(13) - B(12)); }
  pad.fire = std ? B(0) || B(7) : B(0); pad.boost = std ? B(1) || B(6) : B(2); if (std ? hit(2) || hit(5) : hit(1)) inp.rocket = true;
  const s = hit(std || now.length > 9 ? 9 : 5), a = hit(0); pad.b = now;
  if (game.mode === 'play') { if (s || (a && paused)) pause(); } else if ((s || a) && (game.mode === 'menu' || performance.now() - overAt > 900)) start();
}
function gather(dt) {
  let x = (K.ArrowRight || K.KeyD ? 1 : 0) - (K.ArrowLeft || K.KeyA ? 1 : 0), y = (K.ArrowUp || K.KeyW ? 1 : 0) - (K.ArrowDown || K.KeyS ? 1 : 0), fire = !!K.Space, boost = !!(K.ShiftLeft || K.ShiftRight);
  if (x || y) mouse.x = mouse.y = 0; else if (pad.on) { x = pad.x; y = pad.y; } else if (tch.id !== null) { x = tch.x; y = -tch.y; } else if (mouseOn()) { x = mouse.x; y = mouse.y; }
  const back = Math.exp(-2.2 * dt); mouse.x *= back; mouse.y *= back; if (pad.on) { fire ||= pad.fire; boost ||= pad.boost; } else fire ||= mouse.l; if (touch) { fire ||= !pad.on; boost ||= tch.boost; }
  inp.x = x; inp.y = inv ? -y : y; inp.fire = fire; inp.boost = boost; return inp;
}

/* ---------- nabídky ---------- */
let paused = false, overAt = 0, from = 0, fade = 0, diff = Math.min(DIFF.length - 1, Math.max(0, Math.round(+store.get('diff', 1)) || 0));
function diffs() { const box = $('diffs'); box.innerHTML = ''; $('dfNote').textContent = DIFF[diff].note; DIFF.forEach((q, i) => { const b = document.createElement('button'); b.textContent = q.name; b.setAttribute('aria-pressed', i === diff); b.onclick = () => { diff = i; store.set('diff', i); diffs(); $('diffs').children[i].focus(); snd.play('ui'); }; box.append(b); }); }
function setMute(m) { snd.mute(m); $('snd').textContent = m ? 'Zvuk vypnutý' : 'Zvuk zapnutý'; }
function start() { snd.start(); snd.play('ui'); inp.rocket = false; paused = false; fade = 0; game.play(from, diff); world.update(game.p.d, Infinity); pacer.reset(performance.now(), 600); body.dataset.ui = 'play'; document.activeElement?.blur(); lock(); }
function pause(v) { if (game.mode !== 'play') return; paused = v ?? !paused; body.dataset.ui = paused ? 'pause' : 'play'; if (paused) { pausedAt = performance.now(); mouse.l = false; $('resume').focus(); } else { inp.rocket = false; document.activeElement?.blur(); lock(); } last = performance.now(); }
function menu() { paused = false; game.mode = 'menu'; game.reset(0, false); game.p.d = 260 + tour * STAGE; game.p.x = riverC(game.p.d); game.p.inv = 0; fade = 0; stages(); body.dataset.ui = 'menu'; }
function stages() { const box = $('stages'); box.innerHTML = ''; const max = Q.has('all') ? N - 1 : Math.min(N - 1, game.maxStage); $('stagesWrap').hidden = !max; if (from > max) from = 0; $('stName').textContent = `${from + 1}. ${BIOMES[from].name}`; for (let i = 0; i < N; i++) { const b = document.createElement('button'); b.textContent = i + 1; b.title = i <= max ? BIOMES[i].name : 'Zatím zamčeno'; b.setAttribute('aria-label', `${i + 1}. ${b.title}`); b.disabled = i > max; b.setAttribute('aria-pressed', i === from); b.onclick = () => { from = i; stages(); snd.play('ui'); }; box.append(b); } $('best').textContent = game.best ? 'Osobní rekord ' + game.best.toLocaleString('cs-CZ') : ''; }
$('start').onclick = $('again').onclick = start; $('resume').onclick = () => pause(false); $('quit').onclick = $('toMenu').onclick = menu; $('pauseBtn').onclick = () => pause(); $('snd').onclick = () => { snd.start(); setMute(!snd.muted); };
$('q').onchange = (e) => setQuality(e.target.value, true); $('inv').checked = inv; $('inv').onchange = (e) => { inv = e.target.checked; store.set('inv', inv ? '1' : '0'); }; { const S = [...document.querySelectorAll('[data-sens]')]; for (const el of S) { const k = el.dataset.sens; el.value = sens[k]; el.oninput = () => { sens[k] = +el.value; store.set(k === 'pad' ? 'psens' : 'sens', sens[k]); for (const o of S) if (o.dataset.sens === k) o.value = sens[k]; }; } } $('fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (game.mode === 'play' && !Q.has('bot')) pause(true); snd.c?.suspend(); } else if (snd.c) snd.c.resume(); });

/* ---------- smyčka ---------- */
let last = performance.now(), tour = +(Q.get('tour') ?? 0), tick = 0;
let flash = 0, nextFlash = 2, again = false, thunder = 0; const WHITE = new THREE.Color('#dfe8ff');
function step(dt) {
  U.uTime.value += dt; game.update(dt, gather(dt)); const p = game.p;
  if (game.mode === 'menu') { const l = p.d - tour * STAGE; if (l > 3300) { fade -= dt * 2.4; if (fade <= 0) { tour = (tour + 1) % N; p.d = tour * STAGE + 900; p.x = riverC(p.d); p.vx = 0; game.cam.x = p.x; game.trL.clear(); game.trR.clear(); game.wake.clear(); fx.clear(); world.update(p.d, Infinity); fade = 0; } } else fade = Math.min(1, fade + dt * 1.2); } else fade = Math.min(1, fade + dt * 1.6);
  updateLook(p.d); world.update(p.d);
  for (const f of world.falls) { const a = f.d - p.d; if (a > -20 && a < 520 && Math.random() < dt * 9) fx.sm(f.x + (Math.random() - 0.5) * 6, 1, -f.d + (Math.random() - 0.5) * f.w * 1.5, (riverC(f.d) - f.x) * 0.1, 5, 0, 2, 5, 17, [1.4, 1.4, 1.4], 0.34, { in: 0.2 }); }
  fx.update(dt, look); { const B = BIOMES[biomeIndex(Math.floor(Math.max(0, p.d) / STAGE))]; snd.song = B.music; snd.tr = B.tr; }
  // blesky: krátké dvojité zablesknutí a hrom o chvíli později
  flash *= Math.exp(-9 * dt); if (look.storm > 0.5) { if ((nextFlash -= dt) < 0) { nextFlash = again ? 3 + Math.random() * 6 : 0.13; again = !again; flash = 0.6 + Math.random() * 0.6; if (!again) thunder = 0.5 + Math.random(); } } if (thunder > 0 && (thunder -= dt) <= 0 && game.mode === 'play') snd.play('boom', 0.7); look.env += flash * 2.4; look.sunI += flash * 3; look.hor.lerp(WHITE, flash * 0.25); look.cloudLit.lerp(WHITE, Math.min(1, flash * 0.7)); look.cloudDark.lerp(WHITE, flash * 0.35);
  snd.int += ((game.mode === 'play' ? 0.5 + 0.5 * Math.min(1, p.flow / 80) : 0) - snd.int) * dt * 0.7; snd.engine(game.mode === 'play' && !p.dead, p.boost, p.skim, p.en <= 0);
  if (game.mode === 'play') hud.update(dt, game);
}
const F = new THREE.Vector3(), jetAt = new THREE.Vector3(), hidden = []; renderer.shadowMap.autoUpdate = false;
function draw() {
  const p = game.p, q = QL[quality], shade = !tick || tick % 2 === 1, mirror = !tick || tick % 2 === 0; tick++; // stíny a zrcadlení se střídají po snímcích
  camera.position.copy(game.camPos); camera.up.set(0, 1, 0); camera.lookAt(game.look); camera.rotateZ(game.cam.roll); camera.fov = game.cam.fov + (camera.aspect < 1 ? 14 : 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  U.uSunDir.value.copy(look.sun); U.uSunCol.value.copy(look.sunCol).multiplyScalar(look.sunI * 0.62); U.uFogCol.value.copy(look.fog); U.uFogSun.value.copy(look.fogSun).multiplyScalar(1 + 0.12 * look.sunI * (1 - look.star)); U.uFogP.value.set(look.fogD, look.fogK);
  sun.color.copy(look.sunCol); sun.intensity = look.sunI; // stín se posouvá po celých texelech, aby se nechvěl
  F.set(p.x, 0, -p.d - 125); const tx = 380 / q.sh * 4; F.x = Math.round(F.x / tx) * tx; F.z = Math.round(F.z / tx) * tx; sun.target.position.copy(F); sun.position.copy(look.sun).setY(Math.max(look.sun.y, 0.16)).normalize().multiplyScalar(430).add(F); sun.target.updateMatrixWorld();
  if (shade) jetAt.copy(game.jet.position); U.uLag.value.copy(jetAt).sub(game.jet.position);
  sky.update(p.d, U.uTime.value); renderer.info.reset(); timer.begin();
  hidden.length = 0; hidden.push(fx.amb, game.wake.m); for (const o of world.water) hidden.push(o);
  if (mirror) for (const o of world.treeLayer) { o.geometry = treeGeometry(o.userData.kind, true); if (-o.parent.position.z - p.d > q.trees) hidden.push(o); }
  sky.mirror(true); refl.render(renderer, scene, camera, mirror, game.jet.visible ? 1 - Math.min(1, Math.max(0, (p.y - 45) / 15)) : 0, hidden); sky.mirror(false);
  for (const o of world.treeLayer) o.geometry = treeGeometry(o.userData.kind, -o.parent.position.z - p.d > q.lod);
  sky.prepass(camera, post.w, post.h); renderer.shadowMap.needsUpdate = shade;
  post.render(scene, camera, { boost: p.boost, hurt: p.hurt, fade: paused ? 0.55 : fade, wet: game.mode === 'play' ? p.wet * 0.8 : 0 }); timer.end();
}
function frame(now) {
  requestAnimationFrame(frame); let ms = now - last; last = now; const dt = Math.min(0.05, ms / 1000);
  pollPad(); if (!paused) step(dt); draw(); if (game.mode !== 'over') overAt = now; if (document.pointerLockElement && !playing()) document.exitPointerLock();
  // plynulost: podle času grafiky se jemně mění vnitřní rozlišení
  timer.poll((v) => pacer.gpu(v)); if (!document.hidden && ms < 250 && !Q.has('fix')) pacer.frame(ms, now);
}
/** Předem přeloží shadery a nahraje modely, aby se let nezasekl, když se něco objeví poprvé. */
function warmUp() {
  const g = new THREE.Group(), put = (o) => { o.traverse((q) => { q.frustumCulled = false; }); g.add(o); }; g.position.copy(game.jet.position); g.position.z -= 60; g.scale.setScalar(0.02);
  for (const v of Object.values(GEO)) for (const q of Array.isArray(v) ? v : [v]) if (q?.isBufferGeometry) put(mesh(q)); put(makeHeli()); put(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fallMat));
  const one = (geo, mat) => { const o = new THREE.InstancedMesh(geo, mat, 1); o.setMatrixAt(0, new THREE.Matrix4()); if (mat === leafMaterial) o.setColorAt(0, new THREE.Color(1, 1, 1)); o.castShadow = o.receiveShadow = true; put(o); };
  for (let b = 0; b < N; b++) { put(mesh(GEO.rock[0], rockMat(b))); one(rockGeometry(), rockMat(b)); } for (const k of ['palm', 'broad', 'reed', 'bush', 'pine', 'snowpine', 'dead']) for (const f of [false, true]) one(treeGeometry(k, f), leafMaterial);
  const v = game.volcano, on = v.visible; v.visible = true; scene.add(g); draw(); draw(); scene.remove(g); v.visible = on; g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
}

setMute(snd.muted); from = 0; setQuality(quality); menu();
game.p.d = +(Q.get('d') ?? 420 + tour * STAGE); game.p.x = riverC(game.p.d); updateLook(game.p.d); world.update(game.p.d, Infinity); sky.update(game.p.d, 0, true); step(0.016); diffs(); warmUp();
window.PP = { refl, post, sun, setQuality, pacer, timer, DIFF, riverC, game, inp, mouse, pad, world, look, renderer, scene, camera, step, draw, U, fx, sky, start: (s, k = diff) => { from = s; diff = k; start(); }, set: (k, v) => (game[k] = v) };
draw(); $('load').classList.add('off'); pacer.reset(performance.now(), 2500); requestAnimationFrame((t) => { last = t; frame(t); });
