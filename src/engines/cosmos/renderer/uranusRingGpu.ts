import { RING_PROFILES } from '../physics/rings';
import { epsilonBins, epsilonChords, epsilonOrbits, epsilonScattering } from '../physics/uranusEpsilon';

const numbers = (values: number[]) => values.map((v) => v.toFixed(6)).join(',');
const edge = (i: number) => {
  const { a, ae } = epsilonOrbits[i];
  return (
    (a - (ae * ae) / a).toFixed(6) +
    '/(1.+' +
    (ae / a).toFixed(10) +
    '*cos(longitude-epsilonPeri.' +
    (i === 0 ? 'x' : 'y') +
    '))'
  );
};
export const epsilonGLSL = `
uniform vec2 epsilonPeri;
const float uranusRadiusKm=${RING_PROFILES.uranus.equatorialRadiusKm}.;
const vec4 ppsProfiles[${epsilonBins}] = vec4[](
${Array.from({ length: epsilonBins }, (_, i) => 'vec4(' + numbers(epsilonChords.map((c) => c.tau[i])) + ')').join(',\n')});
vec2 epsilonSlab(float km,float pixel,float longitude,float viewZ,float sunZ) {
  pixel=max(.001,pixel);
  if(km+.5*pixel<50700. || km-.5*pixel>51630.)return vec2(0.);
  float innerEdge=${edge(0)},outerEdge=${edge(2)};
  float width=outerEdge-innerEdge,cell=width/${epsilonBins}.;
  float x0=max(0.,(km-.5*pixel-innerEdge)/cell),x1=min(${epsilonBins}.,(km+.5*pixel-innerEdge)/cell);
  if(x0>=x1)return vec2(0.);
  const vec4 widths=vec4(${numbers(epsilonChords.map((c) => c.width))});
  int k=width<=widths.y ? 0 : width<=widths.z ? 1 : 2;
  float blend=clamp((width-widths[k])/(widths[k+1]-widths[k]),0.,1.);
  vec2 sum=vec2(0.);
  for(int i=int(floor(x0));i<int(ceil(x1));i++){
    vec4 cuts=ppsProfiles[i];
    float tau=mix(cuts[k],cuts[k+1],blend);
    float coverage=(min(x1,float(i+1))-max(x0,float(i)))*cell/pixel;
    sum+=coverage*vec2(1.-exp(-tau/max(.00001,abs(viewZ))),${epsilonScattering}*dustPath(tau,viewZ,sunZ));
  }
  return sum;
}`;
