import places from './uranian-places.json';
import rotation from './uranian-rotation.json';

export type UranianMoonId = keyof typeof rotation;
export const uranianIds = Object.keys(rotation) as UranianMoonId[];
export const isUranianMoon = (value: unknown): value is UranianMoonId =>
  typeof value === 'string' && Object.hasOwn(rotation, value);
export const uranianNames = {
  miranda: 'Miranda',
  ariel: 'Ariel',
  umbriel: 'Umbriel',
  titania: 'Titania',
  oberon: 'Obéron',
};
export const uranianAlbedo = { miranda: 0.32, ariel: 0.532, umbriel: 0.259, titania: 0.347, oberon: 0.314 };
export const uranianRadius = (id: UranianMoonId) => rotation[id].radii[0] * 1000;
export const uranianSites = {
  miranda: { name: 'Inverness Corona', east: 325.7, north: -66.9 },
  umbriel: { name: 'Wunda', east: 273.6, north: -7.9 },
  // Tangent point estimated from four Voyager NAC silhouettes.
  oberon: { name: 'la montagne d’Obéron', east: 141.01, north: -23.43 },
  ariel: { name: 'Kra Chasma', east: 354.2, north: -32.1 },
  titania: { name: 'Messina Chasmata', east: 335, north: -33.3 },
} as const;
// IAU Gazetteer centres, east longitude. Courses run across the troughs.
export const arielCanyons = {
  kra: { ...uranianSites.ariel, course: 175 },
  brownie: { name: 'Brownie Chasma', east: 337.6, north: -16, course: 0 },
  kewpie: { name: 'Kewpie Chasma', east: 326.9, north: -28.3, course: 120 },
  korrigan: { name: 'Korrigan Chasma', east: 347.5, north: -27.6, course: 145 },
  pixie: { name: 'Pixie Chasma', east: 5.1, north: -20.4, course: 5 },
} as const;
export type ArielCanyon = keyof typeof arielCanyons;
export const isArielCanyon = (id: string | null): id is ArielCanyon => id !== null && Object.hasOwn(arielCanyons,id);
export const hasUranianSite = (id: string): id is keyof typeof uranianSites =>
  Object.hasOwn(uranianSites, id);
export const hasUranianRelief = (id: string): id is Exclude<UranianMoonId, 'umbriel'> =>
  hasUranianSite(id) && id !== 'umbriel';

// Approved IAU centres, in planetocentric east-positive degrees. Sources
// and importer in scripts/cosmos/prepare-uranian-sites.py.
export const uranianPlaces = places;
// Gazetteer centres with the planet above the local horizontal during the flyby.
export const uranianViewpoint = { miranda: 2704, ariel: 1570, umbriel: 6587, titania: 2824, oberon: 4521 } as const;
export function uranianPlace(id: UranianMoonId, code?: number) {
  return code ? places[id].find(p => p.code === code) : undefined;
}
