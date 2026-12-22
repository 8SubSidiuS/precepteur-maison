import { getPlanetariumState, planetariumEpochAtUtcDay } from '../labs/planetarium';
import type { Vec3 } from '../types';
import {
  AU_METERS,
  J2000_JD_TDB,
  SECONDS_PER_DAY,
  DE440_MU_EARTH_M3_PER_S2,
  DE440_MU_SUN_M3_PER_S2,
} from './constants';
import { add3, cross3, dot3, evaluateCubicHermite1D, norm3, normalize3, scale3, sub3 } from './ephemeris';
import data from './webb-2026.json';
import { isVoyager, type VoyagerBody, type VoyagerId } from './voyager';

export type SpacecraftId = VoyagerId | 'webb';
export const isSpacecraft = (id: unknown): id is SpacecraftId => id === 'webb' || isVoyager(id);
export function webbState(tdbSec: number) {
  const t = (tdbSec - (data.firstJdTdb - J2000_JD_TDB) * SECONDS_PER_DAY) / data.tickSec;
  if (!Number.isFinite(t) || t < 0 || t > data.ticks[data.ticks.length - 1])
    throw RangeError('Date hors trajectoire de Webb.');
  let i = 0,
    hi = data.ticks.length - 1;
  while (hi - i > 1) {
    const mid = (i + hi) >>> 1;
    if (data.ticks[mid] <= t) i = mid;
    else hi = mid;
  }
  const span = data.ticks[i + 1] - data.ticks[i];
  const a = data.samples[i],
    b = data.samples[i + 1];
  const posM: [number, number, number] = [0, 0, 0],
    velMPerS: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const { pos, vel } = evaluateCubicHermite1D(
      a[k],
      a[k + 3],
      b[k],
      b[k + 3],
      span * data.tickSec,
      (t - data.ticks[i]) / span,
    );
    posM[k] = pos * 1000;
    velMPerS[k] = vel * 1000;
  }
  return { posM, velMPerS };
}
export function webbBody(day: number, earth: Vec3) {
  const epoch = planetariumEpochAtUtcDay(day);
  const { posM, velMPerS } = webbState(epoch);
  return {
    id: 'webb' as const,
    name: 'James-Webb',
    epoch,
    position: add3(earth, scale3(posM, 1 / AU_METERS)),
    geocentricM: posM,
    geocentricVelocityMPerS: velMPerS,
    radius: 12 / AU_METERS,
    solid: true as const,
  };
}
export type WebbBody = ReturnType<typeof webbBody>;
export type SpacecraftBody = WebbBody | VoyagerBody;

// Collinear outer equilibrium of the circular Sun–Earth restricted problem.
// Scale by the instantaneous Sun–Earth separation for an illustrative L2 reference.
const mu = DE440_MU_EARTH_M3_PER_S2 / (DE440_MU_SUN_M3_PER_S2 + DE440_MU_EARTH_M3_PER_S2);
function l2Fraction() {
  let r = Math.cbrt(mu / 3);
  for (let i = 0; i < 5; i++) {
    const eq = 1 - mu + r - (1 - mu) / (1 + r) ** 2 - mu / r ** 2;
    r -= eq / (1 + (2 * (1 - mu)) / (1 + r) ** 3 + (2 * mu) / r ** 3);
  }
  return r;
}
const l2 = l2Fraction();
export function webbOrbitPoint(day: number) {
  const earth = getPlanetariumState('earth', day, 'UTC');
  const radial = normalize3(earth.posM),
    normal = normalize3(cross3(earth.posM, earth.velMPerS));
  const along = cross3(normal, radial),
    pos = webbState(planetariumEpochAtUtcDay(day)).posM;
  const offset = sub3(pos, scale3(earth.posM, l2));
  return {
    radialKm: dot3(offset, radial) / 1000,
    alongKm: dot3(offset, along) / 1000,
    northKm: dot3(offset, normal) / 1000,
    distanceL2Km: norm3(offset) / 1000,
  };
}
