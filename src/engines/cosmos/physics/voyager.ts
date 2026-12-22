import { AU_METERS, J2000_JD_TDB, SECONDS_PER_DAY, SPEED_OF_LIGHT_M_PER_S } from './constants';
import { norm3, scale3, sub3 } from './ephemeris';
import { interpolateHermiteWindow } from './hermite';
import type { EphemerisBodyTable, Vec3 } from '../types';
import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import fixture from './voyager-2026.json';

export const voyagerIds = ['voyager-1', 'voyager-2'] as const;
export type VoyagerId = (typeof voyagerIds)[number];
export const isVoyager = (id: unknown): id is VoyagerId => id === 'voyager-1' || id === 'voyager-2';
export const voyagerName = (id: VoyagerId) => (id === 'voyager-1' ? 'Voyager 1' : 'Voyager 2');
const tables = new Map<VoyagerId, EphemerisBodyTable>();
for (const [i, id] of voyagerIds.entries()) {
  tables.set(id, {
    bodyId: id,
    naifId: -31 - i,
    cadenceSec: fixture.stepDays * SECONDS_PER_DAY,
    samples: fixture.bodies[id].vectorsKmS.map(([x, y, z, vx, vy, vz], step) => ({
      tdbSec: step * fixture.stepDays * SECONDS_PER_DAY,
      posM: [x * 1000, y * 1000, z * 1000],
      velMPerS: [vx * 1000, vy * 1000, vz * 1000],
    })),
  });
}
export function voyagerState(id: VoyagerId, tdbSinceJ2000: number) {
  const t = tdbSinceJ2000 - (fixture.firstJdTdb - J2000_JD_TDB) * SECONDS_PER_DAY;
  const table = tables.get(id)!;
  if (t < 0 || t > table.samples[table.samples.length - 1].tdbSec)
    throw RangeError('Instant hors des éphémérides Voyager.');
  return interpolateHermiteWindow(table, Math.floor(t / table.cadenceSec), t);
}
export function voyagerBodies(day: number) {
  const epoch = planetariumEpochAtUtcDay(day);
  return voyagerIds.map((id) => {
    const { posM, velMPerS } = voyagerState(id, epoch);
    return {
      id,
      name: voyagerName(id),
      position: scale3(posM, 1 / AU_METERS),
      radius: 14.4 / AU_METERS,
      solid: true as const,
      velocity: velMPerS,
      epoch,
    };
  });
}
export type VoyagerBody = ReturnType<typeof voyagerBodies>[number];
export function downlinkSeconds(body: VoyagerBody, earth: Vec3) {
  const receiver = scale3(earth, AU_METERS);
  let dt = (norm3(sub3(body.position, earth)) * AU_METERS) / SPEED_OF_LIGHT_M_PER_S;
  // Geometric one-way downlink: Earth at reception, spacecraft at emission.
  // Neglect solar barycentric motion during the path (well below a second).
  for (let i = 0; i < 3; i++)
    dt = norm3(sub3(voyagerState(body.id, body.epoch - dt).posM, receiver)) / SPEED_OF_LIGHT_M_PER_S;
  return dt;
}
