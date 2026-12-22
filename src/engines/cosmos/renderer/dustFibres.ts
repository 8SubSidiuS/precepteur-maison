import type { Vec3 } from '../types';
import { seededAtlasRandom } from '../galaxies/atlas-populations';
import { noise } from './terrainNoise';
import { sampleVolume } from './volumeSample';

// A resolved bundle on the near flank of the molecular head. All positions
// below are in the globule's own frame, including the illuminating association.
export const fibreMin: Vec3 = [-0.3, -0.42, -0.54];
export const fibreMax: Vec3 = [0.38, -0.075, 0.29];
export const fibreSize: Vec3 = [208, 96, 256];
export const fibreExtinction = 152;
// Effective visible-band anisotropy for interstellar dust (Draine 2003).
// The direct stellar field and diffuse illumination contribute equally here.
export const dustAsymmetry = 0.6;
export function dustScatterGain(cosine: number) {
  const g = dustAsymmetry;
  const d = 1 + g * g - 2 * g * Math.max(-1, Math.min(1, cosine));
  return 0.5 + 0.5 * (1 - g * g) / (d * Math.sqrt(d));
}
export const fibreDetailWeight = (radiusPx: number) => Math.max(0, Math.min(1, (radiusPx - 10) / 25));
export const fibreTexels = Math.max(...fibreSize.map((n, i) => (n - 1) / (fibreMax[i] - fibreMin[i])));

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const step = fibreSize.map((n, i) => (fibreMax[i] - fibreMin[i]) / (n - 1));
function trunk(t: number) {
  const z = fibreMin[2] + t * (fibreMax[2] - fibreMin[2]);
  const x = -0.09 + 0.22 * t + 0.058 * Math.sin(7.8 * t - 0.9) + 0.055 * (noise(4.8 * t, 3, 1) - 0.5);
  const y =
    -0.212 -
    0.092 * Math.exp(-(((z + 0.25) / 0.15) ** 2)) -
    0.023 * Math.sin(8.5 * t) +
    0.022 * (noise(7 * t, 8, 2) - 0.5);
  return [x, y, z] as Vec3;
}
const chartRoot = trunk(0.55);
export const fibreLandmark: Vec3 = [chartRoot[0] - 0.0406, chartRoot[1] - 0.06, chartRoot[2] - 0.0188];

interface Stream {
  parent: number;
  start: number;
  end: number;
  side: number;
  spread: number;
  width: number;
  phase: number;
  depth: number;
}
function streams() {
  const rng = seededAtlasRandom(28163);
  const paths: Stream[] = [
    { parent: -1, start: 0, end: 1, side: 1, spread: 0, width: 0.032, phase: 2.1, depth: 0 },
  ];
  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    if (p.depth === 3) continue;
    const count = p.depth === 0 ? 11 : p.depth === 1 ? 5 : 3;
    for (let j = 0; j < count; j++) {
      const a = ((j + 0.37 * rng()) / (count + 1)) * 0.79,
        b = Math.min(1, a + 0.24 + 0.5 * rng());
      paths.push({
        parent: i,
        start: p.start + (p.end - p.start) * a,
        end: p.start + (p.end - p.start) * b,
        side: (j % 2 ? 1 : -1) * (rng() > 0.82 ? -1 : 1),
        spread: p.width * ((j % 3 === 0 ? 0.76 : 1.65) + 2.35 * rng()),
        width: p.width * (0.31 + 0.23 * rng()),
        phase: rng() * 37,
        depth: p.depth + 1,
      });
    }
  }
  return paths;
}
let volume: Uint8Array | undefined;
export function fibreVolume(lamp: Vec3) {
  if (volume) return volume;
  const [nx, ny, nz] = fibreSize,
    plane = nx * ny,
    out = new Uint8Array(3 * plane * nz);
  const paths = streams(),
    cx = new Float64Array(paths.length),
    cy = cx.slice();
  const density = new Float32Array(plane),
    mantle = new Float32Array(plane);
  const columns = [new Float32Array(plane), new Float32Array(plane)];
  for (let iz = 0; iz < nz; iz++) {
    const t = iz / (nz - 1),
      [rootX, rootY, z] = trunk(t),
      col = columns[iz % 2],
      prev = columns[1 - (iz % 2)];
    density.fill(0);
    mantle.fill(0);
    for (const [i, p] of paths.entries()) {
      if (t < p.start || t > p.end) continue;
      const h = (t - p.start) / (p.end - p.start),
        arch = Math.sin(Math.PI * h),
        gate = clamp(arch * 5);
      const fray = noise(4 * h, p.phase, 7) - 0.5,
        curl = noise(11 * h, p.phase, 4) - 0.5;
      const x =
        p.parent < 0 ? rootX : cx[p.parent] + p.side * p.spread * arch * (0.76 + 0.64 * fray + 0.19 * curl);
      const y =
        p.parent < 0
          ? rootY
          : cy[p.parent] + p.spread * arch * (-0.27 + 0.41 * Math.sin(4 * h + p.phase) + 0.37 * fray);
      cx[i] = x;
      cy[i] = y;
      const grain = noise(13 * h, p.phase, 3);
      const width = p.width * (0.7 + 0.56 * noise(6 * h, p.phase, 1) + 0.17 * curl);
      const height = width * (0.49 + 0.26 * grain),
        skew = 0.37 * Math.sin(8 * h + p.phase);
      const x0 = (x - fibreMin[0]) / step[0],
        y0 = (y - fibreMin[1]) / step[1];
      const rx = (3.9 * width) / step[0],
        ry = (3.9 * (height + Math.abs(skew) * width)) / step[1];
      const amplitude = gate * (0.38 + 0.98 * grain) * (0.48 + 0.44 * p.depth);
      for (let iy = Math.max(0, Math.floor(y0 - ry)); iy <= Math.min(ny - 1, Math.ceil(y0 + ry)); iy++)
        for (let ix = Math.max(0, Math.floor(x0 - rx)); ix <= Math.min(nx - 1, Math.ceil(x0 + rx)); ix++) {
          const dx = (ix - x0) * step[0],
            dy = (iy - y0) * step[1] - skew * dx;
          const q = (dx / width) ** 2 + (dy / height) ** 2;
          if (q > 15) continue;
          const at = iy * nx + ix;
          density[at] += amplitude * Math.exp(-1.45 * q);
          // The tenuous material outside a dense strand can scatter light even
          // when the centre of the strand is opaque along the line of sight.
          mantle[at] += gate * (0.48 + 0.75 * grain) * Math.exp(-0.46 * q);
        }
    }
    for (let iy = 0; iy < ny; iy++)
      for (let ix = 0; ix < nx; ix++) {
        const x = fibreMin[0] + ix * step[0],
          y = fibreMin[1] + iy * step[1],
          at = iy * nx + ix;
        const sx = (x - lamp[0]) / (z - lamp[2]),
          sy = (y - lamp[1]) / (z - lamp[2]);
        const px = ix - (sx * step[2]) / step[0],
          py = iy - (sy * step[2]) / step[1];
        let incoming = 0;
        if (px >= 0 && px < nx - 1 && py >= 0 && py < ny - 1) {
          const a = Math.floor(px),
            b = Math.floor(py),
            fx = px - a,
            fy = py - b,
            k = b * nx + a;
          incoming =
            (1 - fy) * ((1 - fx) * prev[k] + fx * prev[k + 1]) +
            fy * ((1 - fx) * prev[k + nx] + fx * prev[k + nx + 1]);
        }
        if (!mantle[at]) {
          col[at] = incoming;
          continue;
        }
        // Compression folds are long along the stream and much finer across it.
        // The knots and tiny channels thus stay in place as the viewpoint changes.
        const fold = noise(19 * x + 3.1 * z, 26 * y - 3 * z, 7 * z + 13);
        const curl = noise(67 * x + 3.4 * fold, 61 * y - 2.2 * fold, 21 * z + 0.9 * fold);
        const grain = noise(157 * x + 3 * curl, 122 * y + 2.4 * fold, 57 * z - 1.6 * curl);
        const ridge = Math.exp(-(((curl + 0.19 * (grain - 0.5) - 0.49) / 0.094) ** 2));
        const rho = 1 - Math.exp(-density[at] * (0.21 + 2.4 * fold ** 2 + 1.7 * ridge));
        const tau = fibreExtinction * rho * step[2] * Math.sqrt(1 + sx * sx + sy * sy);
        col[at] = incoming + tau;
        const direct = Math.exp(-incoming - 0.5 * tau),
          haze = 1 - Math.exp(-mantle[at] * (0.37 + 1.54 * fold));
        const edge = Math.max(0, haze - 0.85 * rho),
          k = 3 * (iz * plane + at);
        out[k] = 255 * clamp(direct * (0.11 * haze + 0.98 * edge) * (0.19 + 0.75 * grain + 1.65 * ridge));
        out[k + 1] = 255 * rho;
        out[k + 2] =
          255 * clamp((0.2 + 0.53 * direct) * edge * (0.16 + 1.44 * ridge + 0.68 * grain) + 0.04 * direct * rho);
      }
  }
  return (volume = out);
}

// Clip to the finite patch before spending fine samples. Distances use the
// caller's ray parameter, so foreground stars cut off their own optical path.
export function fibreClip(
  eye: Vec3,
  dx: number,
  dy: number,
  dz: number,
  lo: number,
  hi: number,
  span: Float64Array,
) {
  for (let i = 0; i < 3; i++) {
    const d = i === 0 ? dx : i === 1 ? dy : dz,
      o = eye[i];
    if (Math.abs(d) < 1e-15) {
      if (o < fibreMin[i] || o > fibreMax[i]) return false;
      continue;
    }
    const a = (fibreMin[i] - o) / d,
      b = (fibreMax[i] - o) / d;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo >= hi) return false;
  }
  span[0] = lo;
  span[1] = hi;
  return true;
}
const inv = fibreMax.map((v, i) => 2 / (v - fibreMin[i]));
export function sampleFibres(data: Uint8Array, x: number, y: number, z: number, out: Float32Array, level = 0) {
  sampleVolume(
    data,
    (x - fibreMin[0]) * inv[0] - 1,
    (y - fibreMin[1]) * inv[1] - 1,
    (z - fibreMin[2]) * inv[2] - 1,
    out,
    fibreSize[0] >> level,
    fibreSize[1] >> level,
    fibreSize[2] >> level,
  );
}

export const fibreMaxLod = 3;
const levels: Uint8Array[] = [];
export function fibreLevels(lamp: Vec3) {
  if (levels.length) return levels;
  levels.push(fibreVolume(lamp));
  for (let l = 1; l <= fibreMaxLod; l++) {
    const w = fibreSize[0] >> l,
      h = fibreSize[1] >> l,
      d = fibreSize[2] >> l,
      prev = levels[l - 1],
      next = new Uint8Array(3 * w * h * d);
    for (let z = 0; z < d; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const src = 6 * ((z * 2 * h + y) * 2 * w + x),
            dst = 3 * ((z * h + y) * w + x),
            row = 6 * w,
            plane = 12 * w * h;
          for (let c = 0; c < 3; c++) {
            const k = src + c;
            next[dst + c] = Math.round(
              (prev[k] +
                prev[k + 3] +
                prev[k + row] +
                prev[k + row + 3] +
                prev[k + plane] +
                prev[k + plane + 3] +
                prev[k + plane + row] +
                prev[k + plane + row + 3]) /
                8,
            );
          }
        }
    levels.push(next);
  }
  return levels;
}

// Fine striations follow the surface where the optical depth of the parent
// bundle first becomes appreciable. The stored height gives the folds real
// depth; a Gaussian transverse profile gives them finite thickness edge-on.
export const skinSize = 1024,
  skinCentre = [chartRoot[0], chartRoot[2]] as const;
export const skinSpan = [0.29, 0.47] as const;
export const skinThickness = 0.00082;
export const skinTexels = skinSize / Math.min(...skinSpan);
const nominalY = Array.from({ length: 257 }, (_, i) => {
  const [x, y] = trunk(i / 256);
  return y - 0.06 - 0.095 * x;
});
const skinMaps: Uint8Array[] = [];
function readMap(
  data: Uint8Array | Float32Array,
  w: number,
  h: number,
  u: number,
  v: number,
  channels: number,
  out: Float32Array,
) {
  const x = clamp(u) * (w - 1),
    y = clamp(v) * (h - 1),
    ix = Math.min(w - 2, Math.floor(x)),
    iy = Math.min(h - 2, Math.floor(y));
  const fx = x - ix,
    fy = y - iy,
    k = (iy * w + ix) * channels,
    row = w * channels;
  for (let i = 0; i < channels; i++)
    out[i] =
      (1 - fy) * ((1 - fx) * data[k + i] + fx * data[k + channels + i]) +
      fy * ((1 - fx) * data[k + row + i] + fx * data[k + row + channels + i]);
}
/** A centreline from the same density strokes and folded surface used to draw the cloud. */
export interface FibrePath {
  points: Vec3[];
  fractions: number[];
  /** Arc length in the same local units as points. */
  length: number;
  entry: number;
}
let resolvedPath: FibrePath | undefined;

export function fibrePath(lamp: Vec3): FibrePath {
  skinLevels(lamp);
  return resolvedPath!;
}

export function pointOnFibre(path: FibrePath, fraction: number): Vec3 {
  const f = clamp(fraction);
  let lo = 0,
    hi = path.points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (path.fractions[mid] < f) lo = mid;
    else hi = mid;
  }
  const t = (f - path.fractions[lo]) / (path.fractions[hi] - path.fractions[lo]);
  const a = path.points[lo],
    b = path.points[hi];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}
// Deposit narrow tributaries into the resolved column. Each daughter starts
// on its own parent. Broad knots and fine strands share the illuminated skin.
function traceTributaries(base: Uint8Array, heights: Float32Array) {
  const rng = seededAtlasRandom(63224),
    sample = new Float32Array(3);
  const [nx, , nz] = fibreSize;
  const points: Vec3[] = [],
    lengths: number[] = [];
  let entry = 0;
  for (let group = 0; group < 28; group++) {
    const landmark = group === 0;
    const z0 = landmark ? fibreLandmark[2] - 0.074 : skinCentre[1] + (rng() - 0.62) * skinSpan[1];
    const span = landmark ? 0.171 : 0.042 + 0.238 * rng();
    const phase = rng() * 19,
      dir = rng() > 0.5 ? 1 : -1;
    const aim = landmark
      ? fibreLandmark[0] - trunk((fibreLandmark[2] - fibreMin[2]) / (fibreMax[2] - fibreMin[2]))[0]
      : 0.19 * (rng() - 0.5);
    const w = landmark ? 0.0021 : 0.00085 + 0.0022 * rng() ** 1.6;
    const lean = (rng() - 0.5) * 0.076,
      tilt = landmark ? 0.43 : rng(),
      branches = 3 + Math.floor(rng() * 3);
    const row = (z: number) => ((z - skinCentre[1]) / skinSpan[1] + 0.5) * (skinSize - 1);
    for (let j = Math.max(0, Math.ceil(row(z0))); j <= Math.min(skinSize - 1, Math.floor(row(z0 + span))); j++) {
      const z = skinCentre[1] + (j / (skinSize - 1) - 0.5) * skinSpan[1],
        t = (z - z0) / span;
      const root = trunk((z - fibreMin[2]) / (fibreMax[2] - fibreMin[2]))[0],
        flow = noise(6 * t, phase, 3) - 0.5;
      const main = root + aim + lean * (t - tilt) + w * (2.4 * flow + 0.8 * Math.sin(t * 8 + phase));
      const envelope = clamp(Math.sin(Math.PI * t) * 4);
      for (let child = 0; child <= branches; child++) {
        const start = (child - 1) * 0.14 + 0.08,
          f = clamp((t - start) / (0.42 + 0.23 * noise(child, phase, 2)));
        if (child && (f === 0 || f === 1)) continue;
        const bend = child ? Math.sin(Math.PI * f) : 0,
          side = child % 2 ? -dir : dir;
        const x = main + side * w * bend * (2.8 + 1.7 * child + 1.8 * noise(5 * f, phase, child));
        const width = w * (child ? 0.26 + 0.13 * child : 0.94) * (0.55 + 0.77 * noise(14 * t, phase, child + 1));
        readMap(
          heights,
          nx,
          nz,
          (x - fibreMin[0]) / (fibreMax[0] - fibreMin[0]),
          (z - fibreMin[2]) / (fibreMax[2] - fibreMin[2]),
          3,
          sample,
        );
        const margin = clamp((Math.min(j, skinSize - 1 - j) / skinSize) * 12);
        const patch =
          envelope *
          margin *
          clamp(3 * sample[1]) *
          (child ? bend ** 0.55 : 1) *
          (0.04 + 1.45 * noise(9 * t, phase, 11 + child) ** 3);
        const col = ((x - skinCentre[0]) / skinSpan[0] + 0.5) * (skinSize - 1),
          sigma = Math.max(0.8, (width * (skinSize - 1)) / skinSpan[0]);
        if (landmark && child === 0 && t >= 0.04 && t <= 0.96) {
          // Heights occupy the last two channels, unaffected by pigment deposition.
          const ix = Math.floor(col),
            at = 4 * (j * skinSize + ix),
            dx = col - ix;
          const h0 = 256 * base[at + 2] + base[at + 3],
            h1 = 256 * base[at + 6] + base[at + 7];
          const y = fibreMin[1] + ((h0 + dx * (h1 - h0)) / 65535) * (fibreMax[1] - fibreMin[1]);
          const prev = points.at(-1);
          lengths.push(prev ? lengths[lengths.length - 1] + Math.hypot(x - prev[0], y - prev[1], z - prev[2]) : 0);
          if (Math.abs(z - fibreLandmark[2]) < Math.abs((points[entry]?.[2] ?? Infinity) - fibreLandmark[2]))
            entry = points.length;
          points.push([x, y, z]);
        }
        for (
          let i = Math.max(0, Math.floor(col - 4 * sigma));
          i <= Math.min(skinSize - 1, Math.ceil(col + 4 * sigma));
          i++
        ) {
          const d = (i - col) / sigma,
            k = 4 * (j * skinSize + i);
          const edgeFade = clamp((Math.min(i, skinSize - 1 - i) / skinSize) * 12);
          const depth = patch * edgeFade * Math.exp(-0.64 * d * d),
            lit = patch * edgeFade * Math.exp(-1.7 * (d + 1.32) ** 2);
          base[k] += (255 - base[k]) * (1 - Math.exp(-1.45 * depth));
          base[k + 1] = Math.min(
            255,
            base[k + 1] * (1 - 0.62 * Math.min(1, depth)) + 255 * lit * (0.21 + 0.72 * sample[2]),
          );
        }
      }
    }
  }
  const total = lengths[lengths.length - 1];
  resolvedPath = { points, length: total, fractions: lengths.map((s) => s / total), entry: lengths[entry] / total };
}
export function skinLevels(lamp: Vec3) {
  if (skinMaps.length) return skinMaps;
  const data = fibreVolume(lamp),
    [nx, ny, nz] = fibreSize,
    heights = new Float32Array(nx * nz * 3);
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      let trans = 1,
        depth = 0,
        lit = 0;
      for (let iy = 0; iy < ny; iy++) {
        const k = 3 * ((iz * ny + iy) * nx + ix),
          tau = (data[k + 1] * step[1] * fibreExtinction) / 255;
        const loss = trans * (1 - Math.exp(-tau));
        depth += loss * (iy / (ny - 1));
        lit += (loss * data[k]) / 255;
        trans -= loss;
      }
      const w = 1 - trans,
        k = 3 * (iz * nx + ix);
      heights[k] = w > 0.001 ? depth / w : 0.55;
      heights[k + 1] = w;
      heights[k + 2] = w > 0.001 ? lit / w : 0;
    }
  const base = new Uint8Array(4 * skinSize ** 2),
    surface = new Float32Array(3);
  for (let j = 0; j < skinSize; j++) {
    const v = j / (skinSize - 1);
    const z = skinCentre[1] + (v - 0.5) * skinSpan[1];
    const root = trunk((z - fibreMin[2]) / (fibreMax[2] - fibreMin[2]));
    for (let i = 0; i < skinSize; i++) {
      const u = i / (skinSize - 1);
      const x = skinCentre[0] + (u - 0.5) * skinSpan[0];
      readMap(
        heights,
        nx,
        nz,
        (x - fibreMin[0]) / (fibreMax[0] - fibreMin[0]),
        (z - fibreMin[2]) / (fibreMax[2] - fibreMin[2]),
        3,
        surface,
      );
      const s = x - root[0];
      // Advect each scale in the same smooth flow. Feeding a sharp fine
      // crest into the next displacement can fold several crests into one texel.
      const bend = noise(14 * s + 3, 8 * z, 4);
      const along = s + 0.012 * (bend - 0.5) + 0.003 * Math.sin(25 * z),
        across = z + 0.012 * (noise(7 * s, 10 * z, 6) - 0.5);
      const fold = noise(59 * along + 5 * across, 25 * across - 7 * along, 9);
      const tuft = noise(145 * along + 14 * across + 0.12 * fold, 57 * across - 19 * along, 7);
      const grain = noise(271 * along - 23 * across + 0.09 * bend, 111 * across + 15 * along, 13);
      const signed = fold - 0.49 + 0.165 * (tuft - 0.5) + 0.045 * (grain - 0.5);
      const opening = 0.024 + 0.149 * noise(58 * z, 22 * s, 3) ** 2;
      const crease = Math.min(Math.abs(signed - opening), Math.abs(signed + opening * 0.72));
      const apron = Math.exp(-((signed / 0.23) ** 2)),
        ridge = Math.exp(-((crease / 0.049) ** 2));
      // Finer streams bend independently inside the broader fold. Their luminous
      // edge occupies the source-facing shoulder, offset from the absorbing crest.
      const feather = tuft - 0.51 + 0.34 * signed + 0.15 * (grain - 0.5);
      const wisps = Math.exp(-((feather / 0.067) ** 2));
      const micro = noise(453 * along - 45 * across + 0.12 * fold, 168 * across + 27 * along, 21);
      const down = grain - 0.48 + 0.21 * feather + 0.15 * (micro - 0.5);
      const hairs = Math.exp(-((down / 0.097) ** 2));
      const grainlet = noise(671 * along + 72 * across + 0.09 * tuft, 271 * across - 49 * along, 8);
      const lace = micro - 0.5 + 0.2 * down + 0.12 * (grainlet - 0.5);
      const fringe = Math.exp(-((lace / 0.13) ** 2));
      // Corrugated edges within the smallest resolved folds. These run along
      // the flow and disappear into the parent column in the coarser mip levels.
      const striation = noise(
        1300 * along - 97 * across + 2.4 * tuft + 0.57 * micro,
        95 * across + 85 * along + 0.74 * grain,
        19,
      );
      const split = striation - 0.5 + 0.19 * lace + 0.14 * (grainlet - 0.5);
      const curlTip = Math.exp(-((split / 0.14) ** 2));
      const veil = (0.42 + 0.58 * wisps) * (0.35 + 0.65 * grain);
      const active = (0.22 + 0.78 * apron) * (0.35 + 0.9 * ridge + 0.55 * wisps);
      const margin = clamp(Math.min(u, v, 1 - u, 1 - v) * 12),
        gate = clamp(surface[1] * 2.8) * margin;
      const dark =
        gate *
        (0.16 * apron * (0.3 + 0.9 * tuft) +
          0.39 * ridge +
          0.68 * wisps * (0.28 + 0.72 * apron) +
          0.49 * hairs * active +
          0.56 * fringe * (0.29 + 0.71 * wisps) * (0.48 + 0.52 * apron) +
          1.9 * curlTip * veil) *
        (0.5 + 0.88 * micro);
      const lip = Math.exp(-(((feather - 0.112) / 0.055) ** 2)) * (0.25 + 1.3 * grain ** 2);
      const fineLip = Math.exp(-(((down - 0.13) / 0.071) ** 2));
      const warm =
        gate *
        (0.035 * apron +
          0.47 * lip * (0.27 + 0.73 * apron) +
          0.43 * fineLip * active +
          0.42 * Math.exp(-(((lace - 0.14) / 0.105) ** 2)) * (0.18 + 0.82 * wisps) +
          1.75 * Math.exp(-(((split - 0.19) / 0.135) ** 2)) * veil) *
        (0.24 + 1.25 * surface[2]);
      const blue =
        gate *
        (0.045 * apron +
          0.29 * lip +
          0.41 * fineLip * active +
          0.38 * fringe * (0.17 + 0.83 * ridge) +
          1.15 * curlTip * veil) *
        (0.36 + 0.71 * (1 - surface[2]));
      const nominal = root[1] - 0.06 + 0.095 * s + 0.005 * (fold - 0.5);
      const envelopeY = fibreMin[1] + surface[0] * (fibreMax[1] - fibreMin[1]);
      const height = nominal + 0.009 * Math.tanh((envelopeY - 0.012 - nominal) / 0.038) + 0.0017 * (tuft - 0.5);
      const depth = (height - fibreMin[1]) / (fibreMax[1] - fibreMin[1]);
      const k = 4 * (j * skinSize + i);
      const height16 = Math.round(65535 * clamp(depth));
      base[k] = 255 * clamp(dark);
      base[k + 1] = 255 * clamp(0.73 * warm + 0.27 * blue);
      base[k + 2] = height16 >> 8;
      base[k + 3] = height16 & 255;
    }
  }
  traceTributaries(base, heights);
  skinMaps.push(base);
  for (let l = 1; l <= fibreMaxLod + 2; l++) {
    const n = skinSize >> l,
      prev = skinMaps[l - 1],
      next = new Uint8Array(4 * n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const k = 8 * (y * 2 * n + x),
          dst = 4 * (y * n + x);
        const sum = (c: number) => prev[k + c] + prev[k + c + 4] + prev[k + 8 * n + c] + prev[k + 8 * n + c + 4];
        next[dst] = Math.round(sum(0) * 0.25);
        next[dst + 1] = Math.round(sum(1) * 0.25);
        const height = Math.round((256 * sum(2) + sum(3)) * 0.25);
        next[dst + 2] = height >> 8;
        next[dst + 3] = height & 255;
      }
    skinMaps.push(next);
  }
  return skinMaps;
}
function surfaceAt(
  layers: Uint8Array[],
  u: number,
  v: number,
  lod: number,
  out: Float32Array,
  scratch: Float32Array,
) {
  const l = Math.floor(lod),
    n = skinSize >> l;
  readMap(layers[l], n, n, u, v, 4, out);
  if (lod > l) {
    readMap(layers[l + 1], n / 2, n / 2, u, v, 4, scratch);
    for (let c = 0; c < 4; c++) out[c] += (lod - l) * (scratch[c] - out[c]);
  }
  return fibreMin[1] + ((fibreMax[1] - fibreMin[1]) * (out[2] * 256 + out[3])) / 65535;
}
// Spend the extra integration steps only in cells crossing the thin folded sheet.
export function skinSteps(
  layers: Uint8Array[],
  x: number,
  y: number,
  z: number,
  lod: number,
  s: Float32Array,
  f: Float32Array,
) {
  const u = (x - skinCentre[0]) / skinSpan[0] + 0.5,
    v = (z - skinCentre[1]) / skinSpan[1] + 0.5;
  if (u <= 0 || u >= 1 || v <= 0 || v >= 1 || lod >= 3.5) return 5;
  const h = surfaceAt(layers, u, v, lod, s, f);
  return 5 + Math.ceil((7 - 2 * lod) * clamp((0.032 - Math.abs(y - h)) * 55));
}
function normalCdf(v: number) {
  return v > 5 ? 1 : v < -5 ? 0 : 1 / (1 + Math.exp(-v * (1.5976 + 0.07056 * v * v)));
}
// Integrate the thin surface profile between the two ends of a ray segment.
// A distant star, a grazing ray and a camera inside the bundle use the same column.
export function addSkin(
  layers: Uint8Array[],
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  lod: number,
  out: Float32Array,
  s: Float32Array,
  e: Float32Array,
  f: Float32Array,
) {
  const u = (x - skinCentre[0]) / skinSpan[0] + 0.5,
    v = (z - skinCentre[1]) / skinSpan[1] + 0.5;
  if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return;
  // Bound the sheet before its mip lookups. The largest modelled displacement
  // from this centre surface is .0123 in globule units.
  const iz = clamp((z - fibreMin[2]) / (fibreMax[2] - fibreMin[2])) * 256,
    index = Math.min(255, Math.floor(iz));
  const nominal = nominalY[index] + (iz - index) * (nominalY[index + 1] - nominalY[index]) + 0.095 * x;
  if (Math.abs(y - nominal) > 0.018 + Math.abs(dy) + Math.abs(dz) + 0.1 * Math.abs(dx)) return;
  const du = (dx * 0.5) / skinSpan[0],
    dv = (dz * 0.5) / skinSpan[1];
  const h0 = (y - dy * 0.5 - surfaceAt(layers, u - du, v - dv, lod, s, f)) / skinThickness;
  const h1 = (y + dy * 0.5 - surfaceAt(layers, u + du, v + dv, lod, e, f)) / skinThickness;
  if (Math.min(h0, h1) > 5 || Math.max(h0, h1) < -5) return;
  const delta = h1 - h0;
  const mean =
    Math.abs(delta) > 0.02 ? (normalCdf(h1) - normalCdf(h0)) / delta : Math.exp(-0.125 * (h0 + h1) ** 2) / 2.50663;
  // Sample colour at the optical centroid of this interval. Interpolating the
  // two end colours aliases a narrow strand as the ray crosses successive cells.
  const t =
    Math.abs(delta) > 0.25 && mean > 0.00001
      ? clamp(((Math.exp(-0.5 * h0 * h0) - Math.exp(-0.5 * h1 * h1)) / (2.50663 * mean * delta) - h0) / delta)
      : 0.5;
  surfaceAt(layers, u + (2 * t - 1) * du, v + (2 * t - 1) * dv, lod, s, f);
  const profile = mean / (skinThickness * 255),
    dust = s[0],
    edge = s[1];
  out[1] += (profile * dust * 2.4) / fibreExtinction;
  out[0] += profile * edge * 0.025;
  out[2] += profile * (0.72 * edge + 0.038 * dust) * 0.022;
}
