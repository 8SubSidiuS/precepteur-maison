import { DEG_TO_RAD, RAD_TO_DEG, SOLAR_CONSTANT_1AU_WM2 } from './constants';
import ephemeris from './data/solar-seasons-2026.v1.json';

export const SEASONS_YEAR_START_MS = Date.UTC(2026, 0, 1);
export const SEASONS_YEAR_END_MS = Date.UTC(2027, 0, 1);
export const EARTH_OBLIQUITY_DEG = 23.44;

interface SolarSample {
  utcMs: number;
  apparentLongitudeDeg: number;
  apparentLatitudeDeg: number;
  distanceAu: number;
}

const samples: readonly SolarSample[] = ephemeris.rows.map(([utc, longitude, latitude, distance]) => ({
  utcMs: Date.parse(String(utc)), apparentLongitudeDeg: Number(longitude),
  apparentLatitudeDeg: Number(latitude), distanceAu: Number(distance),
}));
const signedAngle = (degrees: number) => ((degrees % 360 + 540) % 360) - 180;
const unitClamp = (value: number) => Math.max(-1, Math.min(1, value));
const HORIZON_TOLERANCE = 1e-12;

/** Interpolation locale entre deux mesures, avec traitement du passage de 360° à 0°. */
export function interpolateSolar2026(utcMs: number): SolarSample {
  if (!Number.isFinite(utcMs) || utcMs < SEASONS_YEAR_START_MS || utcMs > SEASONS_YEAR_END_MS) {
    throw new RangeError('Instant hors de la table solaire 2026');
  }
  const upperIndex = samples.findIndex((row) => row.utcMs >= utcMs);
  const next = samples[upperIndex];
  if (next.utcMs === utcMs) return next;
  const previous = samples[upperIndex - 1];
  const fraction = (utcMs - previous.utcMs) / (next.utcMs - previous.utcMs);
  const longitudeDelta = signedAngle(next.apparentLongitudeDeg - previous.apparentLongitudeDeg);
  return {
    utcMs,
    apparentLongitudeDeg: (previous.apparentLongitudeDeg + longitudeDelta * fraction + 360) % 360,
    apparentLatitudeDeg: previous.apparentLatitudeDeg
      + (next.apparentLatitudeDeg - previous.apparentLatitudeDeg) * fraction,
    distanceAu: previous.distanceAu + (next.distanceAu - previous.distanceAu) * fraction,
  };
}

const SEASON_MARKS = [
  { longitudeDeg: 0, label: 'Équinoxe de mars' },
  { longitudeDeg: 90, label: 'Solstice de juin' },
  { longitudeDeg: 180, label: 'Équinoxe de septembre' },
  { longitudeDeg: 270, label: 'Solstice de décembre' },
] as const;

export const EARTH_SEASON_EVENTS_2026 = SEASON_MARKS.map((mark) => {
  const rightIndex = samples.findIndex((row, index) => {
    if (index === 0) return false;
    const previous = signedAngle(samples[index - 1].apparentLongitudeDeg - mark.longitudeDeg);
    const current = signedAngle(row.apparentLongitudeDeg - mark.longitudeDeg);
    return previous <= 0 && current >= 0 && current - previous < 180;
  });
  const left = samples[rightIndex - 1];
  const right = samples[rightIndex];
  const lowerOffset = signedAngle(left.apparentLongitudeDeg - mark.longitudeDeg);
  const upperOffset = signedAngle(right.apparentLongitudeDeg - mark.longitudeDeg);
  // The interpolant is affine on the bracket, so its crossing has a closed form.
  const utcMs = left.utcMs + (right.utcMs - left.utcMs) * (-lowerOffset / (upperOffset - lowerOffset));
  return { ...mark, utcMs };
});

/** Projection du Soleil sur le pôle (0, sin ε, cos ε) dans le repère écliptique. */
export function solarDeclinationDeg(longitudeDeg: number, obliquityDeg: number, eclipticLatitudeDeg = 0): number {
  const longitude = longitudeDeg * DEG_TO_RAD;
  const tilt = obliquityDeg * DEG_TO_RAD;
  const latitude = eclipticLatitudeDeg * DEG_TO_RAD;
  return Math.asin(unitClamp(
    Math.sin(tilt) * Math.cos(latitude) * Math.sin(longitude) + Math.cos(tilt) * Math.sin(latitude)
  )) * RAD_TO_DEG;
}

export function dailySun(latitudeDeg: number, declinationDeg: number, distanceAu: number) {
  const latitude = latitudeDeg * DEG_TO_RAD;
  const declination = declinationDeg * DEG_TO_RAD;
  const a = Math.sin(latitude) * Math.sin(declination);
  const b = Math.cos(latitude) * Math.cos(declination);
  const noonAltitudeDeg = Math.asin(unitClamp(a + b)) * RAD_TO_DEG;
  const altitudeAtHour = (hour: number) => Math.asin(unitClamp(a + b * Math.cos((hour - 12) * Math.PI / 12))) * RAD_TO_DEG;
  const irradianceAtHour = (solarHour: number) =>
    SOLAR_CONSTANT_1AU_WM2 * Math.max(0, a + b * Math.cos((solarHour - 12) * Math.PI / 12)) / distanceAu ** 2;
  const onHorizon = Math.abs(b) <= HORIZON_TOLERANCE && Math.abs(a) <= HORIZON_TOLERANCE;
  let daylightHours: number;
  if (Math.abs(b) <= HORIZON_TOLERANCE) daylightHours = a > HORIZON_TOLERANCE ? 24 : 0;
  else if (a - b >= -HORIZON_TOLERANCE) daylightHours = 24;
  else if (a + b <= HORIZON_TOLERANCE) daylightHours = 0;
  else daylightHours = 24 * Math.acos(unitClamp(-a / b)) / Math.PI;

  // Integral of S/r² · (sin φ sin δ + cos φ cos δ cos H) over the sunlit hour angles.
  const sunsetAngle = daylightHours * Math.PI / 24;
  const dailyEnergyKwhM2 = (SOLAR_CONSTANT_1AU_WM2 / distanceAu ** 2) * 24 / (1000 * Math.PI)
    * Math.max(0, a * sunsetAngle + b * Math.sin(sunsetAngle));

  return { noonAltitudeDeg, daylightHours, onHorizon, irradianceAtHour, altitudeAtHour, dailyEnergyKwhM2 };
}

/** Side view of a vertical metre stick, at solar noon, on level ground.
 * Keeping both gardens at ±45° puts the Sun strictly above the horizon all year. */
export function seasonGarden(utcMs: number, latitude: 45 | -45, upright = false) {
  const sun = interpolateSolar2026(utcMs);
  const tilt = upright ? 0 : EARTH_OBLIQUITY_DEG;
  const declination = solarDeclinationDeg(sun.apparentLongitudeDeg, tilt, upright ? 0 : sun.apparentLatitudeDeg);
  const { noonAltitudeDeg, daylightHours } = dailySun(latitude, declination, sun.distanceAu);
  const shadowM = 1 / Math.tan(noonAltitudeDeg * DEG_TO_RAD);
  return { noonAltitudeDeg, daylightHours, shadowM };
}
