import * as THREE from 'three';
import { initShared, U } from './shared.js';
import { updateLook, look, BIOMES, STAGE, biomeIndex } from './biomes.js';
import { makeSky } from './sky.js';
import { Reflection } from './water.js';
import { Post } from './post.js';
import { initNature } from './nature.js';
import { World, riverC } from './world.js';
import { initModels, GEO, modelMat } from './models.js';
import { FX, Birds } from './fx.js';
import { Sound } from './audio.js';
import { HUD } from './hud.js';
import { Game } from './game.js';

const $ = (i) => document.getElementById(i), Q = new URLSearchParams(location.search), body = document.body;
const store = { get: (k, d) => localStorage.getItem('pp_' + k) ?? d, set: (k, v) => localStorage.setItem('pp_' + k, v) };
const touch = matchMedia('(pointer:coarse)').matches; if (touch) body.classList.add('touch');

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) { body.dataset.ui = 'nogl'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false; renderer.setClearColor(0x000000, 1);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.6, 5000);
initShared(); initNature(); initModels();
const sun = new THREE.DirectionalLight('#fff', 4); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 190, bottom: -190, near: 10, far: 900 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.9; scene.add(sun, sun.target);
const sky = makeSky(renderer, scene), refl = new Reflection(512), post = new Post(renderer), world = new World(scene), fx = new FX(scene, GEO.debris, modelMat), birds = new Birds(scene), snd = new Sound(), hud = new HUD(camera);
{ const n = GEO.debris.attributes.position.count, c = new Float32Array(n * 3).fill(0.12), m = new Float32Array(n * 3); for (let i = 0; i < n; i++) m.set([0, 0.5, 0.6], i * 3); GEO.debris.setAttribute('color', new THREE.BufferAttribute(c, 3)); GEO.debris.setAttribute('aM', new THREE.BufferAttribute(m, 3)); }
const game = new Game(scene, fx, birds, snd, hud);

/* ---------- kvalita ---------- */
const QL = {
  low: { px: 0.8, refl: 0.3, sh: 1024, veg: 0.4, msaa: 0, trees: 0 }, medium: { px: 1, refl: 0.4, sh: 2048, veg: 0.7, msaa: 2, trees: 320 }, high: { px: 1.5, refl: 0.55, sh: 3072, veg: 1, msaa: 4, trees: 800 },
};
let auto = !Q.get('q') && !store.get('q', ''), quality = Q.get('q') || store.get('q', touch ? 'low' : 'high'), scale = 1; if (!QL[quality]) quality = 'high';
function resize() {
  const q = QL[quality], pr = Math.min(devicePixelRatio || 1, q.px) * scale, w = Math.max(2, Math.round(innerWidth * pr)), h = Math.max(2, Math.round(innerHeight * pr));
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h); refl.setSize(w * q.refl, h * q.refl); camera.aspect = w / h; game.narrow = w < h; camera.updateProjectionMatrix(); fx.amb.material.uniforms.uPx.value = h;
}
function setQuality(k, user) { quality = k; if (user) { auto = false; store.set('q', k); } const q = QL[k]; post.setSamples(q.msaa); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.mapSize.set(q.sh, q.sh); scale = 1; if (world.veg !== q.veg) { world.veg = q.veg; world.reset(); world.update(game.p.d, 99); } resize(); $('q').value = k; }
addEventListener('resize', resize);

/* ---------- ovládání ---------- */
const K = {}, inp = { x: 0, y: 0, fire: false, boost: false, rocket: false }, mouse = { on: false, x: 0, y: 0, l: false }, tch = { id: null, x0: 0, y0: 0, x: 0, y: 0, boost: false }; let inv = store.get('inv', '0') === '1';
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return; if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && game.mode === 'play') e.preventDefault(); if (e.repeat) return; K[e.code] = 1; mouse.on = mouse.on && !/^(Arrow|Key[WASD])/.test(e.code);
  if (e.code === 'KeyX' || e.code === 'ControlLeft' || e.code === 'ControlRight') inp.rocket = true; if (e.code === 'KeyP' || e.code === 'Escape') pause(); if (e.code === 'KeyM') setMute(!snd.muted);
});
addEventListener('keyup', (e) => (K[e.code] = 0)); addEventListener('blur', () => { for (const k in K) K[k] = 0; mouse.l = false; if (game.mode === 'play' && !paused && !Q.has('bot')) pause(true); });
const cv = $('gl'); cv.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) mouse.on = true; mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = (e.clientY / innerHeight) * 2 - 1; } else if (e.pointerId === tch.id) { tch.x = Math.max(-1, Math.min(1, (e.clientX - tch.x0) / 62)); tch.y = Math.max(-1, Math.min(1, (e.clientY - tch.y0) / 62)); $('stick').style.transform = `translate(${tch.x0}px,${tch.y0}px)`; $('knob').style.transform = `translate(${tch.x * 40}px,${tch.y * 40}px)`; } });
cv.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') { if (e.button === 0) mouse.l = true; if (e.button === 2) inp.rocket = true; } else if (tch.id === null) { Object.assign(tch, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 }); $('stick').style.transform = `translate(${e.clientX}px,${e.clientY}px)`; $('stick').classList.add('on'); $('knob').style.transform = ''; } });
const pu = (e) => { if (e.pointerType === 'mouse') { if (e.button === 0) mouse.l = false; } else if (e.pointerId === tch.id) { tch.id = null; tch.x = tch.y = 0; $('stick').classList.remove('on'); } }; addEventListener('pointerup', pu); addEventListener('pointercancel', pu);
$('tR').addEventListener('pointerdown', () => (inp.rocket = true)); $('tB').addEventListener('pointerdown', () => (tch.boost = true)); for (const v of ['pointerup', 'pointercancel', 'pointerleave']) $('tB').addEventListener(v, () => (tch.boost = false));
let padB = 0, padS = 0;
function gather() {
  let x = (K.ArrowRight || K.KeyD ? 1 : 0) - (K.ArrowLeft || K.KeyA ? 1 : 0), y = (K.ArrowUp || K.KeyW ? 1 : 0) - (K.ArrowDown || K.KeyS ? 1 : 0), fire = !!(K.Space || mouse.l), boost = !!(K.ShiftLeft || K.ShiftRight);
  const dz = (v, k) => (Math.abs(v) < k ? 0 : (v - Math.sign(v) * k) / (1 - k));
  if (!x && !y && mouse.on && !touch) { x = Math.max(-1, Math.min(1, dz(mouse.x, 0.05) * 1.7)); y = Math.max(-1, Math.min(1, -dz(mouse.y, 0.06) * 1.7)); }
  if (tch.id !== null) { x = tch.x; y = -tch.y; } if (touch) { fire = true; boost ||= tch.boost; }
  const g = navigator.getGamepads && [...navigator.getGamepads()].find(Boolean); if (g) { const a = dz(g.axes[0] || 0, 0.14), b = dz(g.axes[1] || 0, 0.14); if (a || b) { x = a; y = -b; } const B = (i) => g.buttons[i] && g.buttons[i].pressed; fire ||= B(0) || B(7); boost ||= B(1) || B(6); const r = B(2) || B(5); if (r && !padB) inp.rocket = true; padB = r; const s = B(9); if (s && !padS) { if (game.mode === 'play') pause(); else start(); } padS = s; }
  inp.x = x; inp.y = inv ? -y : y; inp.fire = fire; inp.boost = boost; return inp;
}

/* ---------- nabídky ---------- */
let paused = false, from = 0, fade = 0;
function setMute(m) { snd.mute(m); $('snd').textContent = m ? 'Zvuk vypnutý' : 'Zvuk zapnutý'; }
function start() { snd.start(); snd.play('ui'); inp.rocket = false; paused = false; fade = 0; game.play(from); world.update(game.p.d, 99); body.dataset.ui = 'play'; document.activeElement?.blur(); }
function pause(v) { if (game.mode !== 'play') return; paused = v ?? !paused; body.dataset.ui = paused ? 'pause' : 'play'; if (paused) $('resume').focus(); last = performance.now(); }
function menu() { paused = false; game.mode = 'menu'; game.reset(0, false); game.p.d = 260 + tour * STAGE; game.p.x = riverC(game.p.d); game.p.inv = 0; fade = 0; stages(); body.dataset.ui = 'menu'; }
function stages() { const box = $('stages'); box.innerHTML = ''; const max = Q.has('all') ? 4 : Math.min(4, game.maxStage); $('stagesWrap').hidden = !max; if (from > max) from = 0; for (let i = 0; i <= max; i++) { const b = document.createElement('button'); b.textContent = BIOMES[i].name; b.setAttribute('aria-pressed', i === from); b.onclick = () => { from = i; stages(); snd.play('ui'); }; box.append(b); } $('best').textContent = game.best ? 'Osobní rekord ' + game.best.toLocaleString('cs-CZ') : ''; }
$('start').onclick = $('again').onclick = start; $('resume').onclick = () => pause(false); $('quit').onclick = $('toMenu').onclick = menu; $('pauseBtn').onclick = () => pause(); $('snd').onclick = () => { snd.start(); setMute(!snd.muted); };
$('q').onchange = (e) => setQuality(e.target.value, true); $('inv').checked = inv; $('inv').onchange = (e) => { inv = e.target.checked; store.set('inv', inv ? '1' : '0'); }; $('fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (game.mode === 'play' && !Q.has('bot')) pause(true); snd.c?.suspend(); } else if (snd.c) snd.c.resume(); });

/* ---------- smyčka ---------- */
let last = performance.now(), tour = +(Q.get('tour') ?? 0), hold = 0, before = 0, capped = 0, warm = performance.now() + 3500; const win = [];
function step(dt) {
  U.uTime.value += dt; game.update(dt, gather()); const p = game.p;
  if (game.mode === 'menu') { const l = p.d - tour * STAGE; if (l > 3300) { fade -= dt * 2.4; if (fade <= 0) { tour = (tour + 1) % 5; p.d = tour * STAGE + 900; p.x = riverC(p.d); p.vx = 0; game.cam.x = p.x; game.trL.clear(); game.trR.clear(); game.wake.clear(); fx.clear(); world.update(p.d, 99); fade = 0; } } else fade = Math.min(1, fade + dt * 1.2); } else fade = Math.min(1, fade + dt * 1.6);
  updateLook(p.d); world.update(p.d, 1);
  for (const f of world.falls) { const a = f.d - p.d; if (a > -20 && a < 520 && Math.random() < dt * 9) fx.sm(f.x + (Math.random() - 0.5) * 6, 1, -f.d + (Math.random() - 0.5) * f.w * 1.5, (riverC(f.d) - f.x) * 0.1, 5, 0, 2, 5, 17, [1.4, 1.4, 1.4], 0.34, { in: 0.2 }); }
  fx.update(dt, look); snd.song = biomeIndex(Math.floor(Math.max(0, p.d) / STAGE)); snd.int += ((game.mode === 'play' ? 0.5 + 0.5 * Math.min(1, p.flow / 80) : 0) - snd.int) * dt * 0.7; snd.engine(game.mode === 'play' && !p.dead, p.boost, p.skim, p.en <= 0);
  if (game.mode === 'play') hud.update(dt, game);
}
const F = new THREE.Vector3(); let tick = 0; renderer.shadowMap.autoUpdate = false;
function draw() {
  const p = game.p, q = QL[quality]; tick++; renderer.shadowMap.needsUpdate = !(tick & 1); camera.position.copy(game.camPos); camera.up.set(0, 1, 0); camera.lookAt(game.look); camera.rotateZ(game.cam.roll); const portrait = camera.aspect < 1 ? 14 : 0; camera.fov = game.cam.fov + portrait; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  U.uSunDir.value.copy(look.sun); U.uSunCol.value.copy(look.sunCol).multiplyScalar(look.sunI * 0.62); U.uFogCol.value.copy(look.fog); U.uFogSun.value.copy(look.fogSun).multiplyScalar(1 + 0.12 * look.sunI * (1 - look.star)); U.uFogP.value.set(look.fogD, look.fogK);
  sun.color.copy(look.sunCol); sun.intensity = look.sunI; // stín se posouvá po celých texelech, aby se nechvěl
  F.set(p.x, 0, -p.d - 125); const tx = 380 / q.sh * 4; F.x = Math.round(F.x / tx) * tx; F.z = Math.round(F.z / tx) * tx; sun.target.position.copy(F); sun.position.copy(look.sun).setY(Math.max(look.sun.y, 0.16)).normalize().multiplyScalar(430).add(F); sun.target.updateMatrixWorld();
  sky.update(p.d, U.uTime.value); renderer.info.reset();
  const hide = scene.userData.hide || (scene.userData.hide = [fx.amb, game.wake.m]); const wat = []; for (const c of world.chunks.values()) for (const o of c.group.children) if (o.name === 'water') wat.push(o); refl.render(renderer, scene, camera, [...hide, ...wat, ...world.treeLayer.filter((m) => -m.parent.position.z - p.d > q.trees)]);
  post.render(scene, camera, { boost: p.boost, hurt: p.hurt, fade: paused ? 0.55 : fade, wet: game.mode === 'play' ? p.wet * 0.8 : 0 });
}
function frame(now) {
  requestAnimationFrame(frame); let ms = now - last; last = now; const dt = Math.min(0.05, ms / 1000);
  if (!paused) step(dt); draw();
  // plynulost: když snímky nestíhají, sníží se rozlišení
  if (now < warm || ms > 250 || document.hidden) return;
  win.push(ms); if (win.length < 60) return;
  const a = win.sort((x, y) => x - y)[30]; win.length = 0; hold--;
  // když nižší rozlišení nepomohlo, brzdí něco jiného (např. omezení na 30 Hz): vrátit ostrost a dál neubírat
  if (before && a > before * 0.93) { before = 0; capped = a; scale = 1; resize(); return; }
  before = 0; if (capped && a < capped * 1.15) return;
  if (auto && a > 23 && game.mode === 'menu' && quality !== 'low' && scale < 0.8) { setQuality(quality === 'high' ? 'medium' : 'low'); warm = now + 1500; }
  else if (a > 21 && scale > 0.5) { before = a; scale = Math.max(0.5, scale * 0.78); resize(); hold = 14; }
  else if (a < 13.5 && scale < 1 && hold < 0) { scale = Math.min(1, scale * 1.1); resize(); hold = 8; }
}

setMute(snd.muted); from = 0; setQuality(quality); menu();
game.p.d = +(Q.get('d') ?? 420 + tour * STAGE); game.p.x = riverC(game.p.d); updateLook(game.p.d); world.update(game.p.d, 99); sky.update(game.p.d, 0, true); step(0.016);
window.PP = { game, world, look, renderer, scene, camera, step, draw, U, fx, sky, start: (s) => { from = s; start(); }, set: (k, v) => (game[k] = v) };
draw(); $('load').classList.add('off'); requestAnimationFrame((t) => { last = t; frame(t); });
