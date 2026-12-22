import { tidalDay } from './tidalDay';
import {
  AU_METERS, DE440_MU_EARTH_M3_PER_S2, DE440_MU_MOON_M3_PER_S2, DE440_MU_SUN_M3_PER_S2,
  EARTH_MEAN_RADIUS_M, KM_TO_M, MOON_MEAN_RADIUS_M, SUN_NOMINAL_RADIUS_M,
} from './constants';

export type TidalDay = NonNullable<ReturnType<typeof tidalDay>>;

// The raised beach gains one metre in height every fifty metres inland.
export const beachSlope = 1 / 50;
export const beachLengthM = 50;
export const initialBucketM = 24;
export const meanMoonDistanceKm = 384_400;

/** The two challenges isolate lunar distance. They always use ordinary Earth,
 * with the same initial solar alignment, independently of the advanced sliders. */
export function bucketTrial(distance: 1 | 2) {
  const day = tidalDay(EARTH_MEAN_RADIUS_M, DE440_MU_EARTH_M3_PER_S2, {
    positionM: [distance * meanMoonDistanceKm * KM_TO_M, 0, 0],
    muM3S2: DE440_MU_MOON_M3_PER_S2, radiusM: MOON_MEAN_RADIUS_M,
  }, {
    positionM: [AU_METERS, 0, 0], muM3S2: DE440_MU_SUN_M3_PER_S2, radiusM: SUN_NOMINAL_RADIUS_M,
  });
  if (!day) return null;
  const peak = day.height(day.stops[1]) >= day.height(day.stops[3]) ? 1 : 3;
  return {
    low: beachAt(day, 0), high: beachAt(day, peak),
    // Both shores start at low water and finish at their own highest water.
    at: (fraction: number) => beachAt(day, fraction * peak),
  };
}

/** progress spans four intervals, from the first low through both highs to the last low.
 * The wet sand records only the part of the day reached so far, including after a rewind. */
export function beachAt(day: TidalDay, progress: number) {
  const phase = Math.max(0, Math.min(4, progress));
  const i = Math.min(3, Math.floor(phase));
  const t = day.stops[i] + (day.stops[i + 1] - day.stops[i]) * (phase - i);
  const height = day.height(t) - day.low;
  const startM = (day.height(0) - day.low) / beachSlope;
  const shoreM = height / beachSlope;
  const furthestM = Math.max(shoreM, ...day.stops.slice(0, i + 1).map(s => (day.height(s) - day.low) / beachSlope));
  return {
    t, height, startM, shoreM, furthestM,
    travelM: shoreM - startM,
    recordM: furthestM - startM,
    // Preserve the same distance scale for the two standard experiments.
    spanM: Math.max(beachLengthM + startM, (day.high - day.low) / beachSlope),
  };
}

export type BeachFrame = ReturnType<typeof beachAt>;
