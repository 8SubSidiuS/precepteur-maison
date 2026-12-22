import type { Vec3 } from '../types';
import { cross3, dot3 } from '../physics/ephemeris';
import { radiusAlong, type RadialShape } from './radialShape';

const radius=1352.6; // km
const rad=Math.PI/180;
export const plumeSites={
  mahilani:{name:'Panache de Mahilani',east:-.5,north:-50.5},
  hili:{name:'Panache de Hili',east:35,north:-57},
} as const;
export const isPlumeSite=(view:string):view is keyof typeof plumeSites=>view==='mahilani'||view==='hili';
const sites=Object.values(plumeSites).map(site=>{
  const lon=site.east*rad,lat=site.north*rad;
  const radial:Vec3=[Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat)];
  const east:Vec3=[-Math.sin(lon),Math.cos(lon),0];
  return {radial,east,north:cross3(radial,east),curvature:Math.tan(lat)/(2*radius)};
});
export const plumeGround=(shape?:RadialShape)=>sites.map(s=>shape?(radiusAlong(shape,...s.radial)-1)*radius:0);
export const plumeLength=(fan:boolean,minutes:number)=>fan?110:90+65*Math.max(0,Math.min(45,minutes))/45;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const smooth=(x:number)=>{const u=clamp(x);return u*u*(3-2*u);};

// Local east, north and vertical in kilometres. The tail follows a parallel
// above a curved surface. Optical depth is normalized across its thickness.
function extinction(x:number,y:number,z:number,m:number,fan:boolean,curvature:number,tail:boolean,length:number){
  if(!tail){
    if(z<0||z>9.25)return 0;
    const dx=x+.055*z,dy=y-.12*Math.sin(.9*z-.18*m);
    const sigma=.32+.085*z;
    return .145*Math.exp(-.5*(dx*dx+dy*dy)/(sigma*sigma))*(1-.35*z/9.25)*smooth((9.25-z)/1.4);
  }
  const along=-x;
  if(along < -2 || along>length+3)return 0;
  const phase=along-.9*m; // 15 m/s advection of fine structure.
  const axis=curvature*along*along+.56*Math.sin(.066*along)+.24*Math.sin(.22*phase);
  const width=fan?1.25+.065*Math.max(0,along):.83+.015*Math.max(0,along);
  const above=z+(x*x+y*y)/(2*radius);
  const top=8+.33*Math.sin(.071*phase)+.36*Math.exp(-((along-3)**2)/22);
  const sigma=.53+.0018*Math.max(0,along),dy=(y-axis)/width,dz=(above-top)/sigma;
  const variation=1+.16*Math.sin(.43*phase+.63*y)+.095*Math.sin(1.03*phase-.8*y);
  const taper=smooth((along+2)/4)*smooth((length+3-along)/10);
  return (fan?.089:.068)*variation*taper*Math.exp(-.5*(dy*dy+dz*dz))/(2.50663*sigma);
}
// Clip each ray to the compact vent and tail separately. Rays along the trail
// need more integration steps than rays crossing its narrow vertical profile.
function column(p:Vec3,q:Vec3,low:number,high:number,lows:Vec3,highs:Vec3,m:number,fan:boolean,curve:number,tail:boolean,length:number){
  for(let axis=0;axis<3;axis++){
    if(Math.abs(q[axis])<1e-10){
      if(p[axis]<lows[axis]||p[axis]>highs[axis])return 0;
    }else{
      const a=(lows[axis]-p[axis])/q[axis], b=(highs[axis]-p[axis])/q[axis];
      low=Math.max(low,Math.min(a,b));high=Math.min(high,Math.max(a,b));
    }
    if(high<=low)return 0;
  }
  const steps=Math.max(4,Math.min(128,Math.ceil((high-low)/.8))),step=(high-low)/steps;
  let optical=0;
  for(let i=0;i<steps;i++){
    const t=low+(i+.5)*step;
    optical+=extinction(p[0]+q[0]*t,p[1]+q[1]*t,p[2]+q[2]*t,m,fan,curve,tail,length);
  }
  return optical*step;
}
const shaftMin:Vec3=[-4,-4,0],shaftMax:Vec3=[4,4,9.25];
export function plumeLighting(sun:Vec3,visibility:(p:Vec3)=>number){
  return sites.map(s=>(.003+.76*Math.sqrt(Math.max(0,dot3(s.radial,sun))))*visibility(s.radial));
}
export function plumeRay(p:Vec3,q:Vec3,tMin:number,tMax:number,minutes:number,ground:number[],lights?:number[],scatter?:Float64Array){
  if(scatter)scatter[0]=0;
  const speed=Math.hypot(...q);
  if(!speed || tMax<=tMin)return 0;
  const km=radius*speed;
  let total=0;
  for(let i=0;i<sites.length;i++){
    const site=sites[i],fan=i===1,length=plumeLength(fan,minutes);
    const origin:Vec3=[radius*dot3(p,site.east),radius*dot3(p,site.north),radius*(dot3(p,site.radial)-1)-ground[i]];
    const ray:Vec3=[dot3(q,site.east)/speed,dot3(q,site.north)/speed,dot3(q,site.radial)/speed];
    const near=tMin*km,far=tMax*km;
    const shaft=column(origin,ray,near,far,shaftMin,shaftMax,minutes,fan,site.curvature,false,length);
    const trail=column(origin,ray,near,far,[-length-3,-42,-5],[2,28,12],minutes,fan,site.curvature,true,length);
    total+=shaft+trail;
    if(scatter && lights)scatter[0]+=(shaft+trail)*lights[i];
  }
  return total;
}
const vec=(xyz:Vec3)=>'vec3('+xyz.map(x=>x.toFixed(10)).join(',')+')';
export const tritonPlumeGLSL=`
uniform float plumeMinutes;
uniform vec2 ventGround;
float plumeDust(vec3 p,float m,bool fan,float curve,bool tail,float len){
  if(!tail){
    if(p.z<0.||p.z>9.25)return 0.;
    vec2 d=p.xy+vec2(.055*p.z,-.12*sin(.9*p.z-.18*m));
    float sigma=.32+.085*p.z;
    return .145*exp(-.5*dot(d,d)/(sigma*sigma))*(1.-.35*p.z/9.25)*smoothstep(0.,1.4,9.25-p.z);
  }
  float along=-p.x;
  if(along< -2.||along>len+3.)return 0.;
  float phase=along-.9*m,axis=curve*along*along+.56*sin(.066*along)+.24*sin(.22*phase);
  float width=fan?1.25+.065*max(0.,along):.83+.015*max(0.,along);
  float top=8.+.33*sin(.071*phase)+.36*exp(-(along-3.)*(along-3.)/22.);
  float sigma=.53+.0018*max(0.,along);
  vec2 d=vec2((p.y-axis)/width,(p.z+dot(p.xy,p.xy)/(2.*1352.6)-top)/sigma);
  return (fan?.089:.068)*(1.+.16*sin(.43*phase+.63*p.y)+.095*sin(1.03*phase-.8*p.y))*
    smoothstep(-2.,2.,along)*smoothstep(0.,10.,len+3.-along)*exp(-.5*dot(d,d))/(2.50663*sigma);
}
float plumeSegment(vec3 p,vec3 q,vec2 limits,vec3 lows,vec3 highs,bool fan,float curve,bool tail,float len){
  for(int k=0;k<3;k++){
    if(abs(q[k])<1.e-8){if(p[k]<lows[k]||p[k]>highs[k])return 0.;}
    else{
      float a=(lows[k]-p[k])/q[k],b=(highs[k]-p[k])/q[k];
      limits=vec2(max(limits.x,min(a,b)),min(limits.y,max(a,b)));
    }
    if(limits.y<=limits.x)return 0.;
  }
  int steps=int(clamp(ceil((limits.y-limits.x)/.8),4.,128.));
  float stepT=(limits.y-limits.x)/float(steps),optical=0.;
  for(int j=0;j<steps;j++)optical+=plumeDust(p+q*(limits.x+(float(j)+.5)*stepT),plumeMinutes,fan,curve,tail,len);
  return optical*stepT;
}
float tritonDust(vec3 p,vec3 q,float lo,float hi,out float scatter){
  scatter=0.;
  float speed=length(q),total=0.;vec2 limits=vec2(lo,hi)*1352.6*speed;
  for(int i=0;i<2;i++){
    bool fan=i==1;
    mat3 basis=fan?mat3(${vec(sites[1].east)},${vec(sites[1].north)},${vec(sites[1].radial)}):
      mat3(${vec(sites[0].east)},${vec(sites[0].north)},${vec(sites[0].radial)});
    float len=fan?110.:90.+65.*clamp(plumeMinutes/45.,0.,1.);
    float curve=fan?${sites[1].curvature}:${sites[0].curvature};
    vec3 local=((p*basis)-vec3(0.,0.,1.))*1352.6-vec3(0.,0.,ventGround[i]),ray=(q*basis)/speed;
    float shaft=plumeSegment(local,ray,limits,vec3(-4.,-4.,0.),vec3(4.,4.,9.25),fan,curve,false,len);
    float trail=plumeSegment(local,ray,limits,vec3(-len-3.,-42.,-5.),vec3(2.,28.,12.),fan,curve,true,len);
    float tau=shaft+trail;total+=tau;
    if(tau>0.)scatter+=tau*(.003+.76*sqrt(max(0.,dot(basis[2],sun))))*satelliteLight(basis[2]);
  }
  return total;
}`;
