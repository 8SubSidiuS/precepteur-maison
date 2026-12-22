import data from './trappist-2026.json';
import { AU_METERS, SUN_NOMINAL_RADIUS_M } from './constants';

export const hostId = 'trappist-1';
export const letters = ['b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export type TrappistLetter = (typeof letters)[number];
export type Exoplanet = `trappist-1-${TrappistLetter}`;
export type TrappistId = typeof hostId | Exoplanet;
export const planetId = (letter: TrappistLetter): Exoplanet => `trappist-1-${letter}`;
export const planetIds = letters.map(planetId);
export const isExoplanet = (id: string): id is Exoplanet => planetIds.some((planet) => planet === id);
export const isTrappist = (id: unknown): id is TrappistId =>
  typeof id === 'string' && (id === hostId || isExoplanet(id));
export const trappistHost = data.host;
export const hostRadius = (data.host.st_rad * SUN_NOMINAL_RADIUS_M) / AU_METERS;
export const letterOf = (id: Exoplanet) => id.slice(-1) as TrappistLetter;
export const solution = (id: Exoplanet) => data.planets[letterOf(id)];
// Agol et al. 2021 use the IAU nominal equatorial Earth radius.
export const planetRadius = (id: Exoplanet) => (solution(id).radius * 6378100) / AU_METERS;
export const trappistName = (id: TrappistId) => (id === hostId ? 'TRAPPIST-1' : 'TRAPPIST-1 ' + letterOf(id));

// Stefan–Boltzmann irradiance relative to the nominal Sun at 1 AU.
export function insolation(id: Exoplanet) {
  return (trappistHost.st_rad ** 2 * (trappistHost.st_teff / 5772) ** 4) / solution(id).axis ** 2;
}
// Reflected V-band flux relative to the star at the same observer distance.
// A representative geometric albedo is assumed for these unmapped surfaces.
export function reflectedLightRatio(id: Exoplanet, phase: number) {
  const lambert = (Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI;
  return 0.18 * (planetRadius(id) / solution(id).axis) ** 2 * Math.max(0, lambert);
}

function nextIndex(times: number[], seconds: number) {
  let low = 0,
    high = times.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (times[mid] <= seconds) low = mid + 1;
    else high = mid;
  }
  return Math.max(1, low);
}
// The table brackets the complete observatory year. Each circuit interpolates
// between successive observed-frame conjunctions, including timing variations.
export function orbitalPhase(id: Exoplanet, day: number) {
  const { transitSeconds } = solution(id),
    seconds = day * 86400;
  const i = nextIndex(transitSeconds, seconds);
  return (2 * Math.PI * (seconds - transitSeconds[i - 1])) / (transitSeconds[i] - transitSeconds[i - 1]);
}
export function nearestTransit(id: Exoplanet, day: number, lastDay: number) {
  const times = solution(id).transitSeconds;
  const candidates = times.filter((s) => s >= 0 && s <= lastDay * 86400);
  return (
    candidates.reduce((a, b) => (Math.abs(a - day * 86400) <= Math.abs(b - day * 86400) ? a : b)) / 86400
  );
}
// Disk-integrated loss due to this planet, for the displayed linear limb law.
// Integrate over the smaller silhouette. Radial samples have equal area.
export function transitLoss(id: Exoplanet, day: number) {
  const phase = orbitalPhase(id, day),
    p = solution(id);
  if (Math.cos(phase) <= 0) return 0;
  const separation =
    (p.axis / hostRadius) *
    Math.hypot(Math.sin(phase), Math.cos(phase) * Math.cos((p.inclination * Math.PI) / 180));
  const radius = planetRadius(id) / hostRadius;
  if (separation >= 1 + radius) return 0;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const r = radius * Math.sqrt((i + 0.5) / 12);
    for (let j = 0; j < 32; j++) {
      const d2 = separation ** 2 + r ** 2 + 2 * separation * r * Math.cos((2 * Math.PI * (j + 0.5)) / 32);
      if (d2 < 1) sum += 0.39 + 0.61 * Math.sqrt(1 - d2);
    }
  }
  return (radius ** 2 * sum) / (12 * 32 * (1 - 0.61 / 3));
}
