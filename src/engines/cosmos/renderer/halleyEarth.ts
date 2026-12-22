import { historicalStateAt, halleyState, HALLEY_PERIHELION_JD_TDB } from '../labs/comet';
import earth from '../labs/fixtures/earth-halley-1986.json';
import { AU_METERS, SECONDS_PER_DAY, SPEED_OF_LIGHT_M_PER_S } from '../physics/constants';
import { cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import type { Vec3 } from '../types';
import type { CometCamera, HalleyEnvironment } from './halleyFlight';

export const earthEpochs = { start: earth.rows[0][0], end: earth.rows[earth.rows.length - 1][0] };
export const earthState1986 = historicalStateAt('earth', 399, earth.rows);
const degrees = 180 / Math.PI;
const north = equatorialToEcliptic([0, 0, 1]);
const angle = (a: Vec3, b: Vec3) => Math.atan2(norm3(cross3(a, b)), dot3(a, b)) * degrees;

/** Receive at the geocentre, emit at the comet. J2000 astrometric sight line,
 * without terrestrial refraction, aberration or a local horizon. */
export function halleyFromEarth(day: number) {
  const reception = HALLEY_PERIHELION_JD_TDB + day;
  const earthM = earthState1986(reception).posM;
  let emission = reception;
  for (let i = 0; i < 4; i++) {
    const distanceM = norm3(sub3(earthM, halleyState(emission).posM));
    emission = reception - distanceM / (SPEED_OF_LIGHT_M_PER_S * SECONDS_PER_DAY);
  }
  const nucleusM = halleyState(emission).posM;
  const sight = sub3(nucleusM, earthM),
    distanceM = norm3(sight);
  return {
    earthM,
    sight,
    emissionDay: emission - HALLEY_PERIHELION_JD_TDB,
    rangeAu: distanceM / AU_METERS,
    lightSeconds: distanceM / SPEED_OF_LIGHT_M_PER_S,
    elongation: angle(sight, scale3(earthM, -1)),
    phase: angle(scale3(sight, -1), scale3(nucleusM, -1)),
  };
}

export function geocentricCamera(
  observation: ReturnType<typeof halleyFromEarth>,
  env: HalleyEnvironment,
  fieldDegrees: number,
  panX = 0,
  panY = 0,
): CometCamera {
  const eye = env.toLocal(scale3(observation.sight, -0.001));
  const distance = norm3(eye),
    outward = normalize3(eye);
  const yaw = Math.atan2(eye[1], eye[0]),
    pitch = Math.asin(outward[2]);
  const right: Vec3 = [-Math.sin(yaw), Math.cos(yaw), 0],
    up = cross3(outward, right);
  const pole = env.toLocal(north);
  return {
    distance,
    yaw,
    pitch,
    centred: true,
    roll: Math.atan2(-dot3(pole, right), dot3(pole, up)),
    focalRatio: 0.5 / Math.tan(fieldDegrees / (2 * degrees)),
    panX,
    panY,
  };
}
