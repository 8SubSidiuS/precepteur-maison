import type { SolarSlopes } from './solarTerrain';
import { shapeSunlight } from './radialShape';
import { sampledSlopes } from './solarTerrain';
import { measurement, titanEcho } from './titanSurvey';
import { radarRadius, type RadarLayer } from './surfaceRadar';
import { venusSignal } from './venusSurvey';

const sea = [0.12, 0.27, 0.36],
  upland = [0.85, 0.69, 0.43],
  direct = [0.32, 0.8, 0.74],
  inferred = [0.27, 0.25, 0.35],
  missing = [0.49, 0.37, 0.25];
const basalt = [0.27, 0.18, 0.15],
  highland = [0.99, 0.8, 0.53],
  emLow = [0.22, 0.35, 0.78],
  emHigh = [0.98, 0.73, 0.26];
const rgb = (a: number[]) => 'vec3(' + a.join(',') + ')';
export function radarPixel(
  field: SolarSlopes,
  mode: RadarLayer,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  footprint: number,
  out: Float32Array,
) {
  const length = Math.hypot(x, y, z),
    nx = x / length,
    ny = y / length,
    nz = z / length,
    cos = Math.hypot(nx, ny);
  const u = 0.5 + Math.atan2(y, x) / (2 * Math.PI),
    v = 0.5 - Math.asin(Math.min(1, Math.max(-1, nz))) / Math.PI;
  sampledSlopes(field, x, y, nz, out);
  const east = cos > 1e-6 ? (sy * nx - sx * ny) / cos : 0,
    north = cos > 1e-6 ? sz * cos - ((sx * nx + sy * ny) * nz) / cos : 0;
  const lighting =
    (sx * nx + sy * ny + sz * nz - east * out[3] - north * out[4]) / Math.hypot(1, out[3], out[4]);
  const venus = field.venus;
  const shade = 0.58 + 0.42 * Math.sqrt(Math.max(0, lighting)),
    h = Math.max(
      0,
      Math.min(
        1,
        venus
          ? ((length - 1) * radarRadius.venus * 1000 + 2800) / 14000
          : ((length - 1) * radarRadius.titan * 1000 + 2000) / 3150,
      ),
    );
  if (mode === 'emission' && venus) {
    venusSignal(venus, u, v, out, true);
    const mask = out[1],
      e = Math.max(0, Math.min(1, (out[0] / Math.max(0.0001, mask) - 0.4) / 0.55));
    for (let c = 0; c < 3; c++)
      out[c] = 255 * ((1 - mask) * 0.16 + mask * (emLow[c] + e * (emHigh[c] - emLow[c])));
    return;
  }
  if (mode === 'echo' || mode === 'compose') {
    if (venus) venusSignal(venus, u, v, out, false, footprint);
    else titanEcho(field.titan!, nx, ny, nz, out, footprint);
    const mix = out[1],
      value = out[0];
    if (mode === 'compose') {
      const light = Math.max(0, lighting);
      const visible = light > 0 ? shapeSunlight(field.shape!, x, y, z, sx, sy, sz) : 0;
      const illumination = 0.42 + 0.85 * Math.sqrt(light) * visible;
      for (let c = 0; c < 3; c++) {
        const low = venus ? basalt : sea,
          high = venus ? highland : upland;
        const tint = 0.36 + 0.64 * (low[c] + h * (high[c] - low[c]));
        out[c] = 255 * illumination * (tint * (0.2 * mix + 1.12 * value) + (1 - mix) * missing[c] * 0.65);
      }
      return;
    }
    for (let c = 0; c < 3; c++) out[c] = 255 * (value + (1 - mix) * missing[c] * (0.65 + 0.35 * h) * shade);
  } else if (venus && mode === 'mesures') {
    const grade = measurement(field, u, v);
    for (let c = 0; c < 3; c++)
      out[c] =
        255 *
        shade *
        (grade <= 0.5
          ? inferred[c] + 2 * grade * (upland[c] - inferred[c])
          : upland[c] + (2 * grade - 1) * (direct[c] - upland[c]));
  } else {
    const measured = mode === 'mesures' ? measurement(field, u, v) : h,
      low = mode === 'mesures' ? inferred : sea,
      high = mode === 'mesures' ? direct : upland;
    for (let c = 0; c < 3; c++) out[c] = 255 * shade * (low[c] + measured * (high[c] - low[c]));
  }
}
// Project the return and its coverage independently. Radar echo is recorded by the
// spacecraft. The composite adds synthetic lighting and shadows from the actual relief.
export const surfaceRadarGlsl = `
float terrainSun(vec3 p,vec3 light);
uniform vec3 titanProjection;
uniform vec4 radarBoxes[4], equatorialRadarBounds;
uniform int radarMode;
uniform vec4 venusRegionalBoxes[4],venusNativeBoxes[4];
vec2 magellanTile(sampler2D atlas,vec4 box,int slot,float side,vec2 previous,vec2 uv,vec2 dx,vec2 dy,float lod){
  vec2 st=(uv-box.xy)/box.zw,edge=min(st,1.-st);
  float weight=smoothstep(0.,1./32.,min(edge.x,edge.y))*lod;
  if(weight<=0.)return previous;
  vec2 tex=(clamp(st,vec2(.5/side),vec2(1.-.5/side))+vec2(slot%2,slot/2))*.5;
  vec2 fine=textureGrad(atlas,tex,.5*dx/box.zw,.5*dy/box.zw).rg;
  return previous*(1.-weight*fine.g)+weight*fine;
}
vec3 surfaceRadarColour(vec3 p, vec3 n, vec3 light){
  vec2 uv=vec2(.5+atan(n.y,n.x)/(2.*pi),.5-asin(clamp(n.z,-1.,1.))/pi);
  vec2 ddx=dFdx(uv),ddy=dFdy(uv);ddx.x-=round(ddx.x);ddy.x-=round(ddy.x);
  bool venus=kind==31; float footprint=max(length(dFdx(p)),length(dFdy(p)))*(venus?6051.8:2575.);
  vec3 slopeMask=textureGrad(slopes,uv,ddx,ddy).rgb;
  vec2 slope=(slopeMask.rg*255.-128.)/100.;
  float measured=slopeMask.b;
  vec3 tile;float weight;int k=footprintAt(uv,tile,weight);
  if(k>=0){
    vec2 grad=sitePixels[k]/(vec2(textureSize(regionFields,0).xy)*siteBounds[k].zw);
    vec2 s=textureGrad(regionFields,tile,ddx*grad,ddy*grad).ba;
    slope=mix(slope,(s*255.-128.)/100.,weight);
    measured=mix(measured,textureGrad(localOptics,tile,ddx*grad,ddy*grad).g,weight);
  }
  vec3 east=vec3(-n.y,n.x,0.)/max(1.e-6,length(n.xy)),north=cross(n,east);
  float lambert=max(0.,dot(normalize(n-east*slope.x-north*slope.y),light));
  float shade=.58+.42*sqrt(lambert);
  float h=clamp(venus?((length(p)-1.)*6051800.+2800.)/14000.:((length(p)-1.)*2575000.+2000.)/3150.,0.,1.);
  if(radarMode==1)return mix(${rgb(sea)},${rgb(upland)},h)*shade;
  if(radarMode==2 && venus)return (measured<=.5?mix(${rgb(inferred)},${rgb(upland)},2.*measured):mix(${rgb(upland)},${rgb(direct)},2.*measured-1.))*shade;
  if(radarMode==2)return mix(${rgb(inferred)},${rgb(direct)},measured)*shade;
  vec2 st=titanProjection.xy+titanProjection.z*n.yx/max(.01,1.+n.z);
  vec2 dx=dFdx(st),dy=dFdy(st);
  vec2 echo=vec2(0.);
  if(venus){
    vec4 observation=textureGrad(ground,uv,ddx,ddy);
    if(radarMode==4){
      float e=clamp((observation.b/max(.0001,observation.a)-.4)/.55,0.,1.);
      return mix(vec3(.16),mix(${rgb(emLow)},${rgb(emHigh)},e),observation.a);
    }
    echo=observation.rg;
    for(int i=0;i<4;i++)echo=magellanTile(surroundingField,venusRegionalBoxes[i],i,1024.,echo,uv,ddx,ddy,clamp((12.-footprint)/9.,0.,1.));
    for(int i=0;i<4;i++)echo=magellanTile(featureData,venusNativeBoxes[i],i,2048.,echo,uv,ddx,ddy,clamp((1.8-footprint)/1.35,0.,1.));
  }else{
  if(n.z>.8 && all(greaterThan(st,vec2(0.))) && all(lessThan(st,vec2(1.)))){
    echo=textureGrad(ground,st,dx,dy).rg;
    for(int i=0;i<4;i++){
      vec4 b=radarBoxes[i];vec2 local=(st-b.xy)/b.zw;vec2 edge=min(local,1.-local);
      float w=smoothstep(0.,.02,min(edge.x,edge.y));
      if(w>0.){
        vec2 atlasUv=(clamp(local,vec2(.5/1536.),vec2(1.-.5/1536.))+vec2(i%2,i/2))*.5;
        vec2 fine=textureGrad(featureData,atlasUv,.5*dx/b.zw,.5*dy/b.zw).rg;
        echo=mix(echo,fine,w*clamp((2.4-footprint)/1.5,0.,1.));break;
      }
    }
  }
  vec2 eq=(uv-equatorialRadarBounds.xy)/equatorialRadarBounds.zw;
  if(all(greaterThanEqual(eq,vec2(0.))) && all(lessThanEqual(eq,vec2(1.))))
    echo=textureGrad(surroundingField,eq,ddx/equatorialRadarBounds.zw,ddy/equatorialRadarBounds.zw).rg;
  }
  if(radarMode==3){
    float shadow=lambert>0. ? terrainSun(p,light) : 0.;
    float illumination=.42+.85*sqrt(lambert)*shadow;
    vec3 tint=.36+.64*(venus?mix(${rgb(basalt)},${rgb(highland)},h):mix(${rgb(sea)},${rgb(upland)},h));
    return illumination*(tint*(.2*echo.g+1.12*echo.r)+(1.-echo.g)*${rgb(missing)}*.65);
  }
  return vec3(echo.r)+(1.-echo.g)*${rgb(missing)}*(.65+.35*h)*shade;
}
`;
