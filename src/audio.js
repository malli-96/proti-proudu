/* Veškerý zvuk i hudba vznikají přímo ve WebAudiu, bez souborů. */
const N = (m) => 440 * 2 ** ((m - 69) / 12);
const SONG = [ // akordy, tempo a barva pro jednotlivé krajiny
  { bpm: 104, ch: [[50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 59, 62], [45, 52, 57, 64]], w: 'triangle' },
  { bpm: 116, ch: [[45, 52, 57, 60], [43, 50, 55, 59], [41, 48, 57, 60], [40, 47, 56, 59]], w: 'sawtooth' },
  { bpm: 108, ch: [[44, 51, 59, 63], [40, 47, 56, 59], [47, 54, 59, 63], [42, 49, 58, 61]], w: 'triangle' },
  { bpm: 100, ch: [[48, 55, 62, 63], [44, 51, 60, 63], [41, 48, 56, 63], [43, 50, 58, 62]], w: 'sine' },
  { bpm: 128, ch: [[40, 47, 52, 55], [41, 48, 53, 57], [40, 47, 52, 55], [38, 45, 54, 57]], w: 'sawtooth' },
];
export class Sound {
  constructor() { this.muted = localStorage.getItem('pp_mute') === '1'; this.song = 0; this.tr = 0; this.int = 0; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.c = new AC()); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -12; this.out.connect(lim).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(this.out); this.mus = c.createGain(); this.mus.gain.value = 0.34; this.mus.connect(this.out);
    const L = c.sampleRate * 2, b = (this.nb = c.createBuffer(1, L, c.sampleRate)), D = b.getChannelData(0); for (let i = 0; i < L; i++) D[i] = Math.random() * 2 - 1;
    // dozvuk
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 2.6); }
    const cv = c.createConvolver(); cv.buffer = ir; this.rev = c.createGain(); this.rev.gain.value = 0.4; this.rev.connect(cv).connect(this.out);
    // motor, voda, vítr
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.sfx); s.start(0, Math.random()); return { f: fl.frequency, g: g.gain }; };
    this.eng = loop('bandpass', 300, 0.7); this.wat = loop('highpass', 1800, 0.4); this.rum = loop('lowpass', 120, 0.8);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 74; const of = c.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 320; const og = c.createGain(); og.gain.value = 0; o.connect(of).connect(og).connect(this.sfx); o.start(); this.hum = { f: o.frequency, g: og.gain };
    this.next = c.currentTime + 0.1; this.step = 0; setInterval(() => this.tick(), 60);
  }
  mute(m) { this.muted = m; localStorage.setItem('pp_mute', m ? '1' : '0'); if (this.c) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.c.currentTime, 0.05); }
  engine(on, boost, skim, dead) {
    if (!this.c) return; const t = this.c.currentTime, s = (p, v) => p.setTargetAtTime(v, t, 0.12), k = on ? (dead ? 0.15 : 1) : 0;
    s(this.eng.g, k * (0.10 + boost * 0.14)); s(this.eng.f, 340 + boost * 520); s(this.hum.g, k * 0.045); s(this.hum.f, 70 + boost * 34); s(this.rum.g, k * (0.22 + boost * 0.4)); s(this.wat.g, on ? skim * 0.16 : 0);
  }
  noise(t, dur, v, f0, f1, type = 'lowpass', q = 0.8) { const c = this.c, s = c.createBufferSource(); s.buffer = this.nb; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f).connect(g).connect(this.sfx); g.connect(this.rev); s.start(t, Math.random() * 1.5, dur + 0.05); }
  tone(t, dur, v, f0, f1, type = 'sine', out = this.sfx, wet = 0.3) { const c = this.c, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(out); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.rev); } o.start(t); o.stop(t + dur + 0.05); }
  play(n, k = 1) {
    if (!this.c || this.muted) return; const t = this.c.currentTime;
    if (n === 'gun') { this.noise(t, 0.07, 0.13, 3800, 700, 'bandpass', 0.9); this.tone(t, 0.06, 0.07, 520, 130, 'square', this.sfx, 0); }
    else if (n === 'boom') { this.noise(t, 0.9 + k * 0.7, Math.min(0.9, 0.42 * k + 0.15), 2400, 50); this.tone(t, 0.7, 0.45 * Math.min(1.4, k), 110, 28); }
    else if (n === 'hit') this.noise(t, 0.08, 0.16, 5200, 1700, 'bandpass', 3);
    else if (n === 'hurt') { this.noise(t, 0.35, 0.6, 1400, 120); this.tone(t, 0.3, 0.3, 190, 50, 'sawtooth'); }
    else if (n === 'rocket') { this.noise(t, 0.9, 0.42, 700, 3600, 'bandpass', 0.7); }
    else if (n === 'pick') [0, 4, 7, 12].forEach((s, i) => this.tone(t + i * 0.055, 0.35, 0.14, N(74 + s), N(74 + s), 'triangle'));
    else if (n === 'arch') [0, 7, 12].forEach((s, i) => this.tone(t + i * 0.07, 0.5, 0.12, N(69 + s), N(69 + s)));
    else if (n === 'warn') { this.tone(t, 0.09, 0.13, 1350, 1350, 'square', this.sfx, 0.1); this.tone(t + 0.13, 0.09, 0.13, 1350, 1350, 'square', this.sfx, 0.1); }
    else if (n === 'stage') [0, 5, 7, 12, 19].forEach((s, i) => this.tone(t + i * 0.09, 1.2, 0.12, N(57 + s), N(57 + s), 'triangle', this.sfx, 0.8));
    else if (n === 'ui') this.tone(t, 0.08, 0.08, 880, 1200, 'triangle');
  }
  tick() {
    const c = this.c; if (!c || c.state !== 'running') return; if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) {
      const S = SONG[this.song], s = this.step, t = this.next, bar = Math.floor(s / 16) % 4, ch = S.ch[bar].map((n) => n + this.tr), i = s % 16, k = this.int, m = this.mus;
      if (i === 0) for (const n of ch) { for (const dt of [-0.6, 0.6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = N(n) + dt; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620 + k * 900, t + 1); f.frequency.linearRampToValueAtTime(260, t + 2.3); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.5); g.gain.linearRampToValueAtTime(0, t + (60 / S.bpm) * 4.4); o.connect(f).connect(g).connect(m); g.connect(this.rev); o.start(t); o.stop(t + (60 / S.bpm) * 4.5); } }
      const a = ch[[0, 2, 1, 3, 2, 1, 3, 2][(i + bar * 3) % 8]] + (i % 4 === 2 ? 24 : 12); if (i % 2 === 0 || k > 0.45) this.tone(t, 0.28, 0.07 + 0.03 * k, N(a), N(a), S.w === 'sawtooth' ? 'triangle' : S.w, m, 0.5);
      if (k > 0.1) { if (i % 4 === 0) this.tone(t, 0.18, 0.5, 130, 42, 'sine', m, 0); if ([0, 3, 6, 8, 11, 14].includes(i)) this.tone(t, 0.2, 0.2, N(ch[0] - 12), N(ch[0] - 12), 'triangle', m, 0); }
      if (k > 0.35) { if (i % 2) this.hat(t, 0.035); if (i === 4 || i === 12) this.hat(t, 0.16, 1500); }
      this.next += 60 / S.bpm / 4; this.step++;
    }
  }
  hat(t, v, f = 7500) { const c = this.c, s = c.createBufferSource(); s.buffer = this.nb; const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = f; const g = c.createGain(), d = f < 3000 ? 0.16 : 0.05; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(h).connect(g).connect(this.mus); s.start(t, Math.random(), d + 0.02); }
}
