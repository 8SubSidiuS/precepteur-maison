import { fibreLandmark } from './dustFibres';
import { globuleFrame } from './molecularGlobules';
import { cloudLamp, ridgeVariant } from './ionizedGas';
import { wallLandmark } from './cloudWall';
import { add3, scale3, normalize3 } from '../physics/ephemeris';
import { diskOffset, galacticBodies, type flightCamera } from './planetFlight';
import { measuredNurseries, cygnusNursery } from './measuredNurseries';
import { dr21CloudFraction } from './dr21Ridge';
import { diskWarp } from './galaxyDisk';
import { spurNurseries } from './spiralSpurs';
import { sampleAtlasPopulation, seededAtlasRandom } from '../galaxies/atlas-populations';
import type { AtlasGalaxy, AtlasGalaxyId } from '../galaxies/atlas';
import type { Vec3 } from '../types';

export interface StellarNursery {
  center: Vec3;
  radius: number;
  seed: number;
}
const catalogs = new Map<AtlasGalaxyId, StellarNursery[]>();

/** Star-forming complexes. The gas and young stars share the same sites
 * in disk coordinates. The sparse old satellites have no star-forming layer. */
export function stellarNurseries(galaxy: AtlasGalaxy) {
  const cached = catalogs.get(galaxy.id);
  if (cached) return cached;
  const rng = seededAtlasRandom(Math.round(galaxy.ra * 3709));
  const complexes =
    galaxy.kind === 'dwarf'
      ? []
      : sampleAtlasPopulation(galaxy, 'gas', galaxy.kind === 'irregular' ? 82 : 264).map(({ point }) => ({
          center: [point[0], point[1], point[2] * 0.32] as Vec3,
          radius: (0.0035 + 0.011 * rng() ** 2) * (galaxy.kind === 'irregular' ? 1.8 : 1),
          seed: Math.floor(rng() * 0x7fffffff),
        }));
  complexes.push(...spurNurseries(galaxy));
  for (const site of complexes) {
    const [x, y, z] = site.center;
    site.center = [x, y, z + diskWarp(galaxy.id, x, y)];
  }
  // These positions already include the measured height above the disk.
  if (galaxy.id === 'milky-way') complexes.push(...measuredNurseries);
  catalogs.set(galaxy.id, complexes);
  return complexes;
}

/** Reproducible, off-centre destination for the accessible close-up control. */
export function nurseryToVisit(galaxy: AtlasGalaxy) {
  let best: StellarNursery | null = null;
  for (const site of stellarNurseries(galaxy)) {
    const radius = Math.hypot(site.center[0], site.center[1]);
    if (radius > 0.26 && radius < 0.65 && (!best || site.radius > best.radius)) best = site;
  }
  return best;
}

interface NurseryCloud {
  center: Vec3;
  radius: number;
  variant: number;
}
const clouds = new WeakMap<StellarNursery, NurseryCloud[]>();

export function nurseryClouds(site: StellarNursery) {
  const cached = clouds.get(site);
  if (cached) return cached;
  const random = seededAtlasRandom(site.seed),
    ridge = site === cygnusNursery;
  const parts = Array.from({ length: ridge ? 1 : 5 }, (_, i) => {
    const offset = i === 0 ? 0 : site.radius;
    const center: Vec3 = [
      site.center[0] + (random() - 0.5) * offset * 2,
      site.center[1] + (random() - 0.5) * offset * 1.7,
      site.center[2] + (random() - 0.5) * offset * 0.7,
    ];
    const radius = site.radius * (i === 0 ? dr21CloudFraction : 0.23 + 0.42 * random());
    return { center, radius, variant: ridge ? ridgeVariant : Math.floor(random() * 31) };
  });
  clouds.set(site, parts);
  return parts;
}
export function nurseryWallView(id: AtlasGalaxyId, site: StellarNursery) {
  const cloud = nurseryClouds(site)[0];
  const landmark = wallLandmark(cloud.variant, cloudLamp(cloud.variant));
  const offset = diskOffset(id, add3(cloud.center, scale3(landmark.center, cloud.radius)));
  const direction = normalize3(diskOffset(id, landmark.eye));
  const radius = cloud.radius * galacticBodies[id].radius;
  return {
    offset,
    distance: radius * 0.63,
    yaw: Math.atan2(direction[1], direction[0]) + (site === cygnusNursery ? 0.28 : 0),
    pitch: Math.asin(direction[2]) + (site === cygnusNursery ? 0.63 : 0),
  };
}

export function nurseryFibreLengthAu(id: AtlasGalaxyId, site: StellarNursery, length: number) {
  const cloud = nurseryClouds(site)[0];
  return length * globuleFrame(cloud.variant).radius * cloud.radius * galacticBodies[id].radius;
}

export function nurseryFibreOffset(id: AtlasGalaxyId, site: StellarNursery, point: Vec3): Vec3 {
  const cloud = nurseryClouds(site)[0],
    frame = globuleFrame(cloud.variant);
  const [a, b, c] = frame.axes;
  const local = add3(scale3(a, point[0]), add3(scale3(b, point[1]), scale3(c, point[2])));
  const region = add3(cloudLamp(cloud.variant), add3(frame.offset, scale3(local, frame.radius)));
  return diskOffset(id, add3(cloud.center, scale3(region, cloud.radius)));
}

/** Both framings use the same physical point. Camera orientation stays independent of the branch tangent. */
export function nurseryDustView(
  id: AtlasGalaxyId,
  site: StellarNursery,
  followFilament = false,
  point = fibreLandmark,
) {
  const cloud = nurseryClouds(site)[0],
    frame = globuleFrame(cloud.variant);
  const [a, b, c] = frame.axes;
  const vector = (v: Vec3) => add3(scale3(a, v[0]), add3(scale3(b, v[1]), scale3(c, v[2])));
  const offset = nurseryFibreOffset(id, site, point);
  const wideDR21 = !followFilament && site === cygnusNursery;
  const direction = normalize3(
    diskOffset(
      id,
      vector(followFilament ? [0.045, -1, -0.045] : wideDR21 ? [0.86, 0.44, 0.72] : [0.53, -1, -0.18]),
    ),
  );
  return {
    offset,
    distance: (followFilament ? 0.64 : 2.08) * frame.radius * cloud.radius * galacticBodies[id].radius,
    yaw: Math.atan2(direction[1], direction[0]) + (wideDR21 ? 2.09 : 0),
    pitch: Math.asin(direction[2]) + (wideDR21 ? 0.69 : 0),
  };
}
/** Once a cloud is resolved, a tap on its central projected area follows
 * the cloud itself, including its actual height above the galactic mid-plane. */
export function pickNursery(id: AtlasGalaxyId, camera: ReturnType<typeof flightCamera>, x: number, y: number) {
  const body = galacticBodies[id];
  let hit: StellarNursery | null = null,
    nearest = Infinity;
  for (const site of stellarNurseries(body.galaxy)) {
    const p = camera.body(add3(body.position, diskOffset(id, site.center)));
    if (!p || p.depth >= nearest) continue;
    const r = site.radius * body.radius;
    const px = (camera.focal * r) / p.depth;
    if (p.depth < 1.2 * r || px < 10 || Math.hypot(x - p.x, y - p.y) > 0.7 * px) continue;
    hit = site;
    nearest = p.depth;
  }
  return hit;
}
