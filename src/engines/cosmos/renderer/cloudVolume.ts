import { WGS84_ECCENTRICITY_SQ } from '../physics/constants';
import {
  CLOUD_BASE_KM,
  CLOUD_CEILING_KM,
  CLOUD_REPEATS,
  CLOUD_SLOPE_SCALE,
  CLOUD_TILE_SIZE,
  cloudChordKm,
  cloudColumn,
  cloudDetailTile,
} from '../physics/earthClouds';
import { OPTICS_WIDTH, OPTICS_ROWS, RADIUS_KM, solarTexturePosition } from '../physics/earthOptics';
import type { EarthMap } from './earthSurface';

const axis2 = 1 - WGS84_ECCENTRICITY_SQ,
  circ = 2 * Math.PI * RADIUS_KM;
const sat = (x: number) => Math.min(1, Math.max(0, x));
export function transfer(table: Uint8Array, offset: number, fx: number, fy: number, c: number) {
  const p = offset + c,
    q = p + 4 * OPTICS_WIDTH;
  const a = table[p] + fx * (table[p + 4] - table[p]),
    b = table[q] + fx * (table[q + 4] - table[q]);
  return ((a + fy * (b - a)) / 255) ** 2;
}

export function cloudTransport(
  material: EarthMap,
  table: Uint8Array,
  longitude: number,
  footKm: number,
  steps: number,
  refinement = steps > 4 ? 1 : 0,
) {
  const tile = cloudDetailTile(),
    n = CLOUD_TILE_SIZE;
  const w = material.width,
    h = material.height,
    data = material.data,
    plane = OPTICS_ROWS * OPTICS_WIDTH * 4;
  const col = new Float64Array(5),
    probe = new Float64Array(5);
  const beam = new Float64Array(3),
    sky = new Float64Array(3),
    eyeT = new Float64Array(3);
  const detail = 1 / (1 + (footKm / 8) ** 2);
  function field(nx: number, ny: number, nz: number, out: Float64Array, normal: boolean) {
    const u = longitude + Math.atan2(ny, nx) / (2 * Math.PI),
      v = 0.5 - Math.asin(Math.max(-1, Math.min(1, nz))) / Math.PI;
    const px = (u - Math.floor(u)) * w - 0.5,
      py = Math.max(0, Math.min(h - 1, v * h - 0.5));
    const ix = Math.floor(px),
      iy = Math.floor(py),
      fx = px - ix,
      fy = py - iy;
    const left = (ix + w) % w,
      right = (left + 1) % w,
      lower = Math.min(h - 1, iy + 1) * w;
    const a = data[4 * (iy * w + left) + 1] / 255,
      b = data[4 * (iy * w + right) + 1] / 255,
      c = data[4 * (lower + left) + 1] / 255,
      d = data[4 * (lower + right) + 1] / 255;
    const cover = (a + fx * (b - a)) * (1 - fy) + (c + fx * (d - c)) * fy;
    if (cover < 0.008) {
      out[0] = out[1] = 0;
      return;
    }
    const cosLat = Math.max(0.04, Math.hypot(nx, ny));
    const weight = detail * sat(cosLat * 5);
    const tx = u * CLOUD_REPEATS * n - 0.5,
      ty = v * (CLOUD_REPEATS / 2) * n - 0.5;
    const k = Math.floor(tx),
      l = Math.floor(ty),
      fs = tx - k,
      ft = ty - l;
    const i0 = 4 * ((l & (n - 1)) * n + (k & (n - 1))),
      i1 = 4 * ((l & (n - 1)) * n + ((k + 1) & (n - 1)));
    const i2 = 4 * (((l + 1) & (n - 1)) * n + (k & (n - 1))),
      i3 = 4 * (((l + 1) & (n - 1)) * n + ((k + 1) & (n - 1)));
    function channel(ch: number) {
      return (
        ((tile[i0 + ch] + fs * (tile[i1 + ch] - tile[i0 + ch])) * (1 - ft) +
          (tile[i2 + ch] + fs * (tile[i3 + ch] - tile[i2 + ch])) * ft) /
        255
      );
    }
    const billow = 0.48 + weight * (channel(0) - 0.48);
    cloudColumn(cover, billow, out);
    if (normal) {
      const shape = Math.sqrt((out[0] - CLOUD_BASE_KM) / (CLOUD_CEILING_KM - CLOUD_BASE_KM));
      const dCover = shape < 1 ? 26 * shape * (cover < 0.25 ? 1 + 3.4 * (billow - 0.48) : 1) : 0;
      const macroEast = (((b - a) * (1 - fy) + (d - c) * fy) * w) / circ;
      const macroSouth = (((c - a) * (1 - fx) + (d - b) * fx) * h) / (circ / 2);
      out[3] = (dCover * macroEast + out[2] * weight * (2 * channel(1) - 1) * CLOUD_SLOPE_SCALE) / cosLat;
      out[4] = dCover * macroSouth + out[2] * weight * (2 * channel(2) - 1) * CLOUD_SLOPE_SCALE;
    }
  }
  function light(mu: number, height: number, p: number, out: Float64Array) {
    const x = solarTexturePosition(mu) * (OPTICS_WIDTH - 1),
      y = sat(height / CLOUD_CEILING_KM) * (OPTICS_ROWS - 1);
    const ix = Math.min(OPTICS_WIDTH - 2, Math.floor(x)),
      iy = Math.min(OPTICS_ROWS - 2, Math.floor(y));
    const idx = p * plane + 4 * (iy * OPTICS_WIDTH + ix);
    for (let c = 0; c < 3; c++) out[c] = transfer(table, idx, x - ix, y - iy, c);
  }
  /** March ordered curved shells. The overlap with a cloud column determines
   * path length and Beer–Lambert extinction for both viewing and solar rays.
   * p is in equatorial radii, direction is a physical unit vector. */
  function trace(
    px: number,
    py: number,
    pz: number,
    from: number,
    dx: number,
    dy: number,
    dz: number,
    sx: number,
    sy: number,
    sz: number,
    shadow: boolean,
    far: boolean,
    out: Float64Array,
    sampleFraction = 0.5,
  ) {
    out.fill(0);
    out[3] = 1;
    if (from >= CLOUD_CEILING_KM) return;
    const aa = 1 + dz * dz * (1 / axis2 - 1),
      bb = Math.max(0, px * dx + py * dy + (pz * dz) / axis2);
    const bin = (CLOUD_CEILING_KM - CLOUD_BASE_KM) / steps;
    let lo = Math.max(from, CLOUD_BASE_KM),
      t0 = cloudChordKm(bb, aa, from, lo);
    for (let j = Math.floor((lo - CLOUD_BASE_KM) / bin); j < steps; j++) {
      const hi = CLOUD_BASE_KM + (j + 1) * bin;
      const t1 = cloudChordKm(bb, aa, from, hi),
        t = (t0 + (t1 - t0) * sampleFraction) / RADIUS_KM;
      const x = px + t * dx,
        y = py + t * dy,
        z = pz + t * dz;
      const len = Math.sqrt(x * x + y * y + (z * z) / (axis2 * axis2)),
        nx = x / len,
        ny = y / len,
        nz = z / (axis2 * len);
      field(nx, ny, nz, col, !shadow);
      // A soft upper boundary keeps thin wisps continuous between ray samples.
      const mid = lo + (hi - lo) * sampleFraction;
      const edge = sat((col[0] - mid + 0.55) / 1.1);
      const hard = Math.max(0, Math.min(hi, col[0]) - lo);
      const filled = hard + refinement * ((hi - lo) * edge * edge * (3 - 2 * edge) - hard);
      if (filled > 0 && col[1] > 0) {
        const optical = ((col[1] * filled) / (hi - lo)) * (t1 - t0);
        const trans = Math.exp(-optical);
        if (!shadow) {
          const height = (lo + 0.6 * filled) * (1 - refinement) + mid * refinement,
            mu = nx * sx + ny * sy + nz * sz;
          const eyeMu = (nx * dx + ny * dy + nz * dz) * (far ? -1 : 1);
          const east = (-ny * sx + nx * sy) / Math.max(0.0001, Math.hypot(nx, ny));
          const north = (sz - nz * mu) / Math.max(0.0001, Math.hypot(nx, ny));
          const slope = (mu - col[3] * east + col[4] * north) / Math.sqrt(1 + col[3] ** 2 + col[4] ** 2);
          const overhead = Math.max(0, col[0] - height) * col[1];
          // Droplets scatter strongly forwards. Direct light is extinguished first;
          // some energy continues into the cloud after further scattering.
          let depth = overhead / Math.max(0.26, slope);
          if (steps > 4 && depth < 25 && mu > -0.08) {
            // Resolve neighbouring turrets along the light ray from this top.
            let previous = 0;
            const topT = cloudChordKm(bb, aa, from, height) / RADIUS_KM;
            for (const distance of [2, 5, 12, 25, 48, 80]) {
              const dist = ((distance + previous) * 0.5) / RADIUS_KM;
              const qx = px + topT * dx + sx * dist,
                qy = py + topT * dy + sy * dist,
                qz = pz + topT * dz + sz * dist;
              const qh = (Math.sqrt(qx * qx + qy * qy + (qz * qz) / axis2) - 1) * RADIUS_KM;
              if (qh > CLOUD_CEILING_KM) break;
              const length = Math.hypot(qx, qy, qz / axis2);
              field(qx / length, qy / length, qz / (axis2 * length), probe, false);
              const inside = sat((probe[0] - qh) / 1.2) * sat((qh - CLOUD_BASE_KM) / 0.8);
              depth += refinement * probe[1] * inside * (distance - previous);
              previous = distance;
              if (depth > 30) break;
            }
          }
          light(mu, height, 1, beam);
          light(mu, height, 4, sky);
          light(eyeMu, height, 1, eyeT);
          const sunlit = 0.62 * Math.exp(-0.6 * depth) + 0.38 * Math.exp(-0.12 * depth);
          const direct = (0.23 + 0.77 * Math.max(0, slope)) * sunlit;
          const indirect = 0.85 * (0.55 + 0.45 * Math.exp(-overhead));
          for (let c = 0; c < 3; c++) {
            const source = 0.96 * eyeT[c] * (direct * beam[c] + indirect * sky[c]);
            out[c] = far ? out[c] + out[3] * (1 - trans) * source : out[c] * trans + (1 - trans) * source;
          }
        }
        out[3] *= trans;
        if ((shadow || far) && out[3] < 0.002) break;
      }
      lo = hi;
      t0 = t1;
    }
  }
  return trace;
}
