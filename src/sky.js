import * as THREE from 'three';
import { U, FOG_GLSL } from './shared.js';
import { look } from './biomes.js';

const SU = {
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uDark: { value: new THREE.Color() },
  uCloud: { value: 0.4 }, uStar: { value: 0 }, uAur: { value: 0 }, uDisc: { value: 1 }, uOff: { value: 0 },
};
// PART 0 = celá obloha (odraz, prostředí), 1 = hladký základ do poloviční textury, 2 = složení základu s ostrým sluncem a hvězdami
const FRAG = /* glsl */`
varying vec3 vDir; uniform float uTime; uniform sampler2D uNoise;
uniform vec3 uZen,uHor,uLit,uDark; uniform float uCloud,uStar,uAur,uDisc,uOff; uniform float uSimple; uniform sampler2D uBase; uniform vec2 uRes;
${FOG_GLSL}
#if PART==0
float cl(vec2 p){ return texture2D(uNoise,p).a*.55+texture2D(uNoise,p*2.7+.31).a*.27+.09; }
#else
float cl(vec2 p){ return texture2D(uNoise,p).a*.55+texture2D(uNoise,p*2.7+.31).a*.27+texture2D(uNoise,p*7.1-.17).b*.18; }
#endif
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 rd=normalize(vDir); float y=max(rd.y,0.);
  float s=max(dot(rd,uSunDir),0.);
  float haze=exp(-y*13.)*.94;
#if PART==2
  vec4 B=texture2D(uBase,gl_FragCoord.xy/uRes); vec3 col=vec3(0.); float occ=1.-B.a/.8;
#else
  vec3 col=mix(uHor,uZen,1.-exp(-y*3.4));
  col=mix(col,uFogSun,.45*pow(s,4.)*exp(-y*2.2));
  float occ=1.;
#endif
  if(uSimple<.5){
#if PART==2
    if(uStar>.01&&rd.y>.02){
      vec3 q=rd*170.; vec3 id=floor(q); float h=hash(id);
      float st=smoothstep(.46,.0,length(fract(q)-.5))*step(.985,h);
      col+=uStar*st*(1.2+1.8*fract(h*913.))*(.7+.3*sin(uTime*3.+h*900.))*mix(vec3(.7,.85,1.),vec3(1.,.85,.7),fract(h*77.))*smoothstep(.02,.25,rd.y)*occ;
    }
#endif
#if PART<2
    if(uStar>.01){
      float mw=texture2D(uNoise,rd.xy*.6+rd.z*.3).a; float band=exp(-pow(dot(rd,normalize(vec3(.75,.35,.45)))*3.2,2.));
      col+=uStar*band*mw*mw*vec3(.10,.12,.22);
    }
    if(uAur>.01 && rd.y>.03){
      vec3 au=vec3(0.); float dn=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5);
      for(int i=0;i<26;i++){
        float fi=(float(i)+dn)/26.; float hh=.55+fi*.62; vec2 q=rd.xz/(rd.y+.10)*hh;
        float n=texture2D(uNoise,q*vec2(.052,.020)+vec2(uTime*.0014,uTime*.0008)).a;
        float n1=texture2D(uNoise,q*vec2(.34,.09)+uTime*.004).a;
        float c=pow(max(0.,1.-abs(n-.5)*8.),2.)*(.2+1.5*n1*n1);
        au+=mix(vec3(.10,1.,.52),vec3(.55,.18,1.),smoothstep(.12,.85,fi))*c*exp(-fi*2.4)*smoothstep(0.,.08,fi);
      }
      col+=uAur*au*.34*smoothstep(.03,.22,rd.y);
    }
#endif
    vec3 sunL=vec3(0.);
#if PART!=1
    float d1=1.-dot(rd,uSunDir); float R=.00028*uDisc*uDisc;
    float disc=1.-smoothstep(R*.88,R,d1);
    vec3 face=vec3(1.); if(uStar>.5){ vec3 r=normalize(cross(uSunDir,vec3(0.,1.,0.))); vec3 u=cross(r,uSunDir); vec2 m=vec2(dot(rd,r),dot(rd,u))*4.; face=vec3(.35+.85*texture2D(uNoise,m+.3).a); }
    sunL=uSunCol*face*disc*mix(9.,1.1,uStar);
    sunL+=uSunCol*(pow(s,900.)*.55+pow(s,90.)*.10)*min(uDisc,1.)*(1.-uStar*.6);
#endif
#if PART<2
    if(rd.y>.005){
      vec2 p=rd.xz/(rd.y+.16)*.105+vec2(uTime*.0009,-uOff);
      float d=cl(p); float lo=.74-uCloud*.52; float dens=smoothstep(lo,lo+.22,d)*smoothstep(.01,.16,rd.y);
      vec2 toS=normalize(uSunDir.xz+1e-4)*.012; float d2=cl(p+toS), d3=cl(p+toS*2.6);
      float lit=clamp(.55+(d-d2)*3.2+(d-d3)*1.8,0.,1.); lit*=1.-.35*dens;
      vec3 cc=mix(uDark,uLit,lit); cc+=uSunCol*pow(s,7.)*(1.-dens)*.55*(1.-uStar*.7);
      cc=mix(cc,col,.18);
      col=mix(col,cc,dens*.94); occ=1.-dens;
    }
#endif
    col+=sunL*(.12+.88*occ);
  }
#if PART==2
  gl_FragColor=vec4(B.rgb+col*(1.-haze),B.a);
#else
  col=mix(col,fogColor3(rd),haze);
  gl_FragColor=vec4(col,(1.-occ)*.8);
#endif
}`;
const VERT = 'varying vec3 vDir; void main(){ vDir=(modelMatrix*vec4(position,0.)).xyz; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(vDir,1.); gl_Position=p.xyww; }';

export function makeSky(renderer, scene) {
  const half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), res = new THREE.Vector2(1, 1), ball = new THREE.SphereGeometry(10, 48, 32);
  const mat = (simple, part) => new THREE.ShaderMaterial({ defines: { PART: part }, uniforms: { ...U, ...SU, uSimple: { value: simple }, uBase: { value: part === 2 ? half.texture : null }, uRes: { value: res } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, blending: THREE.NoBlending });
  const mk = (simple, part = 0) => { const m = new THREE.Mesh(ball, mat(simple, part)); m.frustumCulled = false; return m; };
  const dome = mk(0, 2), sharp = dome.material, whole = mat(0, 0), baseScene = new THREE.Scene(); baseScene.add(mk(0, 1)); dome.renderOrder = 50; scene.add(dome);   // až po neprůhledné krajině, šetří výkon
  // Prostředí pro odlesky a rozptýlené světlo
  const envScene = new THREE.Scene(); envScene.add(mk(1));
  const under = new THREE.Mesh(new THREE.CircleGeometry(8, 24).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new THREE.MeshBasicMaterial({ color: 0x223322 }));
  envScene.add(under);
  const pm = new THREE.PMREMGenerator(renderer);
  let rt = null, last = -1e9, key = '';
  return {
    dome,
    setSize(w, h) { half.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); },
    /** Hladká část oblohy (mraky, polární záře) do poloviční textury. */
    prepass(camera, w, h) { res.set(w, h); const t = renderer.getRenderTarget(); renderer.setRenderTarget(half); renderer.render(baseScene, camera); renderer.setRenderTarget(t); },
    /** Zrcadlový průchod má jinou kameru, potřebuje celou oblohu najednou. */
    mirror(on) { dome.material = on ? whole : sharp; },
    update(d, t, force) {
      SU.uZen.value.copy(look.zen); SU.uHor.value.copy(look.hor); SU.uLit.value.copy(look.cloudLit); SU.uDark.value.copy(look.cloudDark);
      SU.uCloud.value = look.cloud; SU.uStar.value = look.star; SU.uAur.value = look.aurora; SU.uDisc.value = look.disc; SU.uOff.value = d * 0.000012;
      const k = look.i + '|' + look.j + '|' + Math.round(look.t * 40);
      if (force || (k !== key && t - last > 0.7)) {
        key = k; last = t;
        under.material.color.copy(look.fog).lerp(look.deep, 0.5).multiplyScalar(0.55);
        const n = pm.fromScene(envScene, 0.02, 0.1, 50, { size: 128 });
        scene.environment = n.texture; if (rt) rt.dispose(); rt = n;
      }
      scene.environmentIntensity = look.env;
    },
  };
}
