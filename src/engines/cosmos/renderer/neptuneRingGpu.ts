// Generate kernel constants from the same observations as the CPU renderer.
import { adamsRadiusKm, arcGroups, neptuneRingBands } from '../physics/neptuneRings';
const scalar = (v: number) => v.toFixed(8);
function group(year: keyof typeof arcGroups) {
  return arcGroups[year].map(([centre, width, strength]) =>
    `density += arcLobe(degreesFromCentre, ${scalar(centre)}, ${scalar(width)}, ${scalar(strength)});`).join('\n');
}
export const neptuneRingGLSL = `
uniform float fraternite, detectorGain;
uniform bool voyagerArcs;
float edgeArea(float x,float width,float ramp){
  float u=clamp(x,0.,width);
  if(u<ramp)return u*u/(2.*ramp);
  if(u<=width-ramp)return u-ramp*.5;
  return width-ramp-(width-u)*(width-u)/(2.*ramp);
}
float dustPath(float tau,float viewZ,float solarZ){
  if(solarZ==0.)return 0.;
  float a=tau/max(.00001,abs(viewZ)), b=tau/max(.000001,abs(solarZ));
  bool reflection=viewZ*solarZ>=0.;
  float path=reflection?a+b:abs(a-b);
  float mean=path<.02 ? 1.-.5*path+path*path/6. : (1.-exp(-path))/path;
  return a*mean*(reflection ? 1. : exp(-min(a,b)));
}
float arcLobe(float longitude,float centre,float width,float strength){
  float d=(longitude-centre)/width;
  return strength*exp(-2.77258872*d*d);
}
vec2 neptuneDust(float radius,float pixel,float longitude,float phaseCos,float viewZ,float solarZ){
  float degreesFromCentre=degrees(atan(sin(longitude-fraternite),cos(longitude-fraternite)));
  float phase=clamp((.97029573-phaseCos)/1.67740251,0.,1.);
  float opacity=0.,light=0.;
  ${neptuneRingBands.map(([centre,width,tau,low,high]) => `{
    float span=${scalar(width)},baseTau=${scalar(tau)},density=0.;
    float overlap=min(radius+.5*pixel,${scalar(centre+width/2)})-max(radius-.5*pixel,${scalar(centre-width/2)});
    if(overlap>0.){
      ${width>=2000 ? `float x=radius-${scalar(centre-width/2)},ramp=.1*span;
        overlap=(edgeArea(x+.5*pixel,span,ramp)-edgeArea(x-.5*pixel,span,ramp))*span/(span-ramp);` : ''}
      ${centre===adamsRadiusKm ? `if(voyagerArcs){${group(1989)}}else{${group(2022)}} density=min(1.,density);` : ''}
      float tau=mix(baseTau,.1,density);
      float area=mix(mix(${scalar(low)},${scalar(high)},phase),mix(.120,.327,phase),density);
      float absorbed=overlap/pixel*(1.-exp(-tau/max(.00001,abs(viewZ))));
      opacity+=absorbed;
      light+=overlap/pixel*area/(4.*span*tau)*dustPath(tau,viewZ,solarZ);
    }
  }`).join('\n')}
  return vec2(min(1.,opacity),light);
}`;
