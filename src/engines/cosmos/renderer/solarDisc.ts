import { DEG_TO_RAD, SECONDS_PER_DAY, SPEED_OF_LIGHT_M_PER_S } from '../physics/constants';
import { cross3, dot3, norm3, normalize3, solarBodyAxes } from '../physics/ephemeris';
import {
  penumbraRadiance,
  solarActiveRegions,
  solarContinuum,
  umbraRadiance,
} from '../physics/solarPhotosphere';
import type { Vec3 } from '../types';

const obliquity = 23.4392911 * DEG_TO_RAD;
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const encode = (v: number) => 255 * (1.055 * (0.87 * v) ** (1 / 2.4) - 0.055);

/** Project the same Carrington regions as WebGPU. Trace only pixels near each
 * spherical cap. At the limb the opaque sphere naturally hides the far side. */
export function paintSolarRegions(frame: ImageData, position: Vec3, seconds: number) {
  const emitted = seconds - norm3(position) / SPEED_OF_LIGHT_M_PER_S;
  const axes = solarBodyAxes(emitted);
  const [x, y, z] = normalize3(position);
  const obs: Vec3 = [
    x,
    y * Math.cos(obliquity) - z * Math.sin(obliquity),
    y * Math.sin(obliquity) + z * Math.cos(obliquity),
  ];
  const front: Vec3 = [dot3(axes.xAxis, obs), dot3(axes.yAxis, obs), dot3(axes.zAxis, obs)];
  const right = normalize3(cross3([0, 0, 1], front));
  const up = cross3(front, right);
  const r = frame.width / 2,
    data = frame.data;
  data.fill(0);
  for (const spot of solarActiveRegions(emitted / SECONDS_PER_DAY)) {
    const sx = dot3(spot.normal, right),
      sy = dot3(spot.normal, up),
      sz = dot3(spot.normal, front);
    const radius = 2 * Math.sin(spot.radius / 2);
    if (sz < -radius || radius * r < 0.25) continue;
    const pad = radius * r + 2,
      cx = (1 + sx) * r,
      cy = (1 - sy) * r;
    const left = Math.max(0, Math.floor(cx - pad)),
      endX = Math.min(frame.width, Math.ceil(cx + pad));
    const top = Math.max(0, Math.floor(cy - pad)),
      endY = Math.min(frame.height, Math.ceil(cy + pad));
    for (let row = top; row < endY; row++)
      for (let col = left; col < endX; col++) {
        const px = (col + 0.5) / r - 1,
          py = 1 - (row + 0.5) / r,
          z2 = 1 - px * px - py * py;
        if (z2 <= 0) continue;
        const mu = Math.sqrt(z2);
        const d = Math.hypot(px - sx, py - sy, mu - sz) / radius;
        const foot = 1 / (r * Math.max(0.025, mu)),
          blur = Math.max(0.1, foot / (2 * radius));
        const mask = (edge: number) =>
          1 - smooth((d - Math.max(0, edge - blur)) / (edge + blur - Math.max(0, edge - blur)));
        const pen = mask(1),
          core = mask(0.46);
        if (pen < 0.001) continue;
        const coverage = Math.min(1, (radius / foot) ** 2);
        const i = 4 * (row * frame.width + col);
        for (const band of [0, 1, 2] as const) {
          const outer = 1 + (penumbraRadiance[band] - 1) * pen;
          const contrast = outer + (umbraRadiance[band] - outer) * core;
          const value = encode(solarContinuum(mu, band) * (1 + coverage * (contrast - 1)));
          data[i + band] = data[i + 3] ? Math.min(data[i + band], value) : value;
        }
        data[i + 3] = 255;
      }
  }
}
