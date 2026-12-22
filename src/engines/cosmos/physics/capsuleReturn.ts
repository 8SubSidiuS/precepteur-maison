import { DE440_MU_EARTH_M3_PER_S2 as mu, EARTH_MEAN_RADIUS_M as radius } from './constants';
import { keplerArc, type FlightState } from './kepler';
import { smoothStep, stationAltitudeM, stationSpeed } from './stationFlight';
import type { Vec3 } from '../types';

const burnSeconds = 12;
const acceleration = 10;
const entryHeight = 120_000;
const chuteHeight = 3_000;
const inflationSeconds = 8;
const startingRadius = radius + stationAltitudeM;
const start: FlightState = { position: [0, startingRadius, 0], velocity: [stationSpeed, 0, 0] };
const circular = keplerArc(start, mu);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export type ReturnMode = 'brake' | 'coast';

// Illustrative ballistic capsule in a still atmosphere. Log-linear densities
// in kg/m³ approximate the 1976 standard atmosphere (geometric height, km).
const air = [
  [0, 1.225],
  [5, 0.736],
  [10, 0.414],
  [20, 0.0889],
  [30, 0.0184],
  [40, 0.004],
  [50, 0.00103],
  [60, 0.00031],
  [70, 0.000083],
  [80, 0.0000185],
  [90, 0.00000342],
  [100, 0.00000056],
  [120, 0.000000022],
] as const;
export function entryAirDensity(h: number) {
  const km = Math.max(0, h) / 1000;
  for (let i = 1; i < air.length; i++) {
    const [top, rho] = air[i],
      [base, prev] = air[i - 1];
    if (km <= top) return prev * Math.exp((Math.log(rho / prev) * (km - base)) / (top - base));
  }
  return 0;
}
type Plane = [number, number, number, number];
function plane(s: FlightState): Plane {
  return [s.position[0], s.position[1], s.velocity[0], s.velocity[1]];
}
function body([x, y, vx, vy]: Plane): FlightState {
  return { position: [x, y, 0], velocity: [vx, vy, 0] };
}
const altitude = (p: Plane) => Math.hypot(p[0], p[1]) - radius;
function opening(t: number, deployed: number) {
  return smoothStep((t - deployed) / inflationSeconds);
}
// Relative convective heating for the visual cue; this is not a temperature.
function heatingRate(height: number, speed: number) {
  return Math.sqrt(entryAirDensity(height)) * (speed / 7800) ** 3;
}
export function entryHeatCue(height: number, speed: number) {
  return clamp(34 * heatingRate(height, speed));
}
function advance(p: Plane, t: number, dt: number, retro: boolean, deployed = Infinity): Plane {
  function slope([x, y, vx, vy]: Plane, seconds: number): Plane {
    const r = Math.hypot(x, y),
      v = Math.hypot(vx, vy);
    const gravity = -mu / r ** 3;
    // Inverse ballistic coefficient (C_D A / m); a reefed canopy opens progressively.
    const resistance = 0.5 * entryAirDensity(r - radius) * v * (1 / 360 + opening(seconds, deployed) / 3.2);
    const along = resistance + (retro ? acceleration / v : 0);
    return [vx, vy, x * gravity - vx * along, y * gravity - vy * along];
  }
  const plus = (a: Plane, k: Plane, s: number): Plane => [
    a[0] + s * k[0],
    a[1] + s * k[1],
    a[2] + s * k[2],
    a[3] + s * k[3],
  ];
  const a = slope(p, t),
    b = slope(plus(p, a, dt / 2), t + dt / 2),
    c = slope(plus(p, b, dt / 2), t + dt / 2),
    d = slope(plus(p, c, dt), t + dt);
  return p.map((n, i) => n + (dt * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) / 6) as Plane;
}

export function createCapsuleReturn() {
  // Propagate only the burn and atmospheric part numerically. Between them
  // use the same universal-variable Kepler solution as the station and Moon.
  const burn: Plane[] = [plane(start)];
  for (let i = 0; i < burnSeconds * 4; i++) burn.push(advance(burn[i], i / 4, 0.25, true));
  const transfer = keplerArc(body(burn[burn.length - 1]), mu);
  let early = 0,
    late = transfer.initial.orbitalPeriodSec! / 2;
  for (let i = 0; i < 44; i++) {
    const mid = (early + late) / 2;
    if (Math.hypot(...transfer.at(mid).position) - radius > entryHeight) early = mid;
    else late = mid;
  }
  const entry = burnSeconds + late;
  const descent: Plane[] = [plane(transfer.at(late))];
  const step = 0.5;
  let peakHeating = entry,
    maximumHeat = 0;
  let deploy = Infinity,
    landed = entry;
  for (let i = 0; i < 12000; i++) {
    const p = descent[i],
      t = entry + i * step;
    const heat = heatingRate(altitude(p), Math.hypot(p[2], p[3]));
    if (heat > maximumHeat) {
      maximumHeat = heat;
      peakHeating = t;
    }
    if (altitude(p) <= chuteHeight && Math.hypot(p[2], p[3]) < 130 && !Number.isFinite(deploy)) deploy = t;
    const next = advance(p, t, step, false, deploy);
    if (altitude(next) <= 0) {
      let lo = 0,
        hi = step;
      for (let j = 0; j < 25; j++) {
        const dt = (lo + hi) / 2;
        if (altitude(advance(p, t, dt, false, deploy)) > 0) lo = dt;
        else hi = dt;
      }
      landed = t + hi;
      descent.push(advance(p, t, hi, false, deploy));
      break;
    }
    descent.push(next);
  }
  if (landed <= entry || !Number.isFinite(deploy)) throw Error('Descente de la capsule incomplète');
  function sample(table: Plane[], index: number, lastFraction = 1): FlightState {
    const i = Math.min(Math.floor(index), table.length - 2),
      from = table[i],
      to = table[i + 1];
    const f = clamp((index - i) / (i === table.length - 2 ? lastFraction : 1));
    return body(from.map((n, k) => n + (to[k] - n) * f) as Plane);
  }
  function at(seconds: number, mode: ReturnMode) {
    const t = Math.min(landed, Math.max(0, seconds));
    const reference = circular.at(t);
    let capsule: FlightState;
    if (mode === 'coast') capsule = reference;
    else if (t <= burnSeconds) capsule = sample(burn, t * 4);
    else if (t < entry) capsule = transfer.at(t - burnSeconds);
    else capsule = sample(descent, (t - entry) / step, (landed - entry) / step - (descent.length - 2));
    const hasLanded = mode === 'brake' && t === landed;
    const height = hasLanded ? 0 : Math.max(0, Math.hypot(...capsule.position) - radius);
    const speed = Math.hypot(...capsule.velocity);
    const canopy = mode === 'brake' ? opening(t, deploy) : 0;
    return {
      t,
      capsule,
      reference,
      height,
      speed,
      canopy,
      firing: mode === 'brake' && t > 0 && t < burnSeconds,
      heat: mode === 'brake' ? entryHeatCue(height, speed) : 0,
      landed: hasLanded,
    };
  }
  const times = [
    ...Array.from({ length: 13 }, (_, i) => i),
    ...Array.from({ length: 160 }, (_, i) => burnSeconds + ((i + 1) / 160) * (entry - burnSeconds)),
    ...Array.from({ length: 121 }, (_, i) => entry + ((i + 1) / 121) * (landed - entry)),
  ];
  const trace = times.map((t) => ({ t, position: at(t, 'brake').capsule.position }));
  return { at, trace, entry, peakHeating, deploy, fullyOpen: deploy + inflationSeconds, landed, burnSeconds };
}
export type CapsuleReturn = ReturnType<typeof createCapsuleReturn>;
export type CapsuleState = ReturnType<CapsuleReturn['at']>;
export const returnCameraMoves = {
  orbit: { from: 16, to: 44 },
  shield: { from: 86, to: 96 },
} as const;
export function returnFrame(f: number, flight: CapsuleReturn, mode: ReturnMode = 'brake') {
  const { orbit, shield } = returnCameraMoves;
  // Pause the physical clock only while changing the guided viewpoint.
  // Reserve a full sequence for the eight seconds of canopy inflation.
  const between = (from: number, to: number, start: number, end: number) =>
    f >= to ? end : start + (end - start) * clamp((f - from) / (to - from));
  let seconds: number;
  if (f < orbit.from) seconds = between(0, orbit.from, 0, flight.burnSeconds);
  else if (f <= orbit.to) seconds = flight.burnSeconds;
  else if (mode === 'coast') seconds = between(orbit.to, 120, flight.burnSeconds, flight.landed);
  else if (f <= 76) seconds = between(orbit.to, 76, flight.burnSeconds, flight.entry);
  else if (f < shield.from) seconds = between(76, shield.from, flight.entry, flight.peakHeating);
  else if (f <= shield.to) seconds = flight.peakHeating;
  else if (f <= 106) seconds = between(shield.to, 106, flight.peakHeating, flight.deploy);
  else if (f <= 114) seconds = between(106, 114, flight.deploy, flight.fullyOpen);
  else seconds = between(114, 120, flight.fullyOpen, flight.landed);
  const heldAt = f >= orbit.from && f <= orbit.to ? 'burn-end' :
    mode === 'brake' && f >= shield.from && f <= shield.to ? 'peak-heating' : null;
  const wide = 0.38 * smoothStep((f - orbit.from) / 10) + 0.62 * smoothStep((f - 31) / 13);
  // Make room before deployment so that inflation is visible at a fixed scale.
  const chuteFraming = mode === 'brake' ? smoothStep((f - 101) / 5) : 0;
  return { seconds, heldAt, chuteFraming, zoom: mode === 'coast' ? wide : wide * (1 - smoothStep((f - shield.from) / 10)) };
}
export const returnStart: Vec3 = start.position;
