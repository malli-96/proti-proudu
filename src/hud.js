import * as THREE from 'three';
import { RADAR, STAGE, BIOMES, N, biomeIndex } from './biomes.js';
const $ = (i) => document.getElementById(i), fmt = (n) => Math.floor(n).toLocaleString('cs-CZ');
export class HUD {
  constructor(camera) { this.cam = camera; this.pops = []; this.v = new THREE.Vector3(); this.c = {}; this.sayT = 0; this.titT = 0; $('ticks').innerHTML = BIOMES.map(() => '<i></i>').join(''); $('radarLine').style.bottom = (RADAR / 112) * 100 + '%'; }
  set(id, v) { if (this.c[id] !== v) { this.c[id] = v; $(id).textContent = v; } }
  css(id, k, v) { const q = id + k; if (this.c[q] !== v) { this.c[q] = v; $(id).style.setProperty(k, v); } }
  cls(id, k, on) { const q = id + '.' + k; if (this.c[q] !== on) { this.c[q] = on; $(id).classList.toggle(k, on); } }
  say(t) { $('say').textContent = t; $('say').classList.add('on'); this.sayT = 3; }
  title(a, b) { $('titA').textContent = a; $('titB').textContent = b; $('title').classList.remove('on'); void $('title').offsetWidth; $('title').classList.add('on'); }
  pop(t, x, y, z) { if (this.pops.length > 9) this.pops.shift().e.remove(); const e = document.createElement('b'); e.textContent = t; $('pops').append(e); for (const o of this.pops) if (o.t < 0.5 && Math.abs(o.x - x) < 22) y = Math.max(y, o.y + 7); this.pops.push({ e, x, y, z, t: 0 }); }
  proj(x, y, z) { const v = this.v.set(x, y, z).project(this.cam); return v.z < 1 ? [(v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight] : null; }
  update(dt, g) {
    const p = g.p; this.set('score', fmt(g.score)); this.set('mult', '×' + g.mult); this.css('flow', '--v', ((p.flow % 14) / 14 * (g.mult < 8 ? 1 : 0) + (g.mult >= 8 ? 1 : 0)).toFixed(2)); this.cls('flow', 'max', g.mult >= 8);
    this.css('alt', '--y', (p.y / 112).toFixed(3)); this.set('altN', Math.round(p.y) + ' m'); this.cls('alt', 'seen', p.y > RADAR); this.cls('alt', 'drink', p.skim > 0.05); this.css('radarLine', '--r', g.radar.toFixed(2));
    this.css('energy', '--v', (p.en / 100).toFixed(3)); this.cls('energy', 'low', p.en < 25); this.cls('energy', 'fill', p.skim > 0.05); this.css('hull', '--v', (p.hull / 100).toFixed(3)); this.cls('hull', 'low', p.hull < 35);
    this.set('rk', String(p.rk)); const s = biomeIndex(g.stage), k = (s + Math.min(1, Math.max(0, p.d / STAGE - g.stage))) / N; this.css('prog', '--v', k.toFixed(3)); if (this.c.st !== s) { this.c.st = s; [...$('ticks').children].forEach((e, i) => e.classList.toggle('done', i < s)); }
    const D = g.dam; this.set('dist', D && !D.passed ? `Přehrada ${fmt(Math.max(0, Math.round((D.d - p.d) / 10) * 10))} m${D.open ? ', průrva otevřená' : ''}` : '');
    if ((this.sayT -= dt) < 0) $('say').classList.remove('on');
    const n = g.nose(); for (const [id, l] of [['aim', 420], ['aim2', 130]]) { const a = !p.dead && this.proj(p.x + n.x * l, p.y + n.y * l, -p.d - n.d * l); $(id).style.transform = a ? `translate(${a[0]}px,${a[1]}px)` : 'translate(-99px,-99px)'; } this.cls('aim', 'hot', !!g.hot);
    const e = p.rk > 0 && !p.dead && g.tgt && !g.tgt.gone ? g.tgt : null, q = e && this.proj(e.x, e.y, -e.d); if (q) { const S = Math.max(22, Math.min(120, (e.r * 1500) / (e.d - p.d))); $('lock').style.cssText = `transform:translate(${q[0] - S / 2}px,${q[1] - S / 2}px);width:${S}px;height:${S}px;opacity:1;--h:${Math.max(0, e.hp / e.hp0)}`; } else $('lock').style.opacity = 0;
    for (const o of this.pops) { o.t += dt; const w = this.proj(o.x, o.y + o.t * 9, o.z); o.e.style.cssText = w && o.t < 1.2 ? `transform:translate(${w[0]}px,${w[1]}px) translate(-50%,-50%) scale(${1 + 0.4 * Math.max(0, 1 - o.t * 6)});opacity:${Math.min(1, (1.2 - o.t) * 3)}` : 'opacity:0'; if (o.t > 1.2) o.e.remove(); } this.pops = this.pops.filter((o) => o.t <= 1.2);
  }
  over(g) { $('ovWhy').textContent = g.why || 'Konec letu'; $('ovScore').textContent = fmt(g.score); $('ovKm').textContent = ((g.p.d - g.startStage * STAGE) / 1000).toFixed(1).replace('.', ',') + ' km'; $('ovKills').textContent = g.kills; $('ovStage').textContent = `${biomeIndex(g.stage) + 1} / ${N}` + (g.stage >= N ? ` (${Math.floor(g.stage / N) + 1}. kolo)` : ''); $('ovDiff').textContent = g.df.name; $('ovBest').textContent = g.newBest ? 'Nový osobní rekord' : 'Osobní rekord ' + fmt(g.best); document.body.dataset.ui = 'over'; $('again').focus(); }
}
