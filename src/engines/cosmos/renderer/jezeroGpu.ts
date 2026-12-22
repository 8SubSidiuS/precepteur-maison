import type { Vec3 } from '../types';
import { program } from './glProgram';
import { shadowSize, shadowSpan, type RoverAxes, type RoverShadow, type SurfaceCamera } from './jezero';
import { probeVertexStride, type ProbeMesh } from './voyagerMesh';
import { rockShadowSize, rockShadowSpan, type surfaceShadow, type SurfaceMesh } from './jezeroSurface';

export interface JezeroFrame {
  terrainLight: ReturnType<typeof surfaceShadow> | null;
  ground: SurfaceMesh;
  rover: ProbeMesh;
  route: SurfaceMesh | null;
  axes: RoverAxes;
  shadow: RoverShadow;
  camera: SurfaceCamera;
  sun: Vec3;
  east: number;
  north: number;
  map: boolean;
}
const skyFn = `
vec3 marsSky(vec3 ray,vec3 sun){
  float mu=dot(ray,sun),e=max(0.,ray.z);
  vec3 dusk=mix(vec3(.79,.585,.422),vec3(.46,.337,.26),1.-exp(-e*3.));
  vec3 haze=mix(dusk,vec3(.65,.72,.77),.68*exp(-45.*(1.-mu)));
  return mix(haze,vec3(1.,.96,.84),smoothstep(.999975,.999995,mu));
}`;
const vertex = `#version 300 es
layout(location=0)in vec3 pos;layout(location=1)in vec3 norm;layout(location=2)in vec3 rgb;layout(location=3)in vec2 props;
uniform vec3 eye,right,up,forward;uniform vec2 lens;uniform mat3 basis;
out vec3 P,N,albedo;out vec2 material;
void main(){P=basis*pos;N=basis*norm;albedo=rgb;material=props;vec3 d=P-eye;float z=dot(d,forward);
 gl_Position=vec4(dot(d,right)*lens.x,dot(d,up)*lens.y,.06-z,z);}`;
const frag =
  `#version 300 es
precision highp float;precision highp int;
in vec3 P,N,albedo;in vec2 material;uniform vec3 eye,sun,shX,shY,shCenter;uniform vec2 origin;
uniform highp sampler2D shadowTex,rockTex;uniform vec3 rockX,rockY,rockCenter;uniform bool hasRockMap;out vec4 outColor;
` +
  skyFn +
  `
float hash(vec2 p){
 uvec2 v=uvec2(ivec2(p));
 uint h=(v.x*1597334677u)^(v.y*3812015801u);h=(h^(h>>16u))*2246822519u;
 return float((h^(h>>13u))>>8u)/16777216.;
}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float visible(highp sampler2D tex,ivec2 p,float h){ivec2 size=textureSize(tex,0);if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,size)))return 1.;
 return step(texelFetch(tex,p,0).r,h);}
void main(){
 if(material.x < -1.5){outColor=vec4(albedo,1.);return;}
 vec3 n=normalize(N),v=normalize(eye-P);if(material.x>=0. && dot(n,v)<0.)n=-n;
 vec3 base=albedo;vec2 q=P.xy+origin;float ground=material.x<-.75?1.:0.;
 if(ground>.5){
   float footprint=max(fwidth(q.x),fwidth(q.y));
   float broad=noise(q*.0028),layer=noise(q*.022),strata=noise(q*.39);
   float fine=(noise(q*32.)-.5)*(1.-smoothstep(.007,.045,footprint));
   float sand=(noise(q*4.7)-.5)*(1.-smoothstep(.04,.27,footprint));
   float wind=sin(q.x*3.9+q.y*6.1+4.*strata)*(1.-smoothstep(.04,.4,footprint));
   base=mix(vec3(.24,.111,.056),vec3(.54,.318,.179),.25+.25*broad+.32*layer+.15*strata);
   base*=.97+.34*fine+.21*sand+.055*wind;
   n=normalize(n+vec3(.14*fine+.07*sand,.05*wind,0));
   // Rounded grit below the DEM resolution; the footprint suppresses subpixel sparkle.
   vec2 cell=q*9.+1.3*vec2(noise(q*1.1),noise(q*.82+27.)),id=floor(cell);
   vec2 p=fract(cell)-(.16+.68*vec2(hash(id),hash(id+17.)));
   float r=.028+.172*pow(hash(id+51.),2.),grain=length(p*vec2(.78,1.35))/r;
   float coverage=(1.-smoothstep(.75,1.05,grain))*(1.-smoothstep(.015,.09,footprint));
   float shade=1.-smoothstep(.55,1.55,length((p+.11*sun.xy)*vec2(.78,1.35))/r);
   base*=1.-.27*shade*(1.-smoothstep(.015,.09,footprint));
   base=mix(base,vec3(.20,.121,.08)*(.72+.52*hash(id+34.)),coverage);
   n=normalize(mix(n,normalize(n+vec3(p*vec2(1.,1.6)/r,0)),coverage*.82));
 } else if(material.x<0.){
   vec3 detail=P+vec3(origin,0.);float f=(noise(detail.xy*26.+detail.z*14.)-.5)*(1.-smoothstep(.02,.12,max(fwidth(detail.x),fwidth(detail.y))));
   base*=.89+.34*f+.19*noise(detail.xy*4.+detail.z);
   n=normalize(n+vec3(f*.13,-f*.11,0));

 }
 vec3 rel=P-shCenter; vec2 s=(vec2(dot(rel,shX),dot(rel,shY))/${shadowSpan.toFixed(1)}+.5)*float(textureSize(shadowTex,0).x)-.5;
 ivec2 pix=ivec2(floor(s));vec2 t=fract(s);float depth=dot(rel,sun)+.015;
 float lit=mix(mix(visible(shadowTex,pix,depth),visible(shadowTex,pix+ivec2(1,0),depth),t.x),mix(visible(shadowTex,pix+ivec2(0,1),depth),visible(shadowTex,pix+ivec2(1),depth),t.x),t.y);
 if(hasRockMap){
   vec3 a=P-rockCenter;int size=textureSize(rockTex,0).x;
   vec2 p=(.5+vec2(dot(a,rockX),dot(a,rockY))/${rockShadowSpan.toFixed(1)})*float(size)-.5;
   ivec2 ix=ivec2(floor(p));vec2 g=fract(p);
   float h=dot(a,sun)+.021+.06*(1.-max(0.,dot(n,sun)));
   float clear=mix(mix(visible(rockTex,ix,h),visible(rockTex,ix+ivec2(1,0),h),g.x),
     mix(visible(rockTex,ix+ivec2(0,1),h),visible(rockTex,ix+ivec2(1),h),g.x),g.y);
   lit=min(lit,clear);
 }
 float nl=max(0.,dot(n,sun)),nv=max(0.,dot(n,v));vec3 H=normalize(v+sun);
 float rough=clamp(material.y,.20,1.),metal=max(0.,material.x),nh=max(0.,dot(n,H)),a2=pow(rough,4.);
 float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
 vec3 F=mix(vec3(.04),base,metal)+(1.-mix(vec3(.04),base,metal))*pow(1.-max(0.,dot(v,H)),5.);
 float G=.5/max(.001,nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl));
 float occlusion=material.x<0.?1.-.36*exp(-.95*dot(P.xy,P.xy)):mix(.34,1.,smoothstep(.02,.70,P.z));
 vec3 fill=base*(.24+.17*max(n.z,0.))*vec3(1.,.84,.72)*occlusion;
 vec3 direct=nl*lit*(base*(1.-.83*metal)*(1.-F)+3.14159*D*G*F)*1.23;
 vec3 colour=pow(1.-exp(-1.75*(direct+fill)),vec3(1./2.2));
 float mist=1.-exp(-length(P-eye)*.000043);
 outColor=vec4(mix(colour,marsSky(-v,sun),mist*.90),1.);
}`;
export function jezeroGpu(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const terrain = program(gl, vertex, frag);
  const sky = program(
    gl,
    `#version 300 es
 out vec2 uv;void main(){uv=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;gl_Position=vec4(uv,0,1);}`,
    `#version 300 es
 precision highp float;in vec2 uv;uniform vec3 forward,right,up,sun;uniform vec2 lens;out vec4 colour;` +
      skyFn +
      `
 void main(){colour=vec4(marsSky(normalize(forward+right*uv.x/lens.x+up*uv.y/lens.y),sun),1.);}`,
  );
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const rockTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, rockTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([0]));
  gl.activeTexture(gl.TEXTURE0);
  let lastRock: JezeroFrame['terrainLight'] = null;
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  function upload(mesh: SurfaceMesh | ProbeMesh) {
    const vao = gl!.createVertexArray(),
      vb = gl!.createBuffer(),
      ib = gl!.createBuffer();
    gl!.bindVertexArray(vao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, vb);
    gl!.bufferData(gl!.ARRAY_BUFFER, mesh.vertices, gl!.STATIC_DRAW);
    for (const [i, size, offset] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 3, 24],
      [3, 2, 36],
    ]) {
      gl!.enableVertexAttribArray(i);
      gl!.vertexAttribPointer(i, size, gl!.FLOAT, false, 4 * probeVertexStride, offset);
    }
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, ib);
    gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, mesh.indices, gl!.STATIC_DRAW);
    return {
      vao,
      dispose() {
        gl!.deleteVertexArray(vao);
        gl!.deleteBuffer(vb);
        gl!.deleteBuffer(ib);
      },
    };
  }
  const meshes = new Map<SurfaceMesh | ProbeMesh, ReturnType<typeof upload>>();
  let last: RoverShadow | null = null;
  return {
    draw(frame: JezeroFrame) {
      const w = canvas.width,
        h = canvas.height,
        f = Math.min(0.94 * h, 0.98 * w),
        c = frame.camera;
      gl.viewport(0, 0, w, h);
      gl.clearDepth(0);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      for (const pass of [sky, terrain]) {
        const u = pass.u;
        gl.useProgram(pass.p);
        gl.uniform3fv(u.forward, c.forward);
        gl.uniform3fv(u.right, c.right);
        gl.uniform3fv(u.up, c.up);
        gl.uniform3fv(u.sun, frame.sun);
        gl.uniform2f(u.lens, (2 * f) / w, (2 * f) / h);
        if (pass === sky) {
          gl.bindVertexArray(null);
          gl.disable(gl.DEPTH_TEST);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          continue;
        }
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.GREATER);
        gl.uniform3fv(u.eye, c.eye);
        gl.uniform2f(u.origin, frame.east, frame.north);
        const sh = frame.shadow;
        gl.uniform3fv(u.shX, sh.right);
        gl.uniform3fv(u.shY, sh.up);
        gl.uniform3fv(u.shCenter, sh.center);
        if (last !== sh) {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, shadowSize, shadowSize, 0, gl.RED, gl.FLOAT, sh.depths);
          last = sh;
        }
        gl.uniform1i(u.shadowTex, 0);
        gl.uniform1i(u.rockTex, 1);
        gl.uniform1i(u.hasRockMap, Number(!!frame.terrainLight));
        if (frame.terrainLight) {
          const light = frame.terrainLight;
          if (light !== lastRock) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, rockTex);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.R32F,
              rockShadowSize,
              rockShadowSize,
              0,
              gl.RED,
              gl.FLOAT,
              light.depths,
            );
            gl.activeTexture(gl.TEXTURE0);
            lastRock = light;
          }
          gl.uniform3fv(u.rockX, light.right);
          gl.uniform3fv(u.rockY, light.up);
          gl.uniform3fv(u.rockCenter, light.centre);
        }
        const list = [frame.ground, frame.route, frame.map ? null : frame.rover];
        for (const [m, item] of meshes)
          if (!list.includes(m)) {
            item.dispose();
            meshes.delete(m);
          }
        for (const m of list) {
          if (!m) continue;
          let item = meshes.get(m);
          if (!item) {
            item = upload(m);
            meshes.set(m, item);
          }
          if (frame.map && m === frame.route) gl.disable(gl.DEPTH_TEST);
          gl.uniformMatrix3fv(u.basis, false, m === frame.rover ? frame.axes.flat() : identity);
          gl.bindVertexArray(item.vao);
          gl.drawElements(
            gl.TRIANGLES,
            m.indices.length,
            m.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
            0,
          );
        }
      }
    },
    dispose() {
      for (const item of meshes.values()) item.dispose();
      gl.deleteTexture(tex);
      gl.deleteTexture(rockTex);
      gl.deleteProgram(sky.p);
      gl.deleteProgram(terrain.p);
    },
  };
}
