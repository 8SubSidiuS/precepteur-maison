import type { HalleyFrame } from './halleyOptics';
import { dustPhase } from './halleyFlight';
import { halleyRadii } from './halleySurface';
import { noiseLattice } from './terrainNoise';
import { program } from './glProgram';

const vertex = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const fragment = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D shape,granules,cloudData,tileList;
uniform vec3 eye,look,rightAxis,upAxis,sun,phaseSun;
uniform vec2 size;
uniform float focal,solarAu,gain;
uniform bool nearBody;
out vec4 result;
const float pi=3.14159265359;
float value(int i){int n=i&32767;return texelFetch(granules,ivec2(n&255,n>>8),0).r;}
float noise3(vec3 p){
 ivec3 q=ivec3(floor(p));vec3 f=fract(p);f=f*f*(3.-2.*f);
 int i=q.x+157*q.y+3251*q.z;
 return mix(mix(mix(value(i),value(i+1),f.x),mix(value(i+157),value(i+158),f.x),f.y),
 mix(mix(value(i+3251),value(i+3252),f.x),mix(value(i+3408),value(i+3409),f.x),f.y),f.z);
}
float field(vec3 p){
 float r=length(p);if(r<2.)return -1.;
 float x=mod(atan(p.y,p.x)*36./pi+72.,72.),y=(asin(clamp(p.z/r,-1.,1.))/pi+.5)*36.;
 int i=int(floor(x)),j=min(35,int(floor(y))),k=(i+1)%72;
 return r-mix(mix(texelFetch(shape,ivec2(i,j),0).r,texelFetch(shape,ivec2(k,j),0).r,fract(x)),
 mix(texelFetch(shape,ivec2(i,j+1),0).r,texelFetch(shape,ivec2(k,j+1),0).r,fract(x)),y-float(j));
}
float rough(vec3 p){return field(p)-.055*(noise3(4.*p)-.5)-.016*(noise3(13.*p)-.5);}
vec2 nucleus(vec3 d){
 float centre=-dot(eye,d);vec3 b=cross(eye,d);float det=9.2*9.2-dot(b,b);
 if(det<=0. || centre<=0.)return vec2(0.);
 float halfChord=sqrt(det),start=max(0.,centre-halfChord),stepSize=2.*halfChord/36.,lo=start;
 for(int i=1;i<=36;i++){
  float t=start+float(i)*stepSize;
  if(field(eye+t*d)<=0.){
   float hi=t;for(int j=0;j<7;j++){float m=(lo+hi)*.5;if(field(eye+m*d)>0.)lo=m;else hi=m;}
   float hit=.5*(lo+hi);vec3 p=eye+hit*d;vec2 h=vec2(.025,0.);
   vec3 n=normalize(vec3(rough(p+h.xyy)-rough(p-h.xyy),rough(p+h.yxy)-rough(p-h.yxy),rough(p+h.yyx)-rough(p-h.yyx)));
   float lit=max(0.,dot(n,sun)),mu=max(.015,-dot(n,d)),light=lit,s=.12;
   if(lit>0.)for(int j=0;j<14;j++){if(s>=16.)break;if(field(p+s*sun+.035*n)<-.015){light=0.;break;}s=s*1.5+.09;}
   float grain=.72+.31*noise3(p*2.3)+.18*noise3(p*27.);
   return vec2(hit,.18*grain*(.008+.6*light+.4*light/(lit+mu))/(solarAu*solarAu));
  }lo=t;
 }
 return vec2(0.);
}
float cdf(float x){if(x<-4.2)return 0.;if(x>4.2)return 1.;return .5+.5*tanh(.79788456*x*(1.+.044715*x*x));}
float rampIntegral(float lo,float hi,float slope,float offset){
 if(hi<=lo)return 0.;
 return offset*(cdf(hi)-cdf(lo))+slope*.39894228*(exp(-.5*lo*lo)-exp(-.5*hi*hi));
}
float column(float lo,float hi,float m,float s,float clip){
 lo=max(-4.2,lo);hi=min(4.2,hi);if(lo>=hi)return 0.;
 if(clip<0.)return cdf(hi)-cdf(lo);
 if(s<0.){m=-m;s=-s;}
 float mid=clip*.53,edge=clip-mid;
 if(s<1.e-5)return (cdf(hi)-cdf(lo))*clamp((clip-abs(m))/edge,0.,1.);
 float z0=(-clip-m)/s,z1=(-mid-m)/s,z2=(mid-m)/s,z3=(clip-m)/s;
 if(hi<=z0 || lo>=z3)return 0.;
 float left=max(lo,z1),right=min(hi,z2);
 return max(0.,rampIntegral(max(lo,z0),min(hi,z1),s/edge,(clip+m)/edge)
   +(right>left?cdf(right)-cdf(left):0.)+rampIntegral(max(lo,z2),min(hi,z3),-s/edge,(clip-m)/edge));
}
void main(){
 vec2 screen=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
 vec3 d=vec3((gl_FragCoord.xy-.5*size)/focal,1.);float ds=dot(d,d);
 vec2 hit=nearBody?nucleus(normalize(look+d.x*rightAxis+d.y*upAxis)):vec2(0.);
 const float phases[37]=float[37](${dustPhase.map((v) => v.toExponential(5)).join(',')});
 float bin=acos(clamp(-dot(d,phaseSun)/sqrt(ds),-1.,1.))*36./pi;
 int idx=min(35,int(floor(bin)));
 float phase=phases[idx]*pow(phases[idx+1]/phases[idx],bin-float(idx))/phases[18];
 float depth=hit.x>0.?hit.x/sqrt(ds):1.e20;
 vec3 rgb=hit.y*vec3(1.,.925,.84);
 ivec2 cell=ivec2(screen)/32;
 int tile=cell.y*int(ceil(size.x/32.))+cell.x;
 int count=int(texelFetch(tileList,ivec2(0,tile),0).r);
 for(int i=0;i<count;i++){
   int row=int(texelFetch(tileList,ivec2(i+1,tile),0).r);
   vec4 loc=texelFetch(cloudData,ivec2(0,row),0), shapeAxis=texelFetch(cloudData,ivec2(1,row),0);
   vec3 a=shapeAxis.xyz,p=vec3((d.xy*loc.z-loc.xy)/loc.w,0.);
   float k=1.-shapeAxis.w*shapeAxis.w,da=dot(d,a),A=ds-k*da*da;
   float shift=(dot(p,d)-k*dot(p,a)*da)/A;
   vec3 m=p-d*shift;float ma=dot(m,a);vec3 ortho=m-ma*a;
   float perp=dot(ortho,ortho)+ma*ma*shapeAxis.w*shapeAxis.w;
   if(perp>12.6)continue;
   vec4 light=texelFetch(cloudData,ivec2(2,row),0);
   float root=sqrt(A),vis=column((-loc.z/loc.w+shift)*root,((depth-loc.z)/loc.w+shift)*root,
                                  dot(p,a)-da*shift,da/root,light.w);
   rgb+=light.rgb*(exp(-.5*perp)*sqrt(ds/A)*vis*gain*(shapeAxis.w<0.?phase:1.));
 }
 vec3 display=sqrt(1.-exp(-max(vec3(0.),rgb)));
 float alpha=hit.x>0.?1.:max(display.r,max(display.g,display.b));
 result=vec4(display,alpha);
}`;

// Cull the finite Gaussian support once per tile, before tracing individual rays.
function halleyGpu(canvas: OffscreenCanvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    depth: false,
    antialias: false,
  });
  if (!gl) return null;
  const { p, u } = program(gl, vertex, fragment);
  gl.useProgram(p);
  const textures: WebGLTexture[] = [];
  function texture(unit: number, name: string) {
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    const t = gl!.createTexture()!;
    textures.push(t);
    gl!.bindTexture(gl!.TEXTURE_2D, t);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
    gl!.uniform1i(u[name], unit);
  }
  texture(0, 'shape');
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 72, 37, 0, gl.RED, gl.FLOAT, halleyRadii);
  texture(1, 'granules');
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 256, 128, 0, gl.RED, gl.FLOAT, noiseLattice);
  texture(2, 'cloudData');
  texture(3, 'tileList');
  return {
    draw(frame: HalleyFrame) {
      const { w, h, clouds } = frame,
        nx = Math.ceil(w / 32),
        ny = Math.ceil(h / 32),
        bins: number[][] = Array.from({ length: nx * ny }, () => []);
      const data = new Float32Array(Math.max(1, clouds.length) * 12);
      clouds.forEach((c, i) => {
        data.set(
          [...c.centre, c.width, ...c.axis, c.scatters ? -c.ratio : c.ratio, ...c.light, c.clip],
          i * 12,
        );
        const [x0, y0, x1, y1] = c.bounds;
        for (let y = y0 >> 5; y < Math.ceil(y1 / 32); y++)
          for (let x = x0 >> 5; x < Math.ceil(x1 / 32); x++) bins[y * nx + x].push(i);
      });
      const stride = 1 + bins.reduce((m, bin) => Math.max(m, bin.length), 0),
        list = new Float32Array(stride * bins.length);
      bins.forEach((bin, i) => {
        list[i * stride] = bin.length;
        list.set(bin, i * stride + 1);
      });
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, Math.max(1, clouds.length), 0, gl.RGBA, gl.FLOAT, data);
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, stride, bins.length, 0, gl.RED, gl.FLOAT, list);
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u.size, w, h);
      gl.uniform1f(u.focal, frame.f);
      gl.uniform1f(u.gain, frame.gain);
      gl.uniform1f(u.solarAu, frame.solarAu);
      gl.uniform3fv(u.eye, frame.eye);
      gl.uniform3fv(u.rightAxis, frame.right);
      gl.uniform3fv(u.upAxis, frame.up);
      gl.uniform3fv(u.look, frame.look);
      gl.uniform3fv(u.sun, frame.sun);
      gl.uniform3fv(u.phaseSun, frame.phaseSun);
      gl.uniform1i(u.nearBody, Number(frame.near));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      for (const t of textures) gl.deleteTexture(t);
      gl.deleteProgram(p);
    },
  };
}

let engine: ReturnType<typeof halleyGpu> | undefined;
let buffer: OffscreenCanvas | undefined;
export function acceleratedHalley(frame: HalleyFrame) {
  try {
    if (engine === undefined) {
      if (typeof OffscreenCanvas === 'undefined') return null;
      buffer = new OffscreenCanvas(frame.w, frame.h);
      engine = halleyGpu(buffer);
    }
    if (!engine || !buffer) return null;
    if (buffer.width !== frame.w) buffer.width = frame.w;
    if (buffer.height !== frame.h) buffer.height = frame.h;
    engine.draw(frame);
    if (buffer.getContext('webgl2')?.isContextLost()) {
      engine = undefined;
      return null;
    }
    return buffer.transferToImageBitmap();
  } catch {
    engine?.dispose();
    engine = null;
    return null;
  }
}
