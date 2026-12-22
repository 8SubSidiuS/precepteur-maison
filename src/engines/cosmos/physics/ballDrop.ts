import {
  DE440_MU_MOON_M3_PER_S2,
  DEG_TO_RAD,
  EARTH_MEAN_RADIUS_M,
  MOON_MEAN_RADIUS_M,
  WGS84_ECCENTRICITY_SQ,
} from './constants';
import type { ObserverSite } from '../types';

export type DropWorld = 'earth' | 'moon';
export const basketball = { radiusM: 0.12, massKg: 0.62, dragCoefficient: 0.47 } as const;
export const MAX_DROP_HEIGHT_M = 2;
export const TRACE_PERIOD_S = 0.1;

/** Seeking via a film fraction can round a mark's own timestamp down by a few ulps. */
export function hasReachedBallMark(elapsed: number, markTime: number) {
  return elapsed >= markTime - 4 * Number.EPSILON * Math.max(1, markTime);
}

/** Marks are spaced in simulated seconds. First contact closes the trace, even between two marks. */
export function ballTrace(flight: { impactS: number; at: (seconds: number) => { clearanceM: number; sideM?: number } }) {
  const marks = [];
  for (let i = 0; i * TRACE_PERIOD_S < flight.impactS; i++) {
    const seconds = i * TRACE_PERIOD_S;
    const { clearanceM, sideM = 0 } = flight.at(seconds);
    marks.push({ seconds, clearanceM, sideM });
  }
  return marks;
}

/** Local vertical, measured from the bottom of a basketball to first contact.
 * Over these two metres gravity and air density are effectively uniform.
 * Earth uses WGS84 normal gravity (includes rotation) and an inverse-square
 * height correction (NGA.STND.0036, §4). The Moon uses our DE440 GM.
 * Quadratic drag: https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/ */
export function ballDrop(
  world: DropWorld,
  site: Pick<ObserverSite, 'latitudeDeg' | 'altitudeMeters'>,
  heightM: number,
  earthAir: 'still' | 'vacuum' = 'still',
) {
  if (!(heightM >= 0 && heightM <= MAX_DROP_HEIGHT_M))
    throw new RangeError('Hauteur hors du banc de mesure.');
  const sin2 = Math.sin(site.latitudeDeg * DEG_TO_RAD) ** 2;
  const gravity =
    world === 'moon'
      ? DE440_MU_MOON_M3_PER_S2 / MOON_MEAN_RADIUS_M ** 2
      : ((9.7803253359 * (1 + 0.001931852652458 * sin2)) / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * sin2)) *
        (EARTH_MEAN_RADIUS_M / (EARTH_MEAN_RADIUS_M + site.altitudeMeters)) ** 2;
  const density = world === 'earth' && earthAir === 'still' ? 1.225 * Math.exp(-site.altitudeMeters / 8500) : 0;
  const { radiusM, massKg, dragCoefficient } = basketball;
  const displacedMass = density * (4 / 3) * Math.PI * radiusM ** 3;
  const a = gravity * (1 - displacedMass / massKg);
  const k = (0.5 * density * dragCoefficient * Math.PI * radiusM ** 2) / massKg;
  // Exact release from rest for dv/dt = a − k v², v positive downwards.
  const frequency = Math.sqrt(a * k);
  const impactS = k
    ? Math.asinh(Math.sqrt(Math.expm1(2 * k * heightM))) / frequency
    : Math.sqrt((2 * heightM) / a);
  function at(seconds: number) {
    const t = Math.max(0, Math.min(seconds, impactS));
    const distance = k ? Math.log1p(2 * Math.sinh((t * frequency) / 2) ** 2) / k : 0.5 * a * t ** 2;
    const speedMps = k ? (a / frequency) * Math.tanh(t * frequency) : a * t;
    return { clearanceM: t === impactS ? 0 : Math.max(0, heightM - distance), speedMps };
  }
  return { world, heightM, gravity, impactS, at };
}
export type DropFlight = ReturnType<typeof ballDrop>;
