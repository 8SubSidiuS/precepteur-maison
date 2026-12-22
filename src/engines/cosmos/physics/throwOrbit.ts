import type { Vec3 } from '../types';
import { basketball } from './ballDrop';
import {
  DE440_MU_EARTH_M3_PER_S2 as earthMu,
  DE440_MU_EARTH_MOON_BARYCENTER_M3_PER_S2 as pairMu,
  EARTH_MEAN_RADIUS_M as earthR,
  MOON_MEAN_RADIUS_M,
} from './constants';
import { keplerArc, type FlightState } from './kepler';

export const launchAltitudeM = 1_000_000;
export const handHeightM = 1.5;
// Mean lunar elements, NASA Moon Fact Sheet. A two-body demonstration, independent of calendar date.
const lunarA = 384_400_000,
  lunarE = 0.0549;
export const lunarApogeeM = lunarA * (1 + lunarE);
export type ThrowStage = 'court' | 'space' | 'moon';

/** Surface contact on the inbound half of an ellipse launched tangentially at
 * apoapsis. The half-angle form retains precision for metre-scale launches. */
function timeToSurface(radius: number, speed: number, surface: number) {
  const a = 1 / (2 / radius - speed ** 2 / earthMu);
  const ae = radius - a;
  const delta = 2 * Math.asin(Math.sqrt((radius - surface) / (2 * ae)));
  return Math.sqrt(a ** 3 / earthMu) * (delta + (ae / a) * Math.sin(delta));
}

export function throwFlight(stage: ThrowStage, alternative = false) {
  const moon = stage === 'moon',
    court = stage === 'court';
  const contactRadius = earthR + (moon ? MOON_MEAN_RADIUS_M : basketball.radiusM);
  const radius = moon ? lunarA * (1 - lunarE) : contactRadius + (court ? handHeightM : launchAltitudeM);
  const mu = moon ? pairMu : earthMu;
  const circular = Math.sqrt(mu / radius);
  const speed = moon
    ? alternative
      ? 0
      : Math.sqrt(mu * (2 / radius - 1 / lunarA))
    : court
      ? alternative
        ? 7
        : 4
      : alternative
        ? 0.65 * circular
        : circular;
  const position: Vec3 = moon ? [radius, 0, 0] : [0, radius, 0];
  const velocity: Vec3 = moon ? [0, speed, 0] : [speed, 0, 0];
  const arc = keplerArc({ position, velocity }, mu);
  const impact = court || alternative;
  // Rectilinear fall of two mutually attracting bodies, stopping when their surfaces touch.
  const q = contactRadius / radius;
  const end = !impact
    ? arc.initial.orbitalPeriodSec!
    : moon
      ? Math.sqrt(radius ** 3 / (2 * mu)) * (Math.acos(Math.sqrt(q)) + Math.sqrt(q * (1 - q)))
      : timeToSurface(radius, speed, contactRadius);
  const at = (t: number) => arc.at(Math.max(0, Math.min(t, end)));
  const sampleCount = 180;
  const trail = Array.from({ length: sampleCount + 1 }, (_, i) => at((i * end) / sampleCount).position);
  return { stage, impact, speed, end, contactRadius, at, trail };
}
export type ThrowFlight = ReturnType<typeof throwFlight>;

export function clearance(state: FlightState, flight: ThrowFlight) {
  return Math.max(0, Math.hypot(...state.position) - flight.contactRadius);
}

const fraction = (v: number) => Math.min(1, Math.max(0, v));
function blend(v: number) {
  const x = fraction(v);
  return x * x * (3 - 2 * x);
}
export const earthZoom = 0.72;
export const spaceFilmStart = 43;
export const moonFilmStart = 93;
const moonFilmDuration = 27;
export function moonFilmFrameAt(progress: number) {
  return moonFilmStart + fraction(progress) * moonFilmDuration;
}
export function throwFrame(frame: number) {
  const stage: ThrowStage = frame < spaceFilmStart ? 'court' : frame < moonFilmStart ? 'space' : 'moon';
  const progress =
    stage === 'court'
      ? fraction(frame / 20)
      : stage === 'space'
        ? fraction((frame - spaceFilmStart) / 34)
        : fraction((frame - moonFilmStart) / moonFilmDuration);
  const zoom = earthZoom * blend((frame - 20) / 22) + (1 - earthZoom) * blend((frame - 77) / 16);
  return { stage, progress, zoom };
}
