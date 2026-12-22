import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { galilean, ioAxesKm, type MoonId } from '../physics/galilean';
import type { Vec3 } from '../types';
import { iceToWorld } from './enceladus';
import { moonStates } from './jovianSystem';
import type { FlightWorld, ObserverPose } from './planetFlight';
import { radiusAlong } from './radialShape';
import { getSolarSlopes } from './solarTerrain';

type Site = { east: number; north: number };
const rad = Math.PI / 180;
const moonAt = (id: MoonId, day: number) => moonStates(day).find((m) => m.id === id)!;

// Great-circle displacement in the requested bearing from the site, in metres.
export function surfaceDirection(id: MoonId, site: Site, distance = 0, bearing = 0): Vec3 {
  const lon = site.east * rad,
    lat = site.north * rad,
    az = bearing * rad;
  const radial: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  if (distance === 0) return radial;
  const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0],
    north = cross3(radial, east);
  const tangent = add3(scale3(east, Math.sin(az)), scale3(north, Math.cos(az)));
  const arc = distance / (galilean[id].radiusKm * 1000);
  return add3(scale3(radial, Math.cos(arc)), scale3(tangent, Math.sin(arc)));
}
function ground(id: MoonId, local: Vec3) {
  const shape = getSolarSlopes(id)?.shape;
  return shape ? radiusAlong(shape, ...local) : 1;
}
function localZenith(id: MoonId, radial: Vec3): Vec3 {
  if (id !== 'io') return radial;
  return normalize3([
    radial[0] / ioAxesKm[0] ** 2,
    radial[1] / ioAxesKm[1] ** 2,
    radial[2] / ioAxesKm[2] ** 2,
  ]);
}
export function jovianSiteSky(id: MoonId, day: number, site: Site) {
  const moon = moonAt(id, day),
    radial = surfaceDirection(id, site),
    normal = localZenith(id, radial),
    zenith = iceToWorld(moon, normal);
  const fromJupiter = add3(moon.offset, scale3(iceToWorld(moon, radial), moon.radius * ground(id, radial)));
  const toward = normalize3(scale3(fromJupiter, -1));
  const sun = normalize3(
    scale3(add3(getPlanetariumState('jupiter', day, 'UTC').positionUa, fromJupiter), -1),
  );
  const ang = Math.asin(71492000 / (AU_METERS * norm3(fromJupiter)));
  const height = (dir: Vec3) => Math.asin(Math.max(-1, Math.min(1, dot3(zenith, dir)))) / rad;
  const meridian = Math.atan2(normal[1], normal[0]);
  const east: Vec3 = [-Math.sin(meridian), Math.cos(meridian), 0];
  const north = cross3(normal, east);
  const azimuth =
    (Math.atan2(dot3(sun, iceToWorld(moon, east)), dot3(sun, iceToWorld(moon, north))) / rad + 360) % 360;
  return {
    azimuth,
    sun: height(sun),
    jupiter: height(toward),
    diameter: (2 * ang) / rad,
    phase: (1 - dot3(toward, sun)) / 2,
    eclipse: dot3(toward, sun) > Math.cos(ang),
  };
}
export function jovianDaylight(
  id: MoonId,
  day: number,
  site: Site,
  panorama = false,
  side?: 'est' | 'ouest',
) {
  // Sample about every 1.1 degrees of rotation with minute-stable bookmarks.
  const interval = id === 'europa' ? 1 / 96 : galilean[id].period / 320;
  // Fractures on Europa read well under grazing light. A higher Sun lets
  // explorers see both the floor and rim of the much deeper impact basins.
  const upper = id === 'europa' ? 18 : Math.min(33, 87 - Math.abs(site.north));
  const lower = id === 'europa' ? 7 : upper - 8;
  for (let step = 0; step <= Math.ceil(galilean[id].period / interval) + 1; step++) {
    for (const sign of step === 0 ? [1] : [1, -1]) {
      const epoch = Math.round((day + sign * step * interval) * 1440) / 1440;
      if (epoch < 0 || epoch > planetariumDays) continue;
      const sky = jovianSiteSky(id, epoch, site);
      if (
        sky.sun >= lower &&
        sky.sun <= upper &&
        !sky.eclipse &&
        (!side || (side === 'est' ? sky.azimuth < 180 : sky.azimuth >= 180)) &&
        (!panorama || sky.phase > 0.45)
      )
        return epoch;
    }
  }
  return day;
}
export interface SurfaceCamera {
  site: Site;
  altitude: number;
  distance: number;
  bearing: number;
  panorama?: boolean;
}
export function jovianSurfaceView(
  id: MoonId,
  world: FlightWorld,
  day: number,
  visit?: SurfaceCamera,
): ObserverPose {
  const moon = moonAt(id, day),
    centre = add3(world.jupiter.position, moon.offset);
  let up = moon.north,
    front: Vec3,
    eye: Vec3;
  if (!visit) {
    const sun = normalize3(scale3(centre, -1));
    front = normalize3(add3(sun, scale3(normalize3(cross3(up, sun)), 1.3)));
    eye = scale3(front, 2.85 * moon.radius);
  } else {
    const local = surfaceDirection(id, visit.site, visit.distance, visit.bearing + 180);
    up = iceToWorld(moon, localZenith(id, local));
    eye = scale3(
      iceToWorld(moon, local),
      moon.radius * ground(id, local) + (visit.altitude * 1000) / AU_METERS,
    );
    const landmark = surfaceDirection(id, visit.site);
    const target = visit.panorama
      ? scale3(moon.offset, -1)
      : scale3(iceToWorld(moon, landmark), moon.radius * ground(id, landmark));
    front = normalize3(sub3(eye, target));
  }
  const right = normalize3(cross3(up, front));
  return {
    eye: add3(centre, eye),
    right,
    front,
    up: cross3(front, right),
    distance: norm3(eye),
    focalScale: visit?.panorama ? 1.6 : 1,
  };
}
