import type { Vec3 } from '../types';
// Thomas et al. (1998), equilibrium ellipsoid fitted to the Galileo limb profiles.
export const ioAxesKm = [1829.7, 1819.2, 1815.8] as const;
// Mean radii from JPL Solar System Dynamics.
export const galilean = {
  io: {
    name: 'Io',
    rgb: [210, 172, 103],
    radiusKm: 1821.49,
    period: 1.769,
    clue: 'Cherche les plaines jaunes, couvertes de soufre. Beaucoup de taches sombres sont des volcans.',
  },
  europa: {
    name: 'Europe',
    rgb: [206, 193, 160],
    radiusKm: 1560.8,
    period: 3.551,
    clue: 'Suis les longues lignes brunes : ce sont des fentes dans la glace qui couvre cette lune.',
  },
  ganymede: {
    name: 'Ganymède',
    rgb: [135, 123, 108],
    radiusKm: 2631.2,
    period: 7.155,
    clue: 'Compare les régions sombres, pleines de cratères, et les régions claires, creusées de longs sillons.',
  },
  callisto: {
    name: 'Callisto',
    rgb: [104, 95, 85],
    radiusKm: 2410.3,
    period: 16.689,
    clue: 'Cherche les taches claires sur ce sol très ancien et sombre. Elles marquent des chocs avec des objets venus de l’espace.',
  },
} as const;
export type MoonId = keyof typeof galilean;
export const moonIds = Object.keys(galilean) as MoonId[];
export function isMoon(id: string): id is MoonId {
  return Object.hasOwn(galilean, id);
}

// IAU Gazetteer, planetographic latitudes and west-positive longitudes.
// The renderer treats the moons as spheres with their measured mean radii.
export const moonSites = {
  io: {
    name: 'Loki Patera',
    slug: 'loki',
    featureId: 3459,
    lat: 12.97,
    west: 308.8,
    diameter: 227.79,
    clue: 'Loki est un grand creux volcanique. Cherche l’île claire au milieu de son fond sombre.',
  },
  europa: {
    name: 'Tyre',
    slug: 'tyre',
    featureId: 6170,
    lat: 33.6,
    west: 146.6,
    diameter: 149,
    clue: 'Un choc a brisé la glace ici, il y a très longtemps. Suis les fentes en forme d’anneaux autour de son centre.',
  },
  ganymede: {
    name: 'Osiris',
    slug: 'osiris',
    featureId: 4509,
    lat: -38,
    west: 166.31,
    diameter: 107,
    clue: 'Suis les traînées claires qui partent du cratère. Le choc a projeté cette glace tout autour.',
  },
  callisto: {
    name: 'Valhalla',
    slug: 'valhalla',
    featureId: 6284,
    lat: 14.7,
    west: 56,
    diameter: 3000,
    clue: 'Pars du centre clair et avance vers l’extérieur. Tu croises de grands anneaux, les uns après les autres.',
  },
} as const;
export function siteAxes(id: MoonId) {
  const site = moonSites[id],
    lat = (site.lat * Math.PI) / 180,
    lon = (-site.west * Math.PI) / 180;
  const cl = Math.cos(lat),
    sl = Math.sin(lat),
    ca = Math.cos(lon),
    sa = Math.sin(lon);
  const center: Vec3 = [cl * ca, cl * sa, sl],
    east: Vec3 = [-sa, ca, 0],
    north: Vec3 = [-sl * ca, -sl * sa, cl];
  return { center, east, north, angularRadius: site.diameter / (2 * galilean[id].radiusKm) };
}
