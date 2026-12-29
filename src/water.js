import * as THREE from 'three';
import { U, FOG_GLSL } from './shared.js';
import { look } from './biomes.js';

const WU = { uRefl: { value: null }, uTM: { value: new THREE.Matrix4() }, uReflJ: { value: null }, uTJ: { value: new THREE.Matrix4() }, uJet: { value: 0 }, uDeep: { value: new THREE.Color() }, uShal: { value: new THREE.Color() }, uNight: { value: 0 }, uLava: { value: 0 } };
export const waterMat = new THREE.ShaderMaterial({
  uniforms: { ...U, ...WU }, transparent: true, depthWrite: true,
  vertexShader: /* glsl */`
    attribute float aDepth; varying float vD; varying vec3 vW; varying vec4 vR,vJ; uniform mat4 uTM,uTJ;
    void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vD=aDepth; vR=uTM*w; vJ=uTJ*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */`
    varying float vD; varying vec3 vW; varying vec4 vR,vJ; uniform float uTime,uJet; uniform sampler2D uNoise,uRefl,uReflJ; uniform vec3 uDeep,uShal; uniform float uNight,uLava;
    ${FOG_GLSL}
    vec2 N(vec2 p){ return texture2D(uNoise,p).xy*2.-1.; }
    void main(){
      vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec2 p=vW.xz; float t=uTime;
      vec2 n=N(p*.0065+vec2(0.,t*.010))*.55+N(p*.021+vec2(t*.013,t*.034))*.55+N(p*.071+vec2(-t*.03,t*.062))*.45+N(p*.21+vec2(t*.05,t*.09))*.30;
      float calm=1./(1.+dist*.0022);
      n*=mix(.35,1.,calm);
      vec3 nor=normalize(vec3(n.x*.17,1.,n.y*.17));
      float c=max(dot(nor,V),0.); float F=.025+.975*pow(1.-c,5.); F=min(F,.93);
      vec2 uv=vR.xy/vR.w; vec2 rip=n*vec2(.022,.05)*mix(.5,1.,calm); uv+=rip;
      vec4 R=texture2D(uRefl,clamp(uv,.002,.998));
      vec4 R2=texture2D(uRefl,clamp(uv+vec2(0.,.012),.002,.998));
      vec3 refl=min(mix(R.rgb,R2.rgb,.4),vec3(14.));
      float open=1.-clamp(R.a,0.,1.);
      if(uJet>.01){ vec4 J=texture2D(uReflJ,clamp(vJ.xy/vJ.w+rip,.002,.998)); float k=clamp(J.a,0.,1.)*uJet; refl=mix(refl,min(J.rgb,vec3(14.)),k); open*=1.-k; }
      float dep=max(vD,0.);
      vec3 amb=mix(uFogCol,uSunCol*.10,.3)+.12;
      vec3 body=mix(uShal,uDeep,1.-exp(-dep*.55))*amb*1.5;
      float cr=texture2D(uNoise,p*.013+n*.03).a; body*=.75+.5*cr;
      // prosvícené hřebeny vlnek proti slunci
      body+=uShal*uSunCol*.05*pow(max(dot(-V,uSunDir),0.),3.)*(n.y*.5+.5);
      vec3 H=normalize(V+uSunDir); vec3 ng=normalize(vec3(n.x*.32,1.,n.y*.32));
      float sp=pow(max(dot(ng,H),0.),420.)*5.+pow(max(dot(ng,H),0.),60.)*.10;
      vec3 col=mix(body,refl,F)+uSunCol*sp*open*(1.-uNight*.4);
      // pěna u břehu
      float fn=texture2D(uNoise,p*.055+vec2(t*.012,t*.03)).b*.6+texture2D(uNoise,p*.19-vec2(t*.02,-t*.05)).b*.4;
      float wave=.5+.5*sin(dep*3.4+t*1.7+fn*6.);
      float foam=smoothstep(.62,.95,fn+(1.-smoothstep(0.,1.5,dep))*.55*(.6+.4*wave)-.12);
      foam=max(foam,(1.-smoothstep(.0,.35,dep))*.55);
      vec3 fcol=(uFogCol*.55+uSunCol*.16+.04)*(.7+.5*fn);
      col=mix(col,fcol,foam*.75);
      if(uLava>.01){ float l=texture2D(uNoise,p*.008+vec2(0.,t*.008)).b; float g=smoothstep(.80,.97,l+n.x*.08); col+=vec3(3.,.55,.08)*g*uLava*(.6+.4*sin(t*2.+l*30.)); }
      float a=clamp(smoothstep(0.,1.1,dep)*.75+F+foam,0.,1.);
      a=mix(a,1.,smoothstep(250.,600.,dist));
      gl_FragColor=vec4(applyFog(col,vW),a);
    }`,
});

const A = new THREE.Vector3(), F = new THREE.Vector3(), UP = new THREE.Vector3(), PL = new THREE.Plane(), CP = new THREE.Vector4(), Q4 = new THREE.Vector4(), M = new THREE.Matrix4();
const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: false });
/**
 * Zrcadlový průchod: vykreslí scénu převrácenou pod hladinu.
 * Krajina stačí každý druhý snímek: voda ji čte podle polohy ve světě, takže obraz neuskakuje.
 * Letoun se hýbe s kamerou, proto má vlastní malou texturu (vrstva 1) překreslovanou v každém snímku.
 */
export class Reflection {
  constructor() { this.rt = target(); this.jet = target(); this.cam = new THREE.PerspectiveCamera(); this.jcam = this.cam.clone(); this.jcam.layers.set(1); WU.uRefl.value = this.rt.texture; WU.uReflJ.value = this.jet.texture; this.on = true; }
  setSize(w, h) { this.rt.setSize(Math.max(16, w | 0), Math.max(16, h | 0)); this.jet.setSize(Math.max(16, (w * 0.6) | 0), Math.max(16, (h * 0.6) | 0)); }
  aim(camera) {
    const c = this.cam, e = camera.matrixWorld;
    A.setFromMatrixPosition(e); F.set(0, 0, -1).transformDirection(e); UP.set(0, 1, 0).transformDirection(e); A.y *= -1; F.y *= -1; UP.y *= -1;
    c.position.copy(A); c.up.copy(UP); c.lookAt(A.add(F));
    c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // šikmá ořezová rovina, aby se neodráželo dno
    PL.normal.set(0, 1, 0); PL.constant = -0.05; PL.applyMatrix4(c.matrixWorldInverse); const m = c.projectionMatrix, q = Q4; CP.set(PL.normal.x, PL.normal.y, PL.normal.z, PL.constant);
    q.x = (Math.sign(CP.x) + m.elements[8]) / m.elements[0]; q.y = (Math.sign(CP.y) + m.elements[9]) / m.elements[5]; q.z = -1; q.w = (1 + m.elements[10]) / m.elements[14];
    CP.multiplyScalar(2 / CP.dot(q));
    m.elements[2] = CP.x; m.elements[6] = CP.y; m.elements[10] = CP.z + 1; m.elements[14] = CP.w;
    c.projectionMatrixInverse.copy(m).invert();
  }
  render(renderer, scene, camera, world, jet, hide) {
    WU.uDeep.value.copy(look.deep); WU.uShal.value.copy(look.shallow); WU.uNight.value = look.star; WU.uLava.value = look.lava;
    this.aim(camera); renderer.shadowMap.needsUpdate = false; U.uCheap.value = 1;
    if (jet > 0) {
      const j = this.jcam, c = this.cam; j.position.copy(c.position); j.quaternion.copy(c.quaternion); j.updateMatrixWorld(); j.projectionMatrix.copy(c.projectionMatrix); j.projectionMatrixInverse.copy(c.projectionMatrixInverse);
      WU.uTJ.value.copy(M); renderer.setClearAlpha(0); renderer.setRenderTarget(this.jet); renderer.clear(); renderer.render(scene, j); renderer.setClearAlpha(1);
    }
    WU.uJet.value = jet;
    if (world) {
      WU.uTM.value.copy(M); for (const o of hide) o.visible = false;
      renderer.setRenderTarget(this.rt); renderer.clear(); if (this.on) renderer.render(scene, this.cam); for (const o of hide) o.visible = true;
    }
    renderer.setRenderTarget(null); U.uCheap.value = 0;
  }
}
