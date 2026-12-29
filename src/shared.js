import * as THREE from 'three';
import { n2 } from './noise.js';

/** Uniformy sdílené všemi materiály. */
export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 0.3, -1) }, uSunCol: { value: new THREE.Color() },
  uFogCol: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() }, uFogP: { value: new THREE.Vector2(0.001, 0.01) },
  uNoise: { value: null }, uCheap: { value: 0 }, uLag: { value: new THREE.Vector3() },
};

function noiseTexture(S = 512) {
  const h = new Float32Array(S * S), g = new Float32Array(S * S);
  const oct = (u, v, base, o, off, rid) => {
    let s = 0, a = 0.5, f = base;
    for (let i = 0; i < o; i++) {
      const n = n2(u * f + off, v * f + off, f);
      s += a * (rid ? 1 - Math.abs(n) * 1.5 : n * 0.5 + 0.5); a *= 0.52; f *= 2;
    }
    return s;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    h[y * S + x] = oct(u, v, 6, 6, 0, true) * 0.65 + oct(u, v, 16, 4, 0, false) * 0.35;
    g[y * S + x] = oct(u, v, 4, 6, 0, false);
  }
  const norm = (a) => { let lo = 1e9, hi = -1e9; for (const q of a) { lo = Math.min(lo, q); hi = Math.max(hi, q); } for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo); };
  norm(h); norm(g);
  const D = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, X = (x + 1) % S, Y = (y + 1) % S, W = (x + S - 1) % S, Z = (y + S - 1) % S;
    const dx = (h[y * S + W] - h[y * S + X]) * 7, dy = (h[Z * S + x] - h[Y * S + x]) * 7;
    D[i * 4] = Math.max(0, Math.min(255, dx * 127 + 128)); D[i * 4 + 1] = Math.max(0, Math.min(255, dy * 127 + 128));
    D[i * 4 + 2] = h[i] * 255; D[i * 4 + 3] = g[i] * 255;
  }
  const t = new THREE.DataTexture(D, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
export function initShared() { U.uNoise.value = noiseTexture(); }

export const FOG_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uFogCol; uniform vec3 uFogSun; uniform vec2 uFogP;
float fogAmount(vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v); float ry=v.y/d; float k=uFogP.y;
  float a=uFogP.x*exp(-max(cameraPosition.y,0.)*k);
  float x=ry*k*d; float t=abs(x)<1e-3?d:d*(1.-exp(-clamp(x,-6.,40.)))/x;
  return clamp(max(1.-exp(-a*t),smoothstep(1350.,2000.,d)),0.,1.);
}
vec3 fogColor3(vec3 rd){ float s=max(dot(rd,uSunDir),0.); return mix(uFogCol,uFogSun,min(1.,pow(s,5.)*.85)); }
vec3 applyFog(vec3 c, vec3 wp){ return mix(c, fogColor3(normalize(wp-cameraPosition)), fogAmount(wp)); }
`;

/**
 * Přidá standardnímu materiálu společnou mlhu a vlastní kusy GLSL.
 * opt: lag (materiál letounu, který se hýbe s kamerou), key, vPars, vMain, fPars, fColor, fRough, fNormal, fEmis, fEnd, noFlip
 */
export function patch(mat, opt = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, opt.uniforms || {});
    s.vertexShader = 'varying vec3 vWPos; varying vec3 vWNor;\nuniform float uTime;\n' + (opt.vPars || '') + '\n' + s.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${opt.vMain || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp_=vec4(transformed,1.); vec3 wn_=objectNormal;
        #ifdef USE_INSTANCING
          wp_=instanceMatrix*wp_; wn_=mat3(instanceMatrix)*wn_;
        #endif
        vWPos=(modelMatrix*wp_).xyz; vWNor=normalize(mat3(modelMatrix)*wn_); }`);
    if (opt.lag) s.vertexShader = 'uniform vec3 uLag;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifdef USE_SHADOWMAP\n worldPosition.xyz+=uLag;\n#endif');
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; varying vec3 vWNor; uniform float uTime; uniform sampler2D uNoise;\n${FOG_GLSL}\n${opt.fPars || ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${opt.fEnd || ''}\ngl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWPos);`);
    if (opt.fColor) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${opt.fColor}`);
    if (opt.fRough) f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${opt.fRough}`);
    if (opt.fNormal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${opt.fNormal}`);
    if (opt.fEmis) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${opt.fEmis}`);
    if (opt.noFlip) f = f.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'pp-' + (opt.key || 'base');
  return mat;
}

export const ROCK_GLSL = /* glsl */`
uniform float uCheap;
// Triplanární detail; osy se zanedbatelnou vahou se vůbec nečtou.
vec3 triDetail(vec3 p, vec3 dx, vec3 dy, vec3 n, float k, out float h){
  vec3 w=max(abs(n)-.22,0.); w*=w; w/=w.x+w.y+w.z; h=0.; vec3 o=vec3(0.);
  if(w.x>.02){ vec4 a=textureGrad(uNoise,p.zy,dx.zy,dy.zy); h+=a.b*w.x; o+=w.x*vec3(0.,a.y*2.-1.,a.x*2.-1.); }
  if(w.y>.02){ vec4 a=textureGrad(uNoise,p.xz,dx.xz,dy.xz); h+=a.b*w.y; o+=w.y*vec3(a.x*2.-1.,0.,a.y*2.-1.); }
  if(w.z>.02){ vec4 a=textureGrad(uNoise,p.xy,dx.xy,dy.xy); h+=a.b*w.z; o+=w.z*vec3(a.x*2.-1.,a.y*2.-1.,0.); }
  return k*o;
}
`;
