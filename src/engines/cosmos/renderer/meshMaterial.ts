import { sampleMoonDust, moonDustLimit } from './martianDust';
import type { DiscRequest } from './flightDisc';
import { martianSites, type MartianMoonId } from './martianSites';
import { surfaceGrain } from './solarDetail';
import type { Vec3 } from '../types';
import { europaGrains } from './europaIce';
import { iceRadius, impactGrains } from './iceFacets';
import { grainVolume, martianGrains } from './regolith';

const radiusMetres = { mars: 3396190, ...iceRadius };
type Surface = keyof typeof radiusMetres;
// Trilinear interpolation in the same repeating 32³ material as the ray pass.
function value(grid: Float32Array, x: number, y: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  const a = x - i,
    b = y - j,
    c = z - k;
  const left = i & 31,
    right = (i + 1) & 31;
  const top = (j & 31) << 5,
    bot = ((j + 1) & 31) << 5;
  const front = (k & 31) << 10,
    back = ((k + 1) & 31) << 10;
  return (
    (1 - c) *
      ((1 - b) * ((1 - a) * grid[front + top + left] + a * grid[front + top + right]) +
        b * ((1 - a) * grid[front + bot + left] + a * grid[front + bot + right])) +
    c *
      ((1 - b) * ((1 - a) * grid[back + top + left] + a * grid[back + top + right]) +
        b * ((1 - a) * grid[back + bot + left] + a * grid[back + bot + right]))
  );
}

// The grid footprint is wider than the fine material.
// Pre-project derivatives onto the tangent component of sunlight at the
// centre of this short traverse. A new light invalidates the whole mesh.
export class ProjectedGrains {
  private readonly bands: Float32Array[];
  readonly spectrum;
  constructor(
    readonly id: Surface,
    centre: Vec3,
    sun: Vec3,
  ) {
    this.spectrum = id === 'mars' ? martianGrains : id === 'europa' ? europaGrains : impactGrains[id];
    const dot = centre[0] * sun[0] + centre[1] * sun[1] + centre[2] * sun[2];
    const gain = Math.min(1, Math.max(0, dot * 8)) / (2.2 * (0.0265 + Math.max(0.22, dot)));
    const sx = ((sun[0] - dot * centre[0]) * gain) / 127,
      sy = ((sun[1] - dot * centre[1]) * gain) / 127,
      sz = ((sun[2] - dot * centre[2]) * gain) / 127;
    const grain = grainVolume();
    this.bands = this.spectrum.map(({ slope, albedo }) => {
      const data = new Float32Array(grain.length / 4);
      for (let i = 0, k = 0; i < data.length; i++, k += 4) {
        data[i] =
          albedo * (grain[k] / 255 - 0.5) -
          slope * (sx * (grain[k + 1] - 128) + sy * (grain[k + 2] - 128) + sz * (grain[k + 3] - 128));
      }
      return data;
    });
  }
  response(x: number, y: number, z: number, metres: number, seed: number) {
    let delta = 0;
    for (let i = 0; i < this.spectrum.length; i++) {
      const length = this.spectrum[i].metres;
      const weight = 1.3 - metres / length;
      if (weight <= 0) break;
      const f = radiusMetres[this.id] / length;
      delta +=
        Math.min(1, weight) *
        value(this.bands[i], x * f + seed - 0.5, y * f + 2.3 * seed - 0.5, z * f - 0.7 * seed - 0.5);
    }
    return 1 + Math.max(-0.52, Math.min(0.4, delta));
  }
}

// Only the material below the vertex spacing is missing in the mesh.
// Reconstruct the hit in body space from inverse depth. The solar phase
// is unchanged by a perturbed normal, so the leading change in the
// photometric response is due to incidence and emission.
export function shadeMeshMaterial(
  terrain: MartianMoonId | ProjectedGrains,
  req: DiscRequest,
  w: number,
  h: number,
  depth: Float32Array,
  pixels: Uint8ClampedArray,
) {
  const id = typeof terrain === 'string' ? terrain : terrain.id;
  const projected = typeof terrain === 'string' ? undefined : terrain;
  if (!projected && req.measuredMoonOnly) return;
  const lens = req.lens!,
    [ex, ey, ez] = lens.eye,
    [rx, ry, rz] = req.right,
    [ux, uy, uz] = req.up,
    [fx, fy, fz] = req.front;
  const [sx, sy, sz] = req.sunlight;
  const radius =
      typeof terrain === 'string' ? martianSites[terrain].radiusMetres : radiusMetres[terrain.id],
    seed = surfaceGrain(id)[0];
  const dx = (2 * lens.halfWidth) / w,
    dy = (2 * lens.halfHeight) / h;
  const pitch = radius * Math.max(dx, dy),
    limit = pitch / (projected ? 1.3 * projected.spectrum[0].metres : moonDustLimit);
  const gain = id === 'phobos' ? 1 : 0.63;
  const sample = new Float32Array(4);
  // A pair shares only the material term. Its geometry, lighting and
  // silhouette stay at detector resolution. Never combine depth layers.
  const step = req.moving ? 2 : 1;
  // Skip projections that contribute under 2.5% during navigation.
  const minimumWeight = req.moving ? 0.025 : 0.003;
  for (let row = 0; row < h; row++) {
    const v = (lens.shiftY ?? 0) + (h * 0.5 - row - 0.5) * dy;
    const ax = fx - v * ux,
      ay = fy - v * uy,
      az = fz - v * uz;
    let u = (lens.shiftX ?? 0) + (0.5 - w * 0.5) * dx;
    for (let i = row * w, end = i + w; i < end; i += step, u += dx * step) {
      const z0 = depth[i],
        k = i * 4;
      if (z0 <= limit || pixels[k + 1] < 22) continue;
      const pair =
        step === 2 && i + 1 < end && Math.abs(z0 - depth[i + 1]) < 0.045 * z0 && pixels[k + 5] >= 22;
      const inv = pair ? 0.5 * (z0 + depth[i + 1]) : z0;
      const centre = pair ? u + 0.5 * dx : u;
      const qx = ax - centre * rx,
        qy = ay - centre * ry,
        qz = az - centre * rz;
      const x = ex - qx / inv,
        y = ey - qy / inv,
        z = ez - qz / inv;
      const r2 = x * x + y * y + z * z,
        q2 = 1 + centre * centre + v * v;
      const dot = qx * x + qy * y + qz * z;
      if (dot <= 0 || (inv * dot) ** 2 <= limit * limit * r2 * q2) continue;
      const r = 1 / Math.sqrt(r2),
        q = 1 / Math.sqrt(q2);
      const mu = dot * r * q,
        inc = (sx * x + sy * y + sz * z) * r;
      const metres = pitch / (inv * mu);
      let factor;
      if (projected) {
        factor = projected.response(x * r, y * r, z * r, metres, seed);
      } else {
        sample[0] = sample[1] = sample[2] = sample[3] = 0;
        sampleMoonDust(x * radius, y * radius, z * radius, metres, seed, gain, sample, minimumWeight);
        const gx = sample[1],
          gy = sample[2],
          gz = sample[3];
        const dn = (gx * x + gy * y + gz * z) * r;
        const di = inc * dn - (gx * sx + gy * sy + gz * sz);
        const de = mu * dn - q * (gx * qx + gy * qy + gz * qz);
        const light = Math.max(0.12, inc);
        const change = ((mu * di) / light - de) / (light + mu);
        factor = (1 + sample[0]) * (1 + Math.max(-0.55, Math.min(0.4, change / 2.2)));
      }
      pixels[k] *= factor;
      pixels[k + 1] *= factor;
      pixels[k + 2] *= factor;
      if (pair) {
        pixels[k + 4] *= factor;
        pixels[k + 5] *= factor;
        pixels[k + 6] *= factor;
      }
    }
  }
}
