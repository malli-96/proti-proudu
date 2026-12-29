import * as THREE from 'three';
import { look } from './biomes.js';
import { U } from './shared.js';

const VS = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

export class Post {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.ray = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.down = mat(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ return min(texture2D(t,vUv+o*px).rgb,vec3(40.)); }
      float k(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))); }
      void main(){
        vec3 a=s(vec2(-1.,-1.)),b=s(vec2(1.,-1.)),c=s(vec2(-1.,1.)),d=s(vec2(1.,1.)),e=s(vec2(0.)),f=s(vec2(-2.,0.)),g=s(vec2(2.,0.)),h=s(vec2(0.,-2.)),i=s(vec2(0.,2.));
        vec3 o;
        if(first>.5){ float A=k(a),B=k(b),C=k(c),D=k(d),E=k(e); o=(a*A+b*B+c*C+d*D+e*E)/(A+B+C+D+E); float l=max(o.r,max(o.g,o.b)); o*=smoothstep(.75,2.2,l); }
        else o=(a+b+c+d)*.17+e*.12+(f+g+h+i)*.05;
        gl_FragColor=vec4(o,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mat(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 o=texture2D(t,vUv).rgb*4.; vec2 q=px*1.2;
        o+=(texture2D(t,vUv+vec2(q.x,0.)).rgb+texture2D(t,vUv-vec2(q.x,0.)).rgb+texture2D(t,vUv+vec2(0.,q.y)).rgb+texture2D(t,vUv-vec2(0.,q.y)).rgb)*2.;
        o+=texture2D(t,vUv+q).rgb+texture2D(t,vUv-q).rgb+texture2D(t,vUv+vec2(q.x,-q.y)).rgb+texture2D(t,vUv+vec2(-q.x,q.y)).rgb;
        gl_FragColor=vec4(o/16.*k,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
    this.up.blending = THREE.CustomBlending; this.up.blendSrc = this.up.blendDst = THREE.OneFactor; this.up.transparent = true;
    this.rays = mat(/* glsl */`uniform sampler2D t; uniform vec2 sun; uniform float stepK, first, asp;
      void main(){ vec2 dl=(sun-vUv)*stepK/12.; vec2 p=vUv; vec3 o=vec3(0.); float w=1.,W=0.;
        for(int i=0;i<12;i++){ vec4 c=texture2D(t,p); vec3 q=c.rgb;
          if(first>.5){ float r=length((p-sun)*vec2(asp,1.)); q=min(q,vec3(3.))*(1.-clamp(c.a,0.,1.))*exp(-r*r*7.); }
          o+=q*w; W+=w; p+=dl; w*=.96; }
        gl_FragColor=vec4(o/W,1.); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, stepK: { value: 1 }, first: { value: 1 }, asp: { value: 1 } });
    this.fin = mat(/* glsl */`uniform sampler2D t,b,g; uniform float exp_,sat,time,boost,hurt,ray,fade,asp,wet,sharp,soft; uniform vec2 px; uniform vec3 tint,rayCol; uniform sampler2D uNoise;
      vec3 aces(vec3 v){ mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        v=A*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(B*v,0.,1.); }
      // stlačený jas, aby slunce a ohně nerozbily hledání hran
      vec3 S(vec2 p){ vec3 q=min(texture2D(t,p).rgb,vec3(60.)); return q/(1.+max(q.r,max(q.g,q.b))); }
      float Y(vec3 q){ return dot(q,vec3(.3,.59,.11)); }
      // vyhlazení hran (i listí), v klidných plochách naopak doostření podle toho, o kolik je scéna zmenšená
      vec3 clean(vec2 p){
        vec3 m=S(p),a=S(p-px),b_=S(p+vec2(px.x,-px.y)),c=S(p+vec2(-px.x,px.y)),d=S(p+px); float M=Y(m),A=Y(a),B=Y(b_),C=Y(c),D=Y(d);
        float lo=min(M,min(min(A,B),min(C,D))),hi=max(M,max(max(A,B),max(C,D))); vec3 o;
        if(hi-lo<max(.018,hi*.11)) o=m;
        else { vec2 v=vec2((C+D)-(A+B),(A+C)-(B+D)); float r=max((A+B+C+D)*.03,.004); v=clamp(v/(min(abs(v.x),abs(v.y))+r),-6.,6.)*px;
          vec3 e=.5*(S(p-v*.1667)+S(p+v*.1667)),f=e*.5+.25*(S(p-v*.5)+S(p+v*.5)); float L=Y(f); o=L<lo||L>hi?e:f; }
        o=clamp(o+(o*4.-a-b_-c-d)*sharp,min(o,min(min(a,b_),min(c,d))),max(o,max(max(a,b_),max(c,d))));
        return o/max(1.-max(o.r,max(o.g,o.b)),.012); }
      void main(){ vec2 uv=vUv; vec2 c=uv-.5; float r2=dot(c*vec2(min(asp,1.6)/1.3,1.),c*vec2(min(asp,1.6)/1.3,1.));
        if(wet>.01){ // kapky vody na objektivu
          vec2 q=vec2(uv.x*asp,uv.y)*1.1; vec4 n=texture2D(uNoise,q*vec2(1.,.6)+vec2(0.,time*.10),2.); float m=smoothstep(.66,.84,n.b)*wet*smoothstep(.07,.24,r2); uv+=(n.xy*2.-1.)*.035*m; }
        vec3 col; float ca=.0012+boost*.004; float bl=boost*.05*smoothstep(.03,.30,r2);
        if(bl>.001){ col=vec3(0.); vec3 W=vec3(0.); for(int i=0;i<9;i++){ float f=float(i)/8.; vec3 w=vec3(1.25-.5*f,1.,.75+.5*f); col+=texture2D(t,.5+(uv-.5)*(1.-bl*f)).rgb*w; W+=w; } col/=W; }
        else if(soft>.5) col=clean(uv);
        else col=vec3(texture2D(t,.5+(uv-.5)*(1.+ca*r2*3.)).r,texture2D(t,uv).g,texture2D(t,.5+(uv-.5)*(1.-ca*r2*3.)).b);
        col+=texture2D(b,uv).rgb*.16;
        col+=texture2D(g,uv).rgb*ray*rayCol;
        col*=exp_*tint; col*=1.-smoothstep(.08,.62,r2)*.55;
        col=aces(col*1.05);
        col=pow(col,vec3(1./2.2));
        float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,sat); col=mix(col,col*col*(3.-2.*col),.28);
        col=mix(col,vec3(.75,.06,.03),hurt*smoothstep(.02,.42,r2)*.75);
        float gr=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453); col+=(gr-.5)*.022;
        gl_FragColor=vec4(col*fade,1.); }`, {
      t: { value: null }, b: { value: null }, g: { value: null }, exp_: { value: 1 }, sat: { value: 1 }, time: { value: 0 }, boost: { value: 0 }, hurt: { value: 0 }, ray: { value: 0 }, fade: { value: 1 }, asp: { value: 1 }, wet: { value: 0 }, sharp: { value: 0 }, soft: { value: 1 }, px: { value: new THREE.Vector2() },
      tint: { value: new THREE.Color(1, 1, 1) }, rayCol: { value: new THREE.Color() }, uNoise: U.uNoise });
    this.v = new THREE.Vector3();
  }
  setSamples(n) { if (this.rt.samples !== n) { this.rt.dispose(); this.rt.samples = n; } }
  setSize(w, h) {
    this.W = w; this.H = h; this.setScale(this.scale || 1);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.ray.forEach((m) => m.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)));
  }
  /** Rozlišení scény; plátno, záře i nabídky zůstávají v plném. */
  setScale(k) { this.scale = k; this.w = Math.max(2, Math.round(this.W * k)); this.h = Math.max(2, Math.round(this.H * k)); this.rt.setSize(this.w, this.h); }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, fx) {
    const r = this.r; r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    const ac = r.autoClear; r.autoClear = false;
    const D = this.down.uniforms, UP = this.up.uniforms;
    let src = this.rt.texture, w = this.w, h = this.h;
    this.mips.forEach((m, i) => { D.t.value = src; D.px.value.set(1 / w, 1 / h); D.first.value = i ? 0 : 1; this.pass(this.down, m); src = m.texture; w = m.width; h = m.height; });
    for (let i = this.mips.length - 1; i > 0; i--) { UP.t.value = this.mips[i].texture; UP.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); UP.k.value = 0.95; this.pass(this.up, this.mips[i - 1]); }
    // sluneční paprsky
    const v = this.v.copy(look.sun).multiplyScalar(1000).add(camera.position).project(camera), f = this.fin.uniforms;
    let k = v.z < 1 ? Math.max(0, 1 - Math.max(0, Math.hypot(v.x, v.y) - 0.9) / 0.7) : 0;
    k *= 1 - look.star * 0.65;
    if (k > 0.01) {
      const R = this.rays.uniforms; R.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); R.asp.value = this.w / this.h;
      R.t.value = this.rt.texture; R.first.value = 1; R.stepK.value = 0.75; this.pass(this.rays, this.ray[0]);
      R.t.value = this.ray[0].texture; R.first.value = 0; R.stepK.value = 0.12; this.pass(this.rays, this.ray[1]);
    }
    f.t.value = this.rt.texture; f.b.value = this.mips[0].texture; f.g.value = this.ray[1].texture; f.ray.value = k * 0.5; f.rayCol.value.copy(look.sunCol);
    f.exp_.value = look.exp; f.sat.value = look.sat; f.tint.value.copy(look.tint); f.asp.value = this.w / this.h;
    f.time.value = U.uTime.value % 100; f.boost.value = fx.boost; f.hurt.value = fx.hurt; f.fade.value = fx.fade; f.wet.value = fx.wet; f.sharp.value = 0.06 + 0.3 * (1 - this.scale); f.soft.value = this.rt.samples > 2 && this.scale > 0.99 ? 0 : 1; f.px.value.set(1 / this.w, 1 / this.h);
    this.pass(this.fin, null); r.autoClear = ac;
  }
}
