import {icePhotometryGLSL} from './icePhotometry';
import {ioRockGLSL} from './ioRock';
import {europaIceGLSL,europaGrains} from './europaIce';
import {moonDustGLSL} from './martianDust';
import { shepherdGLSL } from './shepherdLight';
import { epsilonGLSL } from './uranusRingGpu';
import { tritonPhotometryGLSL } from './tritonPhotometry';
import { neptuneRingGLSL } from './neptuneRingGpu';
import { vortexBands, deficitScale, vortexContinuum, methaneContinuum } from './neptuneVortex';
import { plutoHazeGlsl } from './plutoHaze';
import { surfaceRadarGlsl } from './radarShading';
import {iceFacetsGLSL,iceFootprint,icePeriod,impactGrains} from './iceFacets';
import {tvashtarGLSL} from './tvashtarGpu';
import {tritonPlumeGLSL} from './tritonPlumes';
import {ribbonGLSL} from './neptuneRibbons';
import {iceHeatGLSL} from './innerIceHeat';
import {iapetusPhaseGLSL} from './iapetusMaterial';
import {martianPhotometryGLSL} from './martianPhotometry';
import {dionePhotometryGLSL} from './dionePhotometry';
import {saturnWeatherGLSL} from './saturnWeatherGpu';
import {hoodGain} from './uranusWeather';
import {titanHazeGLSL} from './titanHazeGpu';
import {jovianWeatherGLSL} from './jovianWeatherGpu';
import {cloudScales} from './solarDetail';
import {marsTwilightGLSL} from './marsTwilight';
import {marsDustAsymmetry,venusHazeAsymmetry,venusForwardFraction} from './marsAir';
import {iceGrains,lunarDust,uranianFrost,ventFrost,tritonGrains,mercuryGrains,martianGrains,smallMoonGrains,rockBands} from './regolith';
import {saturnRingGLSL} from './saturnRingGpu';
// World-space ray tracing in equatorial radii. The image plane passes through
// the planet centre; q points from that plane towards the eye.
export const planetVertex = `#version 300 es
out vec2 screen;
void main() {
  screen = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.-1.;
  gl_Position = vec4(screen,0.,1.);
}`;

export const planetFragment = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 screen;
out vec4 result;
${plutoHazeGlsl}
uniform vec4 parentLight;
uniform vec3 parentColour;
uniform float parentAngularRadius, parentRange;
uniform vec3 rightAxis, upAxis, front, sun;
uniform float lensNearDistance;uniform bool throughLens;uniform vec3 lensEye;uniform vec2 lensSpan,lensShift;
${saturnRingGLSL}
${neptuneRingGLSL}
${epsilonGLSL}
uniform float grainRadiusMetres,grainStrength,cloudContrast,rockSeed, incidentGain, extent, inverseRange, polar, sunRadius, epoch, scaleHeight, opticalDepth;
uniform vec3 airColour, starColour;
uniform int kind, bandCount, blockerCount;
uniform vec4 blocker[8];
uniform vec3 blockEast[8],blockNorth[8];
uniform vec3 bands[28]; // non-overlapping inner/outer equatorial radii, normal optical depth
uniform sampler3D grain;
uniform sampler2D ground, slopes, ringColour;
uniform vec2 colourSpan,siteSpan;
uniform vec3 siteCenter,siteEast,siteNorth,siteDark,siteBright;
uniform sampler2D featureData;
uniform highp sampler2D jovianDetail;
const float pi=3.14159265359;

float n(vec3 p){ return texture(grain,p/32.).r; }
float cloudBand(vec3 p,float footprint,float f,float gain,float warp,float phase){
  float weight=clamp(1.15-f*footprint,0.,1.);
  float v=(p.z+warp)*f+3.*sin(phase+f*.066*p.x)+1.6*sin(phase+f*.044*p.y);
  return gain*weight*sin(v)*cos(phase+.043*f*p.z);
}
float cloudDetail(vec3 p){
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  float warp=.065*sin(7.*p.z+2.*p.x)+.032*sin(13.*p.x+8.*p.y+4.*p.z);
  float phase=2.*p.x+1.4*p.y+.09*sin(9.*p.z+epoch*.09);
  return 1.+cloudContrast*(${cloudScales.map(b=>'cloudBand(p,footprint,'+b.frequency.toFixed(1)+','+b.gain+',warp,phase)').join('+')});
}
${jovianWeatherGLSL}
${saturnWeatherGLSL}
vec3 iceGiantCloud(float lon,float lat){
  float index=clamp(degrees(atan(sin(lat),polar*cos(lat)))+90.,0.,180.);
  int i=int(index);
  float rate=mix(texelFetch(windProfile,ivec2(i,0),0).r,
    texelFetch(windProfile,ivec2(min(i+1,180),0),0).r,fract(index));
  float cycle=floor(epoch/4.),age=epoch-4.*cycle;
  float seed=mod(cycle*2.39996323,2.*pi);
  vec2 uv=vec2(.5+(lon-seed-rate*age)/(2.*pi),.5-lat/pi);
  vec2 uv2=uv+vec2((4.*rate-2.39996323)/(2.*pi),0.);
  // The wrap seam lies in the image of a smooth spherical field.
  vec2 dx=dFdx(uv),dy=dFdy(uv),dx2=dFdx(uv2),dy2=dFdy(uv2);
  dx.x-=round(dx.x);dy.x-=round(dy.x);dx2.x-=round(dx2.x);dy2.x-=round(dy2.x);
  vec3 colour=mix(textureGrad(ground,uv,dx,dy).rgb,textureGrad(ground,uv2,dx2,dy2).rgb,smoothstep(0.,4.,age));
  if(kind==5){
    float hood=smoothstep(.60,.80,sin(lat)*sign(sun.z))*sun.z*sun.z;
    colour*=pow(vec3(1.)+hood*vec3(${hoodGain.join(',')}),vec3(1./2.2));
  }
  return colour;
}
uniform vec4 venusOptics;
uniform vec3 venusTime;
vec2 venusCoord(float lon,float lat){
  float index=clamp(degrees(lat)+90.,0.,180.);
  int i=int(index);
  float rate=mix(texelFetch(windProfile,ivec2(i,0),0).r,
    texelFetch(windProfile,ivec2(min(180,i+1),0),0).r,fract(index));
  return .5+(lon-rate*venusTime.xy)/(2.*pi);
}
float venusNoise(vec3 p){return textureLod(grain,p/32.,0.).r;}
float venusFineCloud(float lon,float lat,float pixel){
  if(pixel>=.01) return 0.;
  float cl=cos(lat), z=sin(lat);
  vec3 p=vec3(cl*cos(lon),cl*sin(lon),z);
  float bend=venusNoise(15.*p+vec3(4.,0.,0.));
  float packet=venusNoise(p*vec3(31.,31.,16.)+vec3(0.,9.,2.*bend));
  float envelope=clamp((packet-.26)*2.4,0.,1.)*clamp((cl-.65)*6.,0.,1.);
  float phase=396.*lon+31.*z+4.2*bend+1.6*sin(13.*lat+5.*p.x);
  float wave=.044*envelope*cos(phase)*clamp(1.-pixel*185.,0.,1.);
  float coverage=clamp(1.-pixel*160.,0.,1.);
  if(coverage<=0.)return wave;
  float swirl=venusNoise(p*vec3(108.,108.,204.)+vec3(3.*bend,0.,7.*bend));
  float wisps=venusNoise(p*vec3(215.,215.,510.)+vec3(3.*swirl,2.*bend,9.*swirl));
  float fringe=clamp(1.-pixel*980.,0.,1.);
  float fine=fringe>0. ? venusNoise(p*vec3(660.,660.,980.)+vec3(3.*wisps,0.,7.*wisps))-.5 : 0.;
  return wave+coverage*(.066*(swirl-.5)+.063*(wisps-.5)*clamp(1.-pixel*510.,0.,1.)+.044*fringe*fine);
}
vec3 venusCloud(vec3 sphere,float lon,float lat){
  vec2 u=venusCoord(lon,lat);
  float v=.5-lat/pi;
  vec2 dx=dFdx(u),dy=dFdy(u);
  dx-=round(dx);dy-=round(dy);
  float a=textureGrad(ground,vec2(u.x,v),vec2(dx.x,dFdx(v)),vec2(dy.x,dFdy(v))).r;
  float b=textureGrad(ground,vec2(u.y,v),vec2(dx.y,dFdx(v)),vec2(dy.y,dFdy(v))).r;
  float contrast=(mix(a,b,venusTime.z)-.5)/1.55;
  float pixel=max(length(dFdx(sphere)),length(dFdy(sphere)));
  vec2 driftLon=(u-.5)*2.*pi;
  contrast+=mix(venusFineCloud(driftLon.x,lat,pixel),venusFineCloud(driftLon.y,lat,pixel),venusTime.z);
  return venusOptics.rgb*pow(max(.04,1.+venusOptics.a*contrast),1./2.2);
}
float tauAt(float radius){
  for(int i=0;i<28;i++){ if(i>=bandCount) break;
    if(radius>=bands[i].x && radius<bands[i].y) return bands[i].z;
  }
  return 0.;
}
float ringVisibility(vec3 p){
  if((bandCount==0 && kind!=6) || abs(sun.z)<1e-6) return 1.;
  float t=-p.z/sun.z;
  if(t<=0.) return 1.;
  float r=length(p.xy+t*sun.xy);
  // Sample the finite solar disk across sharp band edges.
  float penumbra=t*sunRadius/max(.025,abs(sun.z));
  if(kind==6){
    if(r<1.6 || r>2.65)return 1.;
    vec2 crossing=p.xy+t*sun.xy;
    return 1.-neptuneDust(r*24764.,max(.001,max(fwidth(r),2.*penumbra)*24764.),
      atan(crossing.y,crossing.x),1.,abs(sun.z),abs(sun.z)).x;
  }
  if(kind==4)return 1.-moment(r*equatorKm,max(fwidth(r),2.*penumbra)*equatorKm,sun.z,0);
  float light=0.;
  for(int i=-1;i<=1;i++)
    light+=exp(-tauAt(r+float(i)*.57*penumbra)/max(.001,abs(sun.z)));
  vec2 crossing=p.xy+t*sun.xy;
  float epsilon=epsilonSlab(r*uranusRadiusKm,max(.001,max(fwidth(r),2.*penumbra)*uranusRadiusKm),
    atan(crossing.y,crossing.x),sun.z,sun.z).x;
  return max(0.,light/3.-epsilon);
}
// Fraction of a finite solar disc outside the occulting silhouette.
float satelliteLight(vec3 point) {
  float light=1.;
  for(int i=0;i<8;i++) {
    if(i>=blockerCount) break;
    vec3 delta=blocker[i].xyz-point;
    float a=dot(delta,sun)*sunRadius,b=blocker[i].w;
    if(a<=0.) continue;
    float d=length(vec2(dot(delta,blockEast[i]),dot(delta,blockNorth[i])));
    if(d>=a+b) continue;
    if(d<=abs(a-b)) {light*=1.-min(1.,b*b/(a*a)); continue;}
    float x=(d*d+(a-b)*(a+b))/(2.*d), h=sqrt(max(0.,a*a-x*x));
    float area=a*a*acos(clamp(x/a,-1.,1.))+b*b*acos(clamp((d-x)/b,-1.,1.))-d*h;
    light*=1.-clamp(area/(pi*a*a),0.,1.);
  }
  return light;
}
vec4 rockBand(vec3 pos, float footprint,float frequency,float slope,float albedo){
  float weight=clamp(1.3-frequency*footprint,0.,1.);
  if(weight<=0.)return vec4(0.);
  vec4 v=textureLod(grain,(pos*frequency+rockSeed*vec3(1.,2.3,-.7))/32.,0.);
  return weight*vec4(albedo*(v.r-.5),slope*(v.gba*255.-128.)/127.);
}
${ioRockGLSL}
uniform highp sampler2D regionalField, surroundingField;
uniform vec4 regionalBounds, surroundingBounds;
uniform highp sampler2DArray regionFields, localOptics;
uniform vec4 siteBounds[13];
uniform vec2 sitePixels[13];
uniform vec3 siteOrigins[13];
uniform int regionCount;
uniform bool nacTerrain;
uniform vec4 detailBounds;
float patchWeight(vec4 bounds, vec2 uv, out vec2 st){
  if(bounds.x+bounds.z>1. && uv.x<bounds.x)uv.x+=1.;
  st=(uv-bounds.xy)/max(bounds.zw,vec2(1.e-9));
  vec2 edge=min(st,1.-st);
  return bounds.z>0. ? smoothstep(0.,.025,min(edge.x,edge.y)) : 0.;
}
int footprintAt(vec2 uv,out vec3 coord,out float weight) {
  for(int i=0;i<regionCount;i++){
    vec2 st;weight=patchWeight(siteBounds[i],uv,st);
    if(weight>0.){
      vec2 pixels=clamp(st*sitePixels[i],vec2(.5),sitePixels[i]-.5);
      vec3 origin=siteOrigins[i];
      coord=vec3((origin.xy+pixels)/vec2(textureSize(regionFields,0).xy),origin.z);return i;
    }
  }
  weight=0.;coord=vec3(0.);return -1;
}
${surfaceRadarGlsl}
${moonDustGLSL}
${icePhotometryGLSL}
${europaIceGLSL}
float marsLayer(float h,vec3 p,float metres){
  float warp=2.1*sin(600.*p.x+1100.*p.z)+1.4*sin(h*.013);
  float broad=.085*cos(h*.041+warp)*clamp(1.-metres/120.,0.,1.);
  return broad+.045*cos(h*.123-warp)*clamp(1.-metres/42.,0.,1.);
}
${iceFacetsGLSL}
vec3 rock(vec3 surface,vec2 uv,inout vec3 normal,float radius,vec3 view,vec2 raySteps,vec3 rayHit){
  vec2 dx=dFdx(uv),dy=dFdy(uv); dx.x-=round(dx.x); dy.x-=round(dy.x);
  float materialPitch=max(length(dFdx(surface)),length(dFdy(surface)));
  if((nacTerrain || (kind==20 && regionalBounds.z>0.) || (kind>=10 && kind<=13 && regionCount>0)) && throughLens){
    // Adjacent fragments can hit opposite sides of a crater or empty sky.
    // Differentiate the camera rays at this hit's distance instead. Project
    // both pixel axes onto the local tangent plane, limiting the grazing
    // stretch to eight pixels. This also filters the procedural grain.
    vec3 east=normalize(vec3(-surface.y,surface.x,1.e-8)),north=cross(surface,east);
    float mu=dot(surface,view);
    vec3 correction=view/((mu<0.?-1.:1.)*max(.125,abs(mu)));
    vec3 tx=(rightAxis-correction*dot(rightAxis,surface))*(raySteps.x/radius);
    vec3 ty=(upAxis-correction*dot(upAxis,surface))*(raySteps.y/radius);
    vec2 scale=vec2(.5/max(1.e-6,length(surface.xy)),-1.)/pi;
    dx=vec2(dot(tx,east),dot(tx,north))*scale;
    dy=vec2(dot(ty,east),dot(ty,north))*scale;
    materialPitch=max(length(tx),length(ty));
  }
  vec3 base=textureGrad(ground,uv,dx,dy).rgb;
  if(kind==11 && galileoDetail)base=iceTint(base,galileoGain(uv,dx,dy,grainRadiusMetres*materialPitch));
  vec2 slope=(textureGrad(slopes,uv,dx,dy).rg*255.-128.)/100.;
  vec2 localUV; float weight=patchWeight(regionalBounds,uv,localUV);
  {
    vec2 local=vec2(detailBounds.x+fract(uv.x-detailBounds.x),uv.y);
    vec2 st;float detailWeight=patchWeight(detailBounds,local,st);
    if((kind==0 || kind==11 || kind==20 || kind==22 || kind==26 || kind==29) && grainRadiusMetres>0. && detailWeight>0.){
      float pixelMetres=max(length(dFdx(surface)),length(dFdy(surface)))*grainRadiusMetres;
      float gain=textureGrad(featureData,st,dx/detailBounds.zw,dy/detailBounds.zw).r*255./128.;
      base*=mix(1.,gain,detailWeight*(kind==0?clamp((4000.-pixelMetres)/3200.,0.,1.):(kind==29 || kind==22 || kind==26)?clamp((1400.-pixelMetres)/1000.,0.,1.):clamp((240.-pixelMetres)/200.,0.,1.)));
    }
  }
  if(weight<1. && surroundingBounds.z>0.){
    vec2 st;float broad=patchWeight(surroundingBounds,uv,st);
    if(broad>0.)slope=mix(slope,(textureGrad(surroundingField,st,dx/surroundingBounds.zw,dy/surroundingBounds.zw).ba*255.-128.)/100.,broad);
  }
  if(weight>0.){
    vec2 micro=textureGrad(regionalField,localUV,dx/regionalBounds.zw,dy/regionalBounds.zw).ba;
    slope=mix(slope,(micro*255.-128.)/100.,weight);
  }
  if(regionCount>0){
    vec3 tile;float mixWeight;int i=footprintAt(uv,tile,mixWeight);
    if(i>=0){
      vec2 scale=sitePixels[i]/(vec2(textureSize(regionFields,0).xy)*siteBounds[i].zw);
      // Fade to the global material before a mip footprint crosses
      // the 16-pixel gutter. Ray intersections always sample level zero.
      if(kind==10 || kind==12 || kind==13){
        vec2 px=sitePixels[i]/siteBounds[i].zw;
        float footprint=max(length(dx*px),length(dy*px));
        mixWeight*=1.-smoothstep(4.,8.,footprint);
      }
      if(kind==10 || kind==12 || kind==13 || kind==21 || kind==23 || (kind==27 && !nacTerrain) || kind==32)base*=mix(1.,textureGrad(localOptics,tile,dx*scale,dy*scale).r*255./128.,mixWeight);
      slope=mix(slope,(textureGrad(regionFields,tile,dx*scale,dy*scale).ba*255.-128.)/100.,mixWeight);
    }
  }
  vec3 east=normalize(vec3(-surface.y,surface.x,1e-8));
  vec3 gradient=east*slope.x+cross(normal,east)*slope.y;
  if(kind>=10 && kind<=13) {
    float c=dot(surface,siteCenter);
    if(c>=siteSpan.x){
      float a=acos(clamp(c,-1.,1.)), k=a<1e-5?1.:a/sin(a);
      vec2 loc=.5+.5*k*siteSpan.y*vec2(dot(surface,siteEast),dot(surface,siteNorth));
      vec4 detail=texture(featureData,loc);
      base=mix(base,mix(siteDark,siteBright,detail.r),detail.a);
      vec3 g=(detail.g-.5)*siteEast+(detail.b-.5)*siteNorth;
      gradient=mix(gradient,g-normal*dot(g,normal),detail.a);
    }
  }
  // Keep the resolved frost in motion. rockBand rejects sub-pixel
  // frequencies before sampling the 3D material volume.
  if(rockSeed>0. && (!icePreview || (kind>=11 && kind<=13))){
    float footprint=materialPitch;
    vec4 regolith=vec4(0.);
    if(kind!=11 || grainRadiusMetres<=0.)regolith=grainStrength*(${rockBands.map(b=>'rockBand(surface,footprint,'+b.frequency.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')});
    if(kind==2 && grainRadiusMetres>0.){
      vec4 dust = ${martianGrains.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
      regolith+=dust;
      // A procedural optical material for the exposed lava units, attenuated
      // on dusty floors and where a pixel spans more than one flow.
      float height=(radius-1.)*grainRadiusMetres;
      float exposed=weight*smoothstep(.08,.60,length(slope));
      float layers=marsLayer(height,surface,footprint*grainRadiusMetres);
      base*=mix(vec3(1.),vec3(.61,.72,.84)*(1.+layers),exposed);
    }else if(kind==23 && grainRadiusMetres>0.){
      regolith=moonDust(surface*radius*grainRadiusMetres,footprint*radius*grainRadiusMetres)+${smallMoonGrains.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(kind==11 && grainRadiusMetres>0.){
      regolith=${europaGrains.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if((kind==26 || kind==28) && grainRadiusMetres>0.){
      regolith=${uranianFrost.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(kind==20 && grainRadiusMetres>0.){
      regolith=${ventFrost.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(kind==12 && grainRadiusMetres>0.){
      regolith+=${impactGrains.ganymede.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(kind==13 && grainRadiusMetres>0.){
      regolith+=${impactGrains.callisto.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(((kind==22 && detailBounds.z>0.) || kind==29 || (kind==21 && regionCount>0) || kind==25) && grainRadiusMetres>0.){
      regolith+=${tritonGrains.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(kind==10 && grainRadiusMetres>0.){
      regolith=ioRock(surface,footprint,grainRadiusMetres,base.g,slope);
    }else if(nacTerrain){
      regolith=${lunarDust.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres+','+b.slope+','+b.albedo+')').join('+')};
    }else if((kind==0 || kind==27) && grainRadiusMetres>0.){
      regolith+=${mercuryGrains.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    }else if(grainRadiusMetres>0. && footprint*grainRadiusMetres<${(1.3*iceGrains[0].metres).toFixed(1)})
      regolith+=${iceGrains.map(b=>'rockBand(surface,footprint,grainRadiusMetres/'+b.metres.toFixed(1)+','+b.slope+','+b.albedo+')').join('+')};
    if(icySurface && footprint*grainRadiusMetres<${iceFootprint.toFixed(1)}){
      vec3 local=iceOrigin+rayHit*(grainRadiusMetres/${icePeriod.toFixed(1)});
      regolith+=facetIce(local,surface,footprint*grainRadiusMetres);
    }
    base*=1.+regolith.x;
    gradient+=regolith.yzw-normal*dot(normal,regolith.yzw);
  }
  normal=normalize(normal-gradient);
  if(nacTerrain || kind==26 || kind==28)return base;
  return (kind==32 || ((kind==0 || kind==22) && detailBounds.z>0.) || kind==29 || kind==23 || (kind>=10 && kind<=13 && regionCount>0) || (kind==20 && grainRadiusMetres>0.) || ((kind==21 || kind==27) && regionCount>0)) ? base : base*(1.+(.1*n(surface*170.)-.05));
}
uniform highp sampler2D radialField;
uniform vec2 shapeRange, poleRadii;
// Bilinear filtering of two UNORM8 channels can round the high byte
// at a carry. At NAC scale that produces contours 78 m apart in elevation.
// Decode each neighbouring texel before interpolation, as the CPU does.
float decodedHeight(vec3 coord,int level){
  ivec2 size=level==0 ? textureSize(regionFields,0).xy :
    level==1 ? textureSize(regionalField,0) : textureSize(surroundingField,0);
  vec2 texel=clamp(coord.xy*vec2(size)-.5,vec2(0.),vec2(size-1));
  ivec2 a=ivec2(texel),b=min(size-1,a+1);
  vec2 t=fract(texel);
  vec4 h;
  for(int i=0;i<4;i++){
    ivec2 ij=ivec2((i&1)==0?a.x:b.x,i<2?a.y:b.y);
    vec2 sampleRG=level==0 ? texelFetch(regionFields,ivec3(ij,int(coord.z)),0).rg :
      level==1 ? texelFetch(regionalField,ij,0).rg : texelFetch(surroundingField,ij,0).rg;
    h[i]=dot(sampleRG,vec2(65280.,255.)/65535.);
  }
  return mix(mix(h.x,h.y,t.x),mix(h.z,h.w,t.x),t.y);
}
float bodyRadius(vec3 p,float r) {
  float sine=p.z/r;
  float latitude=abs(sine)>.99999 ? atan(p.z,length(p.xy)) : asin(clamp(sine,-1.,1.));
  vec2 uv=vec2(.5+atan(p.y,p.x)/(2.*pi),.5-latitude/pi);
  if(nacTerrain){
    vec2 local;
    if(patchWeight(regionalBounds,uv,local)>=1.){
      vec3 tile;float w;
      footprintAt(uv,tile,w);
      float elev=w>=1.?decodedHeight(tile,0):decodedHeight(vec3(local,0.),1);
      if(w>0. && w<1.)elev=mix(elev,decodedHeight(tile,0),w);
      return mix(shapeRange.x,shapeRange.y,elev);
    }
  }
  vec2 decode=vec2(65280.,255.)/65535.;
  // A full-weight survey replaces the coarser fields. Most close-up
  // rays stay inside it during both the depth and the shadow searches.
  float localRadius=0.,blend=0.;
  if(regionCount>0){
    vec3 tile;
    if(footprintAt(uv,tile,blend)>=0){
      localRadius=icySurface ? decodedHeight(tile,0) : dot(textureLod(regionFields,tile,0.).rg,decode);
      if(blend>=1.)return mix(shapeRange.x,shapeRange.y,localRadius);
    }
  }
  vec2 rg=textureLod(radialField,uv,0.).rg,st;
  float radius=dot(rg,decode);
  float cap=max(0.,1.-2.*float(textureSize(radialField,0).y)*min(uv.y,1.-uv.y));
  if(cap>0. && poleRadii.x>=0.)radius=mix(radius,uv.y<.5?poleRadii.x:poleRadii.y,cap);
  float weight=patchWeight(regionalBounds,uv,st);
  if(weight<1. && surroundingBounds.z>0.){
    vec2 around;float broad=patchWeight(surroundingBounds,uv,around);
    if(broad>0.)radius=mix(radius,nacTerrain?decodedHeight(vec3(around,0.),2):dot(textureLod(surroundingField,around,0.).rg,decode),broad);
  }
  if(weight>0.)radius=mix(radius,nacTerrain?decodedHeight(vec3(st,0.),1):dot(textureLod(regionalField,st,0.).rg,decode),weight);
  if(blend>0.)radius=mix(radius,localRadius,blend);
  return mix(shapeRange.x,shapeRange.y,radius);
}
bool terrainHit(vec3 origin,vec3 q,float eyeT,out float hit){
  float a=dot(q,q),b=dot(origin,q),c=dot(origin,origin);
  float outer=b*b-a*(c-shapeRange.y*shapeRange.y);
  if(outer<=0.)return false;
  float top=min(eyeT,(sqrt(outer)-b)/a),inner=b*b-a*(c-shapeRange.x*shapeRange.x);
  float innerT=inner>0.?(sqrt(inner)-b)/a:1.e20;
  float bottom=innerT<top?innerT:(-sqrt(outer)-b)/a;
  if(top<=bottom)return false;
  float t=top,prev=t,span=top-bottom;
  float rEye=sqrt(c),groundRadius=1.;
  if((nacTerrain || kind==20 || kind==23 || kind==26 || kind==28) && eyeT==0. && rEye>0. && rEye<shapeRange.y+.08)groundRadius=bodyRadius(origin,rEye);
  bool close=eyeT==0. && rEye-groundRadius<.08;
  bool tangent=close && rEye-groundRadius<.02 && b*b<.04*a*c;
  bool grazing=tangent && (regionalBounds.z>0. || kind==23);
  float inv=inversesqrt(a),cell=regionalBounds.z>0. ? pi*regionalBounds.w/float(textureSize(regionalField,0).y) : pi/float(textureSize(radialField,0).y);
  float firstStep=grazing ? inv*max(nacTerrain?.0000005:.00001,.5*cell) : 0.;
  if(tangent && regionCount>0){
    vec3 tile;float weight;int i=footprintAt(vec2(.5+atan(origin.y,origin.x)/(2.*pi),.5-atan(origin.z,length(origin.xy))/pi),tile,weight);
    if(i>=0){grazing=true;firstStep=inv*max(nacTerrain?.0000005:.00001,.5*pi*siteBounds[i].w/sitePixels[i].y);}
  }
  int limit=grazing ? 385 : 66;
  for(int i=0;i<limit;i++){
    vec3 p=origin+t*q; float r=length(p),gap=r-bodyRadius(p,r);
    if(gap<=(icySurface ? 0. : nacTerrain?.00000024:.000001)){
      float lo=t,hi=prev;
      for(int j=0;j<(nacTerrain?(icePreview?8:12):(icePreview?5:9));j++){
        float m=(lo+hi)*.5;vec3 v=origin+m*q;float l=length(v);
        if(l>bodyRadius(v,l))hi=m;else lo=m;
      }
      hit=(hi+lo)*.5;return true;
    }
    if(t<=bottom)break;
    if(grazing){
      float stepT=firstStep+.025*(top-t),eightSteps=8.7361159*stepT;
      prev=t;t=max(bottom,t-(gap*.12*inv>eightSteps?eightSteps:stepT));
      continue;
    }
    float stepMin=close?(2.*sqrt((top-t)*span)/64.+span/4096.):span/48.;
    prev=t;t=max(bottom,t-max(stepMin,gap*(close?.45:.72)*inv));
  }
  return false;
}
float terrainVisibility(vec3 p,vec3 light,float sourceRadius){
  bool irregular=kind==23;
  if(!irregular && dot(p,light)>.55)return 1.;
  vec2 st, uv=vec2(.5+atan(p.y,p.x)/(2.*pi),.5-asin(clamp(p.z/length(p),-1.,1.))/pi);
  bool fine=patchWeight(regionalBounds,uv,st)>0.;
  float cell=fine ? min(.00023,pi*regionalBounds.w/float(textureSize(regionalField,0).y)) : irregular ? pi/float(textureSize(radialField,0).y) : .004;
  if(regionCount>0){
    vec3 tile;float blend;int i=footprintAt(uv,tile,blend);
    if(i>=0){fine=true;cell=min(irregular?1.:.00023,pi*siteBounds[i].w/sitePixels[i].y);}
  }
  if(!fine && surroundingBounds.z>0. && patchWeight(surroundingBounds,uv,st)>0.){
    fine=true;cell=min(.00023,pi*surroundingBounds.w/float(textureSize(surroundingField,0).y));
  }
  // Start shadow rays on the measured height, even after a short
  // preview intersection on a steep slope.
  if(nacTerrain)p=normalize(p)*bodyRadius(p,length(p));
  float t=cell,clearance=1.,ridge=0.;
  float projected=(kind==0 || kind==2 || kind==23 || kind==25 || kind==26 || kind==32 || (kind>=10 && kind<=13) || kind==20 || (kind==21 && regionCount>0) || kind==22 || kind==27 || kind==28 || kind==29) ? sourceRadius*sqrt(max(.01,1.-dot(normalize(p),light)*dot(normalize(p),light))) : 0.;
  for(int i=0;i<32;i++){
    if((icePreview && i>=10) || (!fine && !irregular && i>=22))break;
    vec3 v=p+t*light;float r=length(v);
    if(r>shapeRange.y && dot(v,light)>0.)break;
    float gap=r+((fine||irregular)?.20*cell:.0005)-bodyRadius(v,r);
    if(projected>0.){
      float separation=gap/(projected*t);
      if(separation<clearance || ridge==0.){clearance=separation;ridge=t;}
      if(clearance<=-1.)return 0.;
    }else if(gap<0.)return 0.;
    t=icePreview ? t*2.15+cell : t*1.25+((fine||irregular)?.45*cell:.0015);
  }
  if(irregular && projected>0. && ridge>2.*cell && clearance<24.){
    float delta=.125*ridge+.225*cell;
    for(int i=0;i<4;i++){
      float mid=ridge;
      for(int j=-1;j<=1;j+=2){
        float at=mid+float(j)*delta;
        vec3 v=p+at*light;float r=length(v);
        float ratio=(r+.2*cell-bodyRadius(v,r))/(projected*at);
        if(ratio<clearance){clearance=ratio;ridge=at;}
        if(clearance<=-1.)return 0.;
      }
      delta*=.5;
    }
  }
  return clearance>=1. ? 1. : (acos(-clearance)+clearance*sqrt(1.-clearance*clearance))/pi;
}
float terrainSun(vec3 p,vec3 light){return terrainVisibility(p,light,sunRadius);}

${titanHazeGLSL}
${dionePhotometryGLSL}
${martianPhotometryGLSL}
${marsTwilightGLSL}
${iapetusPhaseGLSL}
${iceHeatGLSL}
${ribbonGLSL}
${tritonPhotometryGLSL}
${tritonPlumeGLSL}
${tvashtarGLSL}
${shepherdGLSL}
void main(){
  vec2 uv=screen*extent;
  vec2 rayStep=throughLens ? fwidth(screen)*lensSpan : vec2(0.);
  float inv=inverseRange, planeScale=inversesqrt(1.-inv*inv);
  vec3 plane=planeScale*(uv.x*rightAxis+uv.y*upAxis), q=front-plane*inv;
  if(throughLens){vec2 r=screen*lensSpan+lensShift;vec3 offset=r.x*rightAxis+r.y*upAxis;
    plane=lensEye+lensNearDistance*offset;q=front-offset;}
  vec3 invAxes=vec3(1.,1.,1./polar), a=plane*invAxes, b=q*invAxes;
  float aa=dot(b,b), ab=dot(a,b), bb=dot(a,a);
  // The quadratic is expressed about the object, not a distant observer.
  float groundRadius=kind==6?deepRadius:1.;
  float det=ab*ab-aa*(bb-groundRadius*groundRadius), edge=max(1.e-7,fwidth(det));
  float nearT=(sqrt(max(0.,det))-ab)/aa;
  vec3 point=plane+nearT*q, view=normalize(q), normal=normalize(point*invAxes*invAxes);
  float rayPitch=kind==2 ? max(1.e-7,max(length(dFdx(view)),length(dFdy(view)))) : 0.;
  float cloudLod=kind==6?clamp(log2(max(.01,24764.*max(length(dFdx(point)),length(dFdy(point)))/1.4)),0.,9.):0.;
  float eyeT=throughLens?0.:1./max(inv,1.e-12);
  float coverage=nearT>=eyeT ? 0. : smoothstep(-edge*.5,edge*.5,det);
  bool shaped=shapeRange.y>0.;
  if(shaped){
    float hit;
    coverage=terrainHit(plane,q,eyeT,hit)?1.:0.;
    if(coverage>0.){nearT=hit;point=plane+hit*q;normal=normalize(point);}
  }
  vec3 radiance=vec3(0.);
  float alpha=coverage;
  if(kind==30 || kind==31){
    if(coverage>0.)radiance=pow(surfaceRadarColour(point,normalize(point),sun),vec3(2.2));
  }else if(kind==24){
    vec4 air=titanColumn(plane,q,eyeT,coverage>0. ? nearT : -1.e18);
    alpha=air.a+coverage*(1.-air.a);
    radiance=air.rgb/max(1.e-8,alpha);
  }else if(coverage>0.){
    vec3 sphere=normalize(kind==20 || shaped ? point : point*invAxes);
    float lon=atan(sphere.y,sphere.x),lat=asin(clamp(sphere.z,-1.,1.));
    if((kind>=7 && kind<=9) || kind==14 || kind==16 || kind==17 || kind==18 || kind==19){ // Emitting photospheres. No incident solar light.
      float mu=max(0.,dot(view,normal)),surface=1.;
      if(kind!=16){
        float freq=kind==9 ? 17. : 65.;
        vec3 p=sphere*freq;
        float cell=n(p),detail=n(3.*p),lane=exp(-80.*(cell-.4)*(cell-.4));
        surface=.84+.30*cell+.12*(detail-.5)-.15*lane;
        if(kind==18){
          float along=sin(1.5*lon+.6*sin(2.*lat)),across=lat-.46*sin(2.*lon+.65);
          float field=(.18*along*along+across*across)/.021;
          surface*=1.-.52*exp(-3.4*field)-.25*exp(-field);
        }
        if(kind==19)surface=.98+.02*sin(4.*lon+2.*sin(3.*lat))+.04*(cell-.5);
        if(kind==8)surface=1.+.18*(surface-1.);
        if(kind==7 || kind==17) {
          float longitude=lon+(kind==17 ? 1.8 : 0.);
          float along=sin(2.5*(longitude+pi)),across=lat-.36*sin(2.*longitude+.8);
          float d=(.15*along*along+across*across)/(kind==17 ? .004 : .0011);
          if(d<4.)surface*=1.-.49*exp(-3.6*d)-.31*exp(-d)+.13*(1.-mu)*exp(-1.7*(d-1.8)*(d-1.8))*(.4+detail);
        }
      }
      radiance=pow(starColour,vec3(2.2))*surface*(.39+.61*mu);
    } else if(kind==29 && iceMode==4){
      vec2 uv=vec2(fract(.5+lon/(2.*pi)),clamp(.5-lat/pi,0.,1.));
      ivec2 pos=ivec2(floor(uv*vec2(720.,360.)));
      vec3 band=texelFetch(ground,min(pos,ivec2(719,359)),0).rgb;
      vec2 st, slope=(textureLod(slopes,uv,0.).rg*255.-128.)/100.;
      float blend=patchWeight(regionalBounds,uv,st);
      if(blend>0.)slope=mix(slope,(textureLod(regionalField,st,0.).ba*255.-128.)/100.,blend);
      vec3 east=normalize(vec3(-sphere.y,sphere.x,1e-8));
      vec3 measuredNormal=normalize(sphere-east*slope.x-cross(sphere,east)*slope.y);
      vec3 lamp=normalize(front+.6*upAxis-.5*rightAxis);
      radiance=pow(band*(.58+.42*max(0.,dot(measuredNormal,lamp))),vec3(2.2));
    } else {
      vec3 albedo=(kind==0 || kind==2 || kind>=10)
        ? rock(sphere,vec2(.5+lon/(2.*pi),.5-lat/pi),normal,length(point),view,rayStep*(lensNearDistance-nearT),nearT*q)
        : kind==1 ? venusCloud(sphere,lon,lat) : kind==3 ? jovianCloud(sphere,view) : kind==4 ? saturnCloud(sphere,normal,view,lon,lat) : iceGiantCloud(lon,lat)*cloudDetail(sphere);
      if(iceMode==1){float grey=dot(albedo,vec3(.213,.715,.072));albedo=mix(vec3(grey),albedo,.24);}
      float surveyed=0.;
      if(kind==6 && vortexReplay){
        float latitude=atan(point.z,length(point.xy));
        vec2 uv=vortexUV(lon,latitude),edge=min(uv,1.-uv);
        surveyed=smoothstep(0.,.1,min(edge.x,edge.y));
        float loss=ribbonMethane?0.:vortexGain*${deficitScale}*vortexChannel(lon,latitude,false);
        vec3 base=ribbonMethane?vec3(${methaneContinuum}):vec3(${vortexContinuum.join(',')});
        albedo=mix(albedo,base,.82*surveyed)*pow(vec3(1.)-loss*vec3(${vortexBands.join(',')}),vec3(1./2.2));
      }
      if(kind==15) albedo*=starColour;
      float cosine=dot(normal,sun),mu=max(0.,dot(normal,view));
      float incidence=max(0.,cosine);
      // Disk-integrated direct irradiance at sunrise. Continuous at both contacts.
      if(abs(cosine)<sunRadius){
        float x=cosine/max(sunRadius,1e-7), y=sqrt(max(0.,1.-x*x));
        incidence=(cosine*(acos(-x)+x*y)+2./3.*sunRadius*y*y*y)/pi;
      }
      if((kind==15 || (kind==20 && !shaped)) && sunRadius>0.){
        float h=clamp(dot(normalize(point*invAxes*invAxes),sun)/sunRadius,-1.,1.);
        float visible=(acos(-h)+h*sqrt(max(0.,1.-h*h)))/pi;
        incidence=min(incidence,visible*max(0.,cosine+sunRadius));
      }
      float diffuse=incidence;
      if(kind==10 && ioDustVisible && incidence>0.) diffuse*=exp(-ioColumn(point,sun,0.,3.));
      if(kind==25)diffuse=tritonReflectance(incidence,cosine,mu,dot(view,sun),sunRadius);
      if(kind==25 && plumeMinutes>=0. && incidence>0.){
        float scatter;diffuse*=exp(-tritonDust(point,sun,0.,3.,scatter));
      }
      if(kind==6 && incidence>0.){
        float moment,shadow=ribbonColumn(point,sun,0.,4.,cloudLod,moment);
        vec3 rolls=cellShade(point,cloudLod+1.);
        diffuse*=mix(max(.4,1.+.48*(rolls.x-.5)-.28*rolls.y),1.,.88*surveyed)*(.24+.76*exp(-shadow));
      }
      vec3 phaseBands=vec3(1.);
      if((kind==21 && regionCount>0 && iceMode==0) || kind==29)diffuse=iceMoonScattering(incidence,mu,dot(view,sun),kind==29,phaseBands);
      if(kind==4 && incidence>0.){
        float k=saturnMethane?.90:.76;
        diffuse=pow(incidence,k)*pow(max(.08,mu),k-1.);
      }
      if(kind==1 && incidence>0.){
        float phase=degrees(acos(clamp(dot(view,sun),-1.,1.)));
        float k=venusOptics.a>1. ? clamp(.270438+phase*(.00269467+phase*(-1.19147e-5-1.10714e-7*phase)),0.,1.) : .16;
        diffuse=mix(incidence,2.*incidence/max(.001,incidence+mu),k);
      }
      if(kind==22 && incidence>0.){
        // Lunar-Lambert disk function. Single scattering contributes more in dark deposits.
        float ice=clamp((pow(albedo.g,2.2)-.04)/.51,0.,1.);
        diffuse=mix(incidence,2.*incidence/max(.05,incidence+mu),mix(.80,.40,ice));
        if(detailBounds.z>0.)diffuse*=iapetusPhase(pow(albedo.g,2.2),dot(view,sun));
      }
      if(kind>=11 && kind<=13 && shaped)diffuse=iceScattering(incidence,mu,dot(view,sun),normalize(point).y);
      if(kind==23) diffuse=martianScattering(incidence,mu,dot(view,sun));
      // Empirical Minnaert k from the three Voyager clear-filter views of Wunda.
      if(kind==28 && incidence>0.) diffuse=pow(incidence,.67)*pow(max(.13,mu),-.33);
      if(kind==27) diffuse=mix(incidence,2.*incidence/max(.01,incidence+mu),.75);
      if(kind==0) diffuse=mix(incidence,2.*incidence/max(.01,incidence+mu),.55);
      if(shaped && diffuse>0.) diffuse*=terrainSun(point,sun);
      radiance=pow(max(vec3(0.),albedo),vec3(2.2))*((kind==15 || ((kind==25 || kind==26 || kind==28 || kind==32) && parentAngularRadius>0.) ? 0. : .0015)+phaseBands*diffuse*ringVisibility(point)*satelliteLight(point))*incidentGain;
      if(kind==4 && saturnIndex)radiance=pow(albedo,vec3(2.2));
      if((kind==21 || kind==22 || kind==25 || kind==26 || kind==28 || kind==29 || kind==32) && parentLight.w>0.){
        vec3 peerDirection=parentLight.xyz;
        float peerScale=1.,peerAngle=parentAngularRadius;
        if(parentRange>0.){
          peerDirection-=point/parentRange;
          peerScale=1./length(peerDirection);
          peerDirection*=peerScale;
          peerAngle=asin(min(1.,sin(peerAngle)*peerScale));
        }
        float incidence=dot(normal,peerDirection),lit=max(0.,incidence);
        if(abs(incidence)<peerAngle){
          float x=incidence/peerAngle,y=sqrt(1.-x*x);
          lit=(incidence*(acos(-x)+x*y)+2./3.*peerAngle*y*y*y)/pi;
        }
        if(kind==25)lit=tritonReflectance(lit,incidence,mu,dot(view,peerDirection),peerAngle);
        lit*=peerScale*peerScale;
        if((kind==25 || kind==32 || ((kind==26 || kind==28) && parentRange>0. && !icePreview)) && shaped && lit>0.)lit*=terrainVisibility(point,peerDirection,peerAngle);
        radiance+=pow(max(vec3(0.),albedo),vec3(2.2))*parentColour*lit*parentLight.w*incidentGain;
      }
      if(kind==23 || (kind>=10 && kind<=13))radiance+=pow(max(vec3(0.),albedo),vec3(2.2))*parentColour*max(0.,dot(normal,parentLight.xyz))*parentLight.w*incidentGain;
      if(kind==2)radiance+=pow(albedo,vec3(2.2))*.025*smoothstep(-.06,.32,dot(sphere,sun));
      if(iceMode==3)radiance=pow(iceTemperature(vec2(.5+lon/(2.*pi),.5-lat/pi),normal),vec3(2.2));
      if(kind==22){
        vec3 high=max(radiance-.70,0.);
        radiance=min(radiance,vec3(.70))+.30*high/(.30+high);
      }
    }
  }
  if(((kind>=7 && kind<=9) || kind==14 || kind==16 || kind==17 || kind==18 || kind==19) && coverage<1.){
    float r=length(uv);
    float halo=(kind==19 ? .48*exp(-17.*max(0.,r-1.)) : .32*exp(-27.*max(0.,r-1.)))*max(0.,1.-(r-1.)/.32);
    float visible=halo*(1.-coverage);
    radiance=(coverage*radiance+visible*pow(starColour,vec3(2.2)))/max(1.e-7,alpha+visible);
    alpha+=visible;
  }
  float cloudT=0., cloudTau=0., frontTrans=1.;
  vec3 frontScatter=vec3(0.);
  if(kind==6)cloudTau=ribbonColumn(plane,q,coverage>0.?nearT:-1.e12,eyeT,cloudLod,cloudT);
  if(scaleHeight>0. && !(kind==4 && saturnIndex)){
    // Single scattering through an exponential atmosphere around the spheroid.
    // Integrate only the visible segment, stopping at the solid/cloud surface.
    float outer=1.+(kind==32?10.:6.)*scaleHeight;
    float shell=det+aa*(outer*outer-groundRadius*groundRadius);
    if(shell>0.){
      float root=sqrt(shell), entry=(-ab+root)/aa;
      float stop=coverage>0. ? max(nearT,(-ab-root)/aa) : (-ab-root)/aa;
      entry=min(entry,eyeT);
      int samples=kind==32?16:8;
      float stepT=max(0.,entry-stop)/float(samples), trans=1.;
      vec3 scatter=vec3(0.);
      float dusk=kind==2 && throughLens ? marsTwilightStrength(lensEye,sun) : 0.;
      vec3 tint=marsTint(dusk,sun,view,airColour);
      vec2 plumeProfile=kind==32 ? hazeProfile(dot(view,sun)) : vec2(0.);
      for(int i=0;i<samples;i++){
        vec3 pos=plane+q*(entry-(float(i)+.5)*stepT);
        float r=length(pos*invAxes), alt=max(0.,r-1.);
        float density=exp(-alt/scaleHeight);
        vec3 vertical=normalize(pos*invAxes*invAxes);
        float elevation=dot(vertical,sun);
        float horizon=-sqrt(max(0.,1.-1./(r*r)));
        float light=smoothstep(horizon-sunRadius,horizon+sunRadius,elevation);
        if(kind==1) {
          // Perspective rays cross different aerosol columns on the way to
          // each fragment. This produces real parallax above the opaque deck.
          float lat=atan(pos.z,length(pos.xy));
          vec2 u=venusCoord(atan(pos.y,pos.x),lat);
          float v=.5-lat/pi;
          float veil=mix(textureLod(ground,vec2(u.x,v),1.).g,textureLod(ground,vec2(u.y,v),1.).g,venusTime.z);
          density*=.35+1.48*veil;
        }
        float optical=opticalDepth*density;
        float sunlight=light*satelliteLight(pos)*exp(-optical/max(.025,elevation+sqrt(2.*scaleHeight)));
        float tau=optical*length(q)*stepT/scaleHeight;
        float opacity=1.-exp(-tau);
        float phase=.75*(1.+dot(sun,view)*dot(sun,view));
        if(kind==2){
          float g=${marsDustAsymmetry}, c=-dot(sun,view);
          phase=mix(phase,(1.-g*g)/pow(1.+g*g-2.*g*c,1.5),.75);
        }
        float scattered=kind==32 ? stepT*length(q)*plumeProfile.y*exp(-alt*plumeProfile.x) : opacity*phase;
        if(cloudTau>.00001 && stepT>0.){
          float fraction=clamp((entry-float(i)*stepT-cloudT)/stepT,0.,1.);
          float frontOpacity=fraction>=1.?opacity:1.-exp(-tau*fraction);
          frontScatter+=frontTrans*frontOpacity*phase*airColour*sunlight;
          frontTrans*=1.-frontOpacity;
        }
        scatter+=trans*scattered*tint*sunlight;
        trans*=1.-opacity;
      }
      if(kind==32)scatter*=incidentGain;
      float outAlpha=1.-trans*(1.-alpha);
      if(dusk>0.)outAlpha=min(1.,max(outAlpha,trans*alpha+dusk*max(scatter.r,scatter.b)));
      if(kind==32)outAlpha=min(1.,max(outAlpha,trans*alpha+max(scatter.r,max(scatter.g,scatter.b))));
      if(dusk>0. && coverage==0. && blockerCount==0){
        float beam=marsBeam(dusk,view,sun,sunRadius,rayPitch,trans);
        scatter=mix(scatter,vec3(1.),beam);
        outAlpha=mix(outAlpha,1.,beam);
      }
      radiance=(scatter+trans*alpha*radiance)/max(outAlpha,1.e-7);
      alpha=outAlpha;
    }
  }
  if(kind==10 && ioDustVisible){
    float tau=ioColumn(plane,q,coverage>0.?nearT:-1.e12,eyeT);
    if(tau>1.e-6){
      float g=.48, light=.30*(1.-g*g)/pow(1.+g*g+2.*g*dot(view,sun),1.5)+.18*parentLight.w;
      float trans=exp(-tau),total=1.-trans*(1.-alpha);
      radiance=(trans*alpha*radiance+(1.-trans)*light*incidentGain*vec3(.63,.73,.87))/total;alpha=total;
    }
  }
  if(kind==25 && plumeMinutes>=0.){
    float scatter,tau=tritonDust(plane,q,coverage>0.?nearT:-1.e12,eyeT,scatter);
    if(tau>1.e-6){
      float trans=exp(-tau),total=1.-trans*(1.-alpha);
      radiance=(trans*alpha*radiance+(1.-trans)*scatter/tau*vec3(.104,.098,.092))/total;alpha=total;
    }
  }
  if(cloudTau>.00001){
      vec3 crest=plane+cloudT*q;
      float mu=dot(normalize(crest*invAxes*invAxes),sun);
      vec3 cells=cellShade(crest,cloudLod);
      float daylight=smoothstep(-.035,.22,mu);
      float facet=max(0.,(mu-cells.y)/cells.z);
      float sunlight=(.002+daylight*(.12+.21*max(0.,mu)+.75*facet)*(.78+.44*cells.x))*satelliteLight(crest);
      vec3 ice=ribbonMethane?vec3(.23):vec3(.93,.96,1.);
      float trans=exp(-cloudTau), total=1.-trans*(1.-alpha);
      vec3 observed=((1.-trans)*(frontTrans*ice*sunlight+frontScatter)+trans*alpha*radiance)/max(total,1.e-7);
      float gain=vortexReplay && !ribbonMethane && crest.z<0. ? 1.+alpha*(vortexGain-1.) : 1.;
      radiance=max(vec3(0.),radiance+gain*(observed-radiance));
      alpha=total;
  }
  if(kind==6){
    float t=-plane.z/(abs(q.z)>1.e-7?q.z:1.e-7);
    vec3 hit=plane+t*q;
    float radius=length(hit.xy)*24764.;
    float pixel=max(.001,length(vec2(dFdx(radius),dFdy(radius))));
    if(abs(q.z)>1.e-7 && t<eyeT && (det<=0. || nearT>=eyeT || t>nearT) && radius>34669. && radius<68101.){
      vec2 dust=neptuneDust(radius,pixel,atan(hit.y,hit.x),dot(view,sun),view.z,sun.z);
      if(dust.x>0.){
        vec3 lamp=sun*invAxes, origin=hit*invAxes;
        float along=max(0.,-dot(origin,lamp)/dot(lamp,lamp));
        float pen=max(.0002,along*sunRadius);
        float signal=dust.y*detectorGain*smoothstep(1.-pen,1.+pen,length(origin+along*lamp));
        float background=pow(alpha,2.2)*(1.-dust.x);
        float displayAlpha=max(dust.x,min(1.,pow(signal,1./2.2)));
        vec3 rgb=pow(max(vec3(0.),radiance*background+signal),vec3(1./2.2));
        result=vec4(min(rgb,vec3(1.)),displayAlpha+alpha*(1.-displayAlpha));
        return;
      }
    }
  }
  float ringForeground=det>0. && nearT<eyeT ? nearT : -1.e12;
  if(kind==5 && shepherdCount>0)shadeShepherds(plane,q,eyeT,ringForeground,radiance,alpha);
  if(bandCount>0){
    float t=-plane.z/(abs(q.z)>1.e-7 ? q.z : 1.e-7);
    vec3 hit=plane+t*q;
    float radius=length(hit.xy), footprint=max(.00001,fwidth(radius));
    if(abs(q.z)>1.e-7 && t<eyeT && t>ringForeground && radius<4.3){
      float lo=radius-footprint*.5,hi=radius+footprint*.5;
      float opacity=0., through=0.;
      if(kind==4){
        vec2 slab=saturnSlab(radius*equatorKm,footprint*equatorKm,view.z,sun.z);
        opacity=slab.x;through=slab.y;
      }else for(int i=0;i<28;i++){if(i>=bandCount) break;
        vec3 band=bands[i];
        float covered=max(0.,min(hi,band.y)-max(lo,band.x))/footprint;
        float absorbed=covered*(1.-exp(-band.z/max(.001,abs(view.z))));
        opacity+=absorbed;
        through+=absorbed*(sun.z*view.z<0. ? exp(-.5*band.z/max(.012,abs(sun.z))) : 1.);
      }
      float otherOpacity=min(1.,opacity);
      vec2 epsilon=kind==5 ? epsilonSlab(radius*uranusRadiusKm,footprint*uranusRadiusKm,atan(hit.y,hit.x),view.z,sun.z) : vec2(0.);
      opacity=min(1.,otherOpacity+epsilon.x);
      if(opacity>0.){
        vec3 lamp=sun*invAxes, origin=hit*invAxes;
        float along=max(0.,-dot(origin,lamp)/dot(lamp,lamp));
        float impact=length(origin+along*lamp);
        float pen=max(.0002,along*sunRadius);
        float shadow=smoothstep(1.-pen,1.+pen,impact);
        float phaseCos=clamp(dot(normalize(hit),sun),-1.,1.);
        float phase=(sqrt(max(0.,1.-phaseCos*phaseCos))+(pi-acos(phaseCos))*phaseCos)/pi;
        float sine=1./max(radius,1.);
        float planetshine=.47*phase*(asin(sine)-sine*sqrt(max(0.,1.-sine*sine)))/pi;
        float light=kind==4 ? .0006+planetshine+shadow*1.5*through/opacity :
          .025+shadow*(.075+pow(abs(sun.z),.45)*through/max(.00001,otherOpacity));
        vec3 ice=vec3(.85,.81,.74);
        if(kind==4 && radius>=colourSpan.x && radius<=colourSpan.y){
          ice*=texture(ringColour,vec2((radius-colourSpan.x)/(colourSpan.y-colourSpan.x),.5)).rgb*1.99;
        } else if(kind==5) ice=vec3(.45,.49,.50);
        float outAlpha=opacity+alpha*(1.-opacity);
        radiance=(otherOpacity*pow(ice,vec3(2.2))*light+epsilon.y*shadow+(1.-opacity)*alpha*radiance)/outAlpha;
        alpha=outAlpha;
      }
    }
  }
  if(kind==4){
    float peak=max(radiance.r,max(radiance.g,radiance.b));
    if(peak>.72)radiance*=(.72+.28*(peak-.72)/(.28+peak-.72))/peak;
  }
  if(kind==19)radiance=1.-exp(-2.7*radiance);
  vec3 display=pow(max(radiance,vec3(0.)),vec3(1./2.2));
  // Browser compositing is in display space. Preserve the linear-light sky
  // intensity over space while keeping the background visible at the limb.
  if((kind==32 || kind==2 || kind==1 || kind==24 || (kind==10 && ioDustVisible) || (kind==25 && plumeMinutes>=0.)) && alpha<1.)alpha=pow(alpha,1./2.2);
  result=vec4(min(display,vec3(1.))*alpha,alpha);
}`;
