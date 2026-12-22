import { flowSize, stormExtent } from './jovianStorm';
import { cloudHeight, cloudGridSize } from './jovianCloudLayer';
import { spotLatitude, spotHalfLat, spotHalfLon, jovianPolar } from './jovianWeather';

// Same body coordinates, finite tracer lifetimes and vortex backtrace as the software renderer.
export const jovianWeatherGLSL = `
uniform highp sampler2D windProfile;
uniform vec4 tracerTime; // age and initial longitude of the two cloud populations
uniform vec3 jovianPhase; // spot longitude, storm tracer weight, population weight
uniform sampler2D cloudDensityField;
uniform sampler2D stormTransportField;
vec4 stormSource(vec2 q) {
  vec2 uv=(clamp(q/${(2*stormExtent).toFixed(1)}+.5,0.,1.)*${(flowSize-1).toFixed(1)}+.5)/${flowSize.toFixed(1)};
  return q.xyxy+textureLod(stormTransportField,uv,0.).rgba;
}
float cloudTop(vec2 q,float lod) {
  vec4 uv=.5+stormSource(q)*vec4(1.,-1.,1.,-1.)/${(2*stormExtent).toFixed(1)};
  return mix(textureLod(featureData,uv.zw,lod).a,textureLod(featureData,uv.xy,lod).a,jovianPhase.y);
}
float stormDensity(vec2 e,float lod) {
  return textureLod(cloudDensityField,vec2(1.2*e.x+.21*sin(4.*e.y+e.x),1.5*e.y+.22*sin(3.5*e.x-e.y)),lod).r;
}
float cloudDensityAt(vec2 offset,vec2 position,vec2 source,vec2 q,float cover,float lod) {
  vec2 p=position+offset;
  float du=24.*offset.x/(2.*pi)+.26*sin(4.*p.x+11.*p.y);
  float v=p.y*7.+.20*sin(13.*p.x+5.*p.y)+.11*cos(23.*p.x-11.*p.y);
  float a=textureLod(cloudDensityField,vec2(24.*source.x+du,v),lod).r;
  float b=textureLod(cloudDensityField,vec2(24.*source.y+du,v),lod).r;
  float base=mix(b,a,jovianPhase.z);
  if(cover<=0.)return base;
  vec4 e=stormSource(q+offset/vec2(${spotHalfLon},${spotHalfLat}));
  return mix(base,mix(stormDensity(e.zw,lod),stormDensity(e.xy,lod),jovianPhase.y),cover);
}
vec2 upperOffset(vec3 direction,float elevation,vec3 east,vec3 north,float cl) {
  float dh=${cloudHeight * (2 + cloudHeight)}, z=max(0.,elevation);
  float t=dh/(sqrt(z*z+dh)+z);
  return t*vec2(dot(direction,east)/max(.035,cl),dot(direction,north));
}
vec3 jovianCloud(vec3 surface,vec3 view){
  float lon=atan(surface.y,surface.x),lat=atan(surface.z,polar*length(surface.xy));
  float dl=lon-jovianPhase.x;
  vec2 q=vec2(atan(sin(dl),cos(dl)) / ${spotHalfLon},(lat-(${spotLatitude})) / ${spotHalfLat});
  float r=length(q),twist=1.18*exp(-.61*r*r);
  float mapped=lat+${spotHalfLat}*(q.x*sin(twist)+q.y*(cos(twist)-1.));
  float latitudeIndex=clamp(degrees(mapped)+90.,0.,180.);int i=int(floor(latitudeIndex));
  float velocity=mix(texelFetch(windProfile,ivec2(i,0),0).r,texelFetch(windProfile,ivec2(min(180,i+1),0),0).r,fract(latitudeIndex));
  float delta=velocity*86400.*sqrt(1.-${1 - jovianPolar * jovianPolar}*sin(mapped)*sin(mapped))/(71492000.*max(.09,cos(mapped)));
  vec2 u=(vec2(lon)-delta*tracerTime.xy)/(2.*pi)+.5+tracerTime.zw;
  float v=.5-mapped/pi;
  vec2 du0=vec2(dFdx(u.x),dFdy(u.x)),du1=vec2(dFdx(u.y),dFdy(u.y));
  du0-=round(du0);du1-=round(du1);
  vec2 dv=vec2(dFdx(v),dFdy(v));
  vec3 a=textureGrad(ground,vec2(u.x,v),vec2(du0.x,dv.x),vec2(du0.y,dv.y)).rgb;
  vec3 b=textureGrad(ground,vec2(u.y,v),vec2(du1.x,dv.x),vec2(du1.y,dv.y)).rgb;
  vec4 local=stormSource(q);
  vec4 uv=.5+local*vec2(1.,-1.).xyxy/${(2*stormExtent).toFixed(1)};
  vec3 spot=mix(texture(featureData,uv.zw).rgb,texture(featureData,uv.xy).rgb,jovianPhase.y);
  float cover=1.-smoothstep(1.10,1.42,r);
  vec3 base=mix(mix(b,a,jovianPhase.z),spot,cover);
  vec3 east=vec3(-sin(lon),cos(lon),0.);
  float cl=cos(lat),sl=sin(lat); vec3 normal=vec3(cl*cos(lon),cl*sin(lon),sl);
  vec3 north=cross(normal,east);float mu=max(0.,dot(view,normal)),sunMu=dot(sun,normal);
  float footprint=max(length(dFdx(surface)),length(dFdy(surface)));
  float lod=clamp(round(log2(max(1.,${cloudGridSize * 9}.*footprint))),0.,9.);
  vec2 pos=vec2(lon,mapped);
  float upper=cloudDensityAt(upperOffset(view,mu,east,north,cl),pos,u,q,cover,lod);
  float lit=sunMu>0.?cloudDensityAt(upperOffset(sun,sunMu,east,north,cl),pos,u,q,cover,lod):upper;
  vec2 extinction=.52*(1.-.60*cover)*pow(max(vec2(0.),(vec2(upper,lit)-.31)*1.9),vec2(2.));
  float opacity=1.-exp(-extinction.x/max(.18,mu));
  float shade=(.87+.25*upper)*exp(-extinction.y/(2.2*max(.20,sunMu)));
  if(cover>0. && sunMu>0.){
    float spanKm=max(40.,71492.*footprint);
    vec2 offset=.5*spanKm*vec2(dot(east,sun)/6700.,dot(north,sun)/4950.);
    float level=max(0.,log2(max(1.,footprint*float(textureSize(featureData,0).x)/(${(2*stormExtent).toFixed(1)}*${spotHalfLat}))));
    float slope=15.*(cloudTop(q-offset,level)-cloudTop(q+offset,level))/spanKm;
    shade*=mix(1.,sqrt((.16+max(0.,sunMu+slope))/(.16+sunMu)),cover);
  }
  return mix(base*shade,vec3(248.,238.,219.)/255.,opacity);
}`;
