import { barAngle, sampleMilkyWayArm } from './milky-way-arms';
import type { FrameHierarchyState, Vec3 } from '../types';
import { DEG_TO_RAD, LIGHT_YEAR_METERS } from '../physics/constants';
import {
  add, atlasAxes, atlasGalaxies, atlasGalaxyWeight, atlasProject, atlasRelative, clamp, cross, dot,
  galaxyOrigin, length, normalize, scale, subtract, type AtlasCamera, type AtlasGalaxy,
} from './atlas';

const TAU = Math.PI * 2;
export type Population = 'bulge' | 'disk' | 'arms' | 'gas' | 'core';
export type AtlasQuality = 'standard' | 'detailed';

const populationLight: Record<Population, number> = { bulge: 0.28, disk: 0.28, arms: 0.32, gas: 0.09, core: 0.03 };
const colors: Record<Population, Vec3> = {
  bulge: [1, 0.74, 0.49], disk: [0.91, 0.86, 0.80], arms: [0.60, 0.77, 1], gas: [1, 0.35, 0.48], core: [1, 0.89, 0.73],
};
const counts: Record<Population, number> = { bulge: 400, disk: 780, arms: 1000, gas: 360, core: 32 };
// Each tracer represents unresolved sources. Smooth the diffuse light of the old disk
// and bulge over a larger footprint than the knots of young stars in the arms.
// projectAtlasClouds normalizes by the footprint area, preserving each tracer’s flux.
const scatter: Record<Population, number> = { bulge: 0.09, disk: 0.115, arms: 0.038, gas: 0.055, core: 0.016 };

export function seededAtlasRandom(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return (n + 0.5) / 4294967296;
  };
}

interface Tracer {
  point: Vec3;
  flux: number;
  color: Vec3;
  spread: number;
}

// Arm ridges shared by the atlas populations and the volumetric flight renderer.
export function galaxyArmAngle(galaxy:AtlasGalaxy,radius:number) {
  return (galaxy.id==='m31'?3.25:2.8)*Math.log((radius+.10)/.38);
}
function samplePoint(population: Population, galaxy: AtlasGalaxy, i: number, random: () => number): Vec3 {
  const noise = () => random() + random() + random() + random() - 2;
  const angle = random() * TAU;
  if (population === 'bulge' || population === 'core') {
    const central = population === 'core';
    const radius = -Math.log(random()) * (central ? 0.008 : 0.107);
    const z = 2 * random() - 1;
    const r = Math.sqrt(1 - z * z) * radius;
    return [r * Math.cos(angle), r * Math.sin(angle) * (galaxy.kind === 'barred' ? 0.47 : 0.70), z * radius * 0.58];
  }
  if (galaxy.kind === 'dwarf') {
    return [noise() * 0.52, noise() * 0.19, noise() * 0.25];
  }
  if (galaxy.kind === 'irregular') {
    const knot = i % 5;
    const radius = 0.12 + 0.09 * knot;
    const knotAngle = knot * 2.31;
    return [radius * Math.cos(knotAngle) + 0.33 * noise(), radius * Math.sin(knotAngle) + 0.25 * noise(), noise() * 0.12];
  }
  if (population === 'disk') {
    const radius = Math.min(1.26, -Math.log(random() * random()) * 0.21);
    return [radius * Math.cos(angle), radius * Math.sin(angle), 0.056 * noise()];
  }
  if (galaxy.id === 'milky-way') return sampleMilkyWayArm(random, population === 'gas');
  const arms = 2;
  const radius = 0.15 + 0.95 * random() ** 1.48;
  const ridge = (i % arms) * TAU / arms + galaxyArmAngle(galaxy,radius);
  const theta = ridge-.15*Math.sin(3*ridge+.8)+noise()*(population==='gas'?.14:.25);
  return [radius * Math.cos(theta), radius * Math.sin(theta), 0.041 * noise()];
}

export function sampleAtlasPopulation(galaxy: AtlasGalaxy, population: Population, count: number): readonly Tracer[] {
  if (!Number.isInteger(count) || count <= 0) throw new RangeError('Effectif de traceurs invalide');
  const random = seededAtlasRandom(1912 + atlasGalaxies.indexOf(galaxy) * 1519 + population.charCodeAt(0) * 127);
  const tracers = Array.from({ length: count }, (_, i) => ({
    point: samplePoint(population, galaxy, i, random),
    flux: 0.27 + 2.19 * random() ** 5,
    color: scale(colors[population], 0.87 + 0.26 * random()),
    spread: scatter[population] * (0.7 + random() * 0.8),
  }));
  const weightedLuminosity = tracers.reduce((sum, tracer) => sum + tracer.flux, 0);
  const normalized = galaxy.light * populationLight[population] / weightedLuminosity;
  return tracers.map((tracer) => ({ ...tracer, flux: tracer.flux * normalized }));
}

export const attenuateAtlasLight = (flux: number, opticalDepth: number) => flux * Math.exp(-opticalDepth);
export const idealDustSheet = (flux: number, sourceDepth: number, dustDepth: number, tau: number) =>
  attenuateAtlasLight(flux, sourceDepth > dustDepth ? tau : 0);

/** Optical depth in the local disk frame (radius units). Integrate only the eye-to-emitter segment. */
export function atlasDustOpticalDepth(eye: Vec3, emitter: Vec3): number {
  const delta = subtract(emitter, eye);
  const pathLength = length(delta);
  const h = 0.042;
  let a = 0;
  let b = 1;
  if (Math.abs(delta[2]) > 1e-12) {
    const t1 = (-h - eye[2]) / delta[2];
    const t2 = (h - eye[2]) / delta[2];
    a = clamp(Math.min(t1, t2));
    b = clamp(Math.max(t1, t2));
  } else if (Math.abs(eye[2]) >= h) return 0;
  const cylinderRadius = 1.35;
  const directionSquared = delta[0] ** 2 + delta[1] ** 2;
  const impact = eye[0] * delta[0] + eye[1] * delta[1];
  const startRadiusSquared = eye[0] ** 2 + eye[1] ** 2;
  if (directionSquared > 1e-15) {
    const discriminant = impact ** 2 - directionSquared * (startRadiusSquared - cylinderRadius ** 2);
    if (discriminant <= 0) return 0;
    const root = Math.sqrt(discriminant);
    a = Math.max(a, (-impact - root) / directionSquared);
    b = Math.min(b, (-impact + root) / directionSquared);
  } else if (startRadiusSquared >= cylinderRadius ** 2) return 0;
  if (b <= a) return 0;
  // Integrate a bounded dust layer. Four midpoint samples resolve the smooth vertical profile.
  const step = (b - a) / 4;
  let density = 0;
  for (let i = 0; i < 4; i++) {
    const t = a + (i + 0.5) * step;
    const x = eye[0] + t * delta[0];
    const y = eye[1] + t * delta[1];
    const z = eye[2] + t * delta[2];
    const radius = Math.hypot(x, y);
    const lane = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(4 * Math.atan2(y, x) - 14 * Math.log(0.22 + radius))) ** 3;
    density += Math.max(0, 1 - (z / h) ** 2) * Math.exp(-2.5 * radius) * lane;
  }
  return Math.min(pathLength * step * density * 67, 22);
}

// J2000 Galactic north. For external galaxies we tilt the plate by its sky inclination.
// Position angle east of north, e.g. M31 ≈ 38°, inclination ≈ 77° (de Vaucouleurs geometry).
const galacticNorth = normalize([-0.86766615, -0.19807637, 0.45598378]);
export const andromedaDiskReference = 'https://arxiv.org/abs/0909.3846';

export function galaxyBasis(galaxy: AtlasGalaxy) {
  const ra = galaxy.ra * DEG_TO_RAD;
  const dec = galaxy.dec * DEG_TO_RAD;
  const toward: Vec3 = [Math.cos(ra) * Math.cos(dec), Math.sin(ra) * Math.cos(dec), Math.sin(dec)];
  if (galaxy.id === 'milky-way') {
    const sun = normalize(subtract(scale(toward, -1), scale(galacticNorth, -dot(toward, galacticNorth))));
    const rotation = cross(sun, galacticNorth);
    const x = add(scale(sun, Math.cos(barAngle)), scale(rotation, Math.sin(barAngle)));
    return [x, cross(galacticNorth, x), galacticNorth] as const;
  }
  const east: Vec3 = [-Math.sin(ra), Math.cos(ra), 0];
  const north = cross(toward, east);
  const angle = (galaxy.id === 'm31' ? 38 : galaxy.id === 'm33' ? 23 : 55) * DEG_TO_RAD;
  const inclination = (galaxy.id === 'm31' ? 77 : galaxy.id === 'm33' ? 54 : 35) * DEG_TO_RAD;
  const x = add(scale(north, Math.cos(angle)), scale(east, Math.sin(angle)));
  // On M31 the projected northwest minor axis is nearer the Sun (Iye & Yagi 2024).
  const depth = galaxy.id === 'm31' ? -Math.sin(inclination) : Math.sin(inclination);
  const y = add(scale(cross(toward, x), Math.cos(inclination)), scale(toward, depth));
  return [x, y, cross(x, y)] as const;
}

const populations = Object.keys(populationLight) as Population[];
export interface AtlasCloud {
  galaxy: AtlasGalaxy;
  basis: readonly [Vec3, Vec3, Vec3];
  tracers: readonly Tracer[];
}

export function buildAtlasClouds(quality: AtlasQuality): readonly AtlasCloud[] {
  return atlasGalaxies.map((galaxy) => ({
    galaxy,
    basis: galaxyBasis(galaxy),
    tracers: populations.flatMap((population) => {
      if (population === 'core' && galaxy.id !== 'milky-way' && galaxy.id !== 'm31') return [];
      if (population === 'gas' && galaxy.kind === 'dwarf') return [];
      const sizeFactor = galaxy.kind === 'irregular' ? 0.42 : galaxy.kind === 'dwarf' ? 0.22 : 1;
      const count = Math.max(1, Math.round(counts[population] * sizeFactor)) * (quality === 'detailed' ? 2 : 1);
      return sampleAtlasPopulation(galaxy, population, count);
    }),
  }));
}

export interface AtlasLight {
  x: number;
  y: number;
  radius: number;
  /** RGB pre-exposure, divided by the Gaussian support area for a flux-preserving splat. */
  radiance: Vec3;
  reverseDepth: number;
}

export function atlasKernel(squaredRadius: number) {
  return squaredRadius >= 1 ? 0 : Math.exp(-5 * squaredRadius) - Math.exp(-5);
}

/** The footprint integrates to one over the pixel grid, including sub-pixel center offsets. */
export function atlasKernelArea(radius: number, x: number, y: number) {
  const invRadiusSquared = 1 / (radius * radius);
  if (radius >= 4) return Math.PI * radius * radius * ((1 - Math.exp(-5)) / 5 - Math.exp(-5));
  let sum = 0;
  for (let j = Math.floor(y - radius); j < Math.ceil(y + radius); j++) {
    for (let i = Math.floor(x - radius); i < Math.ceil(x + radius); i++) {
      sum += atlasKernel(((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) * invRadiusSquared);
    }
  }
  return sum;
}

export function projectAtlasClouds(
  camera: AtlasCamera, hierarchy: FrameHierarchyState, width: number, height: number,
  clouds: readonly AtlasCloud[], dust: boolean,
): AtlasLight[] {
  const lights: AtlasLight[] = [];
  const weight = atlasGalaxyWeight(camera.zoom);
  if (weight === 0) return lights;
  for (const { galaxy, basis, tracers } of clouds) {
    const relative = atlasRelative(camera, galaxyOrigin(galaxy.id), hierarchy);
    const radiusM = galaxy.radiusLy * LIGHT_YEAR_METERS;
    if (relative[2] <= -radiusM * 2) continue;
    const [x, y, z] = basis.map((axis) => atlasAxes(camera, scale(axis, radiusM)));
    const eyeInDisk: Vec3 = [-dot(relative, x) / radiusM ** 2, -dot(relative, y) / radiusM ** 2, -dot(relative, z) / radiusM ** 2];
    // A scale-dependent, shared exposure keeps resolved surface brightness legible while zooming.
    // The relative flux of individual elements still follows their camera distance.
    const exposureDistance = Math.max(camera.scaleM, radiusM * 0.33);
    const referencePixels = Math.min(width, height) * 0.2;
    for (const tracer of tracers) {
      const [u, v, w] = tracer.point;
      const sightline = add(relative, add(scale(x, u), add(scale(y, v), scale(z, w))));
      if (sightline[2] < camera.scaleM * 0.001) continue;
      const p = atlasProject(sightline, width, height);
      if (!p) continue;
      const radius = clamp(tracer.spread * radiusM * p.pixelsPerMeter, 1.1, 38);
      if (p.x < -radius || p.x > width + radius || p.y < -radius || p.y > height + radius) continue;
      const opticalDepth = dust && galaxy.kind !== 'dwarf' ? atlasDustOpticalDepth(eyeInDisk, tracer.point) : 0;
      const travel = length(sightline);
      const flux = attenuateAtlasLight(tracer.flux, opticalDepth);
      const gain = weight * (exposureDistance / travel) ** 2 * referencePixels ** 2;
      lights.push({
        x: p.x, y: p.y, radius,
        radiance: scale(tracer.color, flux * gain / atlasKernelArea(radius, p.x, p.y)),
        reverseDepth: camera.scaleM * 0.001 / p.depth,
      });
    }
  }
  return lights;
}
