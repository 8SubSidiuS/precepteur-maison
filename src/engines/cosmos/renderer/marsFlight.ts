import { getPlanetariumState, planetariumDays } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { planetAxes, type FlightWorld, type ObserverPose } from './planetFlight';
import { radiusAlong } from './radialShape';
import { getSolarSlopes } from './solarTerrain';

export interface MarsVisit {
  view: 'volcan' | 'caldeira' | 'syrtis' | 'crepuscule';
  trackKm: number;
  heightM: number;
}
export const olympusOverview: MarsVisit = {
  view: 'volcan',
  trackKm: 14,
  heightM: 800,
};
export const olympusTwilight: MarsVisit = { view: 'crepuscule', trackKm: 22, heightM: 2250 };
export const syrtisOverview: MarsVisit = { view: 'syrtis', trackKm: 0, heightM: 900_000 };
export const syrtisLengthKm = 1240;
const rad = Math.PI / 180;
// A parallel at 12° N crosses the basaltic plateau and the Isidis basin.
export function syrtisLongitude(km: number) {
  return 66 + km / (3396.19 * rad * Math.cos(12 * rad));
}
export function marsAlbedo(field: Uint8Array, longitude: number, latitude: number) {
  // Pin rays on an exact cell edge despite AU-to-body coordinate roundoff.
  const col = ((Math.floor((180 + longitude) * 8 + 1e-7) % 2880) + 2880) % 2880;
  const row = Math.max(0, Math.min(1439, Math.floor((90 - latitude) * 8 + 1e-7)));
  const code = field[row * 2880 + col];
  return code === 0 && Math.abs(latitude) > 70 ? null : 0.06 + (code * 0.26) / 255;
}
export const marsVisitKeys = ['vue-mars', 'trajet-mars', 'hauteur-mars'] as const;
export function validMarsVisit(v: unknown): v is MarsVisit {
  const p = v as Partial<MarsVisit> | null;
  return (
    !!p &&
    (p.view === 'volcan' || p.view === 'caldeira' || p.view === 'crepuscule' || p.view === 'syrtis') &&
    typeof p.trackKm === 'number' &&
    p.trackKm >= 0 &&
    p.trackKm <= (p.view === 'syrtis' ? syrtisLengthKm : 28) &&
    typeof p.heightM === 'number' &&
    p.heightM >= (p.view === 'syrtis' ? 120_000 : 250) &&
    p.heightM <= (p.view === 'syrtis' ? 1_600_000 : 5000)
  );
}
export function readMarsVisit(params: URLSearchParams): MarsVisit {
  const value = (key: string, fallback: number) =>
    params.get(key)?.trim() ? Number(params.get(key)) : fallback;
  const view = params.get('vue-mars');
  const defaults =
    view === 'syrtis' ? syrtisOverview : view === 'crepuscule' ? olympusTwilight : olympusOverview;
  const visit = {
    view,
    trackKm: value('trajet-mars', defaults.trackKm),
    heightM: value('hauteur-mars', defaults.heightM),
  };
  return validMarsVisit(visit) ? visit : defaults;
}
// Locations of the 19.2 km contour on the western wall, measured in the
// summit DTM every 0.04 degrees of latitude, starting at 18.02 N.
const rimLongitudes = [
  226.257, 226.255, 226.24, 226.223, 226.214, 226.212, 226.191, 226.173, 226.168, 226.165, 226.166, 226.178,
  226.191,
];
function unit(lon: number, lat: number): Vec3 {
  return [
    Math.cos(lon * rad) * Math.cos(lat * rad),
    Math.sin(lon * rad) * Math.cos(lat * rad),
    Math.sin(lat * rad),
  ];
}
function fromLocal(v: Vec3, axes: ReturnType<typeof planetAxes>) {
  return add3(add3(scale3(axes.zero, v[0]), scale3(axes.east, v[1])), scale3(axes.north, v[2]));
}
// Find morning light falling on the east-facing wall. The atlas opens at the
// returned UTC minute and shared visits keep their original epoch.
export function olympusMorning(day: number) {
  return marsMorning(day, 226.24, 18.26, 0.34, 0.54);
}
export function syrtisMorning(day: number, km = 0) {
  return marsMorning(day, syrtisLongitude(km), 12, 0.65, 0.82);
}
function marsMorning(day: number, longitude: number, latitude: number, low: number, high: number) {
  const local = unit(longitude, latitude),
    east = unit(longitude + 90, 0);
  for (const sign of [1, -1]) {
    for (let i = 0; i <= 150; i++) {
      const time = (Math.round(day * 1440) + sign * i * 10) / 1440;
      if (time < 0 || time > planetariumDays) break;
      const sun = normalize3(scale3(getPlanetariumState('mars', time, 'UTC').positionUa, -1));
      const axes = planetAxes('mars', time),
        elevation = dot3(fromLocal(local, axes), sun);
      if (elevation > low && elevation < high && dot3(fromLocal(east, axes), sun) > 0.5) return time;
    }
  }
  return day;
}
function westernRim(trackKm: number) {
  const latitude = 18.02 + trackKm / (3396.19 * rad);
  const step = (latitude - 18.02) / 0.04;
  const i = Math.min(Math.floor(step), rimLongitudes.length - 2);
  const rim = rimLongitudes[i] + (step - i) * (rimLongitudes[i + 1] - rimLongitudes[i]);
  return { latitude, rim };
}

// The direction of the Sun comes from the same UTC ephemeris as the
// renderer. Elevation is measured from the local horizontal. The apparent
// time of disappearance depends on the foreground DTM and camera height.
export function olympusSun(day: number, trackKm = olympusTwilight.trackKm) {
  const { latitude, rim } = westernRim(trackKm);
  const axes = planetAxes('mars', day);
  const vertical = fromLocal(unit(rim + 0.08, latitude), axes);
  const east = fromLocal(unit(rim + 90.08, 0), axes);
  const sun = normalize3(scale3(getPlanetariumState('mars', day, 'UTC').positionUa, -1));
  return {
    elevation: Math.asin(Math.max(-1, Math.min(1, dot3(vertical, sun)))) / rad,
    west: dot3(east, sun) < 0,
  };
}

export function olympusEvening(day: number) {
  const origin = Math.round(day * 1440);
  // Search both ways so the endpoints of the ephemeris remain navigable.
  // Bracket a descending crossing before refining to the shared UTC minute.
  for (let delta = 0; delta <= 1500; delta += 8) {
    for (const sign of [1, -1]) {
      const minutes = origin + sign * delta;
      if (minutes < 0 || minutes > planetariumDays * 1440) continue;
      const { elevation, west } = olympusSun(minutes / 1440);
      if (!west || Math.abs(elevation - 2.6) > 1.1) continue;
      let best = minutes,
        error = Infinity;
      for (let m = Math.max(0, minutes - 8); m <= Math.min(planetariumDays * 1440, minutes + 8); m++) {
        const difference = Math.abs(olympusSun(m / 1440).elevation - 2.6);
        if (difference < error) {
          error = difference;
          best = m;
        }
      }
      return best / 1440;
    }
  }
  return day;
}

export function marsFlightView(world: FlightWorld, day: number, visit: MarsVisit): ObserverPose {
  const { radius, position } = world.mars,
    axes = planetAxes('mars', day);
  const shape = getSolarSlopes('mars')?.shape;
  const surface = (v: Vec3, aboveM: number) =>
    scale3(fromLocal(v, axes), radius * (shape ? radiusAlong(shape, ...v) : 1) + aboveM / AU_METERS);
  let eye: Vec3,
    aim: Vec3,
    up = axes.north;
  if (visit.view === 'syrtis') {
    const lon = syrtisLongitude(visit.trackKm);
    eye = surface(unit(lon, 12), visit.heightM);
    // Look north past the nadir, bringing distant terrain into the same view.
    aim = surface(unit(lon, 12 + (0.7 * visit.heightM) / (3396190 * rad)), 0);
  } else {
    const { latitude, rim } = westernRim(visit.trackKm);
    if (visit.view === 'caldeira' || visit.view === 'crepuscule') {
      const vertical = unit(rim + 0.08, latitude);
      eye = surface(vertical, visit.heightM);
      up = fromLocal(vertical, axes);
      if (visit.view === 'crepuscule') {
        const sun = normalize3(scale3(position, -1));
        const projection = sub3(sun, scale3(up, dot3(up, sun)));
        const tangent =
          Math.hypot(...projection) > 1e-6 ? normalize3(projection) : fromLocal(unit(rim - 89.92, 0), axes);
        // Keep the horizon in the frame and the disc clear of the reticle.
        const bearing = add3(tangent, scale3(cross3(tangent, up), 0.085));
        aim = add3(eye, scale3(add3(bearing, scale3(up, 0.006)), 12000 / AU_METERS));
      } else aim = surface(unit(rim - 0.025, latitude + 0.105), 0);
    } else {
      eye = surface(unit(227.75, 17.2), 153_000);
      aim = surface(unit(226.45, 18.65), 0);
    }
  }
  const front = normalize3(sub3(eye, aim));
  const right = normalize3(cross3(up, front));
  return {
    eye: add3(position, eye),
    front,
    right,
    up: cross3(front, right),
    distance: Math.hypot(...sub3(eye, aim)),
    focalScale: visit.view === 'crepuscule' ? 2.65 : 1,
  };
}
