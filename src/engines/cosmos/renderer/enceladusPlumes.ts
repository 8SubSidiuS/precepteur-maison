import type { Vec3 } from '../types';
import { add3, cross3, dot3, norm3, scale3 } from '../physics/ephemeris';
import { intersectShape, radiusAlong, type RadialShape } from './radialShape';
import catalogue from './enceladus-sources.json';

const radians = Math.PI / 180;
const referenceMetres = 254000;
const spin = (262.7318996 * radians) / 86400;
const gravity = 7.21037e9 / referenceMetres ** 3; // GM in reference radii cubed per second squared.

// Porco et al. (2014), Table 2. Voyager zero longitude lies 3.5° east of IAU zero
// (Helfenstein & Porco 2015). Latitudes are planetocentric, azimuths clockwise from north.
export const polarSources = catalogue.map((source) => {
  const lat = source.lat * radians,
    lon = (3.5 - source.west) * radians;
  const radial: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0],
    north = cross3(radial, east);
  let direction: Vec3 | null = null;
  if (source.tilt !== null && source.azimuth !== null) {
    const tilt = source.tilt * radians,
      az = source.azimuth * radians;
    const tangent = add3(scale3(east, Math.sin(az)), scale3(north, Math.cos(az)));
    direction = add3(scale3(radial, Math.cos(tilt)), scale3(tangent, Math.sin(tilt)));
  }
  return { ...source, radial, east, north, direction };
});

export function iceGround(radial: Vec3, shape?: RadialShape) {
  if (shape) return radiusAlong(shape, ...radial);
  const angle = 4.15 * radians,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return (
    1 /
    (referenceMetres *
      Math.hypot(
        (radial[0] * c - radial[1] * s) / 256200,
        (radial[0] * s + radial[1] * c) / 251400,
        radial[2] / 248600,
      ))
  );
}

// Integrate in an inertial frame, including the surface's launch velocity. Transform
// each sample back to the rotating moon to locate the returning grains over the terrain.
export interface GrainSample {
  p: Vec3;
  width: number;
  weight: number;
  preview?: boolean;
}
export function grainArc(source: (typeof polarSources)[number], speed: number, shape?: RadialShape) {
  const arc: GrainSample[] = [];
  if (!source.direction) return arc;
  let p = scale3(source.radial, iceGround(source.radial, shape));
  let v = add3(scale3(source.direction, speed / referenceMetres), [-spin * p[1], spin * p[0], 0]);
  const dt = 8;
  function acceleration(at: Vec3) {
    return scale3(at, -gravity / norm3(at) ** 3);
  }
  let a = acceleration(p),
    nextSample = 0,
    lastTime = 0;
  for (let t = dt; t <= 8000; t += dt) {
    p = add3(p, add3(scale3(v, dt), scale3(a, (dt * dt) / 2)));
    const next = acceleration(p);
    v = add3(v, scale3(add3(a, next), dt / 2));
    a = next;
    const c = Math.cos(t * spin),
      s = Math.sin(t * spin);
    const fixed: Vec3 = [c * p[0] + s * p[1], -s * p[0] + c * p[1], p[2]];
    const r = norm3(fixed);
    if (r < (shape?.max ?? 1.016) && r <= iceGround(scale3(fixed, 1 / r), shape)) break;
    if (t < nextSample) continue;
    // Finite opening angle and a small unresolved source footprint. Width follows
    // time of flight even on descent, so returning material forms a diffuse veil.
    const width = 0.0038 + (0.075 * t * speed) / referenceMetres;
    arc.push({ p: fixed, width, weight: (t - lastTime) / width ** 2 });
    lastTime = t;
    nextSample = t + Math.min(64, Math.max(dt, ((width * referenceMetres) / speed) * 0.43));
  }
  return arc;
}

let cached: { shape?: RadialShape; samples: GrainSample[] } | undefined;
export function plumeSamples(shape?: RadialShape) {
  if (cached && cached.shape === shape) return cached.samples;
  // Stratify the VIMS grain speed interval independently at each vent. Identical
  // discrete speeds at all vents would create artificial bright layers at the apices.
  const samples = polarSources.flatMap((source) =>
    Array.from({ length: 5 }, (_, bin) => {
      const offset = (source.id * 0.61803398875 + bin * 0.41421356237) % 1;
      const arc = grainArc(source, 80 + 16 * (bin + offset), shape);
      // Keep an entire ballistic path per vent at speed, without introducing
      // gaps along the jet. Distribute speed bins across neighbouring sources.
      if (bin === source.id % 5) for (const point of arc) point.preview = true;
      return arc;
    }).flat(),
  );
  cached = { shape, samples };
  return samples;
}

// Cull with the global bounding spheres first. Only grazing rays need to sample the DEM.
export function iceOccludes(
  p: Vec3,
  direction: Vec3,
  distance: number,
  shape?: RadialShape,
  preview = false,
) {
  const t = Math.min(distance, Math.max(0, -dot3(p, direction)));
  const nearest = norm3(add3(p, scale3(direction, t)));
  if (nearest >= (shape?.max ?? 1.016)) return false;
  if (nearest < (shape?.min ?? 0.972)) return true;
  if (shape) {
    if (preview && Number.isFinite(distance)) {
      // For the interactive pass probe the chord, concentrating the
      // samples around the point nearest the moon and at the two ends.
      for (let k = 0; k < 8; k++) {
        const d = k === 0 ? t : distance * (0.5 - 0.5 * Math.cos((k * Math.PI) / 8));
        const x = p[0] + d * direction[0],
          y = p[1] + d * direction[1],
          z = p[2] + d * direction[2];
        const r = Math.sqrt(x * x + y * y + z * z);
        if (r < shape.max && r < radiusAlong(shape, x, y, z, r)) return true;
      }
      return false;
    }
    const hit = intersectShape(shape, ...p, -direction[0], -direction[1], -direction[2], 0);
    return Number.isFinite(hit) && -hit < distance;
  }
  // Direction-dependent analytic reference shell during the first terrain download.
  const angle = 4.15 * radians;
  const ellipsoid = (v: Vec3): Vec3 => [
    ((v[0] * Math.cos(angle) - v[1] * Math.sin(angle)) * 254) / 256.2,
    ((v[0] * Math.sin(angle) + v[1] * Math.cos(angle)) * 254) / 251.4,
    (v[2] * 254) / 248.6,
  ];
  const origin = ellipsoid(p),
    ray = ellipsoid(direction);
  const closest = Math.max(0, Math.min(distance, -dot3(origin, ray) / dot3(ray, ray)));
  return norm3(add3(origin, scale3(ray, closest))) < 1;
}
