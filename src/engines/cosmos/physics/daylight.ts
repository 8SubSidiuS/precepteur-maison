import { SunPosition } from 'astronomy-engine';
import { equationOfEquinoxesDeg } from './ephemeris';
import { utcIsoToTdbSec } from './timeScales';
import { DEG_TO_RAD, RAD_TO_DEG } from './constants';
import { EARTH_OBLIQUITY_DEG, SEASONS_YEAR_START_MS, SEASONS_YEAR_END_MS, interpolateSolar2026, solarDeclinationDeg } from './seasons';

export function greenwichSiderealDegrees(utcMs: number) {
  const days = (utcMs-Date.UTC(2000,0,1,12))/86400000;
  return (280.46061837 + 360.98564736629*days)%360;
}

/** Apparent sidereal angle, with UT1 approximated by UTC for the educational globe. */
export function greenwichApparentSiderealDegrees(utcMs: number, tdbSec: number) {
  return greenwichSiderealDegrees(utcMs) + equationOfEquinoxesDeg(tdbSec);
}

function apparentSun(utcMs: number) {
  if (utcMs >= SEASONS_YEAR_START_MS && utcMs <= SEASONS_YEAR_END_MS) return interpolateSolar2026(utcMs);
  const sun = SunPosition(new Date(utcMs));
  return { apparentLongitudeDeg: sun.elon, apparentLatitudeDeg: sun.elat, distanceAu: sun.vec.Length() };
}

/** Apparent Sun of date and Greenwich apparent sidereal time (UT1 ≈ UTC), without refraction. */
export function subsolarPoint(utcMs: number) {
  const { apparentLongitudeDeg, apparentLatitudeDeg, distanceAu } = apparentSun(utcMs);
  const lon = apparentLongitudeDeg * DEG_TO_RAD, lat = apparentLatitudeDeg * DEG_TO_RAD;
  const tilt = EARTH_OBLIQUITY_DEG * DEG_TO_RAD;
  const ra = Math.atan2(Math.sin(lon) * Math.cos(tilt) - Math.tan(lat) * Math.sin(tilt), Math.cos(lon)) * RAD_TO_DEG;
  const greenwich = greenwichApparentSiderealDegrees(utcMs, utcIsoToTdbSec(new Date(utcMs).toISOString()));
  return { distanceAu, latitude: solarDeclinationDeg(apparentLongitudeDeg, EARTH_OBLIQUITY_DEG, apparentLatitudeDeg),
    longitude: (ra - greenwich + 540) % 360 - 180 };
}

export function solarAltitude(latitude: number, longitude: number, sun: ReturnType<typeof subsolarPoint>) {
  const lat = latitude * DEG_TO_RAD, dec = sun.latitude * DEG_TO_RAD;
  const cosine = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos((longitude - sun.longitude) * DEG_TO_RAD);
  return Math.asin(Math.max(-1, Math.min(1, cosine))) * RAD_TO_DEG;
}
