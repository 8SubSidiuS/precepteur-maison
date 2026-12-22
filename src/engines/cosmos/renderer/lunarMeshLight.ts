import type { DiscRequest } from './flightDisc';
import type { RadialShape, TerrainPatch } from './radialShape';
import { cross3, dot3, normalize3 } from '../physics/ephemeris';
import { meshIntensity, scatteredLight } from './terrainScattering';
import type { SolarSlopes } from './solarTerrain';
import type { Vec3 } from '../types';

// Original samples interleave height and the two slopes. Coarser levels
// store three bytes per texel (visibility, east slope, north slope).
type Mip = { width: number; bytes: Uint8Array };
export function* lunarLightLevels(
  field: TerrainPatch,
  sun: Vec3,
  range: number,
  angle: number,
  slice: number,
) {
  const { width, height, bounds, bytes } = field;
  const lat = Math.PI * (0.5 - bounds[1] - 0.5 * bounds[3]),
    lon = Math.PI * 2 * (bounds[0] + 0.5 * bounds[2] - 0.5);
  const n: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0];
  const z = dot3(sun, n),
    dx = -dot3(sun, east) / ((2 * Math.PI * bounds[2] * Math.cos(lat)) / width),
    dy = dot3(sun, cross3(n, east)) / ((Math.PI * bounds[3]) / height);
  const major = Math.max(Math.abs(dx), Math.abs(dy));
  const stepX = dx >= 0 ? 1 : -1,
    stepY = dy >= 0 ? 1 : -1;
  const stride = width / 2;
  let target = new Uint8Array(3 * stride * stride);
  // Orthographic light on the local tangent plane. Travel away from
  // the Sun, dropping the projected horizon by "rise" height codes per
  // pair of cells. Interpolate between upstream samples where the path
  // crosses a row obliquely to avoid stripes from integer shifts.
  // The direction of traversal keeps both upstream values intact.
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const delta = major ? (horizontal ? dy : dx) / major : 0;
  const step = major ? (2 * 65535) / (major * range) : 0;
  const rise = z * step;
  const bias = Math.min(0.2 * step, 0.45 * rise);
  const softness = Math.max(0, angle) * step;
  const line = new Float64Array(stride),
    run = new Uint16Array(stride);

  let deadline = performance.now() + slice;
  // Use the same high-Sun cutoff as shapeSunlight().
  const cast = z > 0 && z < 0.55;
  const move = Math.sign(delta),
    weight = Math.abs(delta);
  const reverse = move > 0;
  for (let j = 0; j < stride; j++) {
    const row = (horizontal ? stepX : stepY) > 0 ? j : stride - 1 - j;
    for (let offset = 0; offset < stride; offset++) {
      const col = reverse ? stride - 1 - offset : offset;
      const x = horizontal ? row : col,
        y = horizontal ? col : row;
      const k = 3 * (y * stride + x);
      const a = 8 * (y * width + x),
        b = a + 4 * width;
      target[k + 1] = (bytes[a + 2] + bytes[a + 6] + bytes[b + 2] + bytes[b + 6] + 2) >> 2;
      target[k + 2] = (bytes[a + 3] + bytes[a + 7] + bytes[b + 3] + bytes[b + 7] + 2) >> 2;
      if (!cast) {
        target[k] = 255;
        continue;
      }
      const code =
        ((bytes[a] + bytes[a + 4] + bytes[b] + bytes[b + 4]) * 256 +
          bytes[a + 1] +
          bytes[a + 5] +
          bytes[b + 1] +
          bytes[b + 5]) *
        0.25;
      const prev = col - move;
      const high =
        prev < 0 || prev >= stride || !j ? -Infinity : line[col] + weight * (line[prev] - line[col]) - rise;
      if (code >= high) {
        target[k] = 255;
        line[col] = code;
        run[col] = 0;
      } else {
        const distance = run[weight > 0.5 ? prev : col] + 1;
        const half = Math.max(1, softness * distance);
        const gap = code - high + bias;
        target[k] = gap <= -half ? 0 : gap >= half ? 255 : Math.round(127.5 + (127.5 * gap) / half);
        line[col] = high;
        run[col] = distance;
      }
    }
    if ((j & 15) === 15 && performance.now() >= deadline) {
      yield;
      deadline = performance.now() + slice;
    }
  }
  const chain: Mip[] = [
    { width, bytes },
    { width: stride, bytes: target },
  ];
  for (let side = stride; chain.length < 6; side >>= 1) {
    const next = new Uint8Array((3 * side * side) / 4);
    for (let y = 0, k = 0; y < side; y += 2) {
      for (let x = 0; x < side; x += 2, k += 3) {
        const a = 3 * (y * side + x),
          b = a + 3 * side;
        for (let c = 0; c < 3; c++)
          next[k + c] = (target[a + c] + target[a + 3 + c] + target[b + c] + target[b + 3 + c] + 2) >> 2;
      }
      if ((y & 31) === 30 && performance.now() >= deadline) {
        yield;
        deadline = performance.now() + slice;
      }
    }
    target = next;
    chain.push({ width: side >> 1, bytes: next });
  }
  return chain;
}

// Sample the measured gradients and shadow in the same footprint.
// Reuse this scratch value for every fragment, including map joins.
class FilteredSlope {
  east = 0;
  north = 0;
  sun = 0;
  private tap(chain: Mip[], lod: number, x: number, y: number, weight: number) {
    const level = chain[lod],
      stride = lod ? 3 : 4;
    const scale = 1 / (1 << lod);
    x = Math.max(0, Math.min((x + 0.5) * scale - 0.5, level.width - 1.001));
    y = Math.max(0, Math.min((y + 0.5) * scale - 0.5, level.width - 1.001));
    const xlo = x | 0,
      ylo = y | 0,
      f = x - xlo,
      g = y - ylo;
    const bytes = level.bytes,
      l = stride * (ylo * level.width + xlo),
      n = l + stride * level.width;
    const a = weight * (1 - g) * (1 - f),
      b = weight * (1 - g) * f,
      c = weight * g * (1 - f),
      d = weight * g * f;
    const i = l + stride - 2,
      j = n + stride - 2;
    this.east += a * bytes[i] + b * bytes[i + stride] + c * bytes[j] + d * bytes[j + stride];
    this.north +=
      a * bytes[i + 1] + b * bytes[i + 1 + stride] + c * bytes[j + 1] + d * bytes[j + 1 + stride];
    if (lod === 0) {
      // Full-res texels keep both height bytes. The shadow is in level 1.
      const mask = chain[1],
        s = Math.max(0, Math.min((x - 0.5) * 0.5, mask.width - 1.001)),
        t = Math.max(0, Math.min((y - 0.5) * 0.5, mask.width - 1.001));
      const u = s - (s | 0),
        v = t - (t | 0),
        m = 3 * ((t | 0) * mask.width + (s | 0)),
        p = m + 3 * mask.width;
      this.sun +=
        weight *
        ((1 - v) * ((1 - u) * mask.bytes[m] + u * mask.bytes[m + 3]) +
          v * ((1 - u) * mask.bytes[p] + u * mask.bytes[p + 3]));
    } else {
      this.sun += a * bytes[l] + b * bytes[l + 3] + c * bytes[n] + d * bytes[n + 3];
    }
  }
  sample(chain: Mip[], x: number, y: number, ratio: number, available: number) {
    const size = chain[0].width;
    const edge = Math.min(x + 0.5, y + 0.5, size - 0.5 - x, size - 0.5 - y);
    if (edge <= 0) return available;
    let weight = available;
    if (edge < size * 0.025) {
      const t = (edge * 40) / size;
      weight *= t * t * (3 - 2 * t);
    }
    const lod = ratio < 2 ? 0 : ratio < 4 ? 1 : ratio < 8 ? 2 : ratio < 16 ? 3 : ratio < 32 ? 4 : 5;
    const transition = ratio / (1 << lod);
    if (lod < 5 && transition > 1.55) {
      const blend = (transition - 1.55) / 0.45;
      this.tap(chain, lod + 1, x, y, weight * blend);
      this.tap(chain, lod, x, y, weight * (1 - blend));
    } else this.tap(chain, lod, x, y, weight);
    return available - weight;
  }
}
// Deferred shading for the three square LROC/SLDEM grids. The coarse
// geometry provides depth and silhouettes. Only the visible layer pays
// for high-frequency light, sampled at the current camera resolution.
export class LunarMeshLight {
  private mips: Mip[][] = [];
  private readonly slope = new FilteredSlope();
  private constructor(
    private readonly outer: TerrainPatch,
    private readonly fine: TerrainPatch,
    private readonly broad: TerrainPatch,
    private readonly colour: NonNullable<SolarSlopes['colour']>,
    private readonly sunlight: Vec3,
    private readonly angularRadius: number,
  ) {}
  static create(survey: SolarSlopes | undefined, shape: RadialShape, centre: Vec3, req: DiscRequest) {
    // Near the terminator an off-map peak can occlude the light. Leave
    // full spherical visibility to the original vertex shader there.
    if (
      !survey ||
      survey.shape !== shape ||
      !survey.colour ||
      req.shine ||
      dot3(centre, req.sunlight) < 0.075
    )
      return;
    const { patch, surroundings, regions } = shape;
    if (!shape.nac || !patch || !surroundings || !regions?.[0]) return;
    if ([regions[0], patch, surroundings].some((p) => p.width !== p.height || p.width < 64 || p.width % 32))
      return;
    return new LunarMeshLight(
      patch,
      regions[0],
      surroundings,
      survey.colour,
      req.sunlight,
      req.sunAngularRadius ?? 0,
    );
  }
  *build(shape: RadialShape, slice: number) {
    const levels = [];
    for (const layer of [this.fine, this.outer, this.broad])
      levels.push(
        yield* lunarLightLevels(layer, this.sunlight, shape.max - shape.min, this.angularRadius, slice),
      );
    this.mips = levels;
  }
  // Minimum inverse depth for triangles that can omit vertex colours.
  cut = Infinity;
  update(req: DiscRequest) {
    const l = req.lens!;
    // Conservative depth-only zone. A point closer than this distance
    // stays in the opaque interior of the largest regional map. Account
    // for both shifted corners, and leave the far crossfade to vertices.
    const [left, top, width, height] = this.broad.bounds;
    const normal = normalize3(l.eye),
      lat = Math.asin(normal[2]);
    const du = 0.5 + Math.atan2(normal[1], normal[0]) / (2 * Math.PI) - left,
      dv = 0.5 - lat / Math.PI - top;
    const margin = Math.min(
      Math.PI * (Math.min(dv, height - dv) - height * 0.03),
      2 * Math.PI * (Math.min(du, width - du) - width * 0.03) * Math.cos(Math.abs(lat) + 0.04),
    );
    this.cut =
      margin > 0
        ? Math.max(70, 1.1 / margin) *
          Math.hypot(1, Math.abs(l.shiftX ?? 0) + l.halfWidth, Math.abs(l.shiftY ?? 0) + l.halfHeight)
        : Infinity;
  }
  draw(req: DiscRequest, w: number, h: number, depth: Float32Array, pixels: Uint8ClampedArray) {
    const lens = req.lens!,
      { eye } = lens;
    const normal = normalize3(eye),
      east = normalize3([-eye[1], eye[0], 0]),
      north = cross3(normal, east);
    const xy = Math.hypot(eye[0], eye[1]),
      r = Math.hypot(...eye);
    const u = 0.5 + Math.atan2(eye[1], eye[0]) / (2 * Math.PI),
      v = 0.5 - Math.asin(normal[2]) / Math.PI;
    const sx = dot3(req.sunlight, east),
      sy = dot3(req.sunlight, north),
      sz = dot3(req.sunlight, normal);
    const tx = dot3(req.right, east),
      ty = dot3(req.right, north),
      tz = dot3(req.right, normal);
    const ux = dot3(req.up, east),
      uy = dot3(req.up, north),
      uz = dot3(req.up, normal);
    const fx = dot3(req.front, east),
      fy = dot3(req.front, north),
      fz = dot3(req.front, normal);
    const pitch = (2 * lens.halfWidth) / w;
    const { fine, outer, broad, slope, mips } = this;
    const x0 = ((u - fine.bounds[0]) * fine.width) / fine.bounds[2] - 0.5,
      y0 = ((v - fine.bounds[1]) * fine.height) / fine.bounds[3] - 0.5;
    const x1 = ((u - outer.bounds[0]) * outer.width) / outer.bounds[2] - 0.5,
      y1 = ((v - outer.bounds[1]) * outer.height) / outer.bounds[3] - 0.5;
    const mx = fine.width / (2 * Math.PI * fine.bounds[2]),
      my = fine.height / (Math.PI * fine.bounds[3]);
    const nx = outer.width / (2 * Math.PI * outer.bounds[2]),
      ny = outer.height / (Math.PI * outer.bounds[3]);
    const x2 = ((u - broad.bounds[0]) * broad.width) / broad.bounds[2] - 0.5,
      y2 = ((v - broad.bounds[1]) * broad.height) / broad.bounds[3] - 0.5;
    const px = broad.width / (2 * Math.PI * broad.bounds[2]),
      py = broad.height / (Math.PI * broad.bounds[3]);
    const sl = normal[2],
      co = xy / r;
    const albedo = this.colour.rgb,
      W = this.colour.width,
      H = this.colour.height,
      west = W * u - 0.5,
      northEdge = H * v - 0.5;
    const projectU = W / (2 * Math.PI),
      projectV = H / Math.PI;
    const cut = this.cut;
    const partial = req.moving;
    for (let j = 0, k = 0; j < h; j++) {
      const b = (lens.shiftY ?? 0) + lens.halfHeight * (1 - (2 * j + 1) / h);
      const ax = fx - b * ux,
        ay = fy - b * uy,
        az = fz - b * uz;
      let a = (lens.shiftX ?? 0) - lens.halfWidth + pitch * 0.5;
      for (let i = 0; i < w; i++, k++, a += pitch) {
        const inv = depth[k];
        if (!(inv > 0)) continue;
        const out = k * 4;

        // Shade alternating centres in motion only, away from relief edges.
        // The inverse depth of a planar facet is affine in screen space.
        if (partial && (i + j) & 1 && i > 0 && i + 1 < w && j > 0 && j + 1 < h && inv > cut) {
          const tol = 0.08 * inv;
          if (
            Math.abs(depth[k - 1] - inv) < tol &&
            Math.abs(depth[k + 1] - inv) < tol &&
            Math.abs(depth[k - w] - inv) < tol &&
            Math.abs(depth[k + w] - inv) < tol
          ) {
            pixels[out + 3] = 1;
            continue;
          }
        }
        if (inv > 22) {
          const qx = ax - a * tx,
            qy = ay - a * ty,
            qz = az - a * tz;
          // Tangent-plane offsets, including the second-order latitude
          // term. All detailed samples are within the regional tile.
          const horizontal = xy * inv - co * qz + sl * qy;
          const du = -qx / horizontal,
            dv = (qy + (0.5 * sl * qx * qx) / horizontal) / (r * inv - qz);
          slope.east = slope.north = slope.sun = 0;
          const footprint = pitch / inv;
          let rest = slope.sample(mips[0], x0 + mx * du, y0 + my * dv, footprint * my, 1);
          if (rest > 0) rest = slope.sample(mips[1], x1 + nx * du, y1 + ny * dv, footprint * ny, rest);
          if (rest > 0) rest = slope.sample(mips[2], x2 + px * du, y2 + py * dv, footprint * py, rest);
          if (rest < 1) {
            const unit = 1 / (1 - rest);
            const de = (slope.east * unit - 128) * 0.01,
              dn = (slope.north * unit - 128) * 0.01,
              sun = (slope.sun * unit) / 255;
            const invN = 1 / Math.sqrt(1 + de * de + dn * dn);
            const incidence = Math.max(0, sz - sx * de - sy * dn) * invN;
            const emission = (Math.max(0, qz - qx * de - qy * dn) * invN) / Math.sqrt(1 + a * a + b * b);
            const light = meshIntensity(
              0.0015 + scatteredLight(0.75, incidence * sun, incidence, emission),
            );
            const weight = (1 - rest) * Math.min(1, (inv - 22) * 0.023);
            const su = west + projectU * du,
              sv = northEdge + projectV * dv;
            const col = su | 0,
              line = sv | 0,
              fu = su - col,
              fv = sv - line,
              top = 3 * (W * line + col),
              bottom = top + 3 * W;
            for (let c = 0; c < 3; c++) {
              const value =
                ((1 - fv) * ((1 - fu) * albedo[top + c] + fu * albedo[top + 3 + c]) +
                  fv * ((1 - fu) * albedo[bottom + c] + fu * albedo[bottom + 3 + c])) *
                light;
              pixels[out + c] = pixels[out + c] * (1 - weight) + value * weight;
            }
            pixels[out + 3] = 255;
          }
        }
      }
    }

    // All four neighbours were computed for this pose. Neither a change
    // of camera nor a cancellation can introduce samples from an old view.
    if (partial) {
      const step = w * 4;
      for (let y = 1; y < h - 1; y++) {
        for (let k = 4 * (y * w + 1 + (y & 1)), end = 4 * ((y + 1) * w - 1); k < end; k += 8) {
          if (pixels[k + 3] !== 1) continue;
          for (let c = k; c < k + 3; c++)
            pixels[c] = (pixels[c - 4] + pixels[c + 4] + pixels[c - step] + pixels[c + step] + 2) >> 2;
          pixels[k + 3] = 255;
        }
      }
    }
  }
}
