import { AU_METERS } from '../physics/constants';
import type { Vec3 } from '../types';

export const mapWidth = 420;
export const mapHeight = 278;

// The 120-day experiment always uses this frame in AU. The initial velocity
// points right, as in the guided release. Leave room for both the fastest
// gravity-free copy (+4.41 AU) and the visitor moving the other way (−2.07 AU).
export const forecastPixelsPerAu = 43;
export function forecastPoint([x, y]: Vec3) {
  return { x: 105 + y * forecastPixelsPerAu, y: 63 - x * forecastPixelsPerAu };
}

/** Orthographic view along the orbit normal. Fit both axes with *one*
 * magnification so distances, directions and circular orbits keep their shape. */
export function orbitBounds(path: readonly Vec3[], referenceRadius = 0) {
  let left = -referenceRadius,
    right = referenceRadius,
    top = referenceRadius,
    bottom = -referenceRadius;
  for (const [x, y] of path) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  return { left, right, top, bottom };
}

export function orbitCamera(
  bounds: ReturnType<typeof orbitBounds>,
  copy?: Vec3,
  width = mapWidth,
  height = mapHeight,
) {
  const left = Math.min(bounds.left, copy?.[0] ?? 0);
  const right = Math.max(bounds.right, copy?.[0] ?? 0);
  const top = Math.max(bounds.top, copy?.[1] ?? 0);
  const bottom = Math.min(bounds.bottom, copy?.[1] ?? 0);
  const scale = Math.min(
    (width - 82) / Math.max(AU_METERS * 0.1, right - left),
    (height - 76) / Math.max(AU_METERS * 0.1, top - bottom),
  );
  const cx = width / 2 - ((right + left) / 2) * scale;
  const cy = (height - 10) / 2 + ((top + bottom) / 2) * scale;
  return { cx, cy, scale, point: ([x, y]: Vec3) => ({ x: cx + x * scale, y: cy - y * scale }) };
}
