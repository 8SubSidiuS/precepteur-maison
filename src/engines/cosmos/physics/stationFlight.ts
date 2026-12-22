import { DE440_MU_EARTH_M3_PER_S2 as mu, EARTH_MEAN_RADIUS_M as earthR } from './constants';
import { keplerArc, type FlightState } from './kepler';

export const stationAltitudeM = 400_000;
const radius = earthR + stationAltitudeM;
const rate = Math.sqrt(mu / radius ** 3);
export const stationExteriorZoom = 0.38;
export const stationComparisonZoom = 0.54;
export const ballRelease = { along: 0.16, out: 0.012 } as const;
export const stationSpeed = rate * radius;
export const cabinSeconds = 6;
export const stationCameraMove = { from: 24, to: 76 } as const;
export const stationPeriod = (2 * Math.PI) / rate;
export const observationSeconds = stationPeriod / 4;
export const stationGravity = mu / radius ** 2;
export const gravityFraction = (earthR / radius) ** 2;
// Sagitta below the initial tangent. This also stays accurate just after release.
export const stationTangentDrop = (seconds: number) => 2 * radius * Math.sin(rate * seconds / 2) ** 2;

// Release without a push from a cabin that keeps its local vertical pointed
// away from Earth. Rigid-body kinematics give each point v = omega × r.
// Metre offsets are real; each object then has its own Kepler initial state.
function cabinArc(along: number, out: number) {
  return keplerArc(
    { position: [along, radius + out, 0], velocity: [rate * (radius + out), -rate * along, 0] },
    mu,
  );
}
export function createStationFlight() {
  const station = cabinArc(0, 0),
    astronaut = cabinArc(-0.53, 0.012),
    ball = cabinArc(ballRelease.along, ballRelease.out);
  // Resolve the very first seconds as well as the full quarter orbit.
  const trace = Array.from({ length: 145 }, (_, i) => {
    const time = (i / 144) ** 2 * observationSeconds;
    return { time, position: station.at(time).position };
  });
  function at(seconds: number) {
    const t = Math.min(observationSeconds, Math.max(0, seconds));
    const centre = station.at(t),
      person = astronaut.at(t),
      sphere = ball.at(t);
    const angle = Math.atan2(centre.position[0], centre.position[1]);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    function inCabin(body: FlightState) {
      const x = body.position[0] - centre.position[0],
        y = body.position[1] - centre.position[1];
      return { along: c * x - s * y, out: s * x + c * y };
    }
    return {
      t,
      angle,
      centre,
      person,
      sphere,
      astronaut: inCabin(person),
      ball: inCabin(sphere),
      straight: [stationSpeed * t, radius, 0] as const,
      belowTangent: stationTangentDrop(t),
    };
  }
  return { at, trace };
}
export type StationFlight = ReturnType<typeof createStationFlight>;
export type StationState = ReturnType<StationFlight['at']>;

const limit = (n: number) => Math.max(0, Math.min(1, n));
export function smoothStep(n: number) {
  const t = limit(n);
  return t * t * (3 - 2 * t);
}
/** The outward camera move freezes the six-second observation. Only the
 * final leg accelerates the simulation clock to reveal the orbital curvature. */
export function stationFrame(frame: number) {
  const { from, to } = stationCameraMove;
  const seconds =
    cabinSeconds * limit(frame / from) + (observationSeconds - cabinSeconds) * limit((frame - to) / (120 - to));
  const zoom =
    stationExteriorZoom * smoothStep((frame - 24) / 17) +
    (stationComparisonZoom - stationExteriorZoom) * smoothStep((frame - 49) / 7) +
    (1 - stationComparisonZoom) * smoothStep((frame - 61) / 15);
  return { seconds, zoom, clockHeld: frame >= from && frame <= to };
}
