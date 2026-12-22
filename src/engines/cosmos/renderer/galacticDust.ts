/** A periodic turbulent column-density field. Its mip pyramid filters out detail
 * finer than a projected pixel. Both the coordinates and warp live in the disk. */
const size = 256;
let levels: Float32Array[] | undefined;
const tileClamp = (v: number) => Math.min(1, Math.max(0, v));
function hash(x: number, y: number) {
  let n = Math.imul(x + 267, 1597334677) ^ Math.imul(y + 917, 3812015801);
  n = Math.imul(n ^ (n >>> 16), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
function periodic(x: number, y: number, cycles: number) {
  const u = x * cycles,
    v = y * cycles,
    ix = Math.floor(u),
    iy = Math.floor(v);
  let a = u - ix,
    b = v - iy;
  a *= a * (3 - 2 * a);
  b *= b * (3 - 2 * b);
  const m = cycles - 1;
  return (
    (1 - b) * ((1 - a) * hash(ix & m, iy & m) + a * hash((ix + 1) & m, iy & m)) +
    b * ((1 - a) * hash(ix & m, (iy + 1) & m) + a * hash((ix + 1) & m, (iy + 1) & m))
  );
}
export function dustPyramid() {
  if (levels) return levels;
  const tile = new Float32Array(size * size);
  let mass = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size;
      const s = u + 0.17 * periodic(u, v, 4) + 0.041 * periodic(u + 0.37, v, 16);
      const t = v + 0.22 * periodic(v, u + 0.61, 4) + 0.04 * periodic(v, s, 16);
      const large = periodic(s, t, 8),
        medium = periodic(s * 2, t, 16),
        fine = periodic(s, t, 64);
      const field = large * 0.61 + medium * 0.27 + fine * 0.12;
      const fold = periodic(s + t, t - s + 0.12 * medium, 8);
      const crest = (field - 0.47 - 0.16 * (fold - 0.5)) / (0.067 + 0.076 * fine);
      const clump = tileClamp((field - 0.24) * 1.7);
      const gate = tileClamp((0.72 * large + 0.28 * fold - 0.24) * 1.85);
      const density = 0.57 * clump ** 1.4 + Math.exp(-crest * crest) * gate * (0.14 + 0.48 * medium * medium);
      tile[y * size + x] = density;
      mass += density;
    }
  // Mip filtering preserves column mass. An unresolved sample must match the
  // reference column subtracted again by the fine-detail pass.
  const normalize = (0.34 * tile.length) / mass;
  for (let i = 0; i < tile.length; i++) tile[i] *= normalize;
  const all = [tile];
  for (let side = size; side > 1; side /= 2) {
    const prev = all[all.length - 1],
      half = side / 2,
      next = new Float32Array(half * half);
    for (let j = 0; j < half; j++)
      for (let i = 0; i < half; i++) {
        const k = 2 * j * side + 2 * i;
        next[j * half + i] = (prev[k] + prev[k + 1] + prev[k + side] + prev[k + side + 1]) * 0.25;
      }
    all.push(next);
  }
  levels = all;
  return all;
}
function bilinear(field: Float32Array, side: number, u: number, v: number) {
  const x = u * side - 0.5,
    y = v * side - 0.5,
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    m = side - 1;
  const row = (j & m) * side,
    next = ((j + 1) & m) * side,
    l = i & m,
    r = (i + 1) & m;
  return (
    (1 - b) * ((1 - a) * field[row + l] + a * field[row + r]) +
    b * ((1 - a) * field[next + l] + a * field[next + r])
  );
}
/** Filtered transverse cut through the dusty layer. Shearing successive
 * heights keeps wisps attached to the disk when the sightline grazes it. */
export function dustCrossSection(x: number, y: number, z: number) {
  return bilinear(dustPyramid()[2], 64, 1.9 * x + 0.46 * y + 2.7 * z, 2.6 * y - 0.39 * x - 4.1 * z);
}
function filtered(u: number, v: number, footprint: number) {
  const all = dustPyramid(),
    lod = Math.min(all.length - 1, Math.max(0, Math.log2(Math.max(1, footprint * size))));
  const level = Math.floor(lod),
    f = lod - level;
  const here = bilinear(all[level], size >> level, u, v);
  return f ? here + (bilinear(all[level + 1], size >> (level + 1), u, v) - here) * f : here;
}
// Redistribute the column in one broad ridge among progressively narrower
// branches. Each Gaussian carries the same integrated column after pixel filtering.
function band(distance: number, width: number, pixel: number) {
  const variance = width * width + pixel * pixel;
  return (0.11 / Math.sqrt(variance)) * Math.exp((-0.5 * distance * distance) / variance);
}
/** Column fluctuations relative to the coarse optical-depth model, with continuous
 * scale transitions and two decorrelated bands of narrow filaments. */
export function cloudColumn(x: number, y: number, footprint: number, seed: number, spiral = false) {
  const r2 = x * x + y * y;
  const twist = 0.64 * Math.log(0.26 + r2),
    c = Math.cos(twist),
    s = Math.sin(twist);
  const u = x * c - y * s + seed,
    v = x * s + y * c - seed * 0.36;
  const broad = filtered(u * 2.35, v * 3.7, footprint * 3.7);
  // Warp the small filaments with a low-pass flow. A sharp density crest used
  // as a displacement would fold the coordinates back across many neighbours.
  const flow = bilinear(dustPyramid()[4], 16, 1.6 * u, 2.3 * v);
  const narrow = filtered(
    (u * 0.75 + v * 0.35) * 13 + flow * 0.18,
    (v * 0.85 - u * 0.39) * 17 + flow * 0.25,
    footprint * 18,
  );
  const fine = filtered((v + u * 0.3) * 65 + flow * 0.39, (u - v * 0.13) * 84 + flow * 0.52, footprint * 88);
  const background = 0.54 * broad + 0.33 * narrow + 0.13 * fine;
  if (!spiral || r2 < 0.013 || footprint > 0.006) return background;
  // Work along and across a logarithmic spiral. Integer angular repeats keep
  // the field continuous across atan2's seam. Use the stretched footprint for
  // filtering so narrow fibers do not sparkle when seen from above the disk.
  const radius = Math.sqrt(r2),
    turn = Math.atan2(y, x) / (2 * Math.PI);
  const winding = turn - 0.75 * Math.log(radius);
  const warp = bilinear(dustPyramid()[4], 16, 4 * turn + seed, 8 * winding + seed);
  const uFiber = 8 * turn + seed + 0.12 * flow,
    vFiber = 31 * winding + 0.36 * warp + 0.13 * flow;
  const fibers = filtered(uFiber, vFiber, (footprint * 26) / radius);
  const threads = filtered(3 * uFiber + 0.16 * flow, 2 * vFiber + 0.26 * warp, (footprint * 58) / radius);
  const resolve = tileClamp((0.006 - footprint) / 0.004) * tileClamp((r2 - 0.013) * 22);
  const pixel = (footprint * 23) / radius;
  const envelope = filtered(
    5 * turn + seed + 0.16 * flow,
    5 * winding + 0.28 * warp,
    Math.max(1 / 64, (footprint * 8) / radius),
  );
  const cross = envelope - 0.36 + 0.027 * (fibers - 0.34);
  const fork =
    0.014 + 0.092 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (5 * turn + 2.5 * Math.log(radius)) + 9 * flow)) ** 2;
  const split = 0.007 + 0.031 * warp + 0.017 * threads;
  const parent = band(cross, 0.11, pixel);
  const daughters = 0.56 * band(cross - fork, 0.068, pixel) + 0.44 * band(cross + fork * 1.3, 0.063, pixel);
  const fineBands =
    0.29 * band(cross - fork - split, 0.034, pixel) +
    0.27 * band(cross - fork + split, 0.039, pixel) +
    0.25 * band(cross + fork * 1.3 - split, 0.032, pixel) +
    0.19 * band(cross + fork * 1.3 + split, 0.034, pixel);
  const shape =
    0.16 *
    tileClamp((broad - 0.1) * 2.6) *
    (daughters - parent + tileClamp(1 - pixel / 0.055) * (fineBands - daughters));
  return background + resolve * (0.42 * (fibers - 0.34) + 0.17 * (threads - 0.34) + shape);
}
