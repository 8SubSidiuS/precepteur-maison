import { noiseLattice } from './terrainNoise';

// A stationary scalar for the optical depth of the moving cloud sheet.
// Its coordinate system is transported by the winds in saturnWeather.
// Sampling the same small field along the light and view rays gives
// parallax and displaced shadows without a per-pixel volume march.
export const stormSide = 256;
export const cloudRadius = 60268;
export const polarRadius = 54364;
export const eyeNorthKm = 1000;
export const eyeSouthKm = 1050;
export const outerSouthKm = 1980;
export const stormHours = 6;
export const stormStep = .319961;
const clamp = (x:number) => Math.min(1,Math.max(0,x));
const cubic = (t:number) => t*t*(3-2*t);
export function ramp(a:number,b:number,x:number){return cubic(clamp((x-a)/(b-a)))}

function field(x:number,y:number,n:number,seed:number){
  const u=x*n, v=y*n, l=Math.floor(u), t=Math.floor(v);
  const a=cubic(u-l),b=cubic(v-t), mask=n-1;
  const i=l&mask,j=(l+1)&mask,top=seed+157*(t&mask),bottom=seed+157*((t+1)&mask);
  return ((1-a)*noiseLattice[(top+i)&32767]+a*noiseLattice[(top+j)&32767])*(1-b)
    + ((1-a)*noiseLattice[(bottom+i)&32767]+a*noiseLattice[(bottom+j)&32767])*b-.5;
}

let map:Uint8Array<ArrayBuffer>|undefined;
export function stormField(){
  if(map)return map;
  const result=new Uint8Array(stormSide*stormSide);
  for(let j=0,k=0;j<stormSide;j++)
    for(let i=0;i<stormSide;i++,k++){
      let x=(i+.5)/stormSide,y=(j+.5)/stormSide;
      // Periodic eddies, ranging from small shear instabilities to broad
      // vortices. Smooth compact support makes the repeated edges agree.
      for(let n=8;n>=2;n/=2){
        const ix=Math.floor(x*n),iy=Math.floor(y*n);
        const seed=32*n+3*((ix&(n-1))+n*(iy&(n-1)));
        const dx=n*x-ix-.35-.3*noiseLattice[seed],dy=n*y-iy-.35-.3*noiseLattice[seed+1];
        const f=1-8*(dx*dx+dy*dy);
        if(f>0){
          const angle=f*f*(noiseLattice[seed+2]-.5)*8.4;
          const c=Math.cos(angle)-1,s=Math.sin(angle);
          x+=(c*dx-s*dy)/n; y+=(s*dx+c*dy)/n;
        }
      }
      const a=field(x,y,4,511),b=field(x,y,8,5221),c=field(x,y,16,1317);
      const u=x+.051*b+.025*c,v=y+.22*a+.041*c;
      const d=field(u,v,16,9761),e=field(u+.024*d,v+.012*d,32,718);
      const g=field(u,v+.019*e,64,9017),h=field(x,y,128,5105);
      const billow=.52*a+.31*b+.24*c+.4*d+.23*e+.14*g+.083*h;
      const wisps=.24-Math.abs(b+.42*d+.27*e+.15*g);
      result[k]=Math.round(255*clamp(.5+1.32*billow+.49*wisps));
    }
  return map=result;
}

export function tracer(grid:Uint8Array,u:number,v:number) {
  const x=u*stormSide-.5,y=v*stormSide-.5;
  const l=Math.floor(x), t=Math.floor(y), a=x-l,b=y-t;
  const i=l&255,j=(l+1)&255,top=(t&255)<<8,bottom=((t+1)&255)<<8;
  return (((1-a)*grid[top+i]+a*grid[top+j])*(1-b)+((1-a)*grid[bottom+i]+a*grid[bottom+j])*b)/255-.5;
}

export function stormFlow(day:number){
  const cycle=Math.floor(day*24/stormHours);
  const age=day-cycle*(stormHours/24);
  return {phase:(stormStep*cycle)%(2*Math.PI),delta:age,weight:cubic(age*24/stormHours)};
}

// Smooth core with a wind maximum at the edge, followed by a decaying
// circulation. Speeds are relative to the rotating planet, in m/s.
export function cycloneRate(km:number,south:boolean){
  const radius=south?outerSouthKm:eyeNorthKm;
  const scaled=km/radius;
  return 86.4*(south?160:150)*2/(radius*(1+scaled*scaled));
}

// The high deck sits above the OPAL reference layer. Use a rationalized
// sphere intersection to keep the slant column finite at the terminator.
const dh = (46 / cloudRadius) * (2 + 46 / cloudRadius);
function slant(mu: number) {
  return cloudRadius * dh / (Math.sqrt(mu * mu + dh) + mu);
}
const eccentricity = 1 - (polarRadius/cloudRadius)**2;
export function parallelKm(beta:number) {
  return cloudRadius * Math.cos(beta) / Math.sqrt(1 - eccentricity * Math.sin(beta)**2);
}
function lightSheet(grid:Uint8Array,x:number,y:number,dx:number,quick:boolean){
  if(dx>=.052)return 0;
  let c=.91*tracer(grid,x,y);
  if(dx<.013){
    const u=4*x+y+.13,v=4*y-x+.41;
    c+=.68*tracer(grid,u,v)*(1-ramp(.004,.013,dx));
    if(!quick&&dx<.003){
      const a=4*u-v+.31,b=u+4*v+.28;
      c+=.49*tracer(grid,a,b)*(1-ramp(.001,.003,dx));
      if(dx<.00075)c+=.31*tracer(grid,4*a+.155,4*b+.615)*(1-ramp(.00022,.00075,dx));
    }
  }
  return c*(1-ramp(.02,.052,dx));
}
export type StormFlow=ReturnType<typeof stormFlow>;
export function stormContrast(
  grid:Uint8Array,time:StormFlow,lon:number,beta:number,km:number,rate:number,
  low:number,high:number,mu:number,east:number,north:number,
  incidence:number,solarEast:number,solarNorth:number,jet:number,quick:boolean
){
  if(km>=1200)return 0;
  const pole=Math.abs(beta),cap=ramp(.88,1.14,pole),south=beta<0;
  const r=cap===0?cloudRadius:parallelKm(beta);
  const influence=1-ramp(5300,9800,r);
  if(influence>0)rate+=influence*(cycloneRate(r,south)-rate);
  const a=lon-time.phase-rate*time.delta, step=rate*stormHours/24-stormStep;
  const shadowed=incidence>0&&!quick;
  const dist=slant(mu),sx=east*dist,sy=north*dist;
  const light=shadowed?slant(incidence):0,bx=solarEast*light,by=solarNorth*light;
  const period=14200+.84*r;
  const bend=cap>0?2.36*Math.log(1+r/(1370+r*.094))+.14*low:0;
  const drift=.067*low+.028*high;
  let sheet=0, shadow=0;
  for(let i=0;i<2;i++){
    const weight=i?time.weight:1-time.weight;
    if(!weight)continue;
    const angle=i?a+step:a;
    if(cap<1){
      const x=5*angle/(2*Math.PI),y=2.4*beta+drift;
      const scale=1/(75800*Math.max(.3,Math.cos(beta))),dy=2.4/cloudRadius;
      const w=weight*(1-cap);
      sheet+=w*lightSheet(grid,x+sx*scale,y+sy*dy,km/26200,quick);
      if(shadowed)shadow+=w*lightSheet(grid,x+bx*scale,y+by*dy,km/26200,false);
    }
    if(cap>0){
      const x=Math.cos(angle+bend)/period,y=Math.sin(angle+bend)/period;
      const v=south?.72:.16, rv=south?r+sy:r-sy;
      const w=weight*cap;
      sheet+=w*lightSheet(grid,.29+rv*x-sx*y,v+rv*y+sx*x,km/period,quick);
      if(shadowed){
        const rb=south?r+by:r-by;
        shadow+=w*lightSheet(grid,.29+rb*x-bx*y,v+rb*y+bx*x,km/period,false);
      }
    }
  }
  let contrast=sheet*(.34+.20*cap);
  if(shadowed)contrast+=.39*(sheet-shadow);
  if(r<9800){
    const edge=r+clamp(r/900)*(147*sheet+54*low);
    const inner=south?eyeSouthKm:eyeNorthKm;
    const eye=1-ramp(inner-160,inner+60,edge);
    const wall=Math.exp(-(((edge-inner-58)/123)**2));
    const rim=south?Math.exp(-(((edge-outerSouthKm-88)/153)**2)):0;
    const middle=south?1-ramp(outerSouthKm-185,outerSouthKm,edge):0;
    const arms=Math.sin(2*(lon+bend)+2.4*sheet);
    const arc=Math.max(0,arms)**3*ramp(1300,2200,r)*(1-ramp(4800,7900,r));
    contrast=contrast*(1+.12*influence-.72*eye)+.47*wall+.46*rim-.41*eye-.17*middle+.19*arc;
    if(shadowed){
      const top=Math.hypot(edge+(south?by:-by),bx);
      const innerShade=ramp(inner-80,inner+80,top)*eye;
      const outerShade=south?ramp(outerSouthKm-90,outerSouthKm+90,top)*middle:0;
      contrast-=.31*(innerShade+outerShade);
    }
  }
  contrast=Math.max(-.88,Math.min(.96,contrast))*(1-ramp(300,1200,km));
  if(jet>-9.98&&jet<10.02){
    const streamline=jet+.095*contrast;
    contrast*=.90-.45*Math.exp(-.066*jet*jet);
    contrast+=.20*Math.exp(-10*streamline*streamline)-.14*Math.exp(-3.9*(streamline-.72)**2);
  }
  return contrast;
}
