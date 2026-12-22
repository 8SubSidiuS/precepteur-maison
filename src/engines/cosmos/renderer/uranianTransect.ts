import { add3, cross3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { radiusAlong, type RadialShape } from './radialShape';
import rotation from './uranian-rotation.json';
import inverness from './inverness-profiles.json';
import messina from './messina-profiles.json';
import type { SolarSlopes } from './solarTerrain';
import { arielCanyons, uranianSites, uranianPlace, type ArielCanyon } from './uranianSites';

export type SurveyMoon = keyof typeof uranianSites;
const rad = Math.PI / 180;
// Great-circle cuts through the mapped sites. Lengths stay within the
// published Voyager terrain footprint. Bearings are clockwise from local north.
export const transects = {
  miranda: { halfLength: 45, course: 62, lookFrom: 235 },
  umbriel: { halfLength: 92, course: 6, lookFrom: 165 },
  ariel: { halfLength: 40, course: 175, lookFrom: 10 },
  oberon: { halfLength: 65, course: 130.15, lookFrom: 220 },
  titania: { halfLength: 90, course: 140, lookFrom: 83 },
} as const;
export const invernessTracks = inverness.tracks;
export const publishedSections = {
  miranda: { tracks: invernessTracks, firstLetter: 'A', key: 'profil-inverness' },
  titania: { tracks: messina.tracks, firstLetter: 'D', key: 'profil-messina' },
};
export function sectionsFor(id: string) {
  if (id === 'miranda' || id === 'titania') return publishedSections[id];
}
export function trackLimit(id: SurveyMoon, section?: number) {
  return sectionsFor(id) && section !== undefined ? 100 : transects[id].halfLength;
}

export function transectNormal(id: SurveyMoon, km: number, section?: number, canyon?: ArielCanyon, code?: number): Vec3 {
  const route = section === undefined ? undefined : sectionsFor(id)?.tracks[section];
  if (route) {
    const coordinates = route.coordinates;
    const t = (Math.max(-100, Math.min(100, km)) + 100) / 10;
    const i = Math.min(Math.floor(t), coordinates.length - 2);
    const at = (axis: number) => rad * (coordinates[i][axis] + (t-i) * (coordinates[i+1][axis]-coordinates[i][axis]));
    const lon = at(0), lat = at(1);
    return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  }
  const arielSite = id === 'ariel' && canyon ? arielCanyons[canyon] : undefined;
  const site = uranianPlace(id,code) ?? arielSite ?? uranianSites[id],
    lat = site.north * rad,
    lon = site.east * rad,
    course = (arielSite?.course ?? transects[id].course) * rad;
  const aim: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0],
    north = cross3(aim, east);
  const along = add3(scale3(north, Math.cos(course)), scale3(east, Math.sin(course)));
  const angle = km / rotation[id].radii[0];
  return add3(scale3(aim, Math.cos(angle)), scale3(along, Math.sin(angle)));
}
export function transectElevation(id: SurveyMoon, km: number, shape: RadialShape, canyon?: ArielCanyon, code?: number) {
  const axis = rotation[id].radii,
    n = transectNormal(id, km, undefined, canyon, code);
  const reference = 1 / Math.hypot(n[0] / axis[0], n[1] / axis[1], n[2] / axis[2]);
  return radiusAlong(shape, ...n) * axis[0] - reference;
}

// Relative brightness along the same great-circle path as the camera.
export function wundaBrightness(km: number, albedo: NonNullable<SolarSlopes['albedo']>, code?: number) {
  const [a, b, c] = transectNormal('umbriel', km, undefined, undefined, code);
  const u = (.5 + Math.atan2(b, a) / (2 * Math.PI)) * 960 - .5;
  const v = (.5 - Math.asin(c) / Math.PI) * 480 - .5;
  const x = Math.floor(u), y = Math.floor(v);
  const fx = u - x, fy = v - y;
  const at = (row: number, col: number) => albedo.values[Math.min(479, Math.max(0, row)) * 960 + (col+960)%960] * (albedo.unit ?? 1e-5) || albedo.median;
  return ((1 - fy) * ((1 - fx) * at(y, x) + fx * at(y, x + 1)) +
    fy * ((1 - fx) * at(y + 1, x) + fx * at(y + 1, x + 1))) / albedo.median;
}
