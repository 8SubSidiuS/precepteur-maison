import type { Vec3 } from '../types';
import { lamps } from './pleiadesFlight';
import type { GalaxyView } from './galaxySky';

// Local parsecs, crop outside the illuminated core. Each channel stores the
// incident V-band light of one star in optically thin dust, before scattering.
export const grid = [112, 80, 96] as const;
export const lower: Vec3 = [-3.6, -2.7, -7.4],
  upper: Vec3 = [3.6, 2.7, 1.8];
export const illuminators = ['Alcyone', 'Mérope', 'Électre', 'Maïa'].map(
  (name) => lamps.find((s) => s.name === name)!,
);
const model = illuminators.map((s) => s.position);
const g = 0.58,
  sq = (x: number) => x * x;
export const phase = (mu: number) => (1 - g * g) / (1 + g * g - 2 * g * Math.max(-1, Math.min(1, mu))) ** 1.5;
let voxels: Uint8Array<ArrayBuffer> | undefined;
function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let a = x - i,
    b = y - j;
  a *= a * (3 - 2 * a);
  b *= b * (3 - 2 * b);
  return (
    (1 - b) * ((1 - a) * hash(i, j) + a * hash(i + 1, j)) +
    b * ((1 - a) * hash(i, j + 1) + a * hash(i + 1, j + 1))
  );
}
// Filament bundles embedded in three corrugated layers. Their morphology and
// depth are illustrative. Directions and radiant powers of the lamps are data.
export function reflectionVolume() {
  if (voxels) return voxels;
  const [nx, ny, nz] = grid,
    bytes = new Uint8Array(nx * ny * nz * 4);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const X = lower[0] + ((x + 0.5) * (upper[0] - lower[0])) / nx,
        Y = lower[1] + ((y + 0.5) * (upper[1] - lower[1])) / ny;
      const coarse = noise(1.2 * X + 7, 0.95 * Y + 3),
        fine = noise(4 * X, 4 * Y + 11);
      const sheet = (cx: number, cy: number, sx: number, sy: number, tilt: number) => {
        const u = X - cx,
          v = Y - cy,
          length = u * tilt + v,
          across = u - v * tilt + 0.26 * (coarse - 0.5) + 0.09 * Math.sin(2.1 * v);
        const threads = 0.19 + 0.81 * noise(across * 8 + 12, length * 0.92) ** 2;
        return Math.exp(-1.45 * (sq(u / sx) + sq(v / sy))) * threads * (0.5 + 0.95 * coarse + 0.33 * fine);
      };
      const m = model[1],
        a = model[3];
      const w0 = sheet(m[0] + 0.28, m[1] - 0.34, 1.25, 1.08, -0.43);
      const w1 = 0.72 * sheet(0.15, 0.12, 2.45, 1.65, -0.57);
      const w2 = sheet(a[0] - 0.13, a[1] + 0.13, 0.87, 0.74, 0.51);
      const z0 = m[2] - 0.32 + 0.17 * (X - m[0]) - 0.24 * (Y - m[1]) + 0.17 * (coarse - 0.5);
      const z1 = -1.4 - 0.45 * X + 0.15 * Y + 0.63 * (coarse - 0.5),
        z2 = a[2] - 0.4 + 0.3 * (X - a[0]) + 0.2 * (coarse - 0.5);
      const edge = Math.min(1, (nx - 1 - x) / 7, x / 7, (ny - 1 - y) / 7, y / 7);
      for (let z = 0; z < nz; z++) {
        const Z = lower[2] + ((z + 0.5) * (upper[2] - lower[2])) / nz;
        const layer = (h: number, thickness: number) =>
          Math.abs(Z - h) > 3.7 * thickness ? 0 : Math.exp(-0.5 * sq((Z - h) / thickness));
        const density = edge * (w0 * layer(z0, 0.13) + w1 * layer(z1, 0.29) + w2 * layer(z2, 0.15));
        if (density < 0.00015) continue;
        const offset = 4 * (x + nx * (y + ny * z));
        for (let k = 0; k < 4; k++) {
          const star = illuminators[k],
            p = star.position;
          const rr = sq(X - p[0]) + sq(Y - p[1]) + sq(Z - p[2]);
          bytes[offset + k] = Math.round(
            255 * Math.sqrt(Math.min(1, (density * star.power) / (5000 * (rr + 0.015)))),
          );
        }
      }
    }
  return (voxels = bytes);
}

// GPU filtering samples the same voxel centres as the software trilinear sampler.
export function dustRay(eye: Vec3, ray: Vec3, volume: Uint8Array, spacing: number) {
  let lo = 0,
    hi = Infinity;
  for (let c = 0; c < 3; c++) {
    if (Math.abs(ray[c]) < 1e-10) {
      if (eye[c] < lower[c] || eye[c] > upper[c]) return 0;
    } else {
      const a = (lower[c] - eye[c]) / ray[c],
        b = (upper[c] - eye[c]) / ray[c];
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
  }
  if (hi <= lo) return 0;
  const count = Math.min(144, Math.ceil((hi - lo) / spacing)),
    step = (hi - lo) / count;
  const along = [],
    perpendicular = [];
  for (const p of model) {
    const x = p[0] - eye[0],
      y = p[1] - eye[1],
      z = p[2] - eye[2];
    const t = x * ray[0] + y * ray[1] + z * ray[2];
    along.push(t);
    perpendicular.push(Math.max(1e-8, x * x + y * y + z * z - t * t));
  }
  const [nx, ny, nz] = grid,
    row = 4 * nx,
    plane = row * ny;
  let total = 0;
  for (let j = 0; j < count; j++) {
    const t = lo + (j + 0.5) * step;
    const x = Math.max(
      0,
      Math.min(nx - 1.001, ((eye[0] + t * ray[0] - lower[0]) * nx) / (upper[0] - lower[0]) - 0.5),
    );
    const y = Math.max(
      0,
      Math.min(ny - 1.001, ((eye[1] + t * ray[1] - lower[1]) * ny) / (upper[1] - lower[1]) - 0.5),
    );
    const z = Math.max(
      0,
      Math.min(nz - 1.001, ((eye[2] + t * ray[2] - lower[2]) * nz) / (upper[2] - lower[2]) - 0.5),
    );
    const ix = x | 0,
      iy = y | 0,
      iz = z | 0,
      dx = x - ix,
      dy = y - iy,
      dz = z - iz;
    let i = 4 * ix + row * iy + plane * iz;
    for (let k = 0; k < 4; k++, i++) {
      const v =
        (1 - dz) *
          ((1 - dy) * ((1 - dx) * volume[i] + dx * volume[i + 4]) +
            dy * ((1 - dx) * volume[i + row] + dx * volume[i + row + 4])) +
        dz *
          ((1 - dy) * ((1 - dx) * volume[i + plane] + dx * volume[i + plane + 4]) +
            dy * ((1 - dx) * volume[i + plane + row] + dx * volume[i + plane + row + 4]));
      if (v < 0.5) continue;
      const s = along[k] - t;
      total += sq(v / 255) * phase(s / Math.sqrt(perpendicular[k] + s * s));
    }
  }
  return step * total;
}
export function paintReflection(view: GalaxyView, settled: boolean) {
  const ratio = Math.min(1, Math.sqrt((settled ? 32000 : 5000) / (view.width * view.height)));
  const w = Math.max(1, Math.round(view.width * ratio)),
    h = Math.max(1, Math.round(view.height * ratio));
  const rgba = new Uint8ClampedArray(w * h * 4),
    volume = reflectionVolume();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (((x + 0.5) * view.width) / w - view.cx) / view.focal,
        v = (view.cy - ((y + 0.5) * view.height) / h) / view.focal;
      const r = view.right,
        b = view.front,
        a = view.up,
        inv = 1 / Math.sqrt(1 + u * u + v * v);
      const ray: Vec3 = [
        (u * r[0] + v * a[0] - b[0]) * inv,
        (u * r[1] + v * a[1] - b[1]) * inv,
        (u * r[2] + v * a[2] - b[2]) * inv,
      ];
      const value = dustRay(view.eye, ray, volume, settled ? 0.095 : 0.18);
      const i = 4 * (y * w + x);
      rgba[i] = 122;
      rgba[i + 1] = 175;
      rgba[i + 2] = 255;
      rgba[i + 3] = 255 * (1 - Math.exp(-value * view.reflection!));
    }
  return { width: w, height: h, buffer: rgba.buffer };
}
