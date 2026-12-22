import type { Vec3 } from '../types';
import { dustEye, extinctionRGB, surveyRadiusPc, galacticVector, type DustMap } from './localDust';
import { program } from './glProgram';
import type { GalaxyView } from './galaxySky';

// The same density decoding and 3 pc transition are used for finite star rays
// in the vertex stage and for the full diffuse sky in the fragment stage.
export const dustGLSL = `
const vec3 extinctionRGB=vec3(${extinctionRGB.join(',')});
uniform highp sampler3D coarseDust, fineDust, surveyDust;
uniform bool extendedDust;
uniform vec3 corners[3], gridOrigin, gridSize, dustEyePc;
vec2 segment(vec3 lo, vec3 hi, vec3 eye, vec3 ray, float limit){
  vec3 inv=1./mix(vec3(1e-8),ray,greaterThan(abs(ray),vec3(1e-8)));
  vec3 a=(lo-eye)*inv,b=(hi-eye)*inv,n=min(a,b),f=max(a,b);
  return vec2(max(0.,max(n.x,max(n.y,n.z))),min(limit,min(f.x,min(f.y,f.z))));
}
vec4 dustCoreTrace(vec3 eye,vec3 dir,float limit,bool scatter){
  vec2 main=segment(gridOrigin,gridOrigin+gridSize*10.,eye,dir,limit);
  if(main.y<=main.x)return vec4(0.);
  vec2 spans[3];for(int i=0;i<3;i++)spans[i]=segment(corners[i],corners[i]+80.,eye,dir,limit);
  float t=main.x,tau=0.;vec3 glow=vec3(0.);
  for(int j=0;j<640;j++){
    if(t>=main.y-.0001)break;
    float stop=main.y;int brick=-1;
    for(int i=0;i<3;i++){
      vec2 s=spans[i];
      if(s.y<=s.x || s.y<=t+.0001)continue;
      if(s.x>t+.0001)stop=min(stop,s.x);
      else {brick=i;stop=min(stop,s.y);}
    }
    float ds=min(stop-t,brick<0?6.6:.66);
    vec3 pos=eye+dir*(t+.5*ds);
    vec4 material=textureLod(coarseDust,(pos-gridOrigin)/(10.*gridSize),0.);
    if(brick>=0){
      vec3 q=pos-corners[brick],edge=min(q,80.-q);
      vec3 uv=clamp(q,vec3(.5),vec3(79.5));uv.z+=float(brick)*80.;
      vec4 fine=textureLod(fineDust,uv/vec3(80.,80.,240.),0.);
      material=mix(material,fine,clamp(min(edge.x,min(edge.y,edge.z))/3.,0.,1.));
    }
    float dt=(exp(material.r*11.512935465)-1.)*.00001*ds;
    if(scatter)glow+=exp(-tau*extinctionRGB)*(1.-exp(-dt*extinctionRGB))*.9*material.gba*material.gba;
    tau+=dt;t+=ds;
  }
  return vec4(glow,tau);
}
vec2 observedSegment(vec3 eye,vec3 dir,float limit){
  if(!extendedDust)return segment(gridOrigin,gridOrigin+gridSize*10.,eye,dir,limit);
  vec3 perpendicular=cross(eye,dir);
  float disc=${surveyRadiusPc}.0*${surveyRadiusPc}.0-dot(perpendicular,perpendicular);
  if(disc<=0.)return vec2(0.);
  float halfChord=sqrt(disc),mid=-dot(eye,dir);
  return vec2(max(0.,mid-halfChord),min(limit,mid+halfChord));
}
float outerColumn(vec3 eye,vec3 dir,vec2 span){
  if(span.y<=span.x)return 0.;
  float n=ceil((span.y-span.x)/8.25), ds=(span.y-span.x)/n,tau=0.;
  for(int i=0;i<302;i++){
    if(float(i)>=n)break;
    vec3 p=eye+dir*(span.x+(float(i)+.5)*ds);
    float density=textureLod(surveyDust,.5+p/2500.,0.).r;
    tau+=(exp(density*11.512935465)-1.)*.00001*ds;
  }
  return tau;
}
vec4 dustTrace(vec3 eye,vec3 dir,float limit,bool scatter){
  vec4 core=dustCoreTrace(eye,dir,limit,scatter);
  if(!extendedDust)return core;
  vec2 sphere=observedSegment(eye,dir,limit);
  if(sphere.y<=sphere.x)return core;
  vec2 box=segment(gridOrigin,gridOrigin+gridSize*10.,eye,dir,limit);
  bool throughCore=box.y>box.x;
  float front=outerColumn(eye,dir,vec2(sphere.x,throughCore?min(sphere.y,box.x):sphere.y));
  float back=throughCore?outerColumn(eye,dir,vec2(max(box.y,sphere.x),sphere.y)):0.;
  return vec4(core.rgb*exp(-front*extinctionRGB),front+core.a+back);
}`;

export function dustTextures(gl: WebGL2RenderingContext, map: DustMap, firstUnit = 3) {
  const textures: WebGLTexture[] = [];
  const grids = map.grids;
  const first = grids[1].data;
  const layers = new Uint8Array(map.bytes, first.byteOffset, first.length * 3);
  for (const [unit, size, data] of [
    [firstUnit, grids[0].size, grids[0].data],
    [firstUnit + 1, [80, 80, 240], layers],
    [firstUnit + 2, map.outer?.grid.size ?? [1, 1, 1], map.outer?.grid.data ?? new Uint8Array(1)],
  ] as const) {
    const tex = gl.createTexture()!;
    textures.push(tex);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, param, gl.CLAMP_TO_EDGE);
    for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_3D, param, gl.LINEAR);
    const scalar = unit === firstUnit + 2;
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      scalar ? gl.R8 : gl.RGBA8,
      size[0],
      size[1],
      size[2],
      0,
      scalar ? gl.RED : gl.RGBA,
      gl.UNSIGNED_BYTE,
      data,
    );
  }
  return {
    bind(u: Record<string, WebGLUniformLocation>, eye: Vec3) {
      gl.uniform1i(u.coarseDust, firstUnit);
      gl.uniform1i(u.fineDust, firstUnit + 1);
      gl.uniform1i(u.surveyDust, firstUnit + 2);
      gl.uniform1i(u.extendedDust, Number(!!map.outer));
      gl.uniform3fv(
        u['corners[0]'],
        grids.slice(1).flatMap((g) => g.origin),
      );
      gl.uniform3fv(u.gridOrigin, grids[0].origin);
      gl.uniform3fv(u.gridSize, grids[0].size);
      gl.uniform3fv(u.dustEyePc, eye);
    },
    dispose() {
      textures.forEach((t) => gl.deleteTexture(t));
    },
  };
}
const vertex = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const fragment = `#version 300 es
precision highp float;
${dustGLSL}
uniform vec3 rightAxis, upAxis, frontAxis;
uniform vec2 size, principal;uniform float focal,limit;
out vec4 color;
void main(){
 vec2 pixel=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
 vec3 dir=normalize(-frontAxis+rightAxis*((pixel.x-principal.x)/focal)+upAxis*((principal.y-pixel.y)/focal));
 float tau=dustTrace(dustEyePc,dir,limit,false).a;
 float covered=1.-exp(-tau);
 color=vec4(vec3(.012,.018,.029)+vec3(.94,.67,.38)*sqrt(covered),1.);
}`;
function renderer(map: DustMap) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) return null;
  const { p, u } = program(gl, vertex, fragment);
  const volumes = dustTextures(gl, map);
  return (view: GalaxyView) => {
    if (gl.isContextLost()) return null;
    if (canvas.width !== view.width) canvas.width = view.width;
    if (canvas.height !== view.height) canvas.height = view.height;
    gl.viewport(0, 0, view.width, view.height);
    gl.useProgram(p);
    volumes.bind(u, dustEye(view.eye));
    gl.uniform3fv(u.rightAxis, galacticVector(view.right));
    gl.uniform3fv(u.upAxis, galacticVector(view.up));
    gl.uniform3fv(u.frontAxis, galacticVector(view.front));
    gl.uniform2f(u.size, view.width, view.height);
    gl.uniform2f(u.principal, view.cx, view.cy);
    gl.uniform1f(u.focal, view.focal);
    gl.uniform1f(u.limit, view.dustDepth ?? 1500);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas.transferToImageBitmap();
  };
}
let draw: ReturnType<typeof renderer> | undefined;
let currentMap: DustMap | undefined;
export function acceleratedDust(view: GalaxyView, map: DustMap) {
  try {
    if (currentMap !== map || draw === undefined) {
      currentMap = map;
      draw = renderer(map);
    }
    return draw?.(view) ?? null;
  } catch (e) {
    console.warn('Rendu logiciel de la poussière', e);
    draw = null;
    return null;
  }
}
