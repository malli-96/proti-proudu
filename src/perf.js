/** Měří skutečný čas grafické karty. Kde to prohlížeč neumí, vrací `ok = false`. */
export class GpuTimer {
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.ok = !!this.ext; this.wait = []; this.free = []; this.cur = null; }
  begin() { if (!this.ok || this.wait.length > 6) return; this.cur = this.free.pop() || this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.cur); }
  end() { if (!this.cur) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.wait.push(this.cur); this.cur = null; }
  poll(out) {
    const gl = this.gl; if (!this.ok || !this.wait.length) return; const bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.wait.shift(), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.free.push(q); if (!bad && v > 0.2 && v < 300) out(v); }
  }
}
const MIN = 0.6, WIN = 60, LATE = 21;
/**
 * Hlídá plynulost: když se snímky opožďují proti 60 Hz, ubere vnitřní rozlišení, a když je klid, zkusí ho vrátit.
 * Rozhodují skutečné rozestupy snímků. Čas GPU jen určuje velikost kroku, protože úsporný takt ho umí nafouknout.
 * Pokud ubírání nepomáhá, brzdí něco jiného (třeba prohlížeč omezený na 30 Hz) a vrátí se plná ostrost.
 * `set(k)` nastaví rozlišení, `worse()` zkusí nižší kvalitu, když samo rozlišení nestačí.
 */
export class Pacer {
  constructor(set, worse) { Object.assign(this, { set, worse, k: 1, a: [], g: [], calm: 0, wait: 5, warm: 0, from: 0, cap: 0, raised: false }); }
  reset(now, ms = 1500) { this.a.length = this.g.length = 0; this.warm = now + ms; }
  /** Nová kvalita nebo velikost okna: začít s čistým štítem. */
  fresh(now) { this.k = 1; this.calm = this.from = this.cap = 0; this.wait = 5; this.raised = false; this.reset(now); }
  to(k, now) { this.k = Math.round(Math.max(MIN, Math.min(1, k)) * 40) / 40; this.set(this.k); this.reset(now, 400); }
  gpu(v) { if (this.g.length < 200) this.g.push(v); }
  frame(ms, now) {
    if (now < this.warm) { this.g.length = 0; return; } this.a.push(ms); if (this.a.length < WIN) return;
    const avg = this.a.reduce((x, y) => x + y) / WIN, late = this.a.filter((v) => v > LATE).length / WIN, gpu = this.g.length > 9 ? this.g.sort((x, y) => x - y)[Math.floor(this.g.length * 0.8)] : 0; this.a.length = this.g.length = 0;
    if (this.cap) { if (avg > this.cap * 1.2 && this.k === 1) this.to(MIN, now); if (avg > this.cap * 0.85) return; this.cap = 0; }
    if (late > 0.1) {
      this.calm = 0; if (this.raised) { this.raised = false; this.wait = Math.min(60, this.wait * 2); }
      if (!this.from) this.from = avg; const idle = gpu && gpu < 11.5;
      if (this.k <= MIN || (idle && this.k < 1)) {
        if (idle || avg > this.from * 0.93) { this.cap = avg; this.from = 0; this.to(1, now); } else if (this.k <= MIN && late > 0.3) { this.worse(now); }
      } else this.to(this.k - (gpu ? Math.max(0.05, Math.min(0.25, (gpu - 12.5) * 0.028)) : 0.1), now);
    } else if (late < 0.02) { this.from = 0; if (this.k < 1 && ++this.calm >= (gpu && gpu < 10 ? 3 : this.wait)) { this.calm = 0; this.raised = true; this.to(this.k + 0.05, now); } else if (this.raised && this.calm > 2) this.raised = false; }
  }
}
