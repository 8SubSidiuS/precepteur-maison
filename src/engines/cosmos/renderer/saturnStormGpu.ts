import { cloudRadius,eyeNorthKm,eyeSouthKm,outerSouthKm,stormHours,stormStep } from './saturnStorm';
export const saturnStormGLSL = `
uniform vec3 stormTime;
uniform bool saturnQuick;
const float cloudKm=${cloudRadius}.;
const float outerWall=${outerSouthKm}.;
const float upperAltitude=46.;
float stormNoise(vec2 p){
  return textureLod(jovianDetail,p,0.).r-.5;
}
float stormSample(vec2 p,float dx){
  float base=stormNoise(p);
  vec2 q=vec2(4.*p.x+p.y,4.*p.y-p.x)+vec2(.13,.41);
  float small=dx<.013?stormNoise(q)*(1.-smoothstep(.004,.013,dx)):0.;
  float result=.91*base+.68*small;
  if(!saturnQuick&&dx<.003){
    vec2 v=vec2(4.*q.x-q.y,q.x+4.*q.y)+vec2(.31,.28);
    result+=.49*stormNoise(v)*(1.-smoothstep(.001,.003,dx));
    if(dx<.00075)result+=.31*stormNoise(4.*v+vec2(.155,.615))*(1.-smoothstep(.00022,.00075,dx));
  }
  return result*(1.-smoothstep(.02,.052,dx));
}
// Latitude is planetographic. Positions and displacements in the two
// tangent directions below are expressed in kilometres.
vec2 stormCoord(float lon,float beta,vec2 offset,float period,float r,float bend,bool cap){
  if(cap){
    vec2 l=vec2(cos(lon+bend),sin(lon+bend));
    vec2 pos=(r-sign(beta)*offset.y)*l+offset.x*vec2(-l.y,l.x);
    return pos/period+vec2(.29,beta<0.?.72:.16);
  }
  return vec2(5.*lon/(2.*pi)+offset.x/(period*max(.3,cos(beta))),beta*2.4+offset.y*2.4/cloudKm+bend);
}
float bandsAt(float lon,float beta,float angle,vec2 displacement,float period,float r,float bend,bool cap,float dx){
  vec2 uv=stormCoord(lon-angle,beta,displacement,period,r,bend,cap);
  return stormSample(uv,dx);
}
float pairAt(float lon,float beta,vec2 angles,vec2 d,float period,float r,float bend,bool cap,float dx){
  float a=bandsAt(lon,beta,angles.x,d,period,r,bend,cap,dx);
  float b=bandsAt(lon,beta,angles.y,d,period,r,bend,cap,dx);
  return mix(a,b,stormTime.z);
}

float saturnCloudsHD(float lon,float beta,vec3 normal,vec3 view,vec3 east,vec3 north,float pitch,float rate,float low,float high) {
  float km=pitch*cloudKm;
  if(km>1200.)return 0.;
  float pole=abs(beta),r=cloudKm*cos(beta)/sqrt(1.-(1.-polar*polar)*sin(beta)*sin(beta));
  bool south=beta<0.;
  float radius=south?outerWall:${eyeNorthKm}.;
  float influence=1.-smoothstep(5300.,9800.,r);
  float scaled=r/radius;
  float spin=86.4*(south?160.:150.)*2./(radius*(1.+scaled*scaled));
  rate=mix(rate,spin,influence);
  vec2 angle=vec2(stormTime.x+stormTime.y*rate)+vec2(0.,${stormStep}-${stormHours/24}*rate);
  float cap=smoothstep(.88,1.14,pole);
  float period=14200.+.84*r;
  float bend=2.36*log(1.+r/(1370.+r*.094))+.14*low;
  float drift=.067*low+.028*high;
  float mu=max(0.,dot(normal,view)),light=max(0.,dot(normal,sun));
  float h=upperAltitude/cloudKm,dh=h*(2.+h);
  vec2 shift=vec2(dot(east,view),dot(north,view))*(cloudKm*dh/(sqrt(mu*mu+dh)+mu));
  vec2 beam=vec2(dot(east,sun),dot(north,sun))*(cloudKm*dh/(sqrt(light*light+dh)+light));
  float sheet=0.,shadow=0.;
  bool shade=!saturnQuick&&!saturnIndex&&light>0.;
  if(cap<1.){
    float size=km/26200.;
    sheet+=(1.-cap)*pairAt(lon,beta,angle,shift,75800.,r,drift,false,size);
    if(shade)shadow+=(1.-cap)*pairAt(lon,beta,angle,beam,75800.,r,drift,false,size);
  }
  if(cap>0.){
    float size=km/period;
    sheet+=cap*pairAt(lon,beta,angle,shift,period,r,bend,true,size);
    if(shade)shadow+=cap*pairAt(lon,beta,angle,beam,period,r,bend,true,size);
  }
  float contrast=sheet*(.34+.20*cap);
  if(shade)contrast+=.39*(sheet-shadow);
  if(r<9800.){
    float edge=r+clamp(r/900.,0.,1.)*(147.*sheet+54.*low);
    float inner=south?${eyeSouthKm}.:${eyeNorthKm}.;
    float eye=1.-smoothstep(inner-160.,inner+60.,edge);
    float wall=exp(-pow(abs(edge-inner-58.)/123.,2.));
    float rim=south?exp(-pow(abs(edge-outerWall-88.)/153.,2.)):0.;
    float middle=south?1.-smoothstep(outerWall-185.,outerWall,edge):0.;
    float arms=sin(2.*(lon+bend)+2.4*sheet);
    float arc=pow(max(0.,arms),3.)*smoothstep(1300.,2200.,r)*(1.-smoothstep(4800.,7900.,r));
    contrast=contrast*(1.+.12*influence-.72*eye)+.47*wall+.46*rim-.41*eye-.17*middle+.19*arc;
    if(shade){
      float top=length(vec2(edge-sign(beta)*beam.y,beam.x));
      float wallShadow=smoothstep(inner-80.,inner+80.,top)*eye;
      if(south)wallShadow+=smoothstep(outerWall-90.,outerWall+90.,top)*middle;
      contrast-=.31*wallShadow;
    }
  }
  return clamp(contrast,-.88,.96)*(1.-smoothstep(300.,1200.,km));
}
`;
