import type { RadialShape, TerrainPatch } from './radialShape';
import type { Vec3 } from '../types';

// Upper bounds for a group of neighbouring lines of sight. A bilinear
// height never exceeds the highest of its four samples. Likewise, a
// feathered join cannot exceed the maximum of the two overlapping grids.
const block = 8;
type MaxGrid = {
  width: number;
  height: number;
  cols: number;
  bounds: readonly number[];
  codes: Uint16Array;
};
const maxima = new WeakMap<Uint8Array, MaxGrid>();
function* grid(field: RadialShape | TerrainPatch, slice: number) {
  const { width, height, bytes } = field;
  const saved = maxima.get(bytes);
  if (saved) return saved;
  const local = 'bounds' in field,
    channels = local ? 4 : 2;
  const cols = Math.ceil(width / block);
  const codes = new Uint16Array(cols * Math.ceil(height / block));
  let deadline = performance.now() + slice;
  for (let y = 0; y < height; y += block) {
    for (let x = 0; x < width; x += block) {
      let max = 0;
      for (let j = y; j < Math.min(y + block, height); j++) {
        const end = channels * (j * width + Math.min(width, x + block));
        for (let at = channels * (j * width + x); at < end; at += channels)
          max = Math.max(max, bytes[at] * 256 + bytes[at + 1]);
      }
      codes[(y / block) * cols + x / block] = max;
    }
    if (performance.now() >= deadline) {
      yield;
      deadline = performance.now() + slice;
    }
  }
  const result = { width, height, cols, codes, bounds: local ? field.bounds : [0, 0, 1, 1] };
  maxima.set(bytes, result);
  return result;
}

function maximum(layers: MaxGrid[], u: number, v: number, du: number, dv: number) {
  if (u - du <= 0 || u + du >= 1 || v - dv <= 0 || v + dv >= 1) return 65535;
  let high = 0;
  for (let i = 0; i < layers.length; i++) {
    const { bounds, width, height, cols, codes } = layers[i];
    const x0 = (u - du - bounds[0]) / bounds[2],
      x1 = (u + du - bounds[0]) / bounds[2];
    const y0 = (v - dv - bounds[1]) / bounds[3],
      y1 = (v + dv - bounds[1]) / bounds[3];
    if (x1 < 0 || y1 < 0 || x0 > 1 || y0 > 1) continue;
    // The global field wraps in longitude. Reject the sector if a
    // bilinear footprint could also reach the opposite edge.
    if (i === layers.length - 1 && width > 1 && (x0 * width <= 0.5 || x1 * width >= width - 0.5))
      return 65535;
    // Include the second tap just across a block boundary.
    const left = Math.max(0, Math.floor((x0 * width - 0.5) / block));
    const right = Math.min(cols - 1, Math.floor((x1 * width + 0.5) / block));
    const top = Math.max(0, Math.floor((y0 * height - 0.5) / block));
    const bottom = Math.min(codes.length / cols - 1, Math.floor((y1 * height + 0.5) / block));
    for (let j = top; j <= bottom; j++) {
      const last = j * cols + right;
      for (let k = j * cols + left; k <= last; k++) high = Math.max(high, codes[k]);
    }
    if (x0 > 0.025 && y0 > 0.025 && x1 < 0.975 && y1 < 0.975) break;
  }
  return high;
}

const sectors = 512,
  half = Math.PI / sectors;
const rings = (() => {
  const list = [];
  for (let a = 0; a < 0.4; ) {
    const b = Math.min(0.4, a * 1.065 + 0.000009),
      mid = (a + b) * 0.5;
    // An enclosing cap: move along the meridian, then turn at the
    // largest radius in the sector. The planetocentric grid uses radians.
    list.push({
      sin: Math.sin(mid),
      cos: Math.cos(mid),
      low: Math.sin(a),
      high: Math.sin(b),
      near: Math.cos(a),
      spread: (b - a) * 0.5 + Math.sin(b) * half + 1e-10,
    });
    a = b;
  }
  return list;
})();

type Sector = { limit: number[]; before: number[] };
export type TerrainHorizon = (qx: number, qy: number, qz: number, dot: number, qq: number) => number;

// Only valid for a single pinhole position. Build the angular envelope
// lazily as sectors enter the field of view. Terrain height bounds survive
// camera motion, but the observer-dependent envelope does not.
export function* prepareHorizon(
  shape: RadialShape,
  eye: Vec3,
  slice: number,
): Generator<void, TerrainHorizon | undefined> {
  const nac = shape.nac && shape.regions?.length === 1 && shape.patch && shape.surroundings;
  const single =
    shape.patch &&
    !shape.regions &&
    !shape.surroundings &&
    !shape.nac &&
    shape.patch.bounds[0] + shape.patch.bounds[2] <= 1;
  // The Galileo sites are independent regional surveys with one
  // common background. Unlike NAC they are not nested inside a parent.
  const sites =
    !shape.nac &&
    !shape.patch &&
    !shape.surroundings &&
    shape.regions?.length &&
    shape.regions.every((p) => p.bounds[0] + p.bounds[2] <= 1);
  if (!nac && !single && !sites) return;
  const [x, y, z] = eye,
    r = Math.hypot(x, y, z),
    xy = Math.hypot(x, y);
  // The entire ray above the inner sphere must lie in the tabulated arc.
  if (
    r < shape.min ||
    (!sites && r > shape.max) ||
    xy < 0.6 ||
    Math.acos(shape.min / r) + Math.acos(shape.min / shape.max) >= 0.4
  )
    return;
  const layers: MaxGrid[] = [];
  const fields: (TerrainPatch | RadialShape)[] = [];
  if (sites) {
    // Limit preprocessing to patches intersecting the enclosing 0.4-rad
    // cap. Along any geodesic inside it, |dlon| <= ds / cos(max |lat|).
    const u = 0.5 + Math.atan2(y, x) / (2 * Math.PI),
      lat = Math.atan2(z, xy),
      v = 0.5 - lat / Math.PI;
    const dy = 0.4 / Math.PI;
    const capLatitude = Math.abs(lat) + 0.4;
    const dx = capLatitude >= Math.PI / 2 ? 1 : 0.4 / (2 * Math.PI * Math.cos(capLatitude));
    for (const patch of shape.regions!) {
      const [left, top, w, h] = patch.bounds;
      if (top > v + dy || top + h < v - dy) continue;
      if (u - dx >= 0 && u + dx <= 1 && (left > u + dx || left + w < u - dx)) continue;
      fields.push(patch);
    }
    if (!fields.length) return;
  } else {
    if (nac) fields.push(shape.regions![0]);
    fields.push(shape.patch!);
    if (nac) fields.push(shape.surroundings!);
  }
  fields.push(shape);
  for (const field of fields) {
    layers.push(yield* grid(field, slice));
  }
  const cache: Sector[] = [];
  const ex = -y / xy,
    ey = x / xy,
    nx = (-x * z) / (xy * r),
    ny = (-y * z) / (xy * r),
    nz = xy / r;
  function sector(id: number) {
    const cos = Math.cos(2 * half * id),
      sin = Math.sin(2 * half * id);
    const dx = ex * cos + nx * sin,
      dy = ey * cos + ny * sin,
      dz = nz * sin;
    const limit: number[] = [],
      before: number[] = [];
    let lowest = Infinity;
    for (const ring of rings) {
      const u =
        0.5 +
        Math.atan2((y / r) * ring.cos + dy * ring.sin, (x / r) * ring.cos + dx * ring.sin) / (2 * Math.PI);
      const lat = Math.asin((z / r) * ring.cos + dz * ring.sin);
      const scale = Math.cos(Math.min(Math.PI * 0.5, Math.abs(lat) + ring.spread));
      const code = maximum(
        layers,
        u,
        0.5 - lat / Math.PI,
        ring.spread / (2 * Math.PI * scale),
        ring.spread / Math.PI,
      );
      // Include the ray march's surface tolerance and a rounding guard.
      const maxRadius = shape.min + ((shape.max - shape.min) * code) / 65535 + (nac ? 5e-7 : 1.3e-6);
      // A point of radius R at angle a is seen at a downward slope
      // (r/R - cos(a))/sin(a). Use the more permissive endpoint of
      // the denominator. Round toward open sky, including at the origin.
      const num = r / maxRadius - ring.near;
      const slope = num > 0 ? num / ring.high : ring.low === 0 ? -Infinity : num / ring.low;
      if (slope < lowest) {
        limit.push(slope);
        before.push(r * ring.low);
        lowest = slope;
        if (lowest < -0.21) break;
      }
    }
    return { limit, before };
  }
  return (qx, qy, qz, dot, qq) => {
    const east = -(qx * ex + qy * ey),
      north = -(qx * nx + qy * ny + qz * nz);
    const id = (Math.round(Math.atan2(north, east) / (2 * half)) + sectors) % sectors;
    const { limit, before } = cache[id] ?? (cache[id] = sector(id));
    const slope = dot / Math.sqrt(qq * r * r - dot * dot);
    let lo = 0,
      hi = limit.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (slope >= limit[mid]) hi = mid;
      else lo = mid + 1;
    }
    // Minimum distance to any point at angle a is r sin(a).
    return before[lo] ?? Infinity;
  };
}
