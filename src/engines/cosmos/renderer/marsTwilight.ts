import type { Vec3 } from '../types';

// Curiosity, Mastcam on sol 956, Gale crater. Dust concentrates short
// wavelengths near the setting Sun. The angular profile and RGB response
// below are illustrative, not measurements of the aerosols at Olympus.
const dust = [0.38, 0.154, 0.061] as const;
const aureole = [0.107, 0.309, 0.69] as const;
const concentration = 74;
export function twilightStrength(eye: Vec3, sun: Vec3) {
  const radius = Math.hypot(...eye);
  if (radius < 0.9 || radius >= 1.02) return 0;
  const h = (eye[0] * sun[0] + eye[1] * sun[1] + eye[2] * sun[2]) / radius;
  const t = Math.max(0, Math.min(1, (0.2 - h) / 0.12));
  return t * t * (3 - 2 * t) * Math.min(1, (1.02 - radius) / 0.008);
}
export function twilightWeight(cosine: number) {
  const u = 1 + concentration * Math.max(0, 1 - cosine);
  return 1 / (u * u);
}
export function twilightColour(channel: number, warm: number, weight: number, strength: number) {
  if (!strength) return warm;
  const dusk = dust[channel] + weight * (aureole[channel] - dust[channel]);
  // Narrow peak of the phase function around the direct beam.
  const w2 = weight * weight,
    w4 = w2 * w2;
  const peak = w4 * w4 * w4 * w2;
  return warm + strength * (dusk + peak * (0.37 - 0.42 * dusk) - warm);
}
// A display-referred background cannot represent the peak radiance of
// the Sun through thick haze. Resolve the direct beam before composition,
// with the actual solar angular radius and the column's transmission.
const solarExposure = 16;
export function directBeam(
  strength: number,
  cosine: number,
  angle: number,
  pixel: number,
  transmission: number,
) {
  if (cosine < 1 - 0.5 * (angle + pixel) ** 2) return 0;
  const separation = Math.sqrt(2 * Math.max(0, 1 - cosine));
  const coverage = Math.max(0, Math.min(1, 0.5 + (angle - separation) / pixel));
  return strength * coverage * (1 - Math.exp(-solarExposure * transmission));
}
export const marsTwilightGLSL = `
float marsBeam(float strength,vec3 direction,vec3 sun,float angle,float pixel,float trans){
  float coverage=clamp(.5+(angle-length(direction+sun))/pixel,0.,1.);
  return strength*coverage*(1.-exp(-${solarExposure.toFixed(1)}*trans));
}
float marsTwilightStrength(vec3 camera,vec3 sun){
  float r=length(camera);
  if(r<.9||r>=1.02)return 0.;
  float t=1.-smoothstep(.08,.2,dot(camera,sun)/r);
  return t*min(1.,(1.02-r)/.008);
}
vec3 marsTint(float strength,vec3 sun,vec3 view,vec3 warm){
  if(strength<=0.)return warm;
  float u=1.+${concentration.toFixed(1)}*max(0.,1.+dot(view,sun));
  float w=1./(u*u);
  vec3 dusk=mix(vec3(${dust.join(',')}),vec3(${aureole.join(',')}),w);
  dusk+=pow(w,14.)*(.37-.42*dusk);
  return mix(warm,dusk,strength);
}`;
