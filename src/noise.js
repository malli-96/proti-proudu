// Deterministický Perlinův šum – řeka i krajina jsou při každém letu stejné.
export function rng(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
{
  const r = rng(20482), p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a) * 1.5; GY[i] = Math.sin(a) * 1.5; }
}
/** Gradientní šum, přibližně -1..1. S `per` je dlaždicovatelný. */
export function n2(x, y, per = 256) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const X0 = (((x0 % per) + per) % per) & 255, Y0 = (((y0 % per) + per) % per) & 255;
  const X1 = ((X0 + 1) % per) & 255, Y1 = ((Y0 + 1) % per) & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = P[P[X0] + Y0], b = P[P[X1] + Y0], c = P[P[X0] + Y1], d = P[P[X1] + Y1];
  const p = GX[a] * fx + GY[a] * fy, q = GX[b] * (fx - 1) + GY[b] * fy;
  const r = GX[c] * fx + GY[c] * (fy - 1), s = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  return p + (q - p) * u + (r + (s - r) * u - (p + (q - p) * u)) * v;
}
export function fbm(x, y, o = 4) {
  let s = 0, a = 0.55;
  for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.4; a *= 0.5; }
  return s;
}
export function ridge(x, y, o = 4) {
  let s = 0, a = 0.55, w = 1;
  for (let i = 0; i < o; i++) {
    let n = 1 - Math.abs(n2(x, y)) * 1.35; n *= n; s += a * n * w; w = Math.min(1, n * 1.4);
    x = x * 2.05 + 31.7; y = y * 2.05 + 5.3; a *= 0.5;
  }
  return s;
}
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
