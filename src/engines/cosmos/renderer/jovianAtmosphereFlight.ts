import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import { add3, cross3, dot3, normalize3, scale3 } from '../physics/ephemeris';
import { planetAxes, type FlightWorld, type ObserverPose } from './planetFlight';
import { spotHalfLat, spotHalfLon, traceStorm, stormWind } from './jovianStorm';
import { spotWest, spotLatitude, jovianPolar } from './jovianWeather';

export type JovianVisit = { view: 'globe' | 'clouds' | 'horizon'; latitude: number; trackMinutes?: number };
export const spotVisit: JovianVisit = { view: 'clouds', latitude: (spotLatitude * 180) / Math.PI };
export const trackDuration = 180;
export function stormParcel(minutes: number) {
  const point = traceStorm(0, -1, minutes * 60);
  const wind = stormWind(point.x, point.y);
  return {
    latitude: ((spotLatitude + spotHalfLat * point.y) * 180) / Math.PI,
    longitudeOffset: spotHalfLon * point.x,
    speed: Math.hypot(wind.east, wind.north),
    bearing: (Math.atan2(wind.east, wind.north) * 180 / Math.PI + 360) % 360,
    distanceKm: point.distanceKm,
  };
}
export function parcelVisit(minutes: number, view: JovianVisit['view'] = 'clouds'): JovianVisit {
  const trackMinutes = Math.max(0, Math.min(trackDuration, Math.round(minutes)));
  return { view, latitude: stormParcel(trackMinutes).latitude, trackMinutes };
}
export function stormMeridian(visit: JovianVisit) {
  return visit.trackMinutes === undefined ? 0 : stormParcel(visit.trackMinutes).longitudeOffset;
}
export function validJovianVisit(v: unknown): v is JovianVisit {
  const q = v as Partial<JovianVisit> | null;
  return (
    !!q &&
    (q.view === 'globe' || q.view === 'clouds' || q.view === 'horizon') &&
    typeof q.latitude === 'number' &&
    Number.isFinite(q.latitude) &&
    Math.abs(q.latitude) <= 67 &&
    (q.trackMinutes === undefined || (Number.isInteger(q.trackMinutes) && q.trackMinutes >= 0 &&
      q.trackMinutes <= trackDuration && Math.abs(q.latitude - stormParcel(q.trackMinutes).latitude) < 0.001))
  );
}
export function readJovianVisit(params: URLSearchParams): JovianVisit {
  const view = params.get('vue-jupiter'), track = params.get('suivi-jupiter');
  if (track !== null) {
    const minutes = Number(track);
    if (!/^\d+$/.test(track) || minutes > trackDuration ||
        (view !== 'globe' && view !== 'clouds' && view !== 'horizon')) return spotVisit;
    return parcelVisit(minutes, view);
  }
  const raw = params.get('lat-jupiter'), q = { view, latitude: raw ? Number(raw) : NaN };
  return validJovianVisit(q) ? q : spotVisit;
}
export function jovianSite(day: number, latitude: number, longitudeOffset = 0) {
  const { zero, east, north } = planetAxes('jupiter', day),
    lon = (-spotWest(day) * Math.PI) / 180 + longitudeOffset,
    lat = (latitude * Math.PI) / 180;
  const meridian = add3(scale3(zero, Math.cos(lon)), scale3(east, Math.sin(lon)));
  const tangent = normalize3(cross3(north, meridian)),
    vertical = add3(scale3(meridian, Math.cos(lat)), scale3(north, Math.sin(lat)));
  const size = Math.hypot(Math.cos(lat), jovianPolar * Math.sin(lat));
  const point = scale3(
    add3(scale3(meridian, Math.cos(lat)), scale3(north, jovianPolar ** 2 * Math.sin(lat))),
    1 / size,
  );
  return { north, tangent, vertical, point };
}
export function jovianDaylight(day: number, latitude: number, longitudeOffset = 0) {
  for (const sign of [1, -1])
    for (let step = 0; step <= 72; step++) {
      const t = (Math.round(day * 1440) + sign * step * 10) / 1440;
      if (t < 0 || t > planetariumDays) break;
      const sun = normalize3(scale3(getPlanetariumState('jupiter', t, 'UTC').positionUa, -1));
      const wanted = 0.8 * Math.cos((latitude * Math.PI) / 180);
      if (dot3(jovianSite(t, latitude, longitudeOffset).vertical, sun) > wanted) return t;
    }
  return day;
}
// Centre the three-hour flight on the illuminated hemisphere, including at the
// ends of the simulation calendar. The storm rotates with the planet during the flight.
export function parcelDeparture(day: number) {
  const lastMinute = Math.round(planetariumDays * 1440) - trackDuration;
  const desired = Math.max(0, Math.min(lastMinute, Math.round(day * 1440)));
  const middle = stormParcel(trackDuration / 2);
  for (let offset = 0; offset <= 660; offset += 5) {
    for (const start of [desired + offset, desired - offset]) {
      if (start < 0 || start > lastMinute) continue;
      const t = (start + trackDuration / 2) / 1440;
      const sun = normalize3(scale3(getPlanetariumState('jupiter', t, 'UTC').positionUa, -1));
      if (dot3(jovianSite(t, middle.latitude, middle.longitudeOffset).vertical, sun) >
          0.97 * Math.cos(middle.latitude * Math.PI / 180)) return start / 1440;
    }
  }
  return desired / 1440;
}
export function jovianWeatherView(world: FlightWorld, day: number, visit: JovianVisit): ObserverPose {
  const { radius, position } = world.jupiter,
    { north, tangent, vertical, point } = jovianSite(day, visit.latitude, stormMeridian(visit));
  const globe = visit.view === 'globe',
    horizon = visit.view === 'horizon';
  const aim = globe ? position : add3(position, scale3(point, radius));
  const front = normalize3(add3(vertical, scale3(tangent, horizon ? 6.2 : globe ? 0.43 : 0.23)));
  const right = normalize3(cross3(horizon ? vertical : north, front)),
    distance = radius * (globe ? 3.35 : horizon ? 0.5 : visit.trackMinutes === undefined ? 0.26 : 0.115);
  return {
    eye: add3(aim, scale3(front, distance)),
    front,
    right,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}
