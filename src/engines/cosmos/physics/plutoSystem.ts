import orbit from './charon-horizons.json';
import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import { J2000_JD_TDB } from './constants';
import { interpolateHermiteWindow } from './hermite';
import type { EphemerisBodyTable, Vec3 } from '../types';

export const plutoRadii = { pluto: 1188.3, charon: 606 } as const;
// Disk-integrated geometric albedos at the LORRI pivot wavelength (Buratti et al., 2017).
export const plutoAlbedos = { pluto: 0.62, charon: 0.41 } as const;
export type PlutoBody = keyof typeof plutoRadii;
export const isPlutoBody = (id: unknown): id is PlutoBody => id === 'pluto' || id === 'charon';
const cadenceSec = orbit.stepDays * 86400;
const table: Pick<EphemerisBodyTable, 'samples'> = {
  samples: orbit.states.map(([x, y, z, vx, vy, vz], i) => ({
    tdbSec: i * cadenceSec,
    posM: [1000 * x, 1000 * y, 1000 * z] as Vec3,
    velMPerS: [1000 * vx, 1000 * vy, 1000 * vz] as Vec3,
  })),
};
export function charonState(day: number) {
  const seconds = planetariumEpochAtUtcDay(day) - (orbit.firstJdTdb - J2000_JD_TDB) * 86400;
  return interpolateHermiteWindow(table, Math.floor(seconds / cadenceSec), seconds);
}
