import type { MartianMoonId } from './martianSites';

// Single-scattering albedo, HG asymmetry, shadow-hiding amplitude and width.
// Phobos: HRSC green, Fornasier et al. (2024), table 3.
// Deimos: SRC panchromatic, Wargnier et al. (2025), table 5, one-term HG.
export const martianPhotometry = {
  phobos: [0.0725, -0.267, 2.283, 0.05728],
  deimos: [0.068, -0.275, 2.14, 0.065],
} as const;
export const martianExposure = 7.6; // fixed camera exposure in linear light for both moons

// Approximate visible RGB samples at 620, 550 and 460 nm. Interpolate
// Phobos HRSC geometric albedos (444, 538, 748 nm); for Deimos use the
// reported blue–green slope and broad visible/near-IR slope (section 5.2.4).
const phobosGreen = 0.0683 + ((0.0702 - 0.0683) * (550 - 538)) / (748 - 538);
export const martianColour = {
  phobos: [
    (0.0683 + ((0.0702 - 0.0683) * (620 - 538)) / (748 - 538)) / phobosGreen,
    1,
    (0.0611 + ((0.0683 - 0.0611) * (460 - 444)) / (538 - 444)) / phobosGreen,
  ],
  deimos: [1 + 0.108 * 0.7, 1, 1 - 0.04 * 0.9],
} as const;
export function martianMeanColour(id: MartianMoonId) {
  return martianColour[id].map((ratio) => 255 * (0.068 * ratio) ** (1 / 2.2));
}

function opticalTerms(id: MartianMoonId) {
  const [w, g, b, h] = martianPhotometry[id];
  const root = Math.sqrt(1 - w);
  const reference = ((1 + b) * (1 - g)) / (1 + g) ** 2 + (3 / (1 + 2 * root)) ** 2 - 1;
  return { g, b, h, root, reference };
}
const terms = { phobos: opticalTerms('phobos'), deimos: opticalTerms('deimos') };
export function martianScattering(
  id: MartianMoonId,
  incidence: number,
  emission: number,
  phaseCosine: number,
) {
  if (incidence <= 0) return 0;
  const { g, b, h, root, reference } = terms[id];
  const cos = Math.max(-1, Math.min(1, phaseCosine));
  const t = Math.sqrt((1 - cos) / Math.max(1e-8, 1 + cos));
  const d = 1 + g * g + 2 * g * cos;
  const phase = (1 - g * g) / (d * Math.sqrt(d));
  const hi = (1 + 2 * incidence) / (1 + 2 * incidence * root);
  const he = (1 + 2 * emission) / (1 + 2 * emission * root);
  return (
    (((2 * incidence) / Math.max(1e-5, incidence + emission)) *
      ((1 + b / (1 + t / h)) * phase + hi * he - 1)) /
    reference
  );
}

export const martianPhotometryGLSL = `
uniform vec4 martianOptics;
float martianH(float mu,float root){return (1.+2.*mu)/(1.+2.*mu*root);}
float martianScattering(float inc,float em,float phaseCosine){
  if(inc<=0.)return 0.;
  float g=martianOptics.y,b=martianOptics.z,h=martianOptics.w;
  float root=sqrt(1.-martianOptics.x), c=clamp(phaseCosine,-1.,1.);
  float t=sqrt((1.-c)/max(1e-8,1.+c));
  float phase=(1.-g*g)/pow(1.+g*g+2.*g*c,1.5);
  float h1=martianH(1.,root);
  float ref=(1.+b)*(1.-g)/((1.+g)*(1.+g))+h1*h1-1.;
  return 2.*inc/max(1e-5,inc+em)*((1.+b/(1.+t/h))*phase+martianH(inc,root)*martianH(em,root)-1.)/ref;
}`;
