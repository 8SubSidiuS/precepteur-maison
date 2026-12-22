import { PLANET_NAMES } from './planets';
import type { EphemerisBodyTable, Vec3 } from '../types';
import { AU_METERS, J2000_JD_TDB } from '../physics/constants';
import { utcIsoToTdbSec } from '../physics/timeScales';
import { norm3 } from '../physics/ephemeris';
import { interpolateHermiteWindow } from '../physics/hermite';
import fixture from './fixtures/planetarium-horizons.v1.json';

export const planetariumBodies = {
  sun: { name: 'Soleil', color: '#fbbf24', group: 'origin' },
  mercury: { name: PLANET_NAMES.mercury, color: '#d4d4d8', group: 'inner' },
  venus: { name: PLANET_NAMES.venus, color: '#fbbf80', group: 'inner' },
  earth: { name: PLANET_NAMES.earth, color: '#67e8f9', group: 'inner' },
  mars: { name: PLANET_NAMES.mars, color: '#fb927b', group: 'inner' },
  jupiter: { name: PLANET_NAMES.jupiter, color: '#fcd8b0', group: 'outer' },
  saturn: { name: PLANET_NAMES.saturn, color: '#fde68a', group: 'outer' },
  uranus: { name: PLANET_NAMES.uranus, color: '#a7f3d0', group: 'outer' },
  neptune: { name: PLANET_NAMES.neptune, color: '#a5b4fc', group: 'outer' },
  ceres: { name: 'Cérès', color: '#c4b5fd', group: 'dwarf' },
  pluto: { name: 'Pluton', color: '#e9a8fa', group: 'dwarf' },
  haumea: { name: 'Hauméa', color: '#fda4af', group: 'dwarf' },
  makemake: { name: 'Makémaké', color: '#fdba74', group: 'dwarf' },
  eris: { name: 'Éris', color: '#f5d0fe', group: 'dwarf' },
} as const;

export type PlanetariumBody = keyof typeof planetariumBodies;
type TargetBody = keyof typeof fixture.bodies;
export const planetariumBodyIds = Object.keys(planetariumBodies) as PlanetariumBody[];

const DAY_SECONDS = 86400;
const DAY_MS = 1000 * DAY_SECONDS;
const START_MS = Date.parse(`${fixture.start}T00:00:00Z`);
export const planetariumStart = fixture.start;
export const planetariumEnd = fixture.end;
export const planetariumDays = (Date.parse(`${fixture.end}T00:00:00Z`) - START_MS) / DAY_MS;

export function planetariumUtcMs(day: number) {
  return START_MS + day * DAY_MS;
}

export function planetariumEpochAtUtcDay(day: number) {
  return utcIsoToTdbSec(new Date(planetariumUtcMs(day)).toISOString());
}

export function dateAtPlanetariumDay(day: number): string {
  return new Date(planetariumUtcMs(day)).toISOString().slice(0, 10);
}

export function planetariumDayAtDate(date: string): number | null {
  const day = (Date.parse(`${date}T00:00:00Z`) - START_MS) / DAY_MS;
  return Number.isInteger(day) && day >= 0 && day <= planetariumDays && dateAtPlanetariumDay(day) === date
    ? day : null;
}

const tables = new Map<TargetBody, EphemerisBodyTable>();

function ephemerisTable(id: TargetBody): EphemerisBodyTable {
  const cached = tables.get(id);
  if (cached) return cached;
  const source = fixture.bodies[id];
  const table: EphemerisBodyTable = {
    bodyId: id,
    naifId: Number.parseInt(source.command, 10),
    cadenceSec: source.stepDays * DAY_SECONDS,
    samples: source.vectorsKmAndKmS.map(([x, y, z, vx, vy, vz], index) => ({
      tdbSec: index * source.stepDays * DAY_SECONDS,
      posM: [1000 * x, 1000 * y, 1000 * z],
      velMPerS: [1000 * vx, 1000 * vy, 1000 * vz],
    })),
  };
  tables.set(id, table);
  return table;
}

export function getPlanetariumState(id: PlanetariumBody, day: number, scale: 'TDB' | 'UTC' = 'TDB') {
  if (!Number.isFinite(day) || day < 0 || day > planetariumDays) {
    throw new RangeError('Date hors de la fenêtre des éphémérides.');
  }
  const table = id === 'sun' ? undefined : ephemerisTable(id);
  const tdbSec = scale === 'UTC'
    ? planetariumEpochAtUtcDay(day) - (fixture.firstJdTdb - J2000_JD_TDB) * DAY_SECONDS
    : day * DAY_SECONDS;
  const bracket = table ? Math.floor(tdbSec / table.cadenceSec) : 0;
  const slot = table?.samples[bracket];
  const state = table && slot
    ? (slot.tdbSec === tdbSec ? slot : interpolateHermiteWindow(table, bracket, tdbSec))
    : { posM: [0, 0, 0] as Vec3, velMPerS: [0, 0, 0] as Vec3 };
  const [x, y, z] = state.posM;
  return {
    ...state,
    positionUa: [x / AU_METERS, y / AU_METERS, z / AU_METERS] as Vec3,
    distanceUa: norm3(state.posM) / AU_METERS,
    speedKmPerS: norm3(state.velMPerS) / 1000,
  };
}

export function getPlanetariumSource(id: PlanetariumBody) {
  if (id === 'sun') return { target: 'Sun (10)', kernel: 'DE441' };
  const { target, kernel } = fixture.bodies[id];
  return { target, kernel };
}

/** Les deux angles définissent un repère caméra orthographique ; aucune mise à l’échelle par corps. */
export function projectPlanetariumPosition([x, y, z]: Vec3, azimuthDeg: number, tiltDeg: number): Vec3 {
  const azimuth = azimuthDeg * Math.PI / 180;
  const tilt = tiltDeg * Math.PI / 180;
  const rotatedX = Math.cos(azimuth) * x - Math.sin(azimuth) * y;
  const rotatedY = Math.sin(azimuth) * x + Math.cos(azimuth) * y;
  return [rotatedX, Math.cos(tilt) * rotatedY - Math.sin(tilt) * z, Math.sin(tilt) * rotatedY + Math.cos(tilt) * z];
}
