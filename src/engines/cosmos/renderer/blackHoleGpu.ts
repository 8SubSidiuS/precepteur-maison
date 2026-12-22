import {
  flareAzimuth,
  flareDurationSeconds,
  flareOmega,
  flarePeakSeconds,
  flareRadius,
  horizonSeconds,
  maxAzimuth,
  photonAngles,
  photonSteps,
  photonTable,
} from '../physics/schwarzschild';
import type { GalaxyView } from './galaxySky';
import { lensFrame, type NuclearView } from './blackHole';
import { flowWidth, flowHeight, skyWidth, skyHeight, nuclearMedia, nuclearSkyLevels } from './nuclearSky';
import { program } from './glProgram';
const vertex = `#version 300 es
void main(){
  vec2 xy=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(xy*2.-1.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D paths, excess, sky, flow;
uniform vec3 eyeDir,side,up,back;
uniform vec4 lens;
uniform float radius,critical,time,observerStar;
uniform bool plasma,bending,flare;
out vec4 color;
const float pi=3.141592653589793;
float trajectory(sampler2D table,float row,float x){
  ivec2 i=ivec2(floor(vec2(x,row)));vec2 f=fract(vec2(x,row));
  ivec2 j=min(i+1,ivec2(${photonSteps + 1},${photonAngles - 1}));
  return mix(mix(texelFetch(table,i,0).r,texelFetch(table,ivec2(j.x,i.y),0).r,f.x),
             mix(texelFetch(table,ivec2(i.x,j.y),0).r,texelFetch(table,j,0).r,f.x),f.y);
}
float pathRow(float alpha){
  float scale=critical*1.e-5,width=alpha<critical?critical:pi-critical;
  float offset=log(1.+abs(alpha-critical)/scale)/log(1.+width/scale);
  float index=.5*(1.+(alpha<critical?-offset:offset));
  float lo=alpha<critical?0.:${photonAngles / 2}.;
  return clamp(index*${photonAngles}.-(alpha<critical?0.:1.),lo,lo+${photonAngles / 2 - 1}.);
}
vec3 trace(vec2 p,out float alpha){
  vec3 ray=normalize(p.x*side+p.y*up-back);
  float mu=clamp(dot(ray,eyeDir),-1.,1.);
  vec3 transverse=ray-mu*eyeDir;
  float sn=length(transverse);alpha=atan(sn,-mu);
  vec3 b=sn>.000001?transverse/sn:side;
  float row=pathRow(alpha),nextRow=pathRow(min(pi,alpha+inversesqrt(1.+dot(p,p))/lens.z));
  bool capturedFlat=mu<0. && radius*sn<1.;
  float flatLimit=capturedFlat ? asin(clamp(radius*sn,0.,1.))-alpha : pi-alpha;
  float escape=bending ? trajectory(paths,row,0.) : (capturedFlat ? -1.:flatLimit);
  float impact=radius*sn/sqrt(1.-1./radius);
  vec3 rgb=vec3(0.);float trans=1.;
  if(plasma){
    float phi=atan(-eyeDir.z,b.z);if(phi<=0.)phi+=pi;
    float lambda=-impact*cross(eyeDir,b).z;
    for(int i=0;i<4;i++,phi+=pi){
      if((escape>=0. && phi>escape) || (!bending && phi>flatLimit))break;
      float u=bending ? trajectory(paths,row,1.+min(${photonSteps}.,phi*${photonSteps / maxAzimuth})) : sin(alpha+phi)/max(1.e-8,radius*sn);
      if(u<=1./18. || u>=1./3.)continue;
      float r=1./u,c=cos(phi),s=sin(phi);
      vec3 pos=eyeDir*c+b*s;
      float chord=sqrt(max(0.,radius*radius+r*r-2.*radius*r*c));
      float radialDist=observerStar-(r+log(r-1.));
      float flightTime=bending ? sqrt(1.+radialDist*radialDist)-1.+
        trajectory(excess,row,1.+min(${photonSteps}.,phi*${photonSteps / maxAzimuth})) : chord;
      float emissionTime=time-flightTime;
      float az=atan(pos.y,pos.x);
      float omega=sqrt(.5*u*u*u);
      float cosine=abs(-eyeDir.z*s+b.z*c)*impact*u*sqrt(1.-u);
      float apparent=chord*u*inversesqrt(1.+dot(p,p))/lens.z;
      float spread=max(apparent/max(.07,cosine),bending?abs(trajectory(paths,nextRow,1.+min(${photonSteps}.,phi*${photonSteps / maxAzimuth}))-u)/u:0.);
      float lod=log2(max(1.,max(spread*${flowHeight}./log(6.),${flowWidth}./(2.*pi)*(apparent+1.5*abs(emissionTime)*omega*spread))));
      vec2 pattern=textureLod(flow,vec2((az-emissionTime*omega)/(2.*pi),log(r/3.)/log(6.)),lod).rg;
      float q=pattern.r;
      float g=sqrt((1.-1.5*u)/(1.-1./radius))/(1.-omega*lambda);
      float edge=min(1.,(r-3.)*1.6)*min(1.,(18.-r)/5.);
      float emiss=edge*pow(3.7*u,2.45)*(.12+5.3*pow(q,2.7));
      float absorb=1.-exp(-.80*edge*(.6+.9*q)/max(.19,cosine));
      float heat=min(1.,sqrt(3.*u)*(.48+.62*pattern.g)*sqrt(g));
      float boost=trans*g*g*g;
      rgb+=boost*absorb*emiss*(flare?.24:3.6)*vec3(1.38,.18+.59*heat,.028+.51*heat*heat*heat);
      if(flare){
        float dt=emissionTime-${flarePeakSeconds / horizonSeconds};
        float dr=(r-${flareRadius}.)/.48;
        float t=dt*${horizonSeconds / flareDurationSeconds};
        float arc=az-${flareAzimuth}-dt*${flareOmega};
        float strength=exp(-.5*dr*dr-(1.-cos(arc))/.09-.5*t*t);
        float filaments=.18+3.8*q*q*q+1.6*pattern.g*pattern.g*pattern.g;
        rgb+=9.*boost*strength*filaments*vec3(1.,.82,.65);
      }
      trans*=1.-absorb*(flare?.18:1.);
    }
  }
  if(escape>=0. && trans>.001){
    vec3 d=eyeDir*cos(escape)+b*sin(escape);
    vec2 uv=vec2(.5+atan(d.y,d.x)/(2.*pi),.5+asin(clamp(d.z,-1.,1.))/pi);
    float pixel=inversesqrt(1.+dot(p,p))/lens.z;
    float radialStep=bending && alpha+pixel<pi?trajectory(paths,nextRow,0.)-escape:-pixel;
    float lateralStep=sn>.000001?sin(escape)*pixel/sn:pixel;
    vec3 n=cross(eyeDir,b);
    float cosLat=max(.000001,length(d.xy));
    vec2 mapScale=vec2(${skyWidth}./(2.*pi*cosLat*cosLat),${skyHeight}./(pi*cosLat));
    vec2 dr=radialStep*mapScale*vec2(n.z,-eyeDir.z*sin(escape)+b.z*cos(escape));
    vec2 dl=lateralStep*mapScale*vec2(d.x*n.y-d.y*n.x,n.z);
    vec2 axis=dot(dr,dr)>=dot(dl,dl)?dr:dl;
    float major=max(1.,length(axis)),minor=max(max(1.,abs(dr.x*dl.y-dr.y*dl.x)/major),major/8.);
    int count=min(8,int(ceil(major/minor)));
    vec2 spacing=axis/(vec2(${skyWidth}.,${skyHeight}.)*float(count));
    float lod=log2(minor);
    for(int tap=0;tap<8;tap++){
      if(tap>=count)break;
      vec3 env=textureLod(sky,uv+spacing*(float(tap)+.5-float(count)*.5),lod).rgb;
      rgb+=trans*env*env/float(count);
    }
  }
  return rgb;
}
void main(){
  vec2 p=vec2(gl_FragCoord.x-lens.x,lens.y-(lens.w-gl_FragCoord.y))/lens.z;
  float a;
  vec3 rgb=trace(p,a);
  if(plasma && abs(a-(bending?critical:asin(1./radius)))<1.6/lens.z){
    vec2 d=vec2(.25,-.25)/lens.z;
    rgb=trace(p+d.xx,a);
    rgb+=trace(p+d.xy,a);
    rgb+=trace(p+d.yx,a);
    rgb+=trace(p+d.yy,a);
    rgb*=.25;
  }
  color=vec4(sqrt(1.-exp(-rgb)),1.);
}`;
function create() {
  if (typeof OffscreenCanvas !== 'function') return null;
  const canvas = new OffscreenCanvas(1, 1),
    gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false });
  if (!gl) return null;
  const { p, u } = program(gl, vertex, fragment);
  gl.useProgram(p);
  const { sky, flow } = nuclearMedia();
  function texture(
    unit: number,
    name: string,
    w: number,
    h: number,
    bytes: Uint8Array,
    levels?: Uint8Array[],
  ) {
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    gl!.bindTexture(gl!.TEXTURE_2D, gl!.createTexture());
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, w, h, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, bytes);
    if (levels) {
      for (let level = 1; level < levels.length; level++)
        gl!.texImage2D(
          gl!.TEXTURE_2D,
          level,
          gl!.RGBA8,
          Math.max(1, w >> level),
          Math.max(1, h >> level),
          0,
          gl!.RGBA,
          gl!.UNSIGNED_BYTE,
          levels[level],
        );
    } else gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    gl!.uniform1i(u[name], unit);
  }
  texture(1, 'sky', skyWidth, skyHeight, sky, nuclearSkyLevels());
  texture(2, 'flow', flowWidth, flowHeight, flow);
  function scalarTexture(unit: number, name: string) {
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    gl!.bindTexture(gl!.TEXTURE_2D, gl!.createTexture());
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
    gl!.uniform1i(u[name], unit);
  }
  scalarTexture(0, 'paths');
  scalarTexture(3, 'excess');
  let previous = 0;
  return (view: GalaxyView, model: NuclearView) => {
    const frame = lensFrame(view),
      lut = photonTable(frame.r);
    if (lut.radius !== previous) {
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, photonSteps + 2, photonAngles, 0, gl.RED, gl.FLOAT, lut.paths);
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R32F,
        photonSteps + 2,
        photonAngles,
        0,
        gl.RED,
        gl.FLOAT,
        lut.excess,
      );
      previous = lut.radius;
    }
    if (canvas.width !== view.width) canvas.width = view.width;
    if (canvas.height !== view.height) canvas.height = view.height;
    gl.viewport(0, 0, view.width, view.height);
    gl.uniform3fv(u.eyeDir, frame.observer);
    gl.uniform3fv(u.side, frame.right);
    gl.uniform3fv(u.up, frame.up);
    gl.uniform3fv(u.back, frame.back);
    gl.uniform1f(u.radius, frame.r);
    gl.uniform1f(u.observerStar, frame.r + Math.log(frame.r - 1));
    gl.uniform1i(u.flare, Number(!!model.flare));
    gl.uniform1f(u.critical, lut.critical);
    gl.uniform1f(u.time, model.seconds / horizonSeconds);
    gl.uniform1i(u.plasma, Number(model.plasma));
    gl.uniform1i(u.bending, Number(model.bending));
    gl.uniform4f(u.lens, view.cx, view.cy, view.focal, view.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw Error('Relativistic framebuffer unavailable');
    return canvas.transferToImageBitmap();
  };
}
let renderer: ReturnType<typeof create> | undefined;
export function acceleratedBlackHole(view: GalaxyView, model: NuclearView) {
  try {
    if (renderer === undefined) renderer = create();
    return renderer?.(view, model) ?? null;
  } catch (error) {
    console.warn('Relativistic sky switched to software.', error);
    renderer = null;
    return null;
  }
}
