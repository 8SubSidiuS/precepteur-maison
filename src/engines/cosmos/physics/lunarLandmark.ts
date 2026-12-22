import type { EphemerisDataset, LunarPhaseObservables, ObserverSite, Vec3 } from '../types';
import {
  add3,
  applyStellarAberration,
  computeLunarOrientationBodyToIcrf,
  dot3,
  geodeticToItrsM,
  interpolateBodyState,
  interpolateEarthOrientation,
  normalize3,
  rotateVecByQuat,
  rotateVecByQuatConj,
  solveLightTimeEmission,
} from './ephemeris';
import { DEG_TO_RAD, RAD_TO_DEG } from './constants';
import { tdbSecToUtcIso } from './timeScales';

// IAU Gazetteer of Planetary Nomenclature, feature 4860. Planetocentric, east-positive.
const lat = -9.16 * DEG_TO_RAD,
  lon = -1.84 * DEG_TO_RAD;
export const PTOLEMAEUS: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
export function craterSunlight(lunar: LunarPhaseObservables) {
  if (!lunar.orientationBodyToIcrfAtEmission) return { elevation: NaN, morning: false };
  const sun = rotateVecByQuatConj(lunar.orientationBodyToIcrfAtEmission, lunar.sunDirFromMoon);
  const elevation = RAD_TO_DEG * Math.asin(Math.min(1, Math.max(-1, dot3(PTOLEMAEUS, sun))));
  // Projection on local east distinguishes a rising Sun from a setting one.
  return { elevation, morning: -Math.sin(lon) * sun[0] + Math.cos(lon) * sun[1] > 0 };
}
export function craterSunElevation(lunar: LunarPhaseObservables) {
  return craterSunlight(lunar).elevation;
}
/** Find the first low morning light over the crater during the waxing half-cycle. */
export function craterMorning(
  dataset: EphemerisDataset,
  site: ObserverSite,
  newMoon: number,
  fullMoon: number,
) {
  let lo = newMoon,
    hi = fullMoon;
  const siteItrs = geodeticToItrsM(site);
  const elevation = (t: number) => {
    const earth = interpolateBodyState(dataset, 'earth', t);
    const observer = add3(earth.posM, rotateVecByQuat(interpolateEarthOrientation(dataset, t), siteItrs));
    const moon = solveLightTimeEmission(dataset, 'moon', observer, t);
    const sun = solveLightTimeEmission(dataset, 'sun', moon.targetPosM, moon.emissionTdbSec);
    const light = applyStellarAberration(normalize3(sun.vectorToTargetM), moon.targetVelMPerS);
    return (
      RAD_TO_DEG *
      Math.asin(
        dot3(PTOLEMAEUS, rotateVecByQuatConj(computeLunarOrientationBodyToIcrf(moon.emissionTdbSec), light)),
      )
    );
  };
  if (!(elevation(lo) < 6 && elevation(hi) > 6)) return null;
  for (let i = 0; i < 21; i++) {
    const mid = (lo + hi) / 2;
    if (elevation(mid) < 6) lo = mid;
    else hi = mid;
  }
  return tdbSecToUtcIso((lo + hi) / 2, dataset.taiMinusUtcSec);
}
