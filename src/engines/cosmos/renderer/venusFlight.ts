import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, normalize3, scale3 } from '../physics/ephemeris';
import { planetAxes, type FlightWorld, type ObserverPose } from './planetFlight';
import { venusCloudHeightKm, venusWindRate } from './venusClouds';

export type VenusVisit = { baseDay: number; latitude: number; heightKm: number; nadir?: boolean };
export const venusVisitKeys = ['depart-venus', 'lat-venus', 'hauteur-venus', 'vue-venus'] as const;
export const defaultVenusVisit = (day: number): VenusVisit => ({
  baseDay: Math.round(day*1440)/1440, latitude: -24, heightKm: 280,
});
export function validVenusVisit(value: unknown): value is VenusVisit {
  const visit = value as VenusVisit | null;
  return !!visit && Number.isFinite(visit.baseDay) && visit.baseDay>=0 && visit.baseDay<=planetariumDays
    && Number.isFinite(visit.latitude) && visit.latitude>=-51 && visit.latitude<=54
    && Number.isFinite(visit.heightKm) && visit.heightKm>=30 && visit.heightKm<=1100
    && (visit.nadir === undefined || typeof visit.nadir === 'boolean');
}
export function readVenusVisit(params: URLSearchParams, day: number) {
  const start = defaultVenusVisit(day);
  const visit = { baseDay: Number(params.get('depart-venus') ?? start.baseDay),
    latitude: Number(params.get('lat-venus') ?? start.latitude),
    heightKm: Number(params.get('hauteur-venus') ?? start.heightKm),
    ...(params.get('vue-venus') === 'verticale' && {nadir:true}) };
  return validVenusVisit(visit) ? visit : start;
}

export function venusCloudView(world: FlightWorld, day: number, visit: VenusVisit): ObserverPose {
  const rad = Math.PI/180, lat = visit.latitude*rad;
  const reference = planetAxes('venus',visit.baseDay);
  const sunlight = scale3(getPlanetariumState('venus',visit.baseDay,'UTC').positionUa,-1);
  // Select a sunlit parcel when the tour starts, then follow its measured westward wind.
  const noon = Math.atan2(dot3(sunlight,reference.east), dot3(sunlight,reference.zero));
  const lon = noon + 50*rad + (day-visit.baseDay)*venusWindRate(visit.latitude);
  const axes = planetAxes('venus',day);
  const equator = add3(scale3(axes.zero, Math.cos(lon)), scale3(axes.east, Math.sin(lon)));
  const east = add3(scale3(axes.zero,-Math.sin(lon)),scale3(axes.east,Math.cos(lon)));
  const vertical = add3(scale3(equator,Math.cos(lat)),scale3(axes.north,Math.sin(lat)));
  const cloudRadius = world.venus.radius + venusCloudHeightKm*1000/AU_METERS;
  const height = visit.heightKm*1000/AU_METERS;
  const dip = Math.acos(cloudRadius/(cloudRadius+height)) + 9*rad;
  const front = visit.nadir ? vertical : add3(scale3(east,Math.cos(dip)),scale3(vertical,Math.sin(dip)));
  const right = normalize3(cross3(vertical,east));
  return { eye: add3(world.venus.position,scale3(vertical,cloudRadius+height)),
    front, right, up: cross3(front,right), distance: Math.sqrt(height*(2*cloudRadius+height)), focalScale: 1 };
}
