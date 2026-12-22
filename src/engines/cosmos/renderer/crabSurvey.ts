import type { Vec3 } from '../types';

export type CrabBand = 'optical' | 'velocity' | 'approaching' | 'receding';
export const crabBands: readonly CrabBand[] = ['optical', 'velocity', 'approaching', 'receding'];

export interface CrabSurvey {
  components: number;
  // 5 floats per cell: detector x,y,z in pc; velocity in km/s; relative emissivity.
  cells: Float32Array;
  sigma: number;
}
export interface CrabLens {
  eye: Vec3;
  right: Vec3;
  up: Vec3;
  front: Vec3;
  width: number;
  height: number;
  cx: number;
  cy: number;
  focal: number;
}
export function crabSurveyHeader(bytes: ArrayBuffer) {
  const header = new DataView(bytes);
  if (bytes.byteLength < 16 || header.getUint32(0) !== 0x4d315331) throw Error('Format SITELLE inconnu.');
  const count = header.getUint32(4, true),
    components = header.getUint32(8, true),
    pitch = header.getFloat32(12, true);
  if (!count || components < count || bytes.byteLength !== 16 + 10 * count || !(pitch > 0 && pitch < 0.1))
    throw Error('Carte SITELLE incomplète.');
  return { header, count, components, pitch };
}
export function decodeCrabSurvey(bytes: ArrayBuffer): CrabSurvey {
  const { header, count, components, pitch } = crabSurveyHeader(bytes);
  const cells = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    const k = 16 + 10 * i;
    for (let axis = 0; axis < 3; axis++) cells[5 * i + axis] = header.getInt16(k + 2 * axis, true) * 0.0001;
    cells[5 * i + 3] = header.getInt16(k + 6, true);
    cells[5 * i + 4] = Math.expm1(header.getUint16(k + 8, true) / 2048);
  }
  return { components, cells, sigma: 0.7 * pitch };
}
let current: CrabSurvey | undefined;
export function installCrabSurvey(bytes: ArrayBuffer) {
  return (current ??= decodeCrabSurvey(bytes));
}
export const activeCrabSurvey = () => current;

// Line colours are a display palette. For velocity, blue is approaching the
// Earth and red is receding, independent of the observer's position in flight.
export function crabColour(v: number, band: CrabBand): Vec3 {
  if (band === 'optical') return [1, 0.28, 0.099];
  const t = Math.tanh(v / 480),
    a = Math.abs(t);
  return t < 0
    ? [0.82 - 0.72 * a, 0.74 - 0.21 * a, 0.68 + 0.32 * a]
    : [0.82 + 0.18 * a, 0.74 - 0.52 * a, 0.68 - 0.6 * a];
}
export const crabExposure = 0.0021;
const gaussian = Float32Array.from({ length: 1025 }, (_, i) => Math.exp((-4.5 * i) / 1024));
export function paintCrabCells(
  light: Float32Array,
  lens: CrabLens,
  survey: CrabSurvey,
  gain: number,
  band: CrabBand,
) {
  const { cells, sigma } = survey,
    { eye, right, up, front, width, height, focal, cx, cy } = lens;
  for (let i = 0; i < cells.length; i += 5) {
    const velocity = cells[i + 3];
    if ((band === 'approaching' && velocity >= 0) || (band === 'receding' && velocity < 0)) continue;
    const x = cells[i] - eye[0],
      y = cells[i + 1] - eye[1],
      z = cells[i + 2] - eye[2];
    const depth = -(x * front[0] + y * front[1] + z * front[2]);
    if (depth <= sigma * 0.15) continue;
    const k = focal / depth;
    const px = cx + k * (x * right[0] + y * right[1] + z * right[2]);
    const py = cy - k * (x * up[0] + y * up[1] + z * up[2]);
    const s2 = (sigma * k) ** 2,
      variance = s2 + 0.25,
      radius = 3 * Math.sqrt(variance);
    const x0 = Math.max(0, Math.ceil(px - radius - 0.5)),
      x1 = Math.min(width - 1, Math.floor(px + radius - 0.5));
    const y0 = Math.max(0, Math.ceil(py - radius - 0.5)),
      y1 = Math.min(height - 1, Math.floor(py + radius - 0.5));
    if (x0 > x1 || y0 > y1) continue;
    const power = (cells[i + 4] * gain * crabExposure * s2) / variance;
    const [r, g, b] = crabColour(velocity, band);
    const factor = 1024 / (9 * variance);
    for (let row = y0; row <= y1; row++) {
      const dy = (row + 0.5 - py) ** 2;
      for (let col = x0; col <= x1; col++) {
        const u = (dy + (col + 0.5 - px) ** 2) * factor;
        if (u >= 1024) continue;
        const lum = power * gaussian[Math.round(u)],
          j = 3 * (row * width + col);
        light[j] += r * lum;
        light[j + 1] += g * lum;
        light[j + 2] += b * lum;
      }
    }
  }
}
