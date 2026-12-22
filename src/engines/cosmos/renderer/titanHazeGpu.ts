import {titanCeilingKm,titanRadiusKm} from './titanHaze';

// Equivalent of titanColumn. The shared lookup table carries direct solar
// transmission and 16-bit log extinction interpolated in altitude.
export const titanHazeGLSL = `
uniform bool titanUV;
vec4 titanColumn(vec3 plane,vec3 q,float eye,float surfaceT){
  const float radius=${titanRadiusKm}, outer=1.+${titanCeilingKm.toFixed(1)}/radius;
  float a=dot(q,q), b=dot(plane,q), c=dot(plane,plane), det=b*b-a*(c-outer*outer);
  if(det<=0.)return vec4(0.);
  float root=sqrt(det),entry=min(eye,(root-b)/a),stepT=(entry-max(surfaceT,(-root-b)/a))/48.;
  if(stepT<=0.)return vec4(0.);
  float len=sqrt(a),mu=-dot(q,sun)/len,g=.62;
  float phase=.38*.75*(1.+mu*mu)+.62*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
  float km=stepT*len*radius,trans=1.;
  vec3 light=vec3(0.);
  vec2 size=vec2(textureSize(ground,0));
  for(int i=0;i<48;i++){
    if(trans<.001) break;
    vec3 p=plane+q*(entry-(float(i)+.5)*stepT);
    float r=length(p),height=(r-1.)*radius,solar=dot(p,sun)/r;
    vec2 uv=clamp(vec2(.5+.5*solar,height/${titanCeilingKm.toFixed(1)}),0.,1.);
    vec3 sampleHaze=textureLod(ground,(.5+uv*(size-1.))/size,0.).rgb;
    float beta=exp2(3.321928095*(-12.+13.*dot(sampleHaze.gb,vec2(256.,1.)/257.)));
    float opacity=1.-exp(-km*beta);
    float fill=.30*clamp((solar+.20)/1.20,0.,1.);
    vec3 colour=titanUV ? vec3(.78) : mix(vec3(.92,.49,.17),vec3(.60,.71,.87),smoothstep(220.,470.,height));
    light+=trans*opacity*(sampleHaze.r*phase+fill)*satelliteLight(p)*colour;
    trans*=1.-opacity;
  }
  return vec4(light,1.-trans);
}`;
