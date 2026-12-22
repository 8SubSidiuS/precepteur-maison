import cirs from './inner-ice-cirs.json';
import solution from './inner-ice-heat.json';
import {saturnSites} from './saturnSites';

export type InnerIceId='mimas'|'tethys';
export type IceBand='visible'|'cassini'|'temperature';
export const isInnerIce=(id:unknown):id is InnerIceId=>id==='mimas'||id==='tethys';
export const isIceBand=(band:unknown):band is IceBand=>band==='visible'||band==='cassini'||band==='temperature';
const tau=2*Math.PI,deg=Math.PI/180,sigma=5.670374419e-8;
const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const wrap=(x:number,n:number)=>(x%n+n)%n;
let table:Uint8Array<ArrayBuffer>|undefined;
export const heatSolution=()=>table??=decode(solution.bytes);
export const heatDimensions=[solution.hours,solution.daylight,solution.inertias] as const;
const propertyAtlas=new Map<InnerIceId,Uint8Array<ArrayBuffer>>();
const propertySize=360;
export const thermalWidth=propertySize;
export function iceProperties(id:InnerIceId){
  const previous=propertyAtlas.get(id);
  if(previous)return previous;
  const {step,bins}=cirs[id],data=decode(bins),nx=360/step,ny=180/step;
  // CIRS coverage is partial. Interpolate adjacent valid bins, crossfading at
  // coverage edges to the published leading-anomaly and background means.
  const result=new Uint8Array(360*180*2);
  for(let y=0;y<180;y++)for(let x=0;x<360;x++){
    const lon=x-179.5,lat=89.5-y;
    const w=clamp(Math.cos((lon+90)*deg),0,1);
    const halfWidth=(id==='mimas'?36:41)*Math.sqrt(w);
    const lens=w>0?clamp((halfWidth-Math.abs(lat)+4)/8,0,1)*Math.min(1,6*w):0;
    const gamma=id==='mimas'?34+64*lens:9+20*lens;
    const albedo=id==='mimas'?.40+.08*lens:.71-.02*lens;
    const u=(x+.5)/step-.5,v=(y+.5)/step-.5,ix=Math.floor(u),iy=Math.floor(v);
    let g=gamma,a=255*albedo;
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const k=2*(clamp(iy+j,0,ny-1)*nx+wrap(ix+i,nx));
      if(!data[k])continue;
      const weight=(i?u-ix:1-u+ix)*(j?v-iy:1-v+iy);
      g+=weight*(data[k]-gamma);a+=weight*(data[k+1]-255*albedo);
    }
    const k=2*(360*y+x);result[k]=Math.round(g);result[k+1]=Math.round(a);
  }
  propertyAtlas.set(id,result);return result;
}
export function icePropertyAt(id:InnerIceId,lon:number,lat:number,out:Float32Array){
  const field=iceProperties(id),x=lon/deg+179.5,y=clamp(89.5-lat/deg,0,179);
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const a=2*(360*iy+wrap(ix,360)),b=2*(360*iy+wrap(ix+1,360)),row=iy<179?720:0;
  for(let ch=0;ch<2;ch++)out[ch]=(1-fy)*((1-fx)*field[a+ch]+fx*field[b+ch])+fy*((1-fx)*field[a+row+ch]+fx*field[b+row+ch]);
  out[1]/=255;
}
// Unit-emissivity, semi-infinite regolith, periodic insolation. Solar flux is
// evaluated at the moon using the Sun's angular radius. No seasonal or eclipse transient.
export const rotatingFrequency=(id:InnerIceId)=>Math.sqrt(tau/(saturnSites[id].periodDays*86400));
export const solarFluxAtIce=(sunRadius?:number)=>1361*(Math.sin(sunRadius??(.00465047/9.55))/.00465047)**2;
export function surfaceTemperature(gamma:number,albedo:number,normalZ:number,solarZ:number,hourAngle:number,flux:number,frequency:number){
  const b=Math.sqrt(Math.max(0,(1-normalZ**2)*(1-solarZ**2))),peak=b+normalZ*solarZ;
  if(peak<=.0001)return 0;
  const t=(peak*flux*(1-albedo)/sigma)**.25;
  const [nx,ny,nz]=heatDimensions;
  const x=wrap(hourAngle/tau,1)*nx, y=(ny-1)*b/(peak+b);
  const theta=gamma*frequency/(sigma*t**3);
  const z=clamp(2*Math.log2(Math.max(.125,theta)/.125),0,nz-1);
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fx=x-ix,fy=y-iy,fz=z-iz;
  const lut=heatSolution();
  let value=0;
  for(let dz=0;dz<2;dz++)for(let dy=0;dy<2;dy++){
    const row=nx*(Math.min(nz-1,iz+dz)*ny+Math.min(ny-1,iy+dy));
    const v=(1-fx)*lut[row+ix]+fx*lut[row+(ix+1)%nx];
    value+=v*(dz?fz:1-fz)*(dy?fy:1-fy);
  }
  return value*t/255;
}
export const heatPalette=[[34,37,55],[61,68,136],[32,154,182],[241,188,91],[252,118,70],[255,241,199]];
export function iceHeatColour(kelvin:number,out:Float32Array){
  if(!kelvin){out.set([37,36,39]);return;}
  const at=clamp((kelvin-45)/13,0,5),i=Math.min(4,Math.floor(at)),w=at-i;
  for(let ch=0;ch<3;ch++)out[ch]=heatPalette[i][ch]+w*(heatPalette[i+1][ch]-heatPalette[i][ch]);
}
export const iceHeatGLSL=`
uniform int iceMode;
uniform sampler3D iceConduction;
uniform vec2 iceThermalParams;
vec3 iceTemperature(vec2 geo,vec3 normal){
  vec2 props=textureLod(featureData,geo,0.).rg;
  float b=sqrt(max(0.,(1.-normal.z*normal.z)*(1.-sun.z*sun.z)));
  float peak=b+normal.z*sun.z;
  const vec3 palette[6]=vec3[6](${heatPalette.map(c=>'vec3('+c.map(n=>n+'.').join(',')+')').join(',')});
  if(peak<.0001)return vec3(37.,36.,39.)/255.;
  float t=pow(peak*iceThermalParams.x*(1.-props.g)/5.670374419e-8,.25);
  float theta=props.r*255.*iceThermalParams.y/(5.670374419e-8*t*t*t);
  float y=32.*b/(peak+b), z=clamp(2.*log2(max(.125,theta)/.125),0.,24.);
  float hour=(atan(normal.y,normal.x)-atan(sun.y,sun.x))/(2.*pi);
  float k=t*textureLod(iceConduction,vec3(hour+.5/128.,(y+.5)/33.,(z+.5)/25.),0.).r;
  float at=clamp((k-45.)/13.,0.,5.);int i=min(4,int(floor(at)));
  return mix(palette[i],palette[i+1],at-float(i))/255.;
}`;
