import { AU_METERS, DE440_MU_SUN_M3_PER_S2, SPEED_OF_LIGHT_M_PER_S, SUN_NOMINAL_RADIUS_M } from './constants';

// GRAVITY 2020, A&A 636 L5, table E.1 (one internally consistent orbital fit).
export const s2Target = 's2' as const;
export const s2Orbit = {
  aAu: 0.125058 * 8246.7,
  eccentricity: 0.884649,
  inclination: 134.567,
  node: 228.171,
  periargument: 66.263,
  periodDays: 16.0455 * 365.25,
  massSolar: 4.261e6,
};
export const s2Epoch = Date.UTC(2000, 0, 1, 12) + (2018.379 - 2000) * 365.25 * 86400000;
// Habibi et al. 2017, table 3. Effective temperature and photospheric radius.
export const s2Temperature = 28513;
export const s2RadiusSolar = 5.53;
export const s2RadiusAu = (s2RadiusSolar * SUN_NOMINAL_RADIUS_M) / AU_METERS;
// v sin(i) = 110 km/s. Taking the stellar equator edge-on gives an upper bound on its rotation period.
export const s2SpinDays = (2 * Math.PI * s2RadiusAu * AU_METERS) / (110000 * 86400);
export type S2View = 'orbit' | 'plane' | 'passage' | 'star';
export type S2Observation = { days: number; view: S2View; track: boolean };
export const s2DayLimit = s2Orbit.periodDays;
export function validS2(value: unknown): value is S2Observation {
  if (!value || typeof value !== 'object') return false;
  const v = value as S2Observation;
  return (
    Number.isFinite(v.days) &&
    Math.abs(v.days) <= s2DayLimit &&
    ['orbit', 'plane', 'passage', 'star'].includes(v.view) &&
    typeof v.track === 'boolean'
  );
}
const tau = 2 * Math.PI,
  degree = Math.PI / 180;
const e = s2Orbit.eccentricity,
  mu = s2Orbit.massSolar * DE440_MU_SUN_M3_PER_S2;
const rg = mu / SPEED_OF_LIGHT_M_PER_S ** 2 / AU_METERS,
  p = (s2Orbit.aAu * (1 - e * e)) / rg;
const energy2 = ((p - 2) ** 2 - 4 * e * e) / (p * (p - 3 - e * e));
// A bound timelike Schwarzschild geodesic in Darwin's radial anomaly χ.
// The observed period sets the conversion from radial phase to calendar time.
const samples = 2048,
  step = tau / samples;
const times = new Float64Array(samples + 1),
  azimuths = new Float64Array(samples + 1);
function rates(chi: number) {
  const c = e * Math.cos(chi),
    root = Math.sqrt(p - 6 - 2 * c);
  return {
    time: (p * p * Math.sqrt((p - 2) ** 2 - 4 * e * e)) / ((p - 2 - 2 * c) * (1 + c) ** 2 * root),
    angle: Math.sqrt(p) / root,
  };
}
let last = rates(0);
for (let i = 1; i <= samples; i++) {
  const mid = rates((i - 0.5) * step),
    next = rates(i * step);
  times[i] = times[i - 1] + (step / 6) * (last.time + 4 * mid.time + next.time);
  azimuths[i] = azimuths[i - 1] + (step / 6) * (last.angle + 4 * mid.angle + next.angle);
  last = next;
}
export const s2AdvanceArcmin = ((azimuths[samples] - tau) / degree) * 60;

function plane(chi: number, azimuth: number) {
  const r = (p * rg) / (1 + e * Math.cos(chi)),
    // The GRAVITY argument of pericentre is osculating at the 2010 apocentre.
    // At that epoch (half a radial period before t=0), u must equal omega - pi.
    u = s2Orbit.periargument * degree + (azimuths[samples] - tau) / 2 + azimuth;
  const along = r * Math.cos(u),
    across = r * Math.sin(u),
    i = s2Orbit.inclination * degree,
    node = s2Orbit.node * degree;
  return {
    r,
    east: along * Math.sin(node) + across * Math.cos(node) * Math.cos(i),
    north: along * Math.cos(node) - across * Math.sin(node) * Math.cos(i),
    away: across * Math.sin(i),
  };
}
function radialPhase(days: number) {
  const turns = Math.floor(days / s2Orbit.periodDays);
  const t = (days / s2Orbit.periodDays - turns) * times[samples];
  let lo = 0,
    hi = samples;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const f = (t - times[lo]) / (times[hi] - times[lo]);
  return turns * samples + lo + f;
}
function position(index: number) {
  const turn = Math.floor(index / samples),
    j = index - turn * samples,
    lo = Math.min(samples - 1, Math.floor(j)),
    f = j - lo;
  return plane(j * step, turn * azimuths[samples] + azimuths[lo] + f * (azimuths[lo + 1] - azimuths[lo]));
}
export function s2At(days: number) {
  const state = position(radialPhase(days));
  const lapse = 1 - (2 * rg) / state.r;
  const speed = (Math.sqrt(Math.max(0, 1 - lapse / energy2)) * SPEED_OF_LIGHT_M_PER_S) / 1000;
  // Local gravitational + transverse Doppler redshift relative to infinity (cz).
  const einstein = ((Math.sqrt(energy2) / lapse - 1) * SPEED_OF_LIGHT_M_PER_S) / 1000;
  return { ...state, speed, einstein };
}
// Sampling evenly in anomaly resolves the sharp pericentre; the trace is centred on the selected date.
export function s2Trace(days: number) {
  const start = radialPhase(days) - samples / 2;
  return Array.from({ length: 257 }, (_, k) => position(start + (k * samples) / 256));
}
