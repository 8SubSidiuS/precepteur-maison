import { planetariumDays } from '../labs/planetarium';
import { galilean } from '../physics/galilean';
import type { FlightWorld } from './planetFlight';
import {
  impactSites,
  impactLookout,
  type ImpactMoon,
  type ImpactSite,
  type ImpactVisit,
} from './impactSites';
import { jovianSurfaceView, surfaceDirection, jovianSiteSky, jovianDaylight } from './jovianSurfaceFlight';
import { getSolarSlopes } from './solarTerrain';
import { patchValue, patchWeight, radiusAlong, regionAt } from './radialShape';

export const selectedImpact = (body: ImpactMoon, visit: ImpactVisit) =>
  impactSites(body).find((s) => s.id === visit.site) ?? impactSites(body)[0];
// Jupiter is low at Teshub and almost overhead at Tindr. The latter is
// on the sub-Jovian side, so a nearly full Jupiter implies a dark sky.
export function impactLookoutEpoch(body: ImpactMoon, day: number) {
  const site = impactLookout(body);
  if (body === 'ganymede') return jovianDaylight(body, day, site, true);
  for (let step = 0; step <= Math.ceil(24 * galilean[body].period); step++) {
    for (const sign of step === 0 ? [1] : [1, -1]) {
      const epoch = Math.round((day + (sign * step) / 24) * 1440) / 1440;
      if (epoch < 0 || epoch > planetariumDays) continue;
      const sky = jovianSiteSky(body, epoch, site);
      if (sky.phase >= 0.85 && sky.sun < -38) return epoch;
    }
  }
  return day;
}
export function impactView(body: ImpactMoon, world: FlightWorld, day: number, visit: ImpactVisit) {
  if (visit.view === 'globe') return jovianSurfaceView(body, world, day);
  const site = selectedImpact(body, visit);
  if (visit.view === 'jupiter') {
    const view = jovianSurfaceView(body, world, day, {
      site,
      panorama: true,
      bearing: 0,
      distance: 0,
      altitude: visit.altitude,
    });
    return { ...view, focalScale: body === 'ganymede' ? 2 : 5 };
  }
  // The basin view fits the entire rim at a 47-degree vertical field.
  const basin = visit.view === 'basin';
  const displaced = surfaceDirection(body, site, (visit.offset ?? 0) * site.diameter * 10, visit.bearing);
  const focus = basin
    ? site
    : {
        east: (Math.atan2(displaced[1], displaced[0]) * 180) / Math.PI,
        north: (Math.asin(displaced[2]) * 180) / Math.PI,
      };
  return jovianSurfaceView(body, world, day, {
    site: focus,
    bearing: visit.bearing,
    distance: site.diameter * (basin ? 950 : 165),
    altitude: basin ? site.diameter * 1.1 : visit.altitude,
  });
}
export function impactTransect(body: ImpactMoon, site: ImpactSite, bearing: number) {
  const shape = getSolarSlopes(body)?.shape;
  if (!shape) return [];
  const radius = galilean[body].radiusKm * 1000;
  return Array.from({ length: 193 }, (_, i) => {
    const km = site.diameter * 1.06 * (i / 192 - 0.5),
      dir = surfaceDirection(body, site, km * 1000, bearing);
    const u = 0.5 + Math.atan2(dir[1], dir[0]) / (2 * Math.PI),
      v = 0.5 - Math.asin(dir[2]) / Math.PI;
    const patch = regionAt(shape, u, v);
    const measured = patch?.optics && patchWeight(patch, u, v) > 0.99 && patchValue(patch, u, v, 5) > 254;
    return {
      km,
      height: measured ? (radiusAlong(shape, ...dir) - 1) * radius : null,
    };
  });
}
