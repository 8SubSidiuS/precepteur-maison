import { add3, dot3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { DustSegment } from './molecularGlobules';
import type { DiskView } from './galaxyLights';

export type GasView = Omit<DiskView, 'painter' | 'pixelRatio'> & {
  painter?: Pick<NonNullable<DiskView['painter']>, 'gas'>;
};

export interface GasKnot {
  center: Vec3;
  axis: Vec3; // excess standard deviation along a filament
  length: number; // excess extent along the principal axis
  width: number; // transverse standard deviation in local units
  light: Vec3; // side-on peak radiance
}
/** Analytic forward-ray integral of oriented Gaussian emitters. Positions and
 * widths share one arbitrary length unit; fromEye points to the local origin. */
export function drawGasKnots(
  light: Float32Array,
  v: GasView,
  fromEye: Vec3,
  knots: readonly GasKnot[],
  exposure: number,
  transmission?: (position: Vec3) => number,
  segment?: (position: Vec3) => DustSegment | null,
) {
  const leftSlope = -v.cx / v.focal,
    rightSlope = (v.width - v.cx) / v.focal;
  const topSlope = -v.cy / v.focal,
    bottomSlope = (v.height - v.cy) / v.focal;
  for (const knot of knots) {
    const p = add3(fromEye, knot.center);
    // Positive z is forward and positive y is down, matching the raster.
    const x = dot3(p, v.right),
      y = -dot3(p, v.up),
      z = -dot3(p, v.front);
    const ax = dot3(knot.axis, v.right),
      ay = -dot3(knot.axis, v.up),
      az = -dot3(knot.axis, v.front);
    const w = Math.hypot(knot.width, (0.55 * Math.max(0, z)) / v.focal);
    const zRadius = 3.2 * Math.hypot(az, w);
    if (z + zRadius <= 0) continue;
    // Test the true support against the frustum planes before projection.
    // A knot next to or behind the eye must not spill over the whole sky.
    if (
      x - leftSlope * z < -3.2 * Math.sqrt(w * w * (1 + leftSlope ** 2) + (ax - leftSlope * az) ** 2) ||
      x - rightSlope * z > 3.2 * Math.sqrt(w * w * (1 + rightSlope ** 2) + (ax - rightSlope * az) ** 2) ||
      y - topSlope * z < -3.2 * Math.sqrt(w * w * (1 + topSlope ** 2) + (ay - topSlope * az) ** 2) ||
      y - bottomSlope * z > 3.2 * Math.sqrt(w * w * (1 + bottomSlope ** 2) + (ay - bottomSlope * az) ** 2)
    )
      continue;
    let left = 0,
      top = 0,
      right = v.width,
      bottom = v.height;
    if (z > zRadius) {
      const sx = x / z,
        sy = y / z,
        scale = (3.2 * v.focal) / (z - zRadius);
      const rx = scale * Math.sqrt(w * w * (1 + sx * sx) + (ax - sx * az) ** 2);
      const ry = scale * Math.sqrt(w * w * (1 + sy * sy) + (ay - sy * az) ** 2);
      const px = v.cx + sx * v.focal,
        py = v.cy + sy * v.focal;
      left = Math.max(0, Math.floor(px - rx));
      right = Math.min(right, Math.ceil(px + rx));
      top = Math.max(0, Math.floor(py - ry));
      bottom = Math.min(bottom, Math.ceil(py + ry));
    }
    if (left >= right || top >= bottom) continue;
    const long = Math.hypot(w, knot.length);
    // Whiten the prolate ellipsoid into a unit sphere. B = I - uu^T
    // with u = axis / sqrt(long*(long+w)) is its inverse stretch.
    const inv = 1 / Math.sqrt(long * (long + w));
    const ux = ax * inv,
      uy = ay * inv,
      uz = az * inv;
    const m = ux * x + uy * y + uz * z;
    const mx = (x - ux * m) / w,
      my = (y - uy * m) / w,
      mz = (z - uz * m) / w;
    const power = (exposure * knot.width * Math.hypot(knot.width, knot.length)) / (w * long);
    const gpuShadow = v.painter && segment;
    const through = gpuShadow ? 1 : (transmission?.(knot.center) ?? 1);
    if (through < 0.001) continue;
    const color = scale3(knot.light, power * through);
    if (v.painter) {
      v.painter.gas(left, top, right, bottom, mx, my, mz, ux, uy, uz, color, gpuShadow?.(knot.center));
      continue;
    }
    for (let j = top; j < bottom; j++) {
      const py = (j + 0.5 - v.cy) / v.focal;
      for (let i = left; i < right; i++) {
        const px = (i + 0.5 - v.cx) / v.focal;
        const dot = ux * px + uy * py + uz;
        const dx = px - ux * dot,
          dy = py - uy * dot,
          dz = 1 - uz * dot;
        const len2 = dx * dx + dy * dy + dz * dz;
        const cx = my * dz - mz * dy,
          cy = mz * dx - mx * dz,
          cz = mx * dy - my * dx;
        const r2 = (cx * cx + cy * cy + cz * cz) / len2;
        if (r2 > 10.24) continue;
        const along = (mx * dx + my * dy + mz * dz) / Math.sqrt(len2);
        // Normal CDF approximation bounds the integral to the forward ray
        // even when the eye is inside the gas.
        const fraction = along > 4 ? 1 : 1 / (1 + Math.exp(-along * (1.5976 + 0.07056 * along * along)));
        const emission = fraction * Math.exp(-0.5 * r2) * Math.sqrt((1 + px * px + py * py) / len2);
        const k = 3 * (j * v.width + i);
        light[k] += emission * color[0];
        light[k + 1] += emission * color[1];
        light[k + 2] += emission * color[2];
      }
    }
  }
}
