import { saturnStormGLSL } from './saturnStormGpu';
import { indexColours, hexagonHarmonics, hexagonLatitude, upperCloudHeight } from './saturnWeather';

// windProfile carries radians per day for the two levels, ground their scalar
// tracers and featureData the four normal-incidence OPAL reflectance profiles.
export const saturnWeatherGLSL = `
uniform bool saturnMethane,saturnIndex;
${saturnStormGLSL}
uniform vec3 saturnTime;
float saturnLayer(float lon,float beta,int layer,float footprint){
  float index=clamp(degrees(beta)+90.,0.,180.);
  int i=int(index);
  float rate=mix(texelFetch(windProfile,ivec2(i,0),0)[layer],texelFetch(windProfile,ivec2(min(180,i+1),0),0)[layer],fract(index));
  vec2 a=vec2(lon-saturnTime.x-rate*saturnTime.y)+vec2(0.,4.*rate-2.39996323);
  vec2 u=.5+a/(2.*pi);
  vec2 dx=dFdx(u),dy=dFdy(u);
  dx-=round(dx);dy-=round(dy);
  float v=.5-beta/pi;
  vec2 field=vec2(textureGrad(ground,vec2(u.x,v),vec2(dx.x,dFdx(v)),vec2(dy.x,dFdy(v)))[layer],
                  textureGrad(ground,vec2(u.y,v),vec2(dx.y,dFdx(v)),vec2(dy.y,dFdy(v)))[layer])-.5;
  vec2 filament=sin(412.*beta+22.*field+3.*sin(17.*a+8.*beta)+2.*cos(9.*a-11.*beta));
  field+=.096*clamp(1.-footprint*270.,0.,1.)*cos(beta)*filament;
  return mix(field.x,field.y,saturnTime.z);
}
vec3 saturnCloud(vec3 sphere,vec3 normal,vec3 view,float lon,float lat){
  float beta=atan(normal.z,length(normal.xy));
  vec3 east=vec3(-sin(lon),cos(lon),0.),north=cross(normal,east);
  float mu=max(0.,dot(normal,view)),dh=${upperCloudHeight * (2 + upperCloudHeight)};
  float t=dh/(sqrt(mu*mu+dh)+mu);
  float footprint=max(length(dFdx(sphere)),length(dFdy(sphere)));
  float low=saturnLayer(lon,beta,0,footprint);
  float high=saturnLayer(lon+t*dot(view,east)/max(.035,cos(beta)),clamp(beta+t*dot(view,north),-.5*pi,.5*pi),1,footprint);
  float latitude=degrees(beta);
  float delta=(latitude-${hexagonLatitude})/4.;
  float hex=${[0, 1, 2].map((i) => `(${hexagonHarmonics[2 * i]}*cos(${(i + 1) * 6}.*lon)+(${hexagonHarmonics[2 * i + 1]})*sin(${(i + 1) * 6}.*lon))`).join('+')};
  float warp=cos(beta)*((saturnMethane||saturnIndex)?.85*high:1.4*low);
  float index=clamp(4.*(latitude-hex*exp(-delta*delta)+warp+90.),0.,720.);
  int i=int(index);
  vec4 profile=mix(texelFetch(featureData,ivec2(i,0),0),texelFetch(featureData,ivec2(min(720,i+1),0),0),fract(index));
  float wind=clamp(90.+latitude,0.,180.);
  int j=int(wind);
  float rate=mix(texelFetch(windProfile,ivec2(j,0),0).g,texelFetch(windProfile,ivec2(min(j+1,180),0),0).g,fract(wind));
  float detail=saturnCloudsHD(lon,beta,normal,view,east,north,footprint,rate,low,high);
  if(latitude>68.&&latitude<88.){
    float jet=latitude-${hexagonLatitude};
    float streamline=jet+.095*detail;
    detail*=.90-.45*exp(-.066*jet*jet);
    detail+=.20*exp(-10.*streamline*streamline)-.14*exp(-3.9*(streamline-.72)*(streamline-.72));
  }
  if(saturnIndex){
    float red=mix(texelFetch(featureData,ivec2(i,1),0).r,texelFetch(featureData,ivec2(min(720,i+1),1),0).r,fract(index));
    float ratio=profile.a*(1.+.24*high)*(1.+.61*detail)/(red*(1.+.08*low));
    float tone=2.*clamp((ratio-.23)/.34,0.,1.);
    vec3 a=vec3(${indexColours[0].join(',')}),b=vec3(${indexColours[1].join(',')}),c=vec3(${indexColours[2].join(',')});
    return (tone<1.?mix(a,b,tone):mix(b,c,tone-1.))/255.;
  }
  vec3 optical=saturnMethane?vec3(profile.a*(1.+.40*high+.045*low)):profile.rgb*(1.+.12*low+.085*high);
  optical*=1.+detail*(saturnMethane?vec3(1.):vec3(.78,.93,1.08));
  return pow(max(vec3(0.),optical),vec3(1./2.2));
}
`;
