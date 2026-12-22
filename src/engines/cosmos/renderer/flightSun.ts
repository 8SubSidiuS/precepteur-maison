import {filterSolarDisc} from './earthSunlight';
import { dot3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { solarActiveRegions, solarContinuum, penumbraRadiance, umbraRadiance } from '../physics/solarPhotosphere';
import { noise, terrain } from './terrainNoise';
import type { DiscRequest } from './flightDisc';

export const solarExtent = 1.48;
const width = 1024,
  height = 512;
let granules: Uint8Array | undefined;
function solarGrain() {
  if (granules) return granules;
  const field = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    const lat = Math.PI * (0.5 - (row + 0.5) / height),
      c = Math.cos(lat),
      z = Math.sin(lat);
    for (let col = 0; col < width; col++) {
      const lon = 2 * Math.PI * ((col + 0.5) / width - 0.5),
        x = c * Math.cos(lon),
        y = c * Math.sin(lon);
      const coarse = terrain(11 * x, 11 * y, 11 * z);
      const a = noise(116 * x + coarse * 2, 116 * y, 116 * z),
        b = noise(227 * x, 227 * y, 227 * z);
      field[row * width + col] =
        255 *
        Math.max(
          0,
          Math.min(
            1,
            0.53 +
              0.91 * (coarse - 0.5) +
              0.5 * (a - 0.5) +
              0.26 * (b - 0.5) -
              0.25 * Math.exp(-80 * (a - 0.42) ** 2),
          ),
        );
    }
  }
  granules = field;
  return field;
}
/** Thin, elevated plasma ribbons in the rotating solar frame. Only the portions
 * clear of the opaque disk contribute to the bright limb. Exposure is illustrative. */
function addProminences(
  pixels: Uint8ClampedArray,
  size: number,
  right: Vec3,
  up: Vec3,
  front: Vec3,
  days: number,
) {
  const radius = size / (2 * solarExtent);
  for (let group = 0; group < 11; group++) {
    const lon = group * 2.39996 + 0.16 * Math.sin(days / 51 + group);
    const lat = 0.2 * Math.sin(group * 2.7) + 0.39 * Math.cos(group * 1.8 + 0.7);
    const activity = 0.5 + 0.5 * Math.sin(group * 3.3 + days / 13);
    for (let strand = 0; strand < 4; strand++) {
      const height = (0.048 + 0.094 * activity) * (1 - 0.08 * strand);
      const foot = 0.039 + 0.023 * activity + 0.004 * strand;
      const samples = Math.max(24, Math.ceil(radius * 0.4));
      for (let k = 0; k <= samples; k++) {
        const a = (Math.PI * k) / samples,
          lift = Math.sin(a);
        const l = lon + foot * Math.cos(a) + 0.038 * lift,
          b = lat + 0.021 * Math.cos(a) + 0.01 * strand * lift;
        const h = 1 + height * lift * (1 + 0.045 * Math.sin(4 * a + 0.7 * strand)),
          cb = Math.cos(b);
        const point: Vec3 = [h * cb * Math.cos(l), h * cb * Math.sin(l), h * Math.sin(b)];
        const x = dot3(point, right),
          y = dot3(point, up),
          z = dot3(point, front),
          r2 = x * x + y * y;
        if (r2 < 0.999 || (r2 < 1 && z < Math.sqrt(1 - r2))) continue;
        const u = size / 2 + radius * x,
          v = size / 2 - radius * y,
          blur = Math.max(0.7, radius * 0.005);
        const reach = Math.ceil(2.3 * blur);
        for (let j = Math.max(0, Math.floor(v) - reach); j < Math.min(size, Math.ceil(v) + reach); j++) {
          for (let i = Math.max(0, Math.floor(u) - reach); i < Math.min(size, Math.ceil(u) + reach); i++) {
            const w = 0.13 * Math.exp(-((i + 0.5 - u) ** 2 + (j + 0.5 - v) ** 2) / (blur * blur));
            const index = (j * size + i) * 4,
              old = pixels[index + 3] / 255,
              alpha = old + w * (1 - old);
            if (w < 0.0001) continue;
            for (const band of [0, 1, 2] as const)
              pixels[index + band] = (pixels[index + band] * old * (1 - w) + [255, 125, 75][band] * w) / alpha;
            pixels[index + 3] = alpha * 255;
          }
        }
      }
    }
  }
}
// Effective white-light exposure. The grains stand in for unresolved granulation.
export function paintFlightSun({ size, right, up, front, solarDays = 0, solarLimb }: DiscRequest) {
  const result = new Uint8ClampedArray(size * size * 4),
    grain = solarGrain();
  const spots = solarActiveRegions(solarDays).map((s) => ({
    ...s,
    threshold: Math.cos(s.radius),
    core: Math.cos(s.radius * 0.45),
  }));
  const pitch = (2 * solarExtent) / size;
  const limb = Array.from({ length: 256 }, (_, i) => [
    solarContinuum(i / 255, 0),
    solarContinuum(i / 255, 1),
    solarContinuum(i / 255, 2),
  ]);
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const u = (col + 0.5) * pitch - solarExtent,
        v = solarExtent - (row + 0.5) * pitch,
        r = Math.hypot(u, v),
        i = (row * size + col) * 4;
      if (r > solarExtent) continue;
      if (r >= 1) {
        const angle = Math.atan2(v, u),
          pole = right[2] * Math.cos(angle) + up[2] * Math.sin(angle);
        const rays = 0.42 + 0.58 * (0.5 + 0.5 * Math.cos(12 * pole + 2 * Math.sin(7 * angle))) ** 4;
        const h = r - 1;
        result[i] = 255;
        result[i + 1] = 158 + 48 * Math.exp(-h * 10);
        result[i + 2] = 100 + 49 * Math.exp(-h * 13);
        result[i + 3] =
          255 * (0.42 * Math.exp(-h * 87) + 0.29 * rays * Math.exp(-h * 10)) * (1 - h / (solarExtent - 1));
        continue;
      }
      const mu = Math.sqrt(1 - r * r);
      const p: Vec3 = [
        right[0] * u + up[0] * v + front[0] * mu,
        right[1] * u + up[1] * v + front[1] * mu,
        right[2] * u + up[2] * v + front[2] * mu,
      ];
      const ix = Math.floor((Math.atan2(p[1], p[0]) / (2 * Math.PI) + 0.5) * width) % width;
      const iy = Math.min(
        height - 1,
        Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, p[2]))) / Math.PI) * height),
      );
      const g = grain[iy * width + ix] / 255;
      let pen = 0,
        umbra = 0;
      for (const spot of spots) {
        const cos = p[0] * spot.normal[0] + p[1] * spot.normal[1] + p[2] * spot.normal[2];
        if (cos > spot.threshold) {
          pen = Math.max(pen, Math.min(1, (cos - spot.threshold) / Math.max(1e-8, (1 - spot.threshold) * 0.22)));
          umbra = Math.max(
            umbra,
            Math.max(0, Math.min(1, (cos - spot.core) / Math.max(1e-8, (1 - spot.core) * 0.38))),
          );
        }
      }
      const l = limb[Math.min(255, Math.round(mu * 255))];
      for (const ch of [0, 1, 2] as const) {
        const contrast = 1 + (penumbraRadiance[ch] - 1) * pen + (umbraRadiance[ch] - penumbraRadiance[ch]) * umbra;
        result[i + ch] = [255, 236, 205][ch] * Math.pow(Math.max(0, l[ch] * contrast * (0.73 + 0.49 * g)), 0.57);
      }
      result[i + 3] = 255 * Math.max(0, Math.min(1, (1 - r) / pitch + 0.5));
    }
  addProminences(result, size, right, up, front, solarDays);
  if(solarLimb)filterSolarDisc(result,size,solarExtent,solarLimb);
  return result;
}
