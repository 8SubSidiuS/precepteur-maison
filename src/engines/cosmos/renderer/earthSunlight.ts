// Direct light through the limb. The atmosphere shader separately integrates
// light scattered into the eye. Use the same straight-ray transmission atlas.
import { atmosphereLayer, ATMOSPHERE_KM, RADIUS_KM, transmit } from '../physics/earthAtmosphere';
import type { Vec3 } from '../types';

export interface SolarLimb {
  eye: Vec3;
  centre: Vec3;
  right: Vec3;
  up: Vec3;
}
export function tangentAltitude(eye: Vec3, dx: number, dy: number, dz: number) {
  const t = -(eye[0] * dx + eye[1] * dy + eye[2] * dz) / (dx * dx + dy * dy + dz * dz);
  if (t <= 0) return Infinity;
  return (Math.hypot(eye[0] + t * dx, eye[1] + t * dy, eye[2] + t * dz) - 1) * RADIUS_KM;
}
const intervals = 320;
let extinction: Float32Array | undefined;
function tangentTransmission() {
  if (extinction) return extinction;
  const data = new Float32Array(3 * (intervals + 1)),
    half = new Float64Array(3);
  for (let i = 0; i <= intervals; i++) {
    transmit(atmosphereLayer((i * ATMOSPHERE_KM) / intervals), 0, half);
    for (let ch = 0; ch < 3; ch++) data[3 * i + ch] = half[ch] ** 2;
  }
  extinction = data;
  return data;
}
export function filterSolarDisc(pixels: Uint8ClampedArray, size: number, extent: number, limb: SolarLimb) {
  const { eye, centre, right, up } = limb,
    pitch = (2 * extent) / size;
  const table = tangentTransmission();
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const i = 4 * (row * size + col);
      if (!pixels[i + 3]) continue;
      const x = (col + 0.5) * pitch - extent,
        y = extent - (row + 0.5) * pitch;
      const height = tangentAltitude(
        eye,
        centre[0] + right[0] * x + up[0] * y,
        centre[1] + right[1] * x + up[1] * y,
        centre[2] + right[2] * x + up[2] * y,
      );
      if (height >= ATMOSPHERE_KM) continue;
      if (height < 0) {
        pixels[i + 3] = 0;
        continue;
      }
      const index = (height / ATMOSPHERE_KM) * intervals,
        lo = Math.floor(index),
        fraction = index - lo;
      for (let ch = 0; ch < 3; ch++) {
        const offset = 3 * lo + ch,
          t = table[offset] + fraction * (table[offset + 3] - table[offset]);
        const s = pixels[i + ch] / 255,
          linear = (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * t;
        pixels[i + ch] = 255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055);
      }
    }
}
