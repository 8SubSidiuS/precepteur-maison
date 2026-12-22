import type { ImpactMoon } from './impactSites';

// Two-term Henyey-Greenstein phase function, shadow-hiding opposition
// effect and the 2002 approximation of Hapke's multiple-scattering H.
// Local terrain normals and horizon masking replace the statistical
// roughness correction. Normalise at zero phase and normal incidence.
const cells = 1024;
function material(w: number, b: number, c: number, h: number, B0: number) {
  const root = Math.sqrt(1 - w),
    r0 = (1 - root) / (1 + root);
  function multiple(mu: number) {
    return mu <= 0 ? 1 : 1 / (1 - w * mu * (r0 + 0.5 * (1 - 2 * r0 * mu) * Math.log1p(1 / mu)));
  }
  function phase(cos: number) {
    const away = 1 + 2 * b * cos + b * b,
      back = 1 - 2 * b * cos + b * b;
    const particle = (1 - b * b) * ((1 - c) / (away * Math.sqrt(away)) + c / (back * Math.sqrt(back)));
    const opposition = B0 / (1 + Math.sqrt((1 - cos) / Math.max(1e-8, 1 + cos)) / h);
    return particle * (1 + opposition);
  }
  const normal = phase(1) + multiple(1) ** 2 - 1;
  // Sample phase in sin(g/2) for the narrow peak around opposition.
  const reflection = Float32Array.from({ length: cells + 1 }, (_, i) => multiple(i / cells));
  const particles = Float32Array.from({ length: cells + 1 }, (_, i) => phase(1 - 2 * (i / cells) ** 2));
  const glsl =
    'vec3(' +
    [w, h, B0].map((x) => x.toFixed(9)).join(',') +
    '),vec4(' +
    [b, c, r0, normal].map((x) => x.toFixed(9)).join(',') +
    ')';
  return { reflection, particles, normal, glsl };
}
// Belgacem, Schmidt & Jonniaux (2020), tables 2–3. Regional medians.
const europa = material(0.945, 0.335, 0.63, 0.44, 0.47);
// Domingue, Hartman & Verbiscer (1997), table IV. 0.55 µm, 2P-HG.
// The sub-Jovian axis is +X. The apex of orbital motion is -Y.
// Weight the hemisphere fits continuously by the signed apex cosine.
const hemispheres = {
  ganymede: [material(0.945, 0.38, 0.427, 0.004, 0.86), material(0.81, 0.307, 0.962, 0.074, 0.23)],
  callisto: [material(0.54, 0.132, 0.949, 0.031, 1), material(0.55, 0.206, 0.958, 0.0277, 0.73)],
} as const;
function lerp(table: Float32Array, x: number) {
  const pos = Math.min(1, Math.max(0, x)) * cells,
    i = Math.min(cells - 1, pos | 0);
  return table[i] + (pos - i) * (table[i + 1] - table[i]);
}
function intensity(m: typeof europa, i: number, e: number, sine: number) {
  return (lerp(m.particles, sine) + lerp(m.reflection, i) * lerp(m.reflection, e) - 1) / m.normal;
}
export function iceScattering(
  id: ImpactMoon | 'europa',
  i: number,
  e: number,
  cosPhase: number,
  y: number,
) {
  if (i <= 0) return 0;
  const sine = Math.sqrt(Math.max(0, 0.5 - 0.5 * cosPhase));
  const gain = (2 * i) / Math.max(0.00001, i + e);
  if (id === 'europa') return gain * intensity(europa, i, e, sine);
  const [leading, trailing] = hemispheres[id];
  const a = intensity(leading, i, e, sine),
    b = intensity(trailing, i, e, sine);
  return gain * (a + (0.5 + 0.5 * y) * (b - a));
}
export const icePhotometryGLSL = `
float iceH(float x,float w,float r){
  return 1./(1.-w*x*(r+.5*(1.-2.*r*x)*log(1.+1./max(1.e-7,x))));
}
float iceIntensity(vec4 ray,vec3 whB,vec4 bcrn){
  float b=bcrn.x,c=bcrn.y;
  float f=1.+2.*b*ray.z+b*b,r=1.-2.*b*ray.z+b*b;
  float particle=(1.-b*b)*((1.-c)/(f*sqrt(f))+c/(r*sqrt(r)));
  float opposition=whB.z/(1.+ray.w/whB.y);
  float multiple=iceH(ray.x,whB.x,bcrn.z)*iceH(ray.y,whB.x,bcrn.z);
  return (particle*(1.+opposition)+multiple-1.)/bcrn.w;
}
float iceScattering(float i,float e,float cosPhase,float y){
  if(i<=0.)return 0.;
  float g=clamp(cosPhase,-1.,1.);
  vec4 ray=vec4(i,e,g,sqrt((1.-g)/max(1.e-8,1.+g)));
  float gain=2.*i/max(.00001,i+e);
  if(kind==11)return gain*iceIntensity(ray,${europa.glsl});
  if(kind==12)return gain*mix(iceIntensity(ray,${hemispheres.ganymede[0].glsl}),iceIntensity(ray,${hemispheres.ganymede[1].glsl}),.5+.5*y);
  return gain*mix(iceIntensity(ray,${hemispheres.callisto[0].glsl}),iceIntensity(ray,${hemispheres.callisto[1].glsl}),.5+.5*y);
}`;
