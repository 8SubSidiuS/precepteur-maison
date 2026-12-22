import { canopy, curvature, east, ioRadiusKm, north, vent, ventKm } from './tvashtar';
import { halfField } from './tvashtarDust';
const vec = (p: readonly number[]) => 'vec3(' + p.map((v) => v.toFixed(10)).join(',') + ')';
export const tvashtarGLSL = `
uniform bool ioDustVisible;
float ioSegment(vec3 p,vec3 q,vec3 abc,float low,float high){
  if(high<=low)return 0.;
  int steps=int(clamp(ceil((high-low)/11.),2.,72.));
  float dt=(high-low)/float(steps), sum=0.;
  for(int j=0;j<steps;j++){
    float t=low+(float(j)+.5)*dt;
    vec2 xy=p.xy+t*q.xy+vec2(${canopy.x.toFixed(1)},${canopy.y.toFixed(1)});
    if(any(greaterThanEqual(abs(xy),vec2(${halfField.toFixed(1)}))))continue;
    vec2 field=textureLod(jovianDetail,.5+xy/${(2 * halfField).toFixed(1)},0.).rg;
    float f=(abc.x*t+abc.y)*t+abc.z-32.*(field.y-.5);
    vec2 d=vec2(f/11.,(f+21.)/21.);
    sum+=field.x*dot(vec2(.0045,.00074),exp(-.5*d*d));
  }
  return sum*dt;
}
float ioColumn(vec3 origin,vec3 ray,float nearT,float farT){
  mat3 basis=mat3(${vec(east)},${vec(north)},${vec(vent)});
  vec3 p=(origin*basis)*${ioRadiusKm}-vec3(${canopy.x.toFixed(1)},${canopy.y.toFixed(1)},${ventKm});
  float normRay=length(ray), scale=normRay*${ioRadiusKm};vec3 q=(ray*basis)/normRay;
  vec3 centre=p-vec3(0.,0.,95.);float h=dot(centre,q),disc=h*h-dot(centre,centre)+650.*650.;
  if(disc<=0.)return 0.;
  float root=sqrt(disc),lo=max(nearT*scale,-h-root),hi=min(farT*scale,-h+root);
  if(hi<=lo)return 0.;
  vec3 abc=vec3(${curvature}*dot(q.xy,q.xy),q.z+2.*${curvature}*dot(p.xy,q.xy),p.z-${canopy.height.toFixed(1)}+${curvature}*dot(p.xy,p.xy));
  vec2 gap=vec2(hi);
  if(abc.x>1.e-8){
    float mid=-abc.y/(2.*abc.x),low=abc.z-abc.y*abc.y/(4.*abc.x);
    if(low>=48.)return 0.;
    float span=sqrt((48.-low)/abc.x);
    lo=max(lo,mid-span);hi=min(hi,mid+span);
    if(low< -76.){float s=sqrt((-76.-low)/abc.x);gap=vec2(mid-s,mid+s);}
  }else{
    vec2 t=(vec2(-76.,48.)-abc.z)/abc.y;
    lo=max(lo,min(t.x,t.y));hi=min(hi,max(t.x,t.y));
  }
  return ioSegment(p,q,abc,lo,min(hi,gap.x))+ioSegment(p,q,abc,max(lo,gap.y),hi);
}
`;
