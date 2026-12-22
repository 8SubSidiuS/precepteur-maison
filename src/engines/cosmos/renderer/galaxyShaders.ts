import {dustGLSL} from './localDustGpu';
import {diskHeights,diskRadiusPc,radialLengths,solarRadiusPc} from './milkyWayFlight';
import {
  fibreTexels,
  skinTexels,
  skinSpan,
  skinCentre,
  skinThickness,
  skinSize,
  fibreMin,
  fibreMax,
  fibreMaxLod,
  fibreExtinction,
  dustAsymmetry,
} from './dustFibres';
import { globuleLamp } from './molecularGlobules';
const header = `#version 300 es
precision highp float;
precision highp int;
`;
const view = `uniform vec2 size, principal;
uniform float focal;
uniform vec3 east, up, front;
vec3 ray(){vec2 p=(gl_FragCoord.xy-principal)/focal;return -front+p.x*east-p.y*up;}
`;
export const rectangleVertex =
  header +
  `
uniform vec2 size;
uniform vec4 bounds;
void main(){
  vec2 p=mix(bounds.xy,bounds.zw,vec2(gl_VertexID & 1,gl_VertexID >> 1));
  gl_Position=vec4(2.0*p/size-1.0,0,1);
}`;
export const diskFragment =
  header +
  view +
  `
uniform vec3 eye;
uniform sampler2D disk,filaments,strata;
${dustGLSL}
uniform mat3 diskToDust;
uniform bool measuredDust;
const float radiusPc=${diskRadiusPc.toFixed(8)};
uniform float extent,thickness,gain,seed,detail;
uniform int spiral;
out vec4 result;
float band(float d,float w,float pixel){
  float variance=w*w+pixel*pixel;return .11*inversesqrt(variance)*exp(-.5*d*d/variance);
}
float columnAt(vec2 at,float footprint,float phase) {
  float twist=.64*log(.26+dot(at,at)),c=cos(twist),s=sin(twist);
  vec2 uv=mat2(c,s,-s,c)*at+vec2(phase,-.36*phase);
  float broad=textureLod(filaments,uv*vec2(2.35,3.7),max(0.,log2(max(1.,footprint*3.7*256.)))).r;
  float flow=textureLod(filaments,uv*vec2(1.6,2.3),4.).r;
  vec2 middle=vec2(dot(uv,vec2(.75,.35))*13., dot(uv,vec2(-.39,.85))*17.)+flow*vec2(.18,.25);
  float mid=textureLod(filaments,middle,max(0.,log2(max(1.,footprint*18.*256.)))).r;
  vec2 fine=vec2((uv.y+.3*uv.x)*65.,(uv.x-.13*uv.y)*84.)+flow*vec2(.39,.52);
  float background=dot(vec3(broad,mid,textureLod(filaments,fine,max(0.,log2(max(1.,footprint*88.*256.)))).r),vec3(.54,.33,.13));
  float r2=dot(at,at);
  if(spiral==0 || r2<.013 || footprint>.006)return background;
  float r=sqrt(r2),turn=atan(at.y,at.x)/6.283185307,winding=turn-.75*log(r);
  float pixel=footprint*256./r;
  float warp=textureLod(filaments,vec2(4.*turn,8.*winding)+phase,4.).r;
  vec2 fiber=vec2(8.*turn+phase+.12*flow,31.*winding+.36*warp+.13*flow);
  float fibers=textureLod(filaments,fiber,log2(max(1.,pixel*26.))).r;
  float threads=textureLod(filaments,fiber*vec2(3,2)+vec2(.16*flow,.26*warp),log2(max(1.,pixel*58.))).r;
  float resolve=clamp((.006-footprint)/.004,0.,1.)*clamp((r2-.013)*22.,0.,1.);
  float blur=footprint*23./r;
  float envelope=textureLod(filaments,vec2(5.*turn+phase+.16*flow,5.*winding+.28*warp),max(2.,log2(max(1.,pixel*8.)))).r;
  float crossLane=envelope-.36+.027*(fibers-.34);
  float phaseSplit=.5+.5*sin(6.283185307*(5.*turn+2.5*log(r))+9.*flow);
  float fork=.014+.092*phaseSplit*phaseSplit,split=.007+.031*warp+.017*threads;
  float parent=band(crossLane,.11,blur);
  float daughters=.56*band(crossLane-fork,.068,blur)+.44*band(crossLane+fork*1.3,.063,blur);
  float fineBands=.29*band(crossLane-fork-split,.034,blur)+.27*band(crossLane-fork+split,.039,blur)+.25*band(crossLane+fork*1.3-split,.032,blur)+.19*band(crossLane+fork*1.3+split,.034,blur);
  float shape=.16*clamp((broad-.10)*2.6,0.,1.)*(daughters-parent+clamp(1.-blur/.055,0.,1.)*(fineBands-daughters));
  return background+resolve*(.42*(fibers-.34)+.17*(threads-.34)+shape);
}
float profile(float z,float h){
  float q=z/h,f=1.+q*q;return .63661977/(h*f*f);
}
void spiralTransfer(vec3 dir,float near,float far,out vec3 rgb,out float through){
  rgb=vec3(0);vec3 trans=vec3(1);through=1.;
  if(abs(dir.z)>.00001){
    vec2 bounds=(vec2(-.34,.34)-eye.z)/dir.z;
    near=max(near,min(bounds.x,bounds.y));far=min(far,max(bounds.x,bounds.y));
  }else if(abs(eye.z)>.34)return;
  float horizontal=length(dir.xy),speed=length(dir);
  float across=.015/max(.09,horizontal),vertical=1./max(.055*horizontal,abs(dir.z));
  float t=near,zLane=0.;
  float pcPerT=speed*radiusPc;
  vec3 localDir=diskToDust*dir/speed;
  vec2 sampleRange=vec2(0.);
  if(measuredDust && spiral==1)sampleRange=observedSegment(dustEyePc,localDir,far*pcPerT)/pcPerT;
  for(int i=0;i<232;i++){
    if(t>=far)break;
    bool inSurvey=measuredDust && spiral==1 && t>=sampleRange.x-1.e-8 && t<sampleRange.y-1.e-8;
    float boundary=inSurvey?sampleRange.y:(t<sampleRange.x-1.e-8?sampleRange.x:far);
    float start=t;
    float dr=min(min(far,boundary)-t,min(across,(.0026+.24*abs(eye.z+t*dir.z-zLane))*vertical));
    vec3 p=eye+(t+.5*dr)*dir;t+=dr;
    vec2 uv=.5+.5*p.xy/extent;
    vec4 grid=textureLod(disk,uv,0.),layers=textureLod(strata,uv,0.);
    zLane=layers.b;
    float dz=p.z-layers.g,r2=dot(p.xy,p.xy);
    float thin=profile(dz,.014+.006*r2),thick=.76*profile(dz,.039)+.24*profile(dz,.094);
    if(spiral==1){
      float ratio=.36*exp((sqrt(r2)*radiusPc-${solarRadiusPc.toFixed(8)})*${(1/radialLengths[0]-1/radialLengths[1]).toFixed(10)});
      float f=ratio/(1.+ratio),height=abs(dz)*radiusPc;
      thick=(1.-f)*exp(-height/${diskHeights[0]}.0)*radiusPc/${2*diskHeights[0]}.0+
        f*exp(-height/${diskHeights[1]}.0)*radiusPc/${2*diskHeights[1]}.0;
    }
    float core=0.;
    if(layers.a>.0004){
      float u=(abs(p.x)-.12)*14.;
      float h=spiral==1 ? .039+.034/(1.+u*u) : (spiral==2 ? .103 : .019);
      float split=.46*min(.18,abs(p.x));
      core=layers.a*(spiral==1 ? .50*profile(p.z,h)+.25*(profile(p.z-split,.62*h)+profile(p.z+split,.62*h)) : profile(p.z,h));
    }
    float dzDust=p.z-zLane;
    vec2 ripple=vec2(dot(p,vec3(1.9,.46,2.7)),dot(p,vec3(-.39,2.6,-4.1)));
    float clumps=abs(dzDust)<.085 ? .38+2.*textureLod(filaments,ripple,2.).r : 1.;
    float dust=clumps*(.78*profile(dzDust,.012+.004*r2)+.22*profile(p.z-(3.4*zLane-2.4*layers.g),.020));
    float ds=dr*speed;
    vec3 tau=(1.75*grid.a+.38*layers.r+.25*max(0.,grid.b-.67*layers.r))*dust*ds*vec3(.64,1.,1.52);
    if(inSurvey){
      vec4 sampleDust=dustTrace(dustEyePc+start*pcPerT*localDir,localDir,dr*pcPerT,true);
      tau=sampleDust.a*extinctionRGB;
      rgb+=trans*sampleDust.rgb/(.65*gain);
    }
    vec3 att=exp(-tau);
    vec3 meanTrans=mix(1.-.5*tau,(1.-att)/max(tau,vec3(.0001)),step(vec3(.001),tau));
    vec3 source=grid.rgb*thin+layers.r*(thick-thin)*vec3(.94,.78,.67)+core*vec3(1,.68,.40);
    rgb+=trans*max(vec3(0),source)*ds*min(1.,(.34-abs(p.z))/.075)*meanTrans;
    trans*=att;if(trans.r<.0015)break;
  }
  through=trans.g;
}
void main(){
  vec3 dir=ray();float a=dot(dir,dir),b=dot(eye,dir);
  vec3 impact=cross(eye,dir);float h=a*extent*extent-dot(impact,impact);if(h<=0.)discard;
  float root=sqrt(h),t0=max(0.,(-b-root)/a),t1=(-b+root)/a;
  if(t1<=t0)discard;
  float low=t0,high=t1,halfDepth=2.7*thickness;
  if(abs(dir.z)>0.00001){
    vec2 bounds=(vec2(-halfDepth,halfDepth)-eye.z)/dir.z;
    low=max(t0,min(bounds.x,bounds.y));high=min(t1,max(bounds.x,bounds.y));
  }else if(abs(eye.z)>halfDepth){high=low;}
  vec3 rgb=vec3(0);float trans=1.;
  if(spiral!=0)spiralTransfer(dir,t0,t1,rgb,trans);
  else if(high>low){
    int steps=int(clamp(ceil(max(20.,(high-low)*length(dir.xy)*77.)),20.,192.));
    float dr=(high-low)/float(steps),ds=dr*sqrt(a)/thickness;
    for(int i=0;i<192;i++){
      if(i>=steps)break;
      vec3 point=eye+(low+(float(i)+.5)*dr)*dir;
      vec4 grid=textureLod(disk,.5+.5*point.xy/extent,0.);
      float z=point.z/thickness,fac=1.+z*z*2.7,dt=ds/(fac*fac);
      float dust=grid.a*dt*1.55;
      rgb+=grid.rgb*trans*dt*.95/(1.+.5*dust);
      trans/=1.+dust+.48*dust*dust;if(trans<.002)break;
    }
  }
  float el=abs(dir.z);
  float cutoff=spiral!=0?.12:.018;
  if(detail>0. && el>cutoff){
    float t=-eye.z/dir.z;
    if(spiral!=0){
      for(int n=0;n<2;n++)t=(textureLod(strata,.5+.5*(eye.xy+t*dir.xy)/extent,0.).b-eye.z)/dir.z;
    }
    vec2 at=eye.xy+t*dir.xy;float r2=dot(at,at);
    if(r2<1.52 && t+.0065/el>0.){
      vec4 localGrid=textureLod(disk,.5+.5*at/extent,0.);float density=localGrid.a;
      float amount=detail*clamp((1.52-r2)*6.,0.,1.)*clamp((el-cutoff)*(spiral!=0?4.:12.),0.,1.)*(.55/(1.+r2*7.)+min(2.35,1.45*density));
      float column=0.;
      for(int i=0;i<2;i++){
        float side=float(i*2-1),path=t+side*.0065/dir.z;
        if(path>0.)column+=(columnAt(eye.xy+path*dir.xy,path/(focal*el),seed+.137*side)-.34)*(i==1?.64:.36)*clamp(path*el/.009,0.,1.);
      }
      float tau=amount*column*(2.05+.95*clamp(abs(eye.z)*5.,0.,1.));
      tau/=1.+max(0.,-tau)/.95;
      rgb*=exp(-tau*vec3(.73,1.,1.31));
      if(spiral!=0){
        float young=max(0.,localGrid.b-.84*localGrid.r),depthToStars=amount*max(0.,column+.34);
        rgb+=vec3(.41,.74,1.25)*(.32*detail*young/(.55+young)*depthToStars*exp(-1.65*depthToStars)*clamp(t*el/.009,0.,1.));
      }
    }
  }
  result=vec4(gain*rgb,1.-trans);
}`;
// Shared by the camera ray and a finite ray to a luminous knot.
const foldedSkin = `
uniform highp sampler2D skin;
float normalCdf(float z){return z>5.?1.:z< -5.?0.:1./(1.+exp(-z*(1.5976+.07056*z*z)));}
vec3 skinMaterial(vec3 pos, vec3 stepRay, float skinLod){
  vec2 st=(pos.xz-vec2(${skinCentre.join(',')}))/vec2(${skinSpan.join(',')})+.5;
  if(all(greaterThan(st,vec2(0))) && all(lessThan(st,vec2(1)))){
    vec2 ds=.5*stepRay.xz/vec2(${skinSpan.join(',')});
    vec4 s0=textureLod(skin,((st-ds)*${skinSize - 1}.+.5)/${skinSize}.,skinLod);
    vec4 s1=textureLod(skin,((st+ds)*${skinSize - 1}.+.5)/${skinSize}.,skinLod);
    vec2 unpackHeight=vec2(256.,1.)/257.;
    float h0=(pos.y-.5*stepRay.y-mix(${fibreMin[1]},${fibreMax[1]},dot(s0.ba,unpackHeight)))/${skinThickness};
    float h1=(pos.y+.5*stepRay.y-mix(${fibreMin[1]},${fibreMax[1]},dot(s1.ba,unpackHeight)))/${skinThickness};
    if(min(h0,h1)<5. && max(h0,h1)>-5.){
      float change=h1-h0;
      float profile=abs(change)>.02?(normalCdf(h1)-normalCdf(h0))/change:exp(-.125*(h0+h1)*(h0+h1))/2.50663;
      float f=abs(change)>.25 && profile>.00001?clamp(((exp(-.5*h0*h0)-exp(-.5*h1*h1))/(2.50663*profile*change)-h0)/change,0.,1.):.5;
      vec2 surface=textureLod(skin,((st+(2.*f-1.)*ds)*${skinSize - 1}.+.5)/${skinSize}.,skinLod).rg;
      return profile/${skinThickness}*vec3(.025*surface.g,${2.4 / fibreExtinction}*surface.r,.022*dot(surface,vec2(.038,.72)));
    }
  }
  return vec3(0.);
}`;
const finiteShadow = `
uniform highp sampler3D globules, fibres;
${foldedSkin}
float transmission(){
  if(weights.x<=0.)return 1.;
  float lengthRay=length(delta);
  vec3 dims=vec3(textureSize(globules,0));
  float column=0.;
  for(int i=0;i<24;i++){
    vec3 p=start+delta*((float(i)+.5)/24.);
    column+=textureLod(globules,((p*.5+.5)*(dims-1.)+.5)/dims,0.).g;
  }
  float tau=weights.x*26.*column*lengthRay/24.;
  if(weights.y>0.){
    vec3 lo=vec3(${fibreMin.join(',')}), hi=vec3(${fibreMax.join(',')});
    vec3 inv=mix(vec3(-1.),vec3(1.),step(vec3(0),delta))/max(abs(delta),vec3(1e-20));
    vec3 a=(lo-start)*inv,b=(hi-start)*inv,low=min(a,b),high=max(a,b);
    float enter=max(0.,max(low.x,max(low.y,low.z))),exitT=min(1.,min(high.x,min(high.y,high.z)));
    if(exitT>enter){
      float span=lengthRay*(exitT-enter);
      int count=int(clamp(ceil(span/.004),1.,192.));
      vec3 inc=delta*((exitT-enter)/float(count)),p=start+enter*delta+.5*inc;
      vec3 size=vec3(textureSize(fibres,0));
      float k=weights.x*weights.y*${fibreExtinction}.*span/float(count);
      for(int i=0;i<192;i++){
        if(i>=count)break;
        vec3 uv=(p-lo)/(hi-lo);
        tau+=k*(textureLod(fibres,(uv*(size-1.)+.5)/size,0.).g+skinMaterial(p,inc,0.).g);
        p+=inc;
      }
    }
  }
  return exp(-tau);
}
`;
export const pointVertex =
  header +
  `
layout(location=0) in vec3 point;
layout(location=1) in vec3 tint;
layout(location=2) in vec3 start;
layout(location=3) in vec3 delta;
layout(location=4) in vec2 weights;
${finiteShadow}
uniform vec2 size;
uniform float pixelRatio;
out vec3 light;
out float sigma,diameter,wing;
void main(){
  float flux=min(85.,point.z*transmission());
  if(flux<.008){gl_Position=vec4(2,2,0,1);gl_PointSize=1.;return;}
  gl_Position=vec4(2.*point.xy/size-1.,0,1);
  sigma=max(.54,pixelRatio*(.45+.19*min(2.,sqrt(flux))));
  diameter=2.*ceil(sigma*min(11.,2.6+1.45*sqrt(flux)))+1.;
  gl_PointSize=diameter;
  wing=.17*min(1.,flux/4.);
  light=tint*flux*pixelRatio*pixelRatio/3.14159265;
}`;
export const pointFragment =
  header +
  `
in vec3 light;in float sigma,diameter,wing;
out vec4 result;
void main(){vec2 p=(gl_PointCoord-.5)*diameter;float r2=dot(p,p);
  float inv=.5/(sigma*sigma),tail=1./(10.89*sigma*sigma),denom=1.+r2*tail;
  result=vec4(light*((1.-wing)*inv*exp(-r2*inv)+wing*tail/(denom*denom)),0);
}
`;
export const cloudVertex =
  header +
  `
layout(location=0) in vec4 rectangle;
layout(location=1) in vec3 localEye;
layout(location=2) in vec4 parameters;
uniform vec2 size;
flat out vec3 origin;flat out vec4 region;
void main(){vec2 p=mix(rectangle.xy,rectangle.zw,vec2(gl_VertexID&1,gl_VertexID>>1));
gl_Position=vec4(2.*p/size-1.,0,1);origin=localEye;region=parameters;}
`;
export const cloudFragment =
  header +
  view +
  `
precision highp sampler3D;
flat in vec3 origin;flat in vec4 region;
uniform sampler3D clouds,globules,fibres,ridgeMap;
uniform vec3 globuleAxes[3];
vec3 materialDirection(vec3 p,int v){
  vec3 q=v%3==0?p:(v%3==1?p.yzx:p.zxy);
  if(v%2!=0)q.y=-q.y;return q;
}
vec3 coreAxes(vec3 p,int v){
  vec3 q=materialDirection(p,v);
  return vec3(dot(q,globuleAxes[0]),dot(q,globuleAxes[1]),dot(q,globuleAxes[2]));
}
uniform sampler2D wallMap;
uniform vec3 lamps[6];
uniform float pixelRatio;
vec3 wallMaterial(vec3 mat,vec3 p, int variant, float weight,float ds){
  vec3 q=p-lamps[variant==31?5:variant%5];
  float d2=dot(q,q);
  if(d2>.78*.78 || d2<1e-12)return mat;
  q=materialDirection(q,variant);
  vec2 uv=q.xy/dot(abs(q),vec3(1.));
  if(q.z<0.)uv=(1.-abs(uv.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0),uv));
  vec2 size=vec2(textureSize(wallMap,0));
  vec4 wall=textureLod(wallMap,((uv*.5+.5)*(size-1.)+.5)/size,0.);
  float h=sqrt(d2)-wall.r,w=.013+.017*wall.g,sigma=sqrt(w*w+ds*ds*.0841);
  float t=(h+.012)/sigma,glow=exp(-.5*t*t)*w/sigma;
  t=(h-.030)/(.028+.055*wall.g);float dust=exp(-.5*t*t)*wall.g;
  t=(h+.049+.026*wall.a)/(.009+.6*sigma);float seam=exp(-.5*t*t)*wall.a;
  float hollow=clamp(-h/.09,0.,1.)*weight*(.5+.5*wall.g);
  return mat*(1.-vec3(.79,.93,.56)*hollow)+weight*vec3(wall.b*(3.8*glow+1.35*seam),3.2*dust,(.10+.58*wall.a)*wall.b*(.28*glow+.63*seam));
}
${foldedSkin}
void integrateCloud(inout float trans,inout float power,inout float reflection,float ds,float extinction,vec2 radiance){
  float tau=ds*extinction,att=exp(-tau);
  float path=trans*(tau>.0001?(1.-att)/extinction:ds*(1.-.5*tau));
  power+=path*radiance.x;reflection+=path*radiance.y;trans*=att;
}
out vec4 result;
void main(){
  vec3 d=ray(),impact=cross(origin,d);float a=dot(d,d),b=dot(origin,d),disc=a-dot(impact,impact);
  if(disc<=0.)discard;float root=sqrt(disc),far=(-b+root)/a;if(far<=0.)discard;
  float near=max(0.,(-b-root)/a),power=0.,reflection=0.,trans=1.;
  float interior=region.x==31.?smoothstep(0.,1.,2.4-length(origin)):1.;
  float fineWeight=interior*clamp((region.z-20.)/60.,0.,1.);
  float wallWeight=interior*clamp((region.z/pixelRatio-6.)/35.,0.,1.);
  int steps=int(clamp(ceil(region.z*.55),6.,80.));
  int id=int(region.x);
  float rCore=.177+.012*float(id%4),coreWeight=interior*clamp((region.z/pixelRatio-9.)/32.,0.,1.);
  float enter=far,leave=far;
  vec3 gc=coreAxes(origin-lamps[id==31?5:id%5],id)/rCore + vec3(${globuleLamp.join(',')});
  vec3 gd=coreAxes(d,id)/rCore;
  if(coreWeight>0.){
    vec3 impactCore=cross(gc,gd);float aa=dot(gd,gd),bb=dot(gc,gd),h=aa-dot(impactCore,impactCore);
    if(h>0.){
      float t0=max(near,(-bb-sqrt(h))/aa),t1=min(far,(-bb+sqrt(h))/aa);
      if(t1>t0){enter=t0;leave=t1;}
    }
  }
  bool hit=leave>enter;
  vec3 lowBox=vec3(${fibreMin.join(',')}),highBox=vec3(${fibreMax.join(',')});
  float fibreWeight=clamp((region.z*rCore/pixelRatio-10.)/25.,0.,1.);
  vec3 invRay=mix(vec3(-1.),vec3(1.),step(vec3(0.),gd))/max(abs(gd),vec3(1e-20));
  vec3 aBox=(lowBox-gc)*invRay,bBox=(highBox-gc)*invRay,loBox=min(aBox,bBox),hiBox=max(aBox,bBox);
  float fibreEnter=max(enter,max(loBox.x,max(loBox.y,loBox.z)));
  float fibreExit=min(leave,min(hiBox.x,min(hiBox.y,hiBox.z)));

  float rayLength=sqrt(a),coarseStep=(far-near)/float(steps);
  int before=hit?min(steps,int(ceil((enter-near)/coarseStep))):steps;
  int resume=hit?min(steps,int(floor((leave-near)/coarseStep))):steps;
  int after=steps-resume;
  float surfaceWeight=clamp((region.z*rCore/pixelRatio-12.)/45.,0.,1.);
  float fineStep=rCore/(rayLength*(40.+52.*surfaceWeight));
  float closest=hit?-dot(gc,gd)*rCore*rCore/a:0.;
  float first=hit?floor((enter-closest)/fineStep):0.;
  int inner=hit?int(ceil((leave-closest)/fineStep)-first):0;
  int variant=region.x==31.?6:int(region.x)%5;vec3 tile=vec3(variant&1,(variant>>1)&1,variant>>2)*64.;
  for(int i=0;i<268;i++){
    if(i>=before+inner+after)break;
    bool inCore=i>=before && i<before+inner;
    float lo,hi;
    if(inCore){
      float edge=closest+(first+float(i-before))*fineStep;
      lo=max(enter,edge);hi=min(leave,edge+fineStep);
    }else{
      float edge=near+float(i<before?i:resume+i-before-inner)*coarseStep;
      lo=i<before?edge:max(leave,edge);hi=min(i<before?enter:far,edge+coarseStep);
    }
    float t=(lo+hi)*.5,ds=max(0.,hi-lo)*rayLength;
    vec3 p=origin+t*d;
    vec3 uvCloud=clamp(p*.5+.5,0.,1.);
    float ridgeSize=float(textureSize(ridgeMap,0).x);
    vec3 mat=variant==6?textureLod(ridgeMap,(.5+(ridgeSize-1.)*uvCloud)/ridgeSize,0.).rgb
                       :textureLod(clouds,(tile+.5+63.*uvCloud)/128.,0.).rgb;
    if(fineWeight>0.){
      vec3 uv=fract(vec3(.89*p.x+.29*p.y+.07*region.x,1.63*p.y-.21*p.z,1.13*p.z+.29*p.x));
      vec3 fine=textureLod(clouds,(vec3(64,0,64)+.5+63.*uv)/128.,0.).rgb;
      mat*=1.+fineWeight*(fine*vec3(2.15,2.25,3.65)-vec3(.78,.83,1.23));
      if(region.z>60.){
        float weight=interior*clamp((region.z-60.)/95.,0.,1.);
        vec3 q=fract(vec3(.88*p.x+1.36*p.y,4.43*p.y-2.11*p.x,2.32*p.z+.54*p.y)+fine.g*vec3(.09,.22,.13));
        vec3 wisps=textureLod(clouds,(vec3(64,0,64)+.5+63.*q)/128.,0.).rgb;
        mat*=1.+weight*(vec3(2.8,2.85,3.85)*wisps-vec3(.90,1.0,1.25));
      }
    }
    if(wallWeight>0.)mat=wallMaterial(mat,p,int(region.x),wallWeight,ds);
    float cold=0.;
    if(inCore){
      vec3 local=gc+t*gd;
      vec3 uv=clamp(local*.5+.5,0.,1.);
      vec3 size=vec3(textureSize(globules,0));
      vec3 core=textureLod(globules,(uv*(size-1.)+.5)/size,0.).rgb;

      if(surfaceWeight>0. && core.r+core.b>.001){
        vec3 uvFine=fract(vec3(2.65*local.x+.34*local.z+.12*region.x,3.4*local.y-.78*local.x+.15*local.z,.78*local.z+.44*local.x-.32*local.y));
        float lines=textureLod(clouds,(vec3(64,0,64)+.5+63.*uvFine)/128.,0.).r;
        core.rb*=1.+surfaceWeight*(lines*lines*vec2(4.8,9.8)-vec2(.73,.89));
      }
      float mu=clamp(-dot(normalize(local-vec3(${globuleLamp.join(',')})),gd)*rCore/rayLength,-1.,1.);
      const float g=${dustAsymmetry};
      float phaseDen=1.+g*g-2.*g*mu;
      float scatter=.5+.5*(1.-g*g)/(phaseDen*sqrt(phaseDen));
      float k=coreWeight/rCore,clear=1.-coreWeight*clamp(2.4*core.g,0.,1.);
      cold=26.*k*core.g;
      mat.rb=mat.rb*clear+k*vec2(.95*core.r,.86*scatter*core.b);
      if(fibreWeight>0. && fibreExit>fibreEnter && hi>fibreEnter && lo<fibreExit){
        float start=max(lo,fibreEnter),end=min(hi,fibreExit);
        float lod=clamp(log2(max(1.,t*${fibreTexels}/(focal*rCore))),0.,${fibreMaxLod}.);
        float skinLod=clamp(log2(max(1.,t*${skinTexels}/(focal*rCore))),0.,${fibreMaxLod + 2}.);
        vec3 mid=gc+.5*(end+start)*gd;
        vec2 midUV=(mid.xz-vec2(${skinCentre.join(',')}))/vec2(${skinSpan.join(',')})+.5;
        int count=5;
        if(skinLod<3.5 && all(greaterThan(midUV,vec2(0))) && all(lessThan(midUV,vec2(1)))){
          vec2 height=textureLod(skin,(midUV*${skinSize - 1}.+.5)/${skinSize}.,skinLod).ba;
          float sep=abs(mid.y-mix(lowBox.y,highBox.y,dot(height,vec2(256.,1.)/257.)));
          count+=int(ceil((7.-2.*skinLod)*clamp((.032-sep)*55.,0.,1.)));
        }
        float sub=(end-start)/float(count);
        vec3 size=vec3(textureSize(fibres,0));
        float baseExt=(variant==6?8.8:3.45)*mat.g+cold, weight=k*fibreWeight;
        integrateCloud(trans,power,reflection,(start-lo)*rayLength,baseExt,mat.rb);
        for(int n=0;n<12;n++){
          if(n>=count)break;
          vec3 pos=gc+(start+(float(n)+.5)*sub)*gd;
          vec3 uv=(pos-lowBox)/(highBox-lowBox);
          vec3 m=textureLod(fibres,(uv*(size-1.)+.5)/size,lod).rgb;
          m+=skinMaterial(pos,sub*gd,skinLod);
          integrateCloud(trans,power,reflection,sub*rayLength,baseExt+weight*${fibreExtinction}.*m.g,mat.rb+weight*scatter*vec2(8.6*m.r,8.5*m.b));
        }
        integrateCloud(trans,power,reflection,(hi-min(hi,fibreExit))*rayLength,baseExt,mat.rb);
        continue;
      }
    }
    integrateCloud(trans,power,reflection,ds,(variant==6?8.8:3.45)*mat.g+cold,mat.rb);
  }
  float absorbed=1.-trans;
  result=vec4(region.y*(power*(variant==6?vec3(3.65,1.18,.56):vec3(2.9,.4,.72))+reflection*vec3(.29,1.45,3.65)),absorbed*region.w);
}`;
// Analytic forward-ray integral through the same emissive ellipsoid as the CPU.
export const filamentVertex =
  header +
  `
layout(location=0) in vec4 bounds;
layout(location=1) in vec3 center;
layout(location=2) in vec3 stretch;
layout(location=3) in vec3 radiance;
layout(location=4) in vec3 start;
layout(location=5) in vec3 delta;
layout(location=6) in vec2 weights;
${finiteShadow}
uniform vec2 size;
flat out vec3 m,u,light;
void main(){
  vec2 p=mix(bounds.xy,bounds.zw,vec2(gl_VertexID&1,gl_VertexID>>1));
  gl_Position=vec4(2.*p/size-1.,0,1);
  m=center;u=stretch;float through=transmission();light=through<.001?vec3(0):radiance*through;
}`;
export const filamentFragment =
  header +
  `
flat in vec3 m,u,light;
uniform vec2 principal;
uniform float lens;
out vec4 result;
void main(){
  vec3 ray=vec3((gl_FragCoord.xy-principal)/lens,1.);
  vec3 d=ray-u*dot(u,ray), impact=cross(m,d);
  float len2=dot(d,d),r2=dot(impact,impact)/len2;
  if(r2>10.24)discard;
  float along=dot(m,d)*inversesqrt(len2);
  float fraction=along>4. ? 1. : 1./(1.+exp(-along*(1.5976+.07056*along*along)));
  result=vec4(light*fraction*exp(-.5*r2)*sqrt(dot(ray,ray)/len2),0.);
}`;
export const displayFragment =
  header +
  `
uniform sampler2D scene;uniform float exposure;uniform bool bitmapOutput;out vec4 result;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
if(bitmapOutput)p.y=textureSize(scene,0).y-1-p.y;
vec3 l=texelFetch(scene,p,0).rgb*.65+vec3(.00075,.00105,.0021);
result=vec4(sqrt(1.-exp(-exposure*max(l,vec3(0)))),1);}
`;
