import * as THREE from "three";

export const FLOOR = -1.6;
export const TANK = { r: 1.5, base: 1.05, h: 2.8 } as const;
/** suelo interior de la cápsula, donde pelean */
export const STAGE = FLOOR + TANK.base;
export const FOG = new THREE.Color("#03141a");

/** Lo comparten todos los materiales: un solo reloj y un solo interruptor de la luz. */
export const world = {
  uTime: { value: 0 },
  /** encendido general del laboratorio, 0 → 1 */
  uPower: { value: 0 },
  uTankPos: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
  uTankColor: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  /** encendido y brillo de cada cápsula */
  uTankOn: { value: [0, 0, 0] },
  /** velocidad de lo que gira; no llega a los shaders */
  uSpeed: 1,
};
const shaderWorld = { uTime: world.uTime, uPower: world.uPower, uTankPos: world.uTankPos, uTankColor: world.uTankColor, uTankOn: world.uTankOn };

export const NOISE = /* glsl */ `
float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const FOG_GLSL = /* glsl */ `vec3 fogged(vec3 c,float d){return mix(vec3(${FOG.r.toFixed(4)},${FOG.g.toFixed(4)},${FOG.b.toFixed(4)}),c,exp(-pow(max(d-9.,0.)*.055,1.4)));}`;
const TANKS = /* glsl */ `uniform vec3 uTankPos[3];uniform vec3 uTankColor[3];uniform float uTankOn[3];uniform float uTime,uPower;`;

const make = (p: THREE.ShaderMaterialParameters & { uniforms?: Record<string, THREE.IUniform> }) => new THREE.ShaderMaterial({ ...p, uniforms: { ...shaderWorld, ...p.uniforms } });

/* ───────── cuerpos ───────── */
const SKIN = (n: number) => /* glsl */ `attribute vec4 bones;attribute vec4 weights;uniform mat4 uBones[${n}];
mat4 skin(vec4 b){return uBones[int(b.x)]*weights.x+uBones[int(b.y)]*weights.y+uBones[int(b.z)]*weights.z+uBones[int(b.w)]*weights.w;}`;

export function bodyMaterial(color: THREE.Color, matrices: THREE.Matrix4[], shared: Record<string, THREE.IUniform>) {
  return make({
    uniforms: { ...shared, uBones: { value: matrices }, uColor: { value: color } },
    vertexShader: /* glsl */ `${SKIN(16)}attribute float belt;varying vec3 vN,vV,vP,vRest;varying float vBelt;
      void main(){mat4 m=skin(bones);vec4 p=m*vec4(position,1.);vP=p.xyz;vRest=position;vBelt=belt;
      vN=normalize(mat3(modelViewMatrix)*(mat3(m)*normal.xyz));vec4 mv=modelViewMatrix*p;vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: /* glsl */ `uniform vec3 uColor;uniform float uTime,uForm,uScan,uOn;varying vec3 vN,vV,vP,vRest;varying float vBelt;${NOISE}
      void main(){
        float d=noise(vRest*11.)*.6+noise(vRest*31.)*.4;float cut=uForm*1.25-.12;if(d>cut)discard;
        vec3 N=normalize(vN),V=normalize(vV);if(!gl_FrontFacing)N=-N;
        float f=1.-clamp(dot(N,V),0.,1.),rim=pow(f,2.4),up=.5+.5*N.y,key=max(0.,dot(N,normalize(vec3(-.45,.55,.7))));
        float y=vP.y*21.;float w=fwidth(y);float line=1.-smoothstep(0.,max(w*1.3,.05),abs(fract(y-uTime*.12)-.5)-.02);
        float scan=exp(-pow((vP.y-uScan)*13.,2.));
        vec3 c=uColor*(.05+.42*key+.12*up);c+=uColor*rim*1.35;c+=uColor*line*(.10+.22*key)*(1.-smoothstep(.6,1.6,w));
        c=mix(c,uColor*(.55+.5*key)+vec3(.22)*key,vBelt*.85);
        c+=(uColor+.25)*scan*(.5+.7*key);
        c+=uColor*3.*smoothstep(.10,0.,cut-d)*step(uForm,.995);
        gl_FragColor=vec4(c*uOn,1.);}`,
  });
}

/** Partículas que son molécula, hélice o átomo y se reorganizan en dos luchadores. */
export function swarmMaterial(color: THREE.Color, partner: THREE.Color, matrices: THREE.Matrix4[], shared: Record<string, THREE.IUniform>, size: { value: number }) {
  return make({
    uniforms: { ...shared, uBones: { value: matrices }, uColor: { value: color }, uPartner: { value: partner }, uSize: size },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `${SKIN(32)}attribute vec3 home;attribute vec4 rnd;uniform float uTime,uForm,uSpin,uSize,uOn;varying float vA;varying float vWho;varying float vHot;
      void main(){
        mat4 m=skin(bones);vec3 body=(m*vec4(position,1.)).xyz+normalize(mat3(m)*normal.xyz)*(.006+.012*rnd.z);
        float c=cos(uSpin),s=sin(uSpin);vec3 h=vec3(c*home.x+s*home.z,home.y,-s*home.x+c*home.z);
        h+=.012*vec3(sin(uTime*1.7+rnd.x*40.),cos(uTime*1.3+rnd.y*40.),sin(uTime*1.1+rnd.z*40.));
        float k=smoothstep(rnd.x*.55,rnd.x*.55+.45,uForm);float mid=4.*k*(1.-k);
        vec3 p=mix(h,body,k);float a=mid*(1.2+rnd.y*1.6);float ca=cos(a),sa=sin(a);p.xz=mat2(ca,-sa,sa,ca)*p.xz;
        p+=mid*.28*vec3(sin(rnd.y*50.+uTime),rnd.z-.4,cos(rnd.z*50.+uTime));
        vWho=mix(0.,rnd.w,k);vHot=mid;
        float tw=.6+.4*sin(uTime*(2.+rnd.x*4.)+rnd.y*30.);vA=mix(.95,.26,k)*tw*uOn;
        vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=uSize*(.65+.8*rnd.y+mid*.8)*mix(1.,.6,k)/-mv.z;}`,
    fragmentShader: /* glsl */ `uniform vec3 uColor,uPartner;varying float vA,vWho,vHot;
      void main(){vec2 q=gl_PointCoord-.5;float d=dot(q,q)*4.;if(d>1.)discard;float a=(1.-d)*(1.-d);
      gl_FragColor=vec4(mix(uColor,uPartner,vWho)*(1.25+vHot*1.6)*a*vA,1.);}`,
  });
}

/* ───────── cápsula ───────── */
export const glassMaterial = (color: THREE.Color, shared: Record<string, THREE.IUniform>) =>
  make({
    uniforms: { ...shared, uColor: { value: color } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN,vV;varying vec3 vP;void main(){vP=position;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: /* glsl */ `uniform vec3 uColor;uniform float uOn,uPower,uActive;varying vec3 vN,vV,vP;
      void main(){vec3 N=normalize(vN),V=normalize(vV);float nv=abs(dot(N,V));float f=pow(1.-nv,3.);
      vec3 R=reflect(-V,gl_FrontFacing?N:-N);
      // reflejos alargados de los tubos de luz del techo
      float s1=smoothstep(.055,.0,abs(R.x-.52)),s2=smoothstep(.02,.0,abs(R.x-.66)),s3=smoothstep(.035,.0,abs(R.x+.72));
      float v=smoothstep(-1.4,-.7,vP.y)*smoothstep(1.4,.5,vP.y);float front=gl_FrontFacing?1.:.0;
      float edge=smoothstep(1.32,1.4,abs(vP.y));
      vec3 c=mix(uColor,vec3(.8,1.,1.),.35)*f*.55+vec3(.75,.95,1.)*(s1*.13+s2*.09+s3*.06)*v*front+uColor*edge*.5;
      c+=uColor*.018*(1.+uActive);
      gl_FragColor=vec4(c*(.25+.75*uOn)*uPower,1.);}`,
  });

export const liquidMaterial = (color: THREE.Color, shared: Record<string, THREE.IUniform>) =>
  make({
    uniforms: { ...shared, uColor: { value: color } },
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vP,vC;void main(){vP=position;vC=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    // grosor real del líquido que atraviesa la mirada: brilla más por el centro, como un volumen
    fragmentShader: /* glsl */ `uniform vec3 uColor;uniform float uTime,uOn,uLevel,uActive;varying vec3 vP,vC;${NOISE}
      void main(){const float R=${(TANK.r * 0.965).toFixed(3)};float top=-1.4+2.8*uLevel+.012*sin(vP.x*5.+uTime*1.6)+.010*sin(vP.z*7.-uTime*1.3);
      vec3 d=normalize(vP-vC);float a=dot(d.xz,d.xz),b=dot(vC.xz,d.xz),c0=dot(vC.xz,vC.xz)-R*R;float disc=max(b*b-a*c0,0.);
      float t0=max((-b-sqrt(disc))/a,0.),t1=(-b+sqrt(disc))/a;
      float yt=(top-vC.y)/(abs(d.y)<1e-4?1e-4:d.y);if(d.y>0.)t1=min(t1,yt);else t0=max(t0,yt);
      float len=max(t1-t0,0.);if(len<=0.)discard;vec3 m=vC+d*(t0+len*.5);
      float n=noise(vec3(m.x*1.3,m.y*.9-uTime*.10,m.z*1.3+uTime*.06))*.65+noise(vec3(m.xz*3.4,m.y*2.2-uTime*.22).xzy)*.35;
      float ca=pow(1.-abs(noise(vec3(m.x*3.1+uTime*.12,m.y*.7,m.z*3.1))*2.-1.),6.);
      float depth=smoothstep(-1.4,1.5,m.y);float shaft=exp(-dot(m.xz,m.xz)*.9)*(.35+.65*depth);
      float g=len*(.018+.042*n)+shaft*len*.055+ca*len*.028*depth;g+=smoothstep(.5,0.,m.y+1.4)*len*.05;
      gl_FragColor=vec4(uColor*g*(1.+.55*uActive)*uOn,1.);}`,
  });

export const surfaceMaterial = (color: THREE.Color, shared: Record<string, THREE.IUniform>) =>
  make({
    uniforms: { ...shared, uColor: { value: color } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vU;varying vec3 vW;void main(){vU=position.xy;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */ `uniform vec3 uColor;uniform float uTime,uOn;varying vec2 vU;varying vec3 vW;${NOISE}
      void main(){float r=length(vU);vec3 V=normalize(cameraPosition-vW);float gz=pow(1.-abs(V.y),2.);
      float w=noise(vec3(vU*4.,uTime*.5))+.5*noise(vec3(vU*9.,uTime*.8));float ring=pow(1.-abs(w*1.2-.9),8.);
      float rim=smoothstep(1.32,1.44,r);gl_FragColor=vec4(uColor*(ring*.16+rim*.75+.05*gz)*uOn,1.);}`,
  });

/** Tatami holográfico: la peana proyecta las marcas donde pelean. */
export const stageMaterial = (color: THREE.Color, shared: Record<string, THREE.IUniform>) =>
  make({
    uniforms: { ...shared, uColor: { value: color } },
    vertexShader: `varying vec2 vU;void main(){vU=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */ `uniform vec3 uColor;uniform float uTime,uOn,uForm,uActive;varying vec2 vU;
      float ln(float x,float w){return 1.-smoothstep(0.,fwidth(x)*1.5+w,abs(x));}
      void main(){float r=length(vU),a=atan(vU.y,vU.x);
      float g=0.;g+=ln(r-1.40,.004)*1.6;g+=ln(r-1.28,.0)*.5;
      float tick=ln(fract(a*36./3.14159)-.5,.06)*step(1.28,r)*step(r,1.40);g+=tick*.55;
      vec2 q=vU*vec2(1.,1.)/.62;q.x+=.5*step(1.,mod(q.y,2.));float mat=max(ln(fract(q.x)-.5,.0),ln(fract(q.y)-.5,.0))*step(r,1.24);g+=mat*.20;
      float sweep=mod(a/6.28318+.5-uTime*.07,1.);g+=pow(sweep,14.)*.55*step(r,1.28);
      float pulse=exp(-pow((r-mod(uTime*.55,1.9))*9.,2.))*.35*(.3+uActive);g+=pulse;
      float glow=.10+.16*exp(-r*r*1.4);
      gl_FragColor=vec4(uColor*(glow+g)*uOn+vec3(.004,.012,.014),1.);}`,
  });

export const bubbleMaterial = (color: THREE.Color, shared: Record<string, THREE.IUniform>, size: { value: number }) =>
  make({
    uniforms: { ...shared, uColor: { value: color }, uSize: size },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 rnd;uniform float uTime,uLevel,uSize,uOn,uActive;varying float vA;
      void main(){float h=2.8*uLevel;float sp=.10+.22*rnd.w;float y=mod(rnd.y*h+uTime*sp*(1.+uActive*.6),h);
      float r=sqrt(rnd.x)*1.36,a=rnd.z*6.2832+sin(uTime*.7+rnd.x*20.)*.12;vec3 p=vec3(cos(a)*r+sin(y*6.+rnd.x*30.)*.02,y-1.4,sin(a)*r);
      vA=smoothstep(0.,.25,y)*smoothstep(h,h-.12,y)*uOn;vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=uSize*(1.2+3.2*rnd.w*rnd.w)/-mv.z;}`,
    fragmentShader: `uniform vec3 uColor;varying float vA;void main(){vec2 q=gl_PointCoord-.5;float d=length(q)*2.;if(d>1.)discard;float ring=smoothstep(.55,.85,d)*smoothstep(1.,.88,d);float hi=smoothstep(.28,.0,length(q-vec2(-.16,-.18)));gl_FragColor=vec4((uColor*ring*.7+vec3(.9,1.,1.)*hi*.8)*vA,1.);}`,
  });

/* ───────── sala ───────── */
export const floorMaterial = () =>
  make({
    vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    // el reflejo de cada cápsula se calcula en el propio suelo: no hace falta pintar la escena dos veces
    fragmentShader: /* glsl */ `${TANKS}varying vec3 vW;${NOISE}${FOG_GLSL}
      vec2 hexC(vec2 p){const vec2 s=vec2(1.,1.7320508);vec4 h=floor(vec4(p,p-vec2(.5,.866))/s.xyxy)+.5;vec4 q=vec4(p-h.xy*s,p-(h.zw+.5)*s);return dot(q.xy,q.xy)<dot(q.zw,q.zw)?q.xy:q.zw;}
      float hexD(vec2 p){p=abs(p);return max(dot(p,vec2(.5,.8660254)),p.x);}
      void main(){vec2 u=vW.xz*.62;vec2 h=hexC(u);float e=.5-hexD(h);float w=fwidth(u.x)*1.2+.004;float seam=1.-smoothstep(.006,.006+w,e);
      vec2 id=floor((u-h)*4.+.5);float rnd=hash2(id);
      float gr=noise(vec3(vW.xz*9.,0.))*.5+noise(vec3(vW.xz*31.,1.))*.5;
      vec3 V=normalize(vW-cameraPosition);vec3 N=normalize(vec3((gr-.5)*.05+(rnd-.5)*.022,1.,(gr-.5)*.05+(fract(rnd*7.)-.5)*.022));
      vec3 R=reflect(V,N);float fr=.10+.90*pow(1.-max(dot(-V,N),0.),4.);
      vec3 c=vec3(.0035,.013,.016)*(.7+.6*rnd);
      for(int i=0;i<3;i++){vec3 q=uTankPos[i]-vW;float t=dot(q.xz,R.xz)/max(dot(R.xz,R.xz),1e-4);
        float y=R.y*max(t,0.);float off=length(q.xz-R.xz*t);
        float body=smoothstep(1.62,1.25,off)*step(0.,t)*smoothstep(.85,1.25,y)*smoothstep(4.2,2.6,y);
        float ring=smoothstep(1.75,1.4,off)*step(0.,t)*(exp(-pow((y-1.05)*7.,2.))+exp(-pow((y-3.9)*4.,2.))*.6);
        c+=uTankColor[i]*uTankOn[i]*(body*.30+ring*.9)*fr*(.55+.45*gr);
        float dd=length(q.xz);c+=uTankColor[i]*uTankOn[i]*.055*exp(-max(dd-1.6,0.)*.85);c+=uTankColor[i]*uTankOn[i]*.5*exp(-pow((dd-1.98)*26.,2.));}
      // tubos de luz del techo
      float strip=smoothstep(.05,.0,abs(fract((vW.x+R.x*6./max(R.y,.08))*.16)-.5)-.02)*.05;c+=vec3(.35,.9,.85)*strip*fr*uPower;
      float far=length(vW.xz);float wave=exp(-pow((far-mod(uTime*1.6,26.))*1.1,2.));
      c+=vec3(.12,.62,.60)*seam*(.10+.30*wave)*uPower*exp(-far*.07);
      c*=.35+.65*uPower;gl_FragColor=vec4(fogged(c,length(vW-cameraPosition)),1.);}`,
  });

export const wallMaterial = () =>
  make({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vW;varying vec3 vP;void main(){vP=position;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */ `${TANKS}varying vec3 vW,vP;${NOISE}${FOG_GLSL}
      float box(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
      void main(){float a=atan(vP.x,-vP.z);vec2 u=vec2(a*15./1.75,(vW.y+1.6)/1.45);vec2 id=floor(u);vec2 f=fract(u)-.5;float h=hash2(id);
      float w=fwidth(u.x)*1.4;float p=box(f,vec2(.462,.455))-.02;float face=1.-smoothstep(0.,w,p);float bev=smoothstep(-.05,0.,p)*face;
      float m=mod(id.x,4.);vec3 c=vec3(.006,.021,.026)*(.6+.8*h)*face;
      float cam=length(vW-cameraPosition);
      vec3 lit=vec3(0.);for(int i=0;i<3;i++){float d=length(vW-uTankPos[i]-vec3(0.,2.2,0.));lit+=uTankColor[i]*uTankOn[i]*exp(-d*.24)*.9;}
      c+=lit*(.020+.05*bev+.012*h)*face;
      // rejillas, compartimentos de muestras y luces de estado
      if(h>.62&&h<.80&&m!=0.){float g=smoothstep(.1,.0,abs(fract(f.y*9.)-.5)-.18);c+=lit*.05*g*step(abs(f.x),.34)*step(abs(f.y),.30);}
      if(h>=.80&&m!=0.){vec2 q=vec2(fract((f.x+.5)*5.)-.5,f.y);float t=box(q*vec2(.35,1.),vec2(.045,.24))-.03;float on=step(.35,hash2(id+floor((f.x+.5)*5.)));
        float fl=step(q.y,-.02+.20*hash2(id*3.+floor((f.x+.5)*5.)));vec3 k=h>.93?vec3(1.,.66,.24):h>.87?vec3(.30,.62,1.):vec3(.24,.95,.72);
        float s=(1.-smoothstep(0.,.02,t))*step(abs(f.x),.42);c+=k*s*(on*fl*.42+.03)*uPower;}
      if(h<.12&&m!=0.){float bl=step(.0,sin(uTime*(1.+h*20.)+h*90.));float s=1.-smoothstep(.02,.035,length((f-vec2(.36,.34))*vec2(1.2,1.)));c+=vec3(.3,1.,.8)*s*1.6*bl*uPower;}
      // columnas de luz
      float col=smoothstep(.045+w,.03,abs(f.x))*step(.5,1.-step(.5,m));float on=smoothstep(0.,.25,uPower*1.6-abs(a)*.7);
      c+=vec3(.26,.92,.86)*col*(.85+.15*sin(vW.y*9.-uTime*2.))*on*.95*smoothstep(8.2,5.,vW.y);
      c+=vec3(.26,.92,.86)*exp(-abs(f.x)*9.)*(1.-step(.5,m))*.05*on;
      c*=smoothstep(10.5,4.5,vW.y);gl_FragColor=vec4(fogged(c,cam*.86),1.);}`,
  });

/** cono de luz que baja del techo a la cápsula */
export const beamMaterial = (color: THREE.Color, shared: Record<string, THREE.IUniform>) =>
  make({
    uniforms: { ...shared, uColor: { value: color } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN,vV,vP;varying vec2 vU;void main(){vU=uv;vP=position;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: /* glsl */ `uniform vec3 uColor;uniform float uTime,uOn,uActive;varying vec3 vN,vV,vP;varying vec2 vU;${NOISE}
      void main(){float nv=pow(abs(dot(normalize(vN),normalize(vV))),2.2);float n=.6+.6*noise(vec3(vP.xz*1.4,vP.y*.8-uTime*.25));
      gl_FragColor=vec4(uColor*nv*n*vU.y*vU.y*.11*(.7+.6*uActive)*uOn,1.);}`,
  });

export const dustMaterial = (size: { value: number }) =>
  make({
    uniforms: { uSize: size },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `${TANKS}attribute vec4 rnd;uniform float uSize;varying vec3 vC;
      void main(){vec3 p=position;p.y=mod(p.y+uTime*(.03+.05*rnd.x),8.)-1.6;p.x+=sin(uTime*.13+rnd.y*30.)*.35;p.z+=cos(uTime*.11+rnd.z*30.)*.35;
      vec3 l=vec3(.10,.26,.26);for(int i=0;i<3;i++){float d=length(p.xz-uTankPos[i].xz);l+=uTankColor[i]*uTankOn[i]*exp(-max(d-1.4,0.)*.9)*.9;}
      vC=l*(.35+.65*rnd.w)*uPower;vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=uSize*(.6+1.5*rnd.x*rnd.x)/-mv.z;}`,
    fragmentShader: `varying vec3 vC;void main(){vec2 q=gl_PointCoord-.5;float d=dot(q,q)*4.;if(d>1.)discard;gl_FragColor=vec4(vC*(1.-d)*.9,1.);}`,
  });
