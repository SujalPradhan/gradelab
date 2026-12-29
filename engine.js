import {DEFAULTS} from './params.js';
const VS=`#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;
const H=`#version 300 es
precision highp float;precision highp int;precision highp usampler2D;in vec2 uv;out vec4 o;
const vec3 W=vec3(.2126,.7152,.0722);
`;
const F={
u8:`uniform sampler2D a;void main(){o=vec4(texture(a,uv).rgb,1);}`,
u16:`uniform usampler2D a;void main(){o=vec4(vec3(texelFetch(a,ivec2(uv*vec2(textureSize(a,0))),0).rgb)/65535.,1);}`,
// low-res analysis: red chroma, blue chroma, luma, normalised log luma
ana:`uniform sampler2D a;uniform float bk,wt;void main(){vec3 c=texture(a,uv).rgb;float y=dot(c,W);o=vec4(c.r-y,c.b-y,y,clamp((y-bk)/(wt-bk),0.,1.));}`,
sep:`uniform sampler2D a;uniform vec2 d;uniform float r;uniform int mode;void main(){vec4 s=vec4(0);float w=0.;
 if(mode>=2)s=texture(a,uv);int n=int(ceil(mode==0?r*2.5:r));
 for(int i=-n;i<=n;i++){vec4 t=texture(a,uv+d*float(i));
  if(mode==0){float k=exp(-.5*float(i*i)/(r*r));s+=t*k;w+=k;}else if(mode==1){s+=t;w+=1.;}else if(mode==2)s=min(s,t);else s=max(s,t);}
 o=mode<2?s/w:s;}`,
key:`uniform sampler2D a;uniform float on,sens,floorY,asp,nrm;uniform vec3 sub;void main(){vec4 t=texture(a,uv);t.rg*=nrm;
 vec2 p=(uv-sub.xy)*vec2(1.,asp)/sub.z;float win=1.-smoothstep(.85,1.1,length(p));
 float m=smoothstep(.013,.024,t.r*sens)*(1.-smoothstep(.055,.075,t.r))*smoothstep(-.002,.008,-t.g*sens)*smoothstep(.02,.10,t.a);
 o=vec4(m*win*(1.-smoothstep(floorY-.005,floorY+.005,uv.y))*on);}`,
stat:`uniform sampler2D a,b;void main(){float n=texture(a,uv).a,m=texture(b,uv).r;o=vec4(n,m,n*m,n*n);}`,
ab:`uniform sampler2D a;uniform float eps;uniform int self;void main(){vec4 s=texture(a,uv);float v=s.a-s.r*s.r;
 float k=self==1?v/(v+eps):(s.b-s.r*s.g)/(v+eps);o=vec4(k,(self==1?s.r:s.g)-k*s.r,0,1);}`,
wt:`uniform sampler2D a,b;void main(){vec4 t=texture(a,uv);float m=texture(b,uv).r;o=vec4(t.r*m,t.g*m,t.a*m,m);}`,
fin:`uniform sampler2D a,mAB,gA,gB,sk,wd,lut;uniform vec2 px,sub;uniform vec4 crop;uniform float asp,bk,wt,showMask,raw,seed,split;
uniform float contrast,exposure,temperature,tint,saturation,skinLight,definition,veins,skinSat,bronze,evenness,bgLight,wallDim,reds,coolShadows,vignette,grain;
float N(vec3 c){return clamp((dot(c,W)-bk)/(wt-bk),0.,1.);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+seed);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 ch(vec2 c){return vec3(c.x,-(W.r*c.x+W.b*c.y)/W.g,c.y);}
void main(){vec2 u=crop.xy+uv*crop.zw;vec3 x=texture(a,u).rgb;if(raw>.5||uv.x<split){o=vec4(x,1);return;}
 float Y=dot(x,W);vec3 C=x-Y;float n=N(x);
 float f=0.,w=0.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){float k=exp(-float(i*i+j*j)/2.42);f+=k*N(texture(a,u+px*vec2(i,j)).rgb);w+=k;}f/=w;
 vec2 q=texture(mAB,u).rg;float m=smoothstep(.12,.85,q.x*n+q.y);
 if(showMask>.5){o=vec4(mix(vec3(Y*.5),vec3(1.,.75,.2),m*.8),1);return;}
 q=texture(gA,u).rg;float mid=q.x*n+q.y;q=texture(gB,u).rg;float broad=q.x*n+q.y;
 vec4 wdv=texture(wd,u);float wide=wdv.b/(wdv.a+1e-3);if(wdv.a<.004)wide=n;
 float ns=n+.5*definition*(n-wide)*m+definition*(mid-broad)+2.*veins*(f-mid)-.035*definition;
 float gr=min(contrast,1.);float nb=n+gr*(.25*(mid-broad)+.35*(f-mid));
 float L=texture(lut,vec2(clamp(mix(nb,ns,m),0.,1.)*(1023./1024.)+.5/1024.,.5)).r*exp2(exposure);
 vec2 p=(u-sub)*vec2(1.,asp);float fig=1.-smoothstep(.6,1.25,length(p/vec2(.35,.46)));
 float vig=1.-vignette*smoothstep(.55,1.55,length(p/vec2(.555,.72)));
 float Ls=L*skinLight+.01;Ls=Ls>.6?.6+.32*tanh((Ls-.6)/.32):Ls;Ls=mix(L*skinLight,Ls,gr);
 float neu=1.-smoothstep(.02,.05,max(abs(C.r),max(abs(C.g),abs(C.b))));float hl=smoothstep(.80,.97,n);
 float Lb=mix(L*max(bgLight+.18*fig*clamp((1.-bgLight)/.3,0.,1.)-wallDim*neu*smoothstep(.35,.5,n),.05)*vig,L,hl);
 L=mix(Lb,Ls*max(vig,.97),m);
 float redk=smoothstep(.02,.06,C.r)*(1.-m);vec3 cb=C*(saturation*(1.+redk*reds*.6));
 vec4 s=texture(sk,u);vec3 even=ch(s.rg/(s.a+1e-3));
 vec3 cs=mix(mix(C,even,evenness),vec3(.036,-.006,-.036),bronze)*skinSat;
 vec3 c=mix(cb,cs,m);
 vec3 r=L+c*clamp(L/max(n,.05),0.,1.5);
 float sh=(1.-smoothstep(.05,.5,L))*(1.-m)*smoothstep(0.,.06,L);r+=sh*coolShadows*vec3(-.014,.001,.018);
 r*=1.+m*step(.01,skinSat)*vec3(.035,-.008,-.05)*min(skinSat/2.85,1.)*(skinSat<1.?1.:clamp((skinSat-1.)/.5,0.,1.));
 r*=vec3(1.+.12*temperature+.04*tint,1.-.06*tint,1.-.14*temperature+.04*tint);
 float g=hash(gl_FragCoord.xy)-.5;r+=g*(grain*.05+.004);
 o=vec4(clamp(r,0.,1.),1);}`};
// monotone cubic through the filmic curve that the contrast control blends towards
const CX=[0,.06,.15,.28,.42,.56,.72,.88,1],CY=[0,.012,.055,.16,.335,.545,.735,.9,1];
const film=(()=>{const n=CX.length,d=[],m=[];for(let i=0;i<n-1;i++)d[i]=(CY[i+1]-CY[i])/(CX[i+1]-CX[i]);m[0]=d[0];m[n-1]=d[n-2];
 for(let i=1;i<n-1;i++)m[i]=2*d[i-1]*d[i]/(d[i-1]+d[i]);
 return x=>{let i=0;while(i<n-2&&x>CX[i+1])i++;const h=CX[i+1]-CX[i],t=(x-CX[i])/h,t2=t*t,t3=t2*t;
  return (2*t3-3*t2+1)*CY[i]+(t3-2*t2+t)*h*m[i]+(3*t2-2*t3)*CY[i+1]+(t3-t2)*h*m[i+1];}})();
export class Engine{
 constructor(canvas){
  const g=this.g=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!g||!g.getExtension('EXT_color_buffer_float'))throw Error('This browser needs WebGL2 with float render targets. Try a current Chrome, Edge or Safari.');
  this.canvas=canvas;this.P={};this.T={};this.frame=0;
  for(const k in F){const p=g.createProgram();for(const[t,s]of[[g.VERTEX_SHADER,VS],[g.FRAGMENT_SHADER,H+F[k]]]){const h=g.createShader(t);g.shaderSource(h,s);g.compileShader(h);
    if(!g.getShaderParameter(h,g.COMPILE_STATUS))throw Error(k+': '+g.getShaderInfoLog(h));g.attachShader(p,h);}
   g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
   const u={};for(let i=0;i<g.getProgramParameter(p,g.ACTIVE_UNIFORMS);i++){const a=g.getActiveUniform(p,i);u[a.name]=[g.getUniformLocation(p,a.name),a.type];}this.P[k]={p,u};}
  g.bindVertexArray(g.createVertexArray());g.pixelStorei(g.UNPACK_ALIGNMENT,1);
  this.src=this.raw();this.lut=this.raw(g.LINEAR);
 }
 raw(f){const g=this.g,t=g.createTexture();g.bindTexture(g.TEXTURE_2D,t);for(const[k,v]of[[g.TEXTURE_MIN_FILTER,f||g.NEAREST],[g.TEXTURE_MAG_FILTER,f||g.NEAREST],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);return t;}
 tex(name,w,h,mip){let t=this.T[name];const g=this.g;if(t&&t.w===w&&t.h===h)return t;if(t){g.deleteTexture(t.t);g.deleteFramebuffer(t.f);}
  t={w,h,t:this.raw(g.LINEAR),f:g.createFramebuffer()};g.texStorage2D(g.TEXTURE_2D,mip?Math.floor(Math.log2(Math.max(w,h)))+1:1,g.RGBA16F,w,h);
  if(mip)g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
  g.bindFramebuffer(g.FRAMEBUFFER,t.f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,t.t,0);return this.T[name]=t;}
 run(k,out,uni){const g=this.g,{p,u}=this.P[k];g.useProgram(p);let s=0;
  for(const n in uni){const e=u[n];if(!e)continue;const v=uni[n],[l,t]=e;
   if(t===g.SAMPLER_2D||t===g.UNSIGNED_INT_SAMPLER_2D){g.activeTexture(g.TEXTURE0+s);g.bindTexture(g.TEXTURE_2D,v.t||v);g.uniform1i(l,s++);}
   else if(t===g.INT)g.uniform1i(l,v);else if(t===g.FLOAT)g.uniform1f(l,v);else g['uniform'+v.length+'fv'](l,v);}
  g.bindFramebuffer(g.FRAMEBUFFER,out?out.f:null);g.viewport(0,0,out?out.w:this.canvas.width,out?out.h:this.canvas.height);g.drawArrays(g.TRIANGLES,0,3);return out;}
 sep(src,dst,mode,r){const a=this.tex('tmp'+src.w,src.w,src.h);this.run('sep',a,{a:src,d:[1/src.w,0],r,mode});return this.run('sep',dst,{a,d:[0,1/src.h],r,mode});}
 /** Load a frame: a <video>/<img>/canvas, or {data:Uint16Array rgba, width, height}. */
 load(s){const g=this.g;g.bindTexture(g.TEXTURE_2D,this.src);const deep=s.data instanceof Uint16Array;
  const w=this.w=s.videoWidth||s.naturalWidth||s.width,h=this.h=s.videoHeight||s.naturalHeight||s.height;
  if(deep)g.texImage2D(g.TEXTURE_2D,0,g.RGBA16UI,w,h,0,g.RGBA_INTEGER,g.UNSIGNED_SHORT,s.data);else g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,g.RGBA,g.UNSIGNED_BYTE,s);
  const f=this.tex('full',w,h,true);this.run(deep?'u16':'u8',f,{a:this.src});g.bindTexture(g.TEXTURE_2D,f.t);g.generateMipmap(g.TEXTURE_2D);this.frame++;}
 render(params,{mask=false,original=false,width,height,flip=true,split=0}={}){
  if(!this.w)return;const g=this.g,p={...DEFAULTS,...params},full=this.T.full,{w,h}=this,asp=h/w;
  const k=360/Math.min(w,h),lw=Math.round(w*k),lh=Math.round(h*k),bk=p.blackIn,wt=Math.max(p.whiteIn,bk+.05);
  const L=(n)=>this.tex(n,lw,lh);
  if(!original){
   const an=this.run('ana',L('an'),{a:full,bk,wt}),bl=this.sep(an,L('bl'),0,1.25);
   let m=this.run('key',L('m0'),{a:bl,on:p.skinOn,sens:p.keySens,floorY:p.keyFloor,asp,nrm:Math.min(1.2,Math.max(.4,1-((this.span||wt-bk)-.652)*1.72)),sub:[p.subjectX,p.subjectY,p.subjectSize]});
   m=this.sep(m,L('m1'),2,2);m=this.sep(m,L('m0'),3,4);m=this.sep(m,L('m1'),2,2);
   const st=this.run('stat',L('st'),{a:an,b:m});
   const gf=(name,r,eps,self)=>{const s=this.sep(st,L('s1'),1,r),c=this.run('ab',L('s2'),{a:s,eps,self});return this.sep(c,L(name),1,r);};
   const mAB=gf('mAB',3,.0014,0),gA=gf('gA',4,.0009,1),gB=gf('gB',12,.004,1);
   const wtx=this.run('wt',L('wt'),{a:an,b:m}),sk=this.sep(wtx,L('sk'),0,4.5);
   const q=this.run('u8',this.tex('q',lw>>2,lh>>2),{a:sk}),wd=this.sep(q,this.tex('wd',lw>>2,lh>>2),0,3.75);
   const d=new Float32Array(4096);for(let i=0;i<1024;i++){let x=i/1023,y=x+(film(x)-x)*p.contrast;y+=p.shadows*.35*x*(1-x)**3+p.highlights*.6*x*x*x*(1-x);d[i*4]=Math.max(0,Math.min(1,y));}
   g.bindTexture(g.TEXTURE_2D,this.lut);g.texImage2D(g.TEXTURE_2D,0,g.RGBA16F,1024,1,0,g.RGBA,g.FLOAT,d);
   this.last={mAB,gA,gB,sk,wd};
  }
  const cw=width||w,ch=height||h;if(this.canvas.width!==cw||this.canvas.height!==ch){this.canvas.width=cw;this.canvas.height=ch;}
  const z=1/p.zoom,cx=(1-z)*p.cropX,cy=(1-z)*p.cropY;
  // uv.y=0 is the top row of the picture; flip so the canvas shows it upright
  const S=Math.min(w,h)/720;
  this.run('fin',null,{...p,...(this.last||{}),a:full,lut:this.lut,px:[S/w,S/h],sub:[p.subjectX,p.subjectY],crop:flip?[cx,cy+z,z,-z]:[cx,cy,z,z],asp,bk,wt,showMask:+mask,raw:+original,split,seed:(this.frame%97)/97});
 }
 read(buf){const g=this.g,{width:w,height:h}=this.canvas;buf??=new Uint8Array(w*h*4);g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,buf);return buf;}
 /** Percentile black/white points, for log or flat footage. */
 levels(){this.render({},{original:true,width:180,height:Math.round(180*this.h/this.w)});const b=this.read(),y=[];for(let i=0;i<b.length;i+=4)y.push((.2126*b[i]+.7152*b[i+1]+.0722*b[i+2])/255);y.sort((a,b)=>a-b);
  const at=q=>y[Math.floor(q*(y.length-1))];const lo=at(.001),hi=at(.998);return{blackIn:+Math.min(.4,lo).toFixed(3),whiteIn:+Math.min(1,Math.max(.5,hi)).toFixed(3)};}
}
