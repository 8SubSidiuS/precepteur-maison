import { AU_METERS, DEG_TO_RAD, J2000_JD_TDB, PARSEC_METERS, SUN_NOMINAL_RADIUS_M } from './constants';
import { add3, cross3, scale3 } from './ephemeris';
import { equatorialToEcliptic } from './frames';
import { planetariumEpochAtUtcDay, planetariumUtcMs } from '../labs/planetarium';

export const proximaHost = 'proxima-centauri';
export const proximaSource = '5853498713190525696';
export const proximaHip = 70890;
export const proximaTemperature = 2833;
export const proximaRadiusSolar = 0.162;
export const proximaRadius = (proximaRadiusSolar * SUN_NOMINAL_RADIUS_M) / AU_METERS;
export const proximaRotationDays = 83.2;
// Suárez Mascareño et al. (2025), table 3, adopted circular fit. Period and
// conjunction are in days and BJD(TDB). K is in m/s, positive away from Earth.
export const proximaPlanets = {
  'proxima-d': {
    name: 'Proxima d',
    axis: 0.02881,
    period: 5.12338,
    conjunction: 2460557.55,
    minimumMass: 0.26,
    k: 0.392,
  },
  'proxima-b': {
    name: 'Proxima b',
    axis: 0.04848,
    period: 11.18465,
    conjunction: 2460548.59,
    minimumMass: 1.055,
    k: 1.226,
  },
} as const;
export type ProximaPlanet = keyof typeof proximaPlanets;
export type ProximaId = typeof proximaHost | ProximaPlanet;
export const proximaIds = Object.keys(proximaPlanets) as ProximaPlanet[];
export const isProximaPlanet = (id: unknown): id is ProximaPlanet =>
  typeof id === 'string' && Object.hasOwn(proximaPlanets, id);
export const isProxima = (id: unknown): id is ProximaId => id === proximaHost || isProximaPlanet(id);
export const proximaName = (id: ProximaId) =>
  id === proximaHost ? 'Proxima Centauri' : proximaPlanets[id].name;
export const proximaInclination = 47 * DEG_TO_RAD;
// Illustrative constant Earth-density spheres at the mass implied by the
// adopted inclination. No transit radius or surface map is available.
export const proximaPlanetRadius = (id: ProximaPlanet) =>
  (6371000 / AU_METERS) * Math.cbrt(proximaPlanets[id].minimumMass / Math.sin(proximaInclination));
export const proximaAngularDiameter = (id: ProximaPlanet) =>
  (2 * Math.asin(proximaRadius / proximaPlanets[id].axis)) / DEG_TO_RAD;
export const proximaFlux = (id: ProximaPlanet) =>
  (proximaRadiusSolar ** 2 * (proximaTemperature / 5772) ** 4) / proximaPlanets[id].axis ** 2;
export function proximaPhase(id: ProximaPlanet, day: number) {
  const p = proximaPlanets[id],
    jd = J2000_JD_TDB + planetariumEpochAtUtcDay(day) / 86400;
  return (2 * Math.PI * ((jd - p.conjunction) % p.period)) / p.period;
}
export function proximaRV(day: number) {
  return proximaIds.reduce((sum, id) => sum - proximaPlanets[id].k * Math.sin(proximaPhase(id, day)), 0);
}
// Gaia DR3 5853498713190525696, ICRS J2016.0. Retain double precision here
// because the planets orbit on scales comparable to a map vertex's float ULP.
const ra = 217.39232147200883 * DEG_TO_RAD,
  dec = -62.67607511676666 * DEG_TO_RAD;
export const proximaDistancePc = 1000 / 768.0665391873573;
export const proximaRadial = equatorialToEcliptic([
  Math.cos(ra) * Math.cos(dec),
  Math.sin(ra) * Math.cos(dec),
  Math.sin(dec),
]);
export const proximaEast = equatorialToEcliptic([-Math.sin(ra), Math.cos(ra), 0]);
export const proximaNorth = cross3(proximaRadial, proximaEast);
const origin = scale3(proximaRadial, (proximaDistancePc * PARSEC_METERS) / AU_METERS);
const tangential = 4.74047e-3 * proximaDistancePc;
const velocity = add3(
  scale3(proximaRadial, -21.942726),
  add3(
    scale3(proximaEast, -3781.741008265163 * tangential),
    scale3(proximaNorth, 769.4650146478623 * tangential),
  ),
);
export function proximaBarycentre(day: number) {
  const elapsedSeconds = (planetariumUtcMs(day) - Date.UTC(2016, 0, 1, 12)) / 1000;
  return add3(origin, scale3(velocity, (elapsedSeconds * 1000) / AU_METERS));
}
