import { noiseLattice } from './terrainNoise';

// JunoCam sees individual bright cloud fronts 10–20 km above a deeper deck.
// Model a representative separation. Opacity and the arrangement of the fronts are simulated.
export const cloudHeight = 15 / 71492;
export const cloudGridSize = 512;
let levels: Uint8Array<ArrayBuffer>[] | undefined;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function field(u: number, v: number, n: number, seed: number) {
  const x = u * n,
    y = v * n,
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    mask = n - 1;
  const at = (ix: number, iy: number) =>
    noiseLattice[(seed + (ix & mask) * 83 + (iy & mask) * 679) & 32767];
  return mix(
    mix(at(i, j), at(i + 1, j), a * a * (3 - 2 * a)),
    mix(at(i, j + 1), at(i + 1, j + 1), a * a * (3 - 2 * a)),
    b * b * (3 - 2 * b),
  );
}
export function cloudDensityLevels() {
  if (levels) return levels;
  const size = cloudGridSize,
    base = new Uint8Array(size * size);
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const u = (col + 0.5) / size,
        v = (row + 0.5) / size;
      const x = u + 0.112 * field(u, v, 4, 182) + 0.034 * field(u, v, 16, 1370);
      const y = v + 0.129 * field(u, v, 4, 2900) + 0.038 * field(u, v, 8, 5100);
      const broad = field(x, y, 8, 197);
      const sx = x + 0.082 * broad,
        sy = y + 0.043 * field(x, y, 16, 3741);
      const body = field(sx, sy, 32, 76),
        fine = field(sx + 0.021 * body, sy, 64, 83);
      const ridge = 1 - Math.abs(2 * field(sx, sy + 0.032 * fine, 32, 572) - 1);
      base[row * size + col] = Math.round(
        255 *
          Math.min(1, Math.max(0, 0.38 * broad + 0.42 * body + 0.14 * fine + 0.23 * ridge ** 4 - 0.055)),
      );
    }
  levels = [base];
  for (let n = size; n > 1; n /= 2) {
    const old = levels[levels.length - 1],
      next = new Uint8Array((n * n) / 4);
    for (let j = 0; j < n / 2; j++)
      for (let i = 0; i < n / 2; i++) {
        const p = 2 * (j * n + i);
        next[(j * n) / 2 + i] = Math.round((old[p] + old[p + 1] + old[p + n] + old[p + n + 1]) / 4);
      }
    levels.push(next);
  }
  return levels;
}
export function cloudDensity(data: Uint8Array, size: number, u: number, v: number) {
  const x = u * size - 0.5,
    y = v * size - 0.5,
    i = Math.floor(x),
    j = Math.floor(y),
    mask = size - 1;
  const a = i & mask,
    b = (i + 1) & mask,
    n = (j & mask) * size,
    s = ((j + 1) & mask) * size;
  return mix(mix(data[n + a], data[n + b], x - i), mix(data[s + a], data[s + b], x - i), y - j) / 255;
}
// Distance along an outward ray from the lower deck to the upper layer.
// The rationalized quadratic stays finite at a horizontal line of sight.
export const toCloudLayer = (mu: number) => {
  const z = Math.max(0, mu),
    dh = cloudHeight * (2 + cloudHeight);
  return dh / (Math.sqrt(z * z + dh) + z);
};
