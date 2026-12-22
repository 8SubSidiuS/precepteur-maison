import { RADIUS_KM } from './earthAtmosphere';

// Heights and distances in kilometres. The coverage mosaic constrains the banks;
// droplet density and the unresolved shapes inside them are illustrative.
export const CLOUD_BASE_KM = 1;
export const CLOUD_CEILING_KM = 14;
export const CLOUD_TILE_SIZE = 256;
export const CLOUD_GLOBAL_STEPS = 4;
export const CLOUD_CLOSE_STEPS = 28;
/** Continuous refinement on the way from an orbital view to an individual bank. */
export function cloudSamples(span?: number) {
  if (!span) return CLOUD_GLOBAL_STEPS;
  const t = Math.max(0, Math.min(1, Math.log(0.62 / span) / Math.log(0.62 / 0.12)));
  return CLOUD_GLOBAL_STEPS + (CLOUD_CLOSE_STEPS - CLOUD_GLOBAL_STEPS) * t * t * (3 - 2 * t);
}
export const CLOUD_REPEATS = 192;
export const CLOUD_PERIOD_KM = (2 * Math.PI * RADIUS_KM) / CLOUD_REPEATS;
export const CLOUD_SLOPE_SCALE = 0.2;

const sat = (x: number) => Math.min(1, Math.max(0, x));
function hash(x: number, y: number, period: number, seed: number) {
  let n =
    Math.imul(((x % period) + period) % period, 1597334677) ^
    Math.imul(((y % period) + period) % period, 3812015801) ^
    seed;
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
function value(x: number, y: number, p: number, s: number) {
  x *= p;
  y *= p;
  const a = Math.floor(x),
    b = Math.floor(y);
  let u = x - a,
    v = y - b;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const lo = hash(a, b, p, s) * (1 - u) + hash(a + 1, b, p, s) * u;
  const hi = hash(a, b + 1, p, s) * (1 - u) + hash(a + 1, b + 1, p, s) * u;
  return lo + (hi - lo) * v;
}
function domes(x: number, y: number, p: number, seed: number) {
  x *= p;
  y *= p;
  const a = Math.floor(x),
    b = Math.floor(y);
  let height = 0;
  for (let j = b - 1; j <= b + 1; j++)
    for (let i = a - 1; i <= a + 1; i++) {
      const dx = x - i - 0.1 - 0.8 * hash(i, j, p, seed),
        dy = y - j - 0.1 - 0.8 * hash(i, j, p, seed + 73);
      const radius = 0.38 + 0.55 * hash(i, j, p, seed + 315);
      const d = (dx * dx + dy * dy) / (radius * radius);
      if (d < 1) height = Math.max(height, radius * Math.sqrt(1 - d));
    }
  return height;
}
let detail: Uint8Array<ArrayBuffer> | undefined;
/** Periodic field of merging, domain-warped domes. GB encode its derivative per
 * kilometre at the equator. No light direction or shadow is baked into the tile. */
export function cloudDetailTile() {
  if (detail) return detail;
  const n = CLOUD_TILE_SIZE,
    heights = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n,
        v = (y + 0.5) / n;
      const wx = u + 0.065 * (value(u, v, 6, 149) - 0.5) + 0.021 * (value(u, v, 17, 89) - 0.5);
      const wy = v + 0.071 * (value(u, v, 5, 239) - 0.5) + 0.017 * (value(u, v, 19, 531) - 0.5);
      heights[y * n + x] = sat(
        0.45 * domes(wx, wy, 7, 41) +
          0.29 * domes(wx, wy, 17, 73) +
          0.14 * domes(wx, wy, 39, 94) +
          0.12 * value(wx, wy, 79, 211) +
          0.34 * (value(wx, wy, 4, 371) - 0.5),
      );
    }
  const out = new Uint8Array(n * n * 4);
  const get = (x: number, y: number) => heights[((y + n) % n) * n + ((x + n) % n)];
  const norm = n / (2 * CLOUD_PERIOD_KM * CLOUD_SLOPE_SCALE);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      out[i] = Math.round(255 * get(x, y));
      out[i + 1] = Math.round(255 * sat(0.5 + 0.5 * (get(x + 1, y) - get(x - 1, y)) * norm));
      out[i + 2] = Math.round(255 * sat(0.5 + 0.5 * (get(x, y + 1) - get(x, y - 1)) * norm));
      out[i + 3] = 255;
    }
  return (detail = out);
}

export function cloudColumn(cover: number, billow: number, column: Float64Array) {
  // Broad optically thin margins, dense interiors and taller convective cores.
  const relief = 0.85 * Math.min(1, cover * 4);
  const shape = sat(cover + relief * (billow - 0.48));
  column[0] = CLOUD_BASE_KM + 13 * shape * shape;
  column[1] = shape * (0.12 + 0.9 * shape); // extinction per km
  column[2] = shape < 1 ? 26 * shape * relief : 0; // d(top height)/d(billow)
}

/** Exact slant chord to the next altitude on a concentric WGS84 shell.
 * b and a are dot(p/axes,dir/axes) and |dir/axes|² in Earth-radius units. */
export function cloudChordKm(b: number, a: number, fromHeight: number, toHeight: number) {
  const shell = ((toHeight - fromHeight) * (2 + (toHeight + fromHeight) / RADIUS_KM)) / RADIUS_KM;
  return (RADIUS_KM * shell) / (Math.sqrt(Math.max(0, b * b + a * shell)) + b || 1);
}
