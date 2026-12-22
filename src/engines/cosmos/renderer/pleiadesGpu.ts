import { grid, illuminators, lower, reflectionVolume, upper } from './pleiadesDust';
import type { GalaxyView } from './galaxySky';
import { program } from './glProgram';

const vertex = `#version 300 es
void main(){
 vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D field;
uniform vec3 eye, rightAxis, upAxis, back, lights[4];
uniform vec4 lens;
uniform float exposure, spacing;
out vec4 result;
void main(){
 vec3 ray=normalize(-back+rightAxis*(gl_FragCoord.x-lens.x)/lens.z+upAxis*(lens.y-lens.w+gl_FragCoord.y)/lens.z);
 const vec3 low=vec3(${lower}), high=vec3(${upper});
 vec3 inv=1./mix(ray,vec3(1e-12),lessThan(abs(ray),vec3(1e-12)));
 vec3 a=(low-eye)*inv,b=(high-eye)*inv;
 vec3 near3=min(a,b),far3=max(a,b);
 float lo=max(0.,max(near3.x,max(near3.y,near3.z))),hi=min(far3.x,min(far3.y,far3.z));
 if(hi<=lo){result=vec4(0.);return;}
 vec4 along,side;
 for(int k=0;k<4;k++){
   vec3 v=lights[k]-eye;along[k]=dot(v,ray);side[k]=max(1e-8,dot(v,v)-along[k]*along[k]);
 }
 int n=min(144,int(ceil((hi-lo)/spacing)));float dt=(hi-lo)/float(n);
 float total=0.;
 for(int j=0;j<144;j++){
   if(j>=n)break;
   float t=lo+(float(j)+.5)*dt;
   vec4 light=texture(field,(eye+ray*t-low)/(high-low));
   if(dot(light,light)==0.)continue;
   vec4 s=along-t,mu=clamp(s*inversesqrt(side+s*s),-1.,1.);
   vec4 base=1.+.58*.58-1.16*mu;
   total+=dot(light*light,(1.-.58*.58)*inversesqrt(base)/base);
 }
 float alpha=1.-exp(-total*dt*exposure);
 result=vec4(vec3(122./255.,175./255.,1.)*alpha,alpha);
}`;
function create() {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(1, 1),
    gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
    });
  if (!gl) return null;
  const { p, u } = program(gl, vertex, fragment);
  gl.useProgram(p);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, texture);
  for (const edge of [gl.TEXTURE_WRAP_R, gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_3D, edge, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, ...grid, 0, gl.RGBA, gl.UNSIGNED_BYTE, reflectionVolume());
  gl.uniform3fv(
    u['lights[0]'],
    illuminators.flatMap((s) => s.position),
  );
  return (view: GalaxyView, settled: boolean) => {
    if (canvas.width !== view.width) canvas.width = view.width;
    if (canvas.height !== view.height) canvas.height = view.height;
    gl.viewport(0, 0, view.width, view.height);
    gl.uniform3fv(u.eye, view.eye);
    gl.uniform3fv(u.rightAxis, view.right);
    gl.uniform3fv(u.upAxis, view.up);
    gl.uniform3fv(u.back, view.front);
    gl.uniform4f(u.lens, view.cx, view.cy, view.focal, view.height);
    gl.uniform1f(u.exposure, view.reflection!);
    gl.uniform1f(u.spacing, settled ? 0.08 : 0.15);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('Volume WebGL indisponible');
    return canvas.transferToImageBitmap();
  };
}
let paint: ReturnType<typeof create> | undefined;
export function acceleratedReflection(view: GalaxyView, settled: boolean) {
  try {
    if (paint === undefined) paint = create();
    return paint?.(view, settled) ?? null;
  } catch {
    paint = null;
    return null;
  }
}
