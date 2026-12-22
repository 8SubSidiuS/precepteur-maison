import type {CrabLens,CrabSurvey,CrabBand} from './crabSurvey';
import { drawGlobuleFilaments } from './globuleFilaments';
import { fibreDetailWeight } from './dustFibres';
import {
  globuleFrame,
  globuleTransmission,
  type DustSegment,
  type GlobuleTransmission,
} from './molecularGlobules';
import { drawIlluminatedRims } from './illuminatedRims';
import { crabNebula, drawCrabGas } from './crabNebula';
import { sub3 } from '../physics/ephemeris';
import { diskWarp, spiralStarlight } from './galaxyDisk';
import { atlasDustOpticalDepth, sampleAtlasPopulation, seededAtlasRandom } from '../galaxies/atlas-populations';
import type { AtlasGalaxy, AtlasGalaxyId } from '../galaxies/atlas';
import type { Vec3 } from '../types';
import { herculesCluster, herculesMembers } from './herculesCluster';
import { cygnusNursery } from './measuredNurseries';
import { cloudLamp, cloudInteriorWeight, cloudWallWeight, embeddedTransmission, ionizedCloud } from './ionizedGas';
import { stellarNurseries, nurseryClouds } from './galaxyRegions';

export interface DiskView {
  eye: Vec3;
  right: Vec3;
  up: Vec3;
  front: Vec3;
  cx: number;
  cy: number;
  focal: number;
  width: number;
  height: number;
  /** Raster pixels per CSS pixel. */
  pixelRatio: number;
  crabBand?:CrabBand;
  painter?: {
    crab?(view:CrabLens,survey:CrabSurvey,gain:number,band:CrabBand):void;
    foreground(): void;
    gas(
      left: number,
      top: number,
      right: number,
      bottom: number,
      mx: number,
      my: number,
      mz: number,
      ux: number,
      uy: number,
      uz: number,
      color: Vec3,
      shadow?: DustSegment | null,
    ): void;
    star(x: number, y: number, power: number, color: Vec3, shadow?: DustSegment | null): void;
    cloud(
      left: number,
      top: number,
      right: number,
      bottom: number,
      x: number,
      y: number,
      z: number,
      variant: number,
      gain: number,
      radius: number,
      visibility: number,
    ): void;
  };
}
type Point = { x: number; y: number; depth: number; scale: number };
function project(v: DiskView, p: Vec3): Point | null {
  const x = p[0] - v.eye[0],
    y = p[1] - v.eye[1],
    z = p[2] - v.eye[2];
  const depth = -(x * v.front[0] + y * v.front[1] + z * v.front[2]);
  if (depth <= 0.00001) return null;
  const scale = v.focal / depth;
  return {
    x: v.cx + scale * (x * v.right[0] + y * v.right[1] + z * v.right[2]),
    y: v.cy - scale * (x * v.up[0] + y * v.up[1] + z * v.up[2]),
    depth,
    scale,
  };
}
function visible(p: Point, v: DiskView, margin: number) {
  return p.x >= -margin && p.y >= -margin && p.x < v.width + margin && p.y < v.height + margin;
}
const warm: Vec3 = [1, 0.66, 0.42],
  gold: Vec3 = [1, 0.86, 0.68],
  white: Vec3 = [0.93, 0.95, 1],
  blue: Vec3 = [0.54, 0.74, 1];
interface Star {
  p: Vec3;
  power: number;
  color: Vec3;
  spread: number;
  seed: number;
}
const populations = new Map<AtlasGalaxyId, Star[]>();
function stellarGroups(galaxy: AtlasGalaxy) {
  const cached = populations.get(galaxy.id);
  if (cached) return cached;
  const rng = seededAtlasRandom(Math.round(galaxy.ra * 6329) + 33);
  const dwarf = galaxy.kind === 'dwarf',
    sparse = galaxy.id === 'segue-1';
  const groups: Star[] = [];
  for (const [family, count] of [
    ['disk', sparse ? 250 : dwarf ? 1400 : 6200],
    ['bulge', sparse ? 35 : dwarf ? 190 : galaxy.id === 'm33' ? 230 : 3100],
    ['arms', dwarf ? 0 : 5400],
  ] as const) {
    if (!count) continue;
    for (const s of sampleAtlasPopulation(
      galaxy,
      galaxy.id === 'm33' && family === 'bulge' ? 'core' : family,
      count,
    )) {
      const tone = rng(),
        power = rng();
      const [x, y, z] = s.point;
      const inDisk = galaxy.kind === 'barred' || galaxy.kind === 'spiral';
      const height = family === 'arms' ? 0.53 : family === 'disk' && tone < 0.21 ? 1.7 : 1;
      const p: Vec3 = inDisk && family !== 'bulge' ? [x, y, z * height + diskWarp(galaxy.id, x, y)] : s.point;
      groups.push({
        p,
        color: family === 'arms' ? (tone < 0.74 ? blue : white) : tone < 0.22 ? warm : tone < 0.77 ? gold : white,
        power: 0.032 + 0.4 * power ** 3 + 1.2 * power ** 16,
        spread: (family === 'bulge' ? 0.0018 : 0.005) * (0.55 + rng()),
        seed: (rng() * 4294967296) >>> 0,
      });
    }
  }
  populations.set(galaxy.id, groups);
  return groups;
}
/** Deposit a subpixel stellar image in linear light with an energy-normalized
 * Gaussian core and broad Moffat wings. More of the wings rise above the background for bright stars. */
function starImage(
  light: Float32Array,
  v: DiskView,
  p: Point,
  flux: number,
  tone: Vec3,
  shadow?: DustSegment | null,
) {
  if (flux < 0.008 || !visible(p, v, 10 * v.pixelRatio)) return;
  if (v.painter) {
    v.painter.star(p.x, p.y, flux, tone, shadow);
    return;
  }
  const ratio = v.pixelRatio,
    brightness = Math.min(85, flux);
  const sigma = Math.max(0.54, ratio * (0.45 + 0.19 * Math.min(2, Math.sqrt(brightness))));
  const wing = 0.17 * Math.min(1, brightness / 4);
  const halo = 3.3 * sigma,
    invHalo = 1 / (halo * halo);
  const radius = Math.ceil(sigma * Math.min(11, 2.6 + 1.45 * Math.sqrt(brightness))),
    ix = Math.floor(p.x),
    iy = Math.floor(p.y);
  const inv = 0.5 / (sigma * sigma),
    gain = (brightness * ratio * ratio) / Math.PI;
  for (let y = Math.max(0, iy - radius); y <= Math.min(v.height - 1, iy + radius); y++) {
    const yy = (y + 0.5 - p.y) ** 2;
    for (let x = Math.max(0, ix - radius); x <= Math.min(v.width - 1, ix + radius); x++) {
      const d2 = (x + 0.5 - p.x) ** 2 + yy;
      const denom = 1 + d2 * invHalo;
      const e = gain * ((1 - wing) * inv * Math.exp(-d2 * inv) + (wing * invHalo) / (denom * denom));
      const k = (y * v.width + x) * 3;
      light[k] += e * tone[0];
      light[k + 1] += e * tone[1];
      light[k + 2] += e * tone[2];
    }
  }
}
// A cluster's positions and intrinsic luminosities are independent of the observer.
const clusterMembers = new WeakMap<object, { position: Vec3; energy: number; color: Vec3 }[]>();
function members(
  light: Float32Array,
  v: DiskView,
  center: Vec3,
  radius: number,
  seed: number,
  count: number,
  power: number,
  young: boolean,
  transmission?: (position: Vec3) => number,
  owner: object = center,
  shadow?: GlobuleTransmission,
) {
  let group = clusterMembers.get(owner);
  if (!group) {
    const random = seededAtlasRandom(seed);
    const normal = () => random() + random() + random() - 1.5;
    group = Array.from({ length: count }, () => {
      const r = radius * (0.15 + 0.85 * random() ** 2);
      const position: Vec3 = [center[0] + r * normal(), center[1] + r * normal(), center[2] + r * 0.72 * normal()];
      const energy = 0.07 + 1.55 * random() ** 5,
        t = random();
      return {
        position,
        energy,
        color: young ? (t < 0.74 ? blue : white) : t < 0.32 ? warm : t < 0.72 ? gold : white,
      };
    });
    clusterMembers.set(owner, group);
  }
  for (const star of group) {
    const q = project(v, star.position);
    if (q && visible(q, v, 4 * v.pixelRatio)) {
      const flux = power * star.energy * (transmission?.(star.position) ?? 1);
      if (flux >= 0.008)
        starImage(
          light,
          v,
          q,
          flux * (v.painter ? 1 : (shadow?.(star.position) ?? 1)),
          star.color,
          v.painter ? shadow?.segment(star.position) : null,
        );
    }
  }
}
function extinction(galaxy: AtlasGalaxy, eye: Vec3, emitter: Vec3) {
  if (galaxy.kind === 'dwarf') return 1;
  if (galaxy.kind === 'spiral' || galaxy.kind === 'barred') return spiralStarlight(galaxy.id, eye, emitter);
  return Math.exp(-0.65 * atlasDustOpticalDepth(eye, emitter));
}

function cellHash(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}
/** Fainter absolute-magnitude populations only resolve locally. Enumerate the cells
 * within their visibility horizon, seeded by their fixed three-dimensional address. */
function nearbyStars(
  light: Float32Array,
  v: DiskView,
  galaxy: AtlasGalaxy,
  weight: number,
  clouds: GlobuleTransmission[],
) {
  const [ex, ey, ez] = v.eye;
  const dwarf = galaxy.kind === 'dwarf';
  const salt = Math.floor(galaxy.ra * 14139);
  const edge = Math.hypot(ex, ey),
    diskHeight = dwarf ? 0.2 : 0.046;
  for (const pitch of [0.036, 0.009, 0.00225, 0.0005625]) {
    const reach = pitch * 22;
    if (edge > 1.22 + reach || Math.abs(ez) > diskHeight * 5 + reach) continue;
    const lo = [ex, ey, ez],
      hi = [ex, ey, ez];
    for (const x of [-v.cx / v.focal, (v.width - v.cx) / v.focal])
      for (const y of [(v.cy - v.height) / v.focal, v.cy / v.focal])
        for (let k = 0; k < 3; k++) {
          const at = v.eye[k] + reach * (-v.front[k] + x * v.right[k] + y * v.up[k]);
          lo[k] = Math.min(lo[k], at);
          hi[k] = Math.max(hi[k], at);
        }
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.floor(lo[k] / pitch);
      hi[k] = Math.floor(hi[k] / pitch);
    }
    for (let iz = lo[2]; iz <= hi[2]; iz++) {
      const slab = (iz + 0.5) * pitch;
      const latitude = Math.exp(-Math.abs(slab) / diskHeight);
      if (latitude < 0.0008) continue;
      for (let iy = lo[1]; iy <= hi[1]; iy++)
        for (let ix = lo[0]; ix <= hi[0]; ix++) {
          const n =
            Math.imul(ix, 73856093) ^
            Math.imul(iy, 19349663) ^
            Math.imul(iz, 83492791) ^
            salt ^
            Math.round(1 / pitch);
          const x = (ix + cellHash(n + 41)) * pitch,
            y = (iy + cellHash(n + 97)) * pitch,
            z = (iz + cellHash(n + 223)) * pitch;
          const density =
            latitude *
            Math.exp(-2.7 * Math.hypot(x, dwarf ? y * 2.2 : y)) *
            (galaxy.id === 'segue-1' ? 0.023 : dwarf ? 0.26 : 0.9);
          if (cellHash(n + 17) > density) continue;
          const pos: Vec3 = [x, y, z],
            p = project(v, pos);
          if (!p || !visible(p, v, 4)) continue;
          const d = Math.hypot(x - ex, y - ey, z - ez) / pitch,
            roll = Math.min(1, Math.max(0, (22 - d) / 6));
          if (roll <= 0) continue;
          const lum = cellHash(n + 317),
            color = cellHash(n + 811);
          const flux =
            (((0.12 + 3.3 * lum ** 5) * 58) / Math.max(3, d * d)) *
            roll *
            roll *
            weight *
            extinction(galaxy, v.eye, pos);
          if (flux < 0.008) continue;
          let through = 1,
            shadow: DustSegment | null = null;
          for (const cloud of clouds) {
            if (v.painter && !shadow) shadow = cloud.segment(pos);
            else through *= cloud(pos);
          }
          starImage(
            light,
            v,
            p,
            flux * through,
            color < 0.22 ? warm : color < 0.53 ? gold : color < 0.9 ? white : blue,
            shadow,
          );
        }
    }
  }
}

/** M13's integrated light separates into persistent point sources as the
 * projected half-light radius grows. Use distance to each star inside the core. */
function drawHercules(light: Float32Array, v: DiskView, galaxy: AtlasGalaxy, weight: number) {
  const { center, radiusLy, scaleLy } = herculesCluster;
  const radius = radiusLy / galaxy.radiusLy;
  const dx = center[0] - v.eye[0],
    dy = center[1] - v.eye[1],
    dz = center[2] - v.eye[2];
  const depth = -(dx * v.front[0] + dy * v.front[1] + dz * v.front[2]);
  if (depth < -radius) return;
  const p = project(v, center);
  const distance = Math.hypot(dx, dy, dz);
  if (depth > radius * 2 && p && !visible(p, v, 2 * radius * p.scale + 5)) return;
  const imageScale = (scaleLy * v.focal) / (galaxy.radiusLy * Math.max(radius * 0.08, distance) * v.pixelRatio);
  const resolved = Math.max(0, Math.min(1, (imageScale - 0.22) / 1.15));
  const through = extinction(galaxy, v.eye, center) * weight;
  if (p && resolved < 1) starImage(light, v, p, (1 - resolved) * through * Math.min(8, 5 * imageScale ** 2), gold);
  if (resolved === 0) return;
  const exposure = resolved * through;
  for (const star of herculesMembers()) {
    const q = project(v, star.position);
    if (!q || !visible(q, v, 4 * v.pixelRatio)) continue;
    const x = (star.position[0] - v.eye[0]) * galaxy.radiusLy,
      y = (star.position[1] - v.eye[1]) * galaxy.radiusLy,
      z = (star.position[2] - v.eye[2]) * galaxy.radiusLy;
    const flux = (exposure * star.luminosity * 92_000) / Math.max(12, x * x + y * y + z * z);
    starImage(light, v, q, flux, star.color);
  }
}

/** Project the persistent three-dimensional populations. When a site's angular
 * diameter grows, its unresolved flux gives way to separated member stars. */
export function addGalacticLights(light: Float32Array, v: DiskView, galaxy: AtlasGalaxy, weight: number) {
  const angularScale = v.focal / v.height;
  for (const star of stellarGroups(galaxy)) {
    const p = project(v, star.p);
    if (!p) continue;
    const apparent = star.spread * p.scale;
    if (!visible(p, v, Math.min(v.width * 2, apparent * 2 + 4))) continue;
    const resolution = Math.min(1, Math.max(0, (apparent / v.pixelRatio - 1.6) / 5));
    const gain = Math.min(7, ((2.65 * angularScale) / Math.max(0.02, p.depth)) ** 1.35);
    const transmission = extinction(galaxy, v.eye, star.p);
    const flux = star.power * gain * weight * transmission;
    const color: Vec3 =
      transmission > 0.001 && transmission < 0.97
        ? [star.color[0] * transmission ** -0.36, star.color[1], star.color[2] * transmission ** 0.52]
        : star.color;
    starImage(light, v, p, flux * (1 - 0.5 * resolution), color);
    if (resolution > 0.003)
      members(light, v, star.p, star.spread, star.seed, 9, flux * 0.4 * resolution, star.color === blue);
  }
  v.painter?.foreground();
  const coldClouds: GlobuleTransmission[] = [];
  const sites = stellarNurseries(galaxy)
    .map((site) => ({
      site,
      depth:
        (v.eye[0] - site.center[0]) * v.front[0] +
        (v.eye[1] - site.center[1]) * v.front[1] +
        (v.eye[2] - site.center[2]) * v.front[2],
    }))
    .sort((a, b) => b.depth - a.depth);
  for (const { site, depth } of sites) {
    if (depth < -site.radius * 2.4) continue;
    const p = project(v, site.center);
    const r = (site.radius * v.focal) / Math.max(site.radius, depth);
    if (r < 0.5 || (depth > site.radius * 3 && p && !visible(p, v, r * 3 + 4))) continue;
    const trans = extinction(galaxy, v.eye, site.center) * weight;
    if (trans < 0.015) continue;
    const ridge = site === cygnusNursery;
    for (const [i, cloud] of nurseryClouds(site).entries()) {
      const { center, radius: rad, variant } = cloud;
      ionizedCloud(light, v, center, rad, variant, trans * (ridge ? 3.9 : i === 0 ? 0.7 : 0.53), trans);
      const distance = Math.hypot(...sub3(v.eye, center)) / rad;
      const interior = cloudInteriorWeight(variant, distance);
      const resolved = Math.min(1, r / (2.5 * v.pixelRatio));
      const opacityWeight = Math.max(
        0,
        Math.min(1, ((rad * v.focal) / (Math.max(rad, depth) * v.pixelRatio) - 8) / 17),
      );
      const attenuation =
        opacityWeight > 0
          ? embeddedTransmission(
              v.eye,
              center,
              rad,
              variant,
              interior * cloudWallWeight((rad * v.focal) / (Math.max(rad, depth) * v.pixelRatio)),
            )
          : null;
      const dz =
        (v.eye[0] - center[0]) * v.front[0] +
        (v.eye[1] - center[1]) * v.front[1] +
        (v.eye[2] - center[2]) * v.front[2];
      const coreWeight = interior * Math.min(1, Math.max(0, ((v.focal * rad) / (Math.max(rad, dz) * v.pixelRatio) - 9) / 32));
      const core =
        coreWeight > 0
          ? globuleTransmission(
              v.eye,
              center,
              rad,
              variant,
              cloudLamp(variant),
              coreWeight,
              fibreDetailWeight(
                ((v.focal * rad) / (Math.max(rad, dz) * v.pixelRatio)) * globuleFrame(variant).radius,
              ),
            )
          : undefined;
      if (core) coldClouds.push(core);
      const transmission = attenuation ? (pos: Vec3) => 1 + opacityWeight * (attenuation(pos) - 1) : undefined;
      if (i === 0 && attenuation) {
        const apparent = v.focal / (Math.max(1, distance) * v.pixelRatio);
        const rimWeight = interior * Math.max(0, Math.min(1, (apparent - 24) / 74));
        if (rimWeight > 0)
          drawIlluminatedRims(
            light,
            v,
            center,
            rad,
            variant,
            trans * rimWeight * (ridge ? 2.4 : 1.65),
            attenuation,
            core,
          );
      }
      const lamp = cloudLamp(variant);
      const source: Vec3 = [center[0] + lamp[0] * rad, center[1] + lamp[1] * rad, center[2] + lamp[2] * rad];
      if (i === 0 && core && attenuation)
        drawGlobuleFilaments(
          light,
          v,
          center,
          rad,
          variant,
          lamp,
          trans * (ridge ? 2.35 : 1.85),
          core,
          attenuation,
        );
      const q = project(v, source);
      if (q && visible(q, v, 10 * v.pixelRatio))
        starImage(
          light,
          v,
          q,
          trans *
            resolved *
            Math.min(62, 2.35 / Math.max(0.03, depth)) *
            (transmission?.(source) ?? 1) *
            (v.painter ? 1 : (core?.(source) ?? 1)),
          blue,
          v.painter ? core?.segment(source) : null,
        );
      members(
        light,
        v,
        source,
        0.115 * rad,
        site.seed + i * 13,
        28,
        trans * resolved * Math.min(6, 0.41 / Math.max(0.05, depth)),
        true,
        transmission,
        cloud,
        core,
      );
      members(
        light,
        v,
        center,
        rad * 1.3,
        site.seed + i * 177,
        i === 0 ? 158 : 34,
        trans * resolved * Math.min(9, 0.56 / Math.max(0.04, depth)),
        true,
        transmission,
        center,
        core,
      );
    }
  }
  if (galaxy.id === 'milky-way') {
    drawHercules(light, v, galaxy, weight);
    const distanceLy = Math.hypot(...sub3(crabNebula.center, v.eye)) * galaxy.radiusLy;
    const angularRadius = (5 * v.focal) / Math.max(1, distanceLy);
    if (angularRadius > 1) {
      const gain = weight * extinction(galaxy, v.eye, crabNebula.center) * Math.min(1, (angularRadius - 1) / 3);
      drawCrabGas(light, v, gain);
      const p = project(v, crabNebula.center);
      if (p) starImage(light, v, p, gain * Math.min(52, 3800 / Math.max(1, distanceLy ** 2)), white);
    }
  }
  nearbyStars(light, v, galaxy, weight, coldClouds);
}
