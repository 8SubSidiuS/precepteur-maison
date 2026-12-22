import { AU_METERS, DEG_TO_RAD, EARTH_MEAN_RADIUS_M, LIGHT_YEAR_METERS, M31_DISTANCE_METERS, MOON_MEAN_RADIUS_M } from '../physics/constants';
import { computeRteOffset, createDefaultFrameHierarchy, rebaseHierarchicalPosition } from '../physics/frames';
import type { FrameHierarchyState, HierarchicalPosition, Vec3 } from '../types';

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
export const subtract = (a: Vec3, b: Vec3): Vec3 => add(a, scale(b, -1));
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (v: Vec3) => Math.hypot(...v);
export const normalize = (v: Vec3) => scale(v, 1 / length(v));
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const zero: Vec3 = [0, 0, 0];
const equatorial = (raDeg: number, decDeg: number): Vec3 => {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
};

export const atlasSources = {
  directions: 'https://arxiv.org/pdf/1204.1562',
  sagittariusA: 'https://arxiv.org/abs/2212.00632',
  sagittariusMass: 'https://www.eso.org/public/news/eso2119/',
  milkyWay: 'https://science.nasa.gov/learn/basics-of-space-flight/chapter1-1/',
  andromeda: 'https://doi.org/10.1111/j.1365-2966.2004.08514.x',
  andromedaMass: 'https://science.nasa.gov/missions/hubble/hubble-finds-mysterious-disk-of-blue-stars-around-black-hole/',
  lmc: 'https://doi.org/10.1038/s41586-019-0999-4',
  smc: 'https://doi.org/10.3847/1538-4357/abbb2b',
  segue1: 'https://doi.org/10.1088/0004-637X/733/1/46',
  triangulum: 'https://science.nasa.gov/asset/hubble/triangulum-galaxy-m33-crop/',
  extinction: 'https://gea.esac.esa.int/archive/documentation/GDR3/Data_analysis/chap_cu8par/sec_cu8par_apsis/ssec_cu8par_apsis_gspphot.html',
};

// Directions J2000 from McConnachie (2012) / McConnachie et al. (2005), and ICRF3 for Sgr A*.
// Heliocentric distances rounded as in the references. Shapes/size parameters define the illustrative model.
export const atlasGalaxies = [
  { id: 'milky-way', name: 'Voie lactée', ra: 266.41681, dec: -29.00784, distanceLy: 26_600, radiusLy: 52_000, light: 1, kind: 'barred' },
  { id: 'm31', name: 'Andromède (M31)', ra: 10.6847, dec: 41.2687, distanceLy: 2_540_000, radiusLy: 90_000, light: 1.7, kind: 'spiral' },
  { id: 'm33', name: 'Triangle (M33)', ra: 23.4621, dec: 30.6602, distanceLy: 2_730_000, radiusLy: 30_000, light: 0.22, kind: 'spiral' },
  { id: 'lmc', name: 'Grand Nuage de Magellan', ra: 80.89375, dec: -69.75611, distanceLy: 162_000, radiusLy: 9_000, light: 0.07, kind: 'irregular' },
  { id: 'smc', name: 'Petit Nuage de Magellan', ra: 13.18667, dec: -72.82861, distanceLy: 204_000, radiusLy: 5_000, light: 0.025, kind: 'irregular' },
  { id: 'sagittarius', name: 'Naine du Sagittaire', ra: 283.83125, dec: -30.54528, distanceLy: 85_000, radiusLy: 6_500, light: 0.012, kind: 'dwarf' },
  // Segue 1, 23 ± 2 kpc heliocentric. Radius here encloses several half-light radii.
  { id: 'segue-1', name: 'Segue 1', ra: 151.7667, dec: 16.0819, distanceLy: 75_000, radiusLy: 260, light: 2e-8, kind: 'dwarf' },
] as const;

export type AtlasGalaxy = (typeof atlasGalaxies)[number];
export type AtlasGalaxyId = AtlasGalaxy['id'];
export type AtlasStart = 'moon' | 'milky-way' | 'local-group';
export type AtlasReference = 'moon' | 'sun' | 'milky-way' | 'local-group';
export const atlasReferences: Record<AtlasReference, string> = {
  moon: 'Lune',
  sun: 'Soleil',
  'milky-way': 'Centre de la Voie lactée',
  'local-group': 'Entre la Voie lactée et Andromède',
};

const horizonM = 10_000;
const maxZoom = Math.log10(M31_DISTANCE_METERS / horizonM);
export const atlasStops = [
  { id: 'moon', name: 'Survol lunaire', zoom: 0 },
  { id: 'earth', name: 'Terre–Lune', zoom: 4.95 },
  { id: 'sun', name: 'Système solaire', zoom: 8.55 },
  { id: 'milky-way', name: 'Voie lactée', zoom: 17.05 },
  { id: 'local-group', name: 'Groupe local', zoom: maxZoom },
] as const;
export const atlasZoomMax = maxZoom;

/** Crossfade from roughly 1 to 33 light-years from the Sun. */
export const atlasGalaxyWeight = (zoom: number) => smooth(12, 13.5, zoom);

export const atlasMoon = { frame: 'body', anchorId: 'moon', localPosM: zero } as const;
export const atlasSun = { frame: 'body', anchorId: 'sun', localPosM: zero } as const;
export const galaxyOrigin = (id: AtlasGalaxyId): HierarchicalPosition => ({ frame: 'galaxy', anchorId: id, localPosM: zero });

export function createAtlasHierarchy(solarPositionsM?: Readonly<Record<string, Vec3>>): FrameHierarchyState {
  const earth: Vec3 = [0, -AU_METERS, 0];
  const positions = solarPositionsM?.moon && solarPositionsM.earth ? solarPositionsM : {
    sun: zero, earth, moon: add(earth, [-290_000_000, 250_000_000, 18_000_000]),
  };
  const sun = positions.sun ?? zero;
  const bodies = Object.fromEntries(Object.entries(positions).map(([id, position]) => [id, subtract(position, sun)]));
  const base = createDefaultFrameHierarchy({ ...bodies, sun: zero });
  return {
    ...base,
    galaxiesInLocalGroupM: Object.fromEntries(atlasGalaxies.map(({ id, ra, dec, distanceLy }) => [
      id, id === 'milky-way' ? zero : add(base.solarSystemInGalaxyM, scale(equatorial(ra, dec), distanceLy * LIGHT_YEAR_METERS)),
    ])),
  };
}

export function atlasReferencePosition(reference: AtlasReference, hierarchy: FrameHierarchyState): HierarchicalPosition {
  switch (reference) {
    case 'moon': return atlasMoon;
    case 'sun': return atlasSun;
    case 'milky-way': return galaxyOrigin('milky-way');
    case 'local-group': return {
      frame: 'local-group',
      localPosM: scale(hierarchy.galaxiesInLocalGroupM?.m31 ?? zero, 0.5),
    };
  }
}

const lunarDirection = normalize([0.2, -0.3, 1]);
const galacticNorth = equatorial(192.85948, 27.12825);
const groupRight = normalize(equatorial(10.6847, 41.2687));
const groupBehind = normalize(cross(groupRight, galacticNorth));
const galaxyDirection = normalize(add(galacticNorth, scale(groupBehind, 0.8)));
const groupDirection = normalize(add(groupBehind, scale(galacticNorth, 0.12)));

export interface AtlasCamera {
  zoom: number;
  eye: HierarchicalPosition;
  scaleM: number;
  backward: Vec3;
  right: Vec3;
  up: Vec3;
}

export function atlasCamera(value: number, hierarchy: FrameHierarchyState, azimuth = 0, elevation = 0): AtlasCamera {
  const zoom = clamp(value, 0, maxZoom);
  const scaleM = zoom === 0 ? horizonM : 10 ** (4 + zoom);
  const solarWeight = smooth(6.7, 8.08, zoom);
  const galaxyWeight = smooth(15.9, 16.75, zoom);
  const groupWeight = smooth(17.7, maxZoom, zoom);
  const frame = zoom < 6.7 ? 'body' : zoom < 15.9 ? 'solar-system' : zoom < 17.7 ? 'galaxy' : 'local-group';
  const anchor = frame === 'body' ? 'moon' : frame === 'galaxy' ? 'milky-way' : undefined;
  const weights = [1 - solarWeight, solarWeight * (1 - galaxyWeight), galaxyWeight * (1 - groupWeight), groupWeight];
  const references: AtlasReference[] = ['moon', 'sun', 'milky-way', 'local-group'];
  const target = weights.reduce<Vec3>((result, weight, i) => {
    if (weight === 0) return result;
    const origin = atlasReferencePosition(references[i], hierarchy);
    return add(result, scale(rebaseHierarchicalPosition(origin, frame, anchor, hierarchy).localPosM, weight));
  }, zero);
  const mix = (a: Vec3, b: Vec3, t: number) => normalize(add(scale(a, 1 - t), scale(b, t)));
  let backward = mix(mix(lunarDirection, galaxyDirection, galaxyWeight), groupDirection, groupWeight);
  let right = normalize(cross(mix([0, 1, 0], galacticNorth, galaxyWeight), backward));
  backward = normalize(add(scale(backward, Math.cos(azimuth)), scale(right, Math.sin(azimuth))));
  right = normalize(cross(mix([0, 1, 0], galacticNorth, galaxyWeight), backward));
  const upBeforePitch = cross(backward, right);
  backward = normalize(add(scale(backward, Math.cos(elevation)), scale(upBeforePitch, Math.sin(elevation))));
  return {
    zoom, scaleM, backward, right, up: cross(backward, right),
    eye: { frame, anchorId: anchor, localPosM: add(target, scale(backward, scaleM + MOON_MEAN_RADIUS_M * (1 - solarWeight))) },
  };
}

export function atlasRelative(camera: AtlasCamera, position: HierarchicalPosition, hierarchy: FrameHierarchyState): Vec3 {
  return atlasAxes(camera, computeRteOffset(camera.eye, position, hierarchy).deltaM);
}

export function atlasAxes(camera: AtlasCamera, deltaM: Vec3): Vec3 {
  return [dot(deltaM, camera.right), dot(deltaM, camera.up), -dot(deltaM, camera.backward)];
}

export const atlasFocal = (width: number, height: number) => Math.max(Math.min(width, height) * 0.90, height * 0.5);

export function atlasProject([x, y, depth]: Vec3, width: number, height: number) {
  if (depth <= 0) return null;
  const f = atlasFocal(width, height) / depth;
  return { x: width / 2 + f * x, y: height / 2 - f * y, depth, pixelsPerMeter: f };
}

export const atlasBodies = [
  { id: 'moon', name: 'Lune', radius: MOON_MEAN_RADIUS_M, color: '#a9a69f' },
  { id: 'earth', name: 'Terre', radius: EARTH_MEAN_RADIUS_M, color: '#397fb1' },
  { id: 'sun', name: 'Soleil', radius: 695_700_000, color: '#ffd691' },
] as const;

export function describeAtlasDistance(meters: number): string {
  const format = (value: number) => value.toLocaleString('fr-FR', { maximumSignificantDigits: 4 });
  if (meters < 1000) return `${format(meters)} m`;
  const km = meters / 1000;
  if (km < 1e6) return `${format(km)} km`;
  if (km < 1e9) return `${format(km / 1e6)} ${km < 2e6 ? 'million' : 'millions'} de km`;
  if (meters < 0.1 * LIGHT_YEAR_METERS) return `${format(km / 1e9)} ${km < 2e9 ? 'milliard' : 'milliards'} de km`;
  const ly = meters / LIGHT_YEAR_METERS;
  if (ly < 1_000_000) return `${format(ly)} ${ly < 2 ? 'année-lumière' : 'années-lumière'}`;
  return `${format(ly / 1_000_000)} ${ly < 2_000_000 ? 'million' : 'millions'} d’années-lumière`;
}
