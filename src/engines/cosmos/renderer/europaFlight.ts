import type { FlightWorld } from './planetFlight';
import { jovianSiteSky, jovianDaylight, jovianSurfaceView } from './jovianSurfaceFlight';

// East-positive, planetocentric coordinates inside the USGS controlled stereo footprints.
// Default distance of the camera west of the landmark in metres, altitude above local ground in km.
export const europaSites = {
  agenor: {
    name: 'Agenor Linea',
    east: 145.271101,
    north: -43.468749,
    distance: 12000,
    altitude: 2,
    resolution: '3 km',
  },
  cilix: {
    name: 'Cratère Cilix',
    east: 178.398,
    north: 2.670383,
    distance: 7800,
    altitude: 1.7,
    resolution: '1,1 km',
  },
  pwyll: {
    name: 'Cratère Pwyll',
    east: 88.896583,
    north: -25.329725,
    distance: 13500,
    altitude: 2.5,
    resolution: '1,5 km',
  },
  chaos: {
    name: 'Chaos de Rhadamanthys',
    east: 135.692449,
    north: 35.495898,
    distance: 8000,
    altitude: 1.8,
    resolution: '1,8 km',
  },
  yelland: {
    name: 'Crêtes de Yelland',
    east: 162.969882,
    north: -16.831945,
    distance: 2200,
    altitude: 0.5,
    resolution: '180 m',
  },
} as const;
export type EuropaSite = keyof typeof europaSites;
export interface EuropaVisit {
  view: 'globe' | EuropaSite | 'jupiter';
  measuredOnly?: boolean;
  altitude: number;
  bearing?: number;
  rangeKm?: number;
}
export const europaGlobe: EuropaVisit = { view: 'globe', altitude: 2 };
export function validEuropaVisit(value: unknown): value is EuropaVisit {
  const visit = value as EuropaVisit | undefined;
  return (
    !!visit &&
    (visit.measuredOnly === undefined || typeof visit.measuredOnly === 'boolean') &&
    (visit.view === 'globe' || visit.view === 'jupiter' || Object.hasOwn(europaSites, visit.view)) &&
    Number.isFinite(visit.altitude) &&
    visit.altitude >= 0.2 &&
    visit.altitude <= 20 &&
    (visit.bearing === undefined ||
      (Number.isFinite(visit.bearing) && visit.bearing >= 0 && visit.bearing <= 360)) &&
    (visit.rangeKm === undefined ||
      (Number.isFinite(visit.rangeKm) && visit.rangeKm >= 0.4 && visit.rangeKm <= 30)) &&
    (Object.hasOwn(europaSites, visit.view) || (visit.bearing === undefined && visit.rangeKm === undefined))
  );
}
export function readEuropaVisit(params: URLSearchParams): EuropaVisit {
  const visit = {
    ...(params.get('grain-glace') === 'non' && { measuredOnly: true }),
    view: params.get('vue-europe'),
    ...(params.has('cap-europe') && { bearing: Number(params.get('cap-europe') || NaN) }),
    ...(params.has('distance-europe') && { rangeKm: Number(params.get('distance-europe')) }),
    altitude: Number(params.get('alt-europe') ?? 2),
  };
  return validEuropaVisit(visit) ? visit : europaGlobe;
}
type Landing = Exclude<EuropaVisit['view'], 'globe'>;
const siteFor = (view: Landing) => europaSites[view === 'jupiter' ? 'pwyll' : view];
export function europaSky(day: number, view: Landing) {
  return jovianSiteSky('europa', day, siteFor(view));
}
export function europaDaylight(day: number, view: Landing, side?: 'est' | 'ouest') {
  return jovianDaylight('europa', day, siteFor(view), view === 'jupiter', side);
}
export function europaView(world: FlightWorld, day: number, visit: EuropaVisit) {
  if (visit.view === 'globe') return jovianSurfaceView('europa', world, day);
  const site = siteFor(visit.view),
    panorama = visit.view === 'jupiter';
  return jovianSurfaceView('europa', world, day, {
    site,
    altitude: visit.altitude,
    bearing: visit.bearing ?? 90,
    distance: panorama ? 0 : visit.rangeKm === undefined ? site.distance : visit.rangeKm * 1000,
    panorama,
  });
}
