import * as THREE from 'three';
import { U, FOG_GLSL } from './shared.js';
import { look } from './biomes.js';

const WU = { uRefl: { value: null }, uTM: { value: new THREE.Matrix4() }, uDeep: { value: new THREE.Color() }, uShal: { value: new THREE.Color() }, uNight: { value: 0 }, uLava: { value: 0 } };
export const waterMat = new THREE.ShaderMaterial({
  uniforms: { ...U, ...WU }, transparent: true, depthWrite: true,
  vertexShader: /* glsl */`
    attribute float aDepth; varying float vD; varying vec3 vW; varying vec4 vR; uniform mat4 uTM;
    void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vD=aDepth; vR=uTM*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */`
    varying float vD; varying vec3 vW; varying vec4 vR; uniform float uTime; uniform sampler2D uNoise,uRefl; uniform vec3 uDeep,uShal; uniform float uNight,uLava;
    ${FOG_GLSL}
    vec2 N(vec2 p){ return texture2D(uNoise,p).xy*2.-1.; }
    void main(){
      vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec2 p=vW.xz; float t=uTime;
      vec2 n=N(p*.0065+vec2(0.,t*.010))*.55+N(p*.021+vec2(t*.013,t*.034))*.55+N(p*.071+vec2(-t*.03,t*.062))*.45+N(p*.21+vec2(t*.05,t*.09))*.30;
      float calm=1./(1.+dist*.0022);
      n*=mix(.35,1.,calm);
      vec3 nor=normalize(vec3(n.x*.17,1.,n.y*.17));
      float c=max(dot(nor,V),0.); float F=.025+.975*pow(1.-c,5.); F=min(F,.93);
      vec2 uv=vR.xy/vR.w; uv+=n*vec2(.022,.05)*mix(.5,1.,calm);
      vec4 R=texture2D(uRefl,clamp(uv,.002,.998));
      vec4 R2=texture2D(uRefl,clamp(uv+vec2(0.,.012),.002,.998));
      vec3 refl=min(mix(R.rgb,R2.rgb,.4),vec3(14.));
      float open=1.-clamp(R.a,0.,1.);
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

/** Zrcadlový průchod: vykreslí scénu převrácenou pod hladinu. */
export class Reflection {
  constructor(size) { this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: false }); this.cam = new THREE.PerspectiveCamera(); WU.uRefl.value = this.rt.texture; this.on = true; }
  setSize(w, h) { this.rt.setSize(Math.max(16, w | 0), Math.max(16, h | 0)); }
  render(renderer, scene, camera, hide) {
    WU.uDeep.value.copy(look.deep); WU.uShal.value.copy(look.shallow); WU.uNight.value = look.star;
    WU.uLava.value = look.i === 4 ? 1 - look.t * (look.j !== 4) : look.j === 4 ? look.t : 0;
    const c = this.cam, e = camera.matrixWorld;
    const pos = new THREE.Vector3().setFromMatrixPosition(e), f = new THREE.Vector3(0, 0, -1).transformDirection(e), up = new THREE.Vector3(0, 1, 0).transformDirection(e);
    pos.y *= -1; f.y *= -1; up.y *= -1;
    c.position.copy(pos); c.up.copy(up); c.lookAt(pos.clone().add(f));
    c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    WU.uTM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // šikmá ořezová rovina, aby se neodráželo dno
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), m = c.projectionMatrix, q = new THREE.Vector4();
    q.x = (Math.sign(cp.x) + m.elements[8]) / m.elements[0]; q.y = (Math.sign(cp.y) + m.elements[9]) / m.elements[5]; q.z = -1; q.w = (1 + m.elements[10]) / m.elements[14];
    cp.multiplyScalar(2 / cp.dot(q));
    m.elements[2] = cp.x; m.elements[6] = cp.y; m.elements[10] = cp.z + 1; m.elements[14] = cp.w;
    c.projectionMatrixInverse.copy(m).invert();
    const vis = hide.map((o) => o.visible); hide.forEach((o) => (o.visible = false));
    const nu = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
    U.uCheap.value = 1; renderer.setRenderTarget(this.rt); renderer.clear(); if (this.on) renderer.render(scene, c);
    renderer.shadowMap.needsUpdate = nu; hide.forEach((o, i) => (o.visible = vis[i]));
    renderer.setRenderTarget(null); U.uCheap.value = 0;
  }
}
