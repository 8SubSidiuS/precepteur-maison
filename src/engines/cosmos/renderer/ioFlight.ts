import sites from './ioSites.json';
import blocks from './ioBlocks.json';
import { jovianSurfaceView, surfaceDirection } from './jovianSurfaceFlight';
import { getSolarSlopes } from './solarTerrain';
import { patchValue, radiusAlong, regionAt } from './radialShape';
import type { FlightWorld } from './planetFlight';
import { galilean, ioAxesKm } from '../physics/galilean';

export const ioSites = sites;
export const ioBlocks = blocks;
export interface IoVisit {
  site: string;
  view: 'globe' | 'region' | 'ground' | 'jupiter';
  altitude: number;
  bearing: number;
  block?: number;
  rangeKm?: number;
}
export const ioGlobe: IoVisit = {
  site: sites[0].id,
  view: 'globe',
  altitude: 2,
  bearing: sites[0].bearing,
};
export const ioSite = (visit: IoVisit) => sites.find((s) => s.id === visit.site) ?? sites[0];
export const ioBlock = (visit: IoVisit) =>
  visit.site === 'cocytus' ? blocks.find((b) => b.id === visit.block) : undefined;

export function validIoVisit(value: unknown): value is IoVisit {
  const v = value as IoVisit | null;
  return (
    !!v &&
    sites.some((s) => s.id === v.site) &&
    ['globe', 'region', 'ground', 'jupiter'].includes(v.view) &&
    Number.isFinite(v.altitude) &&
    v.altitude >= 0.2 &&
    v.altitude <= 40 &&
    Number.isFinite(v.bearing) &&
    v.bearing >= 0 &&
    v.bearing <= 360 &&
    (v.rangeKm === undefined ||
      (v.view === 'ground' && Number.isFinite(v.rangeKm) && v.rangeKm >= 0.4 && v.rangeKm <= 420)) &&
    (v.block === undefined ||
      (v.site === 'cocytus' && v.view === 'ground' && blocks.some((b) => b.id === v.block)))
  );
}
export function readIoVisit(params: URLSearchParams): IoVisit {
  const site = sites.find((s) => s.id === params.get('site-io'));
  const visit = {
    site: site?.id,
    view: params.get('vue-io'),
    altitude: Number(params.get('alt-io') ?? 2),
    bearing: Number(params.get('cap-io') ?? site?.bearing),
    ...(params.has('distance-io') && {
      rangeKm: Number(params.get('distance-io')),
    }),
    ...(params.has('bloc-io') && { block: Number(params.get('bloc-io')) }),
  };
  return validIoVisit(visit) ? visit : ioGlobe;
}

export function ioRange(visit: IoVisit) {
  if (visit.rangeKm !== undefined) return visit.rangeKm;
  const block = ioBlock(visit),
    site = ioSite(visit);
  if (block) return Math.max(block.width * 1.15, visit.altitude);
  // From the base of Boösaule the full southern escarpment fits above the horizon.
  return site.id === 'boosaule' ? 88 : 0.16 * site.width;
}
// Start far enough to frame the massif, then approach along the same
// great circle at constant clearance. Ramp the speed at both ends.
export function ioApproach(visit: IoVisit, fraction: number): IoVisit {
  const size = ioSite(visit).width;
  const start = Math.min(98, size * 0.54);
  const end = size * 0.06;
  const u = Math.min(1, Math.max(0, fraction));
  const range = start + (end - start) * u * u * (3 - 2 * u);
  return { ...visit, view: 'ground', block: undefined, rangeKm: Math.round(range * 100) / 100 };
}

export function ioView(world: FlightWorld, day: number, visit: IoVisit) {
  if (visit.view === 'globe') return jovianSurfaceView('io', world, day);
  const site = ioSite(visit),
    block = ioBlock(visit);
  const regional = visit.view === 'region';
  const panorama = visit.view === 'jupiter';
  const distance = panorama ? 0 : regional ? 0.9 * site.width : ioRange(visit);
  return jovianSurfaceView('io', world, day, {
    site: block ?? site,
    bearing: visit.bearing,
    distance: distance * 1000,
    panorama,
    altitude: regional ? site.width : visit.altitude,
  });
}

export function ioElevation(site: { east: number; north: number }) {
  const survey = getSolarSlopes('io'),
    shape = survey?.shape;
  if (!shape || !survey.coverage) return null;
  const u = 0.5 + site.east / 360,
    v = 0.5 - site.north / 180,
    region = regionAt(shape, u, v);
  const mask = survey.coverage;
  const col = ((Math.floor(u * mask.width) % mask.width) + mask.width) % mask.width;
  const row = Math.max(0, Math.min(mask.height - 1, Math.floor(v * mask.height)));
  const support = region?.optics ? patchValue(region, u, v, 5) : mask.bytes[row * mask.width + col];
  if (support < 254) return null;
  const [x, y, z] = surfaceDirection('io', site);
  const datum = 1000 / Math.hypot(x / ioAxesKm[0], y / ioAxesKm[1], z / ioAxesKm[2]);
  return radiusAlong(shape, x, y, z) * galilean.io.radiusKm * 1000 - datum;
}
