import { AU_METERS, MOON_MEAN_RADIUS_M } from './constants';
import { dot3, normalize3, norm3, sub3 } from './ephemeris';
import type { Vec3 } from '../types';

/**
 * Reflected sunlight from a uniform Lambertian Earth (mean Bond albedo 0.30, geometric albedo 2A/3).
 * All irradiances use direct sunlight at 1 AU as the unit. No thermal IR, clouds or atmosphere.
 * See Glenar et al., Icarus 2019 (https://doi.org/10.1016/j.icarus.2018.12.025).
 */
export function computeMoonIrradiances(
  sunPositionM: Vec3,
  earthPositionM: Vec3,
  moonPositionM: Vec3,
  earthRadiusM: number,
  earthBondAlbedo = 0.3,
) {
  const earthToMoon = sub3(moonPositionM, earthPositionM);
  const earthToSun = sub3(sunPositionM, earthPositionM);
  const earthMoonDistance = norm3(earthToMoon);
  const earthSunDistance = norm3(earthToSun);
  const solar = (AU_METERS / norm3(sub3(sunPositionM, moonPositionM))) ** 2;
  const cosPhase = Math.max(-1, Math.min(1, dot3(normalize3(earthToSun), normalize3(earthToMoon))));
  const phase = Math.acos(cosPhase);
  const phaseLaw = cosPhase === -1 ? 0 : (Math.sin(phase) + (Math.PI - phase) * cosPhase) / Math.PI;
  const reflected =
    (AU_METERS / earthSunDistance) ** 2 *
    (earthRadiusM / earthMoonDistance) ** 2 *
    ((2 * earthBondAlbedo) / 3) *
    phaseLaw;
  return { solar, reflected, earthDir: normalize3(sub3(earthPositionM, moonPositionM)) };
}

export function evaluateLunarRegolithBrdf(
  ndotl: number,
  ndotv: number,
  ldotv: number,
  roughness = 0.85,
): number {
  if (ndotl <= 0 || ndotv <= 0) return 0;
  const ls = (2 * ndotl) / (ndotl + ndotv);

  const sigma2 = roughness * roughness;
  const a = 1 - 0.5 * (sigma2 / (sigma2 + 0.33));
  const b = 0.45 * (sigma2 / (sigma2 + 0.09));
  const tangentialDot = Math.max(0, ldotv - ndotl * ndotv);
  const on = ndotl * a + b * (ndotl / Math.max(ndotl, ndotv)) * tangentialDot;

  const phaseCos = Math.max(-1, Math.min(1, ldotv));
  const phaseAngle = Math.acos(phaseCos);
  const oppSurge = 1 + 0.35 / (1 + phaseAngle / 0.06);

  return (0.65 * ls + 0.35 * on) * oppSurge;
}

// Distances in km along great circles of the LOLA reference sphere. The last
// probe is beyond mutual visibility of the most extreme heights in the atlas.
export const LUNAR_RADIUS_KM = MOON_MEAN_RADIUS_M / 1000;
export const LUNAR_HEIGHT_SPAN_KM = 24;
export const LUNAR_TERRAIN_RAYS = [1, 2, 4, 7, 11, 16, 22, 30, 40, 53, 70, 92, 121, 158, 205, 265, 340].map(
  (km) => {
    const arc = km / LUNAR_RADIUS_KM;
    return { sin: Math.sin(arc), cos: Math.cos(arc), drop: 2 * Math.sin(arc / 2) ** 2 };
  },
);

export { visibleSolarDisc } from './solarPhotosphere';
