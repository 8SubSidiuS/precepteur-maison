import { computeDiscOverlapObscuration } from '../physics/eclipses';
import spectra from './ice-giants.json';
import { cross3, dot3, norm3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';

// Reflected irradiance relative to the incident sunlight. Mars' geometric
// albedo is 0.170 (NASA Mars Fact Sheet). Use a Lambert phase integral.
// The three display-channel weights approximate the warm colour of Mars.
export const marsShineColour: Vec3 = [1.48, 0.92, 0.6];
export function marsShine(toMars: Vec3, marsRadius: number, sun: Vec3) {
  return reflectedLight(toMars, marsRadius, sun, 0.17);
}
export function jupiterShine(toParent: Vec3, radius: number, sun: Vec3) {
  return { ...reflectedLight(toParent, radius, sun, 0.538), colour: [1.08, 1, 0.87] as Vec3 };
}
// Disk-integrated Lambert phase law. NASA Saturn Fact Sheet, visible geometric albedo 0.499.
export function saturnMoonShine(toParent: Vec3, radius: number, sun: Vec3) {
  return {
    ...reflectedLight(toParent, radius, sun, 0.499),
    colour: [1.08, 1, 0.82] as Vec3,
    angularRadius: Math.asin(Math.min(1, radius / norm3(toParent))),
  };
}
// Disk-integrated Voyager-era spectrophotometry, integrated against CIE/D65.
function spectrumLight(rgb: number[]) {
  const albedo = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const colour: Vec3 = [rgb[0] / albedo, rgb[1] / albedo, rgb[2] / albedo];
  return { albedo, colour };
}
const uranus = spectrumLight(spectra.uranus),
  neptune = spectrumLight(spectra.neptune);
export function uranusMoonShine(toParent: Vec3, radius: number, sun: Vec3) {
  return {
    ...reflectedLight(toParent, radius, sun, uranus.albedo),
    colour: uranus.colour,
    angularRadius: Math.asin(Math.min(1, radius / norm3(toParent))),
  };
}
export function neptuneMoonShine(
  toParent: Vec3,
  radius: number,
  sun: Vec3,
  moonRadius: number,
  solarAngle: number,
) {
  const range = norm3(toParent),
    depth = -dot3(toParent, sun);
  const shadow =
    depth > 0
      ? computeDiscOverlapObscuration(
          radius,
          Math.max(0, moonRadius - depth * Math.tan(solarAngle)),
          norm3(cross3(toParent, sun)),
        )
      : 0;
  const light = reflectedLight(toParent, radius, sun, neptune.albedo);
  return {
    ...light,
    flux: light.flux * (1 - shadow),
    colour: neptune.colour,
    rangeRadii: range / moonRadius,
    angularRadius: Math.asin(Math.min(1, radius / range)),
  };
}
// Projected irradiance of a uniformly bright finite disk at a locally flat horizon.
export function diskIncidence(cosine: number, radius: number) {
  if (radius <= 0 || Math.abs(cosine) >= radius) return Math.max(0, cosine);
  const x = cosine / radius,
    y = Math.sqrt(1 - x * x);
  return (cosine * (Math.acos(-x) + x * y) + (2 / 3) * radius * y * y * y) / Math.PI;
}
export function reflectedLight(toParent: Vec3, radius: number, sun: Vec3, geometricAlbedo: number) {
  const range = norm3(toParent),
    direction = scale3(toParent, 1 / range);
  const cosine = Math.max(-1, Math.min(1, -dot3(direction, sun)));
  const phase = Math.acos(cosine);
  const fraction = (Math.sin(phase) + (Math.PI - phase) * cosine) / Math.PI;
  return { direction, flux: geometricAlbedo * (radius / range) ** 2 * fraction };
}
