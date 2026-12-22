import { dot3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { canopy, curvature, east, ioRadiusKm, north, tvashtarState, vent, ventKm } from './tvashtar';
import { noise } from './terrainNoise';

export const dustSize = 192,
  halfField = 620;
const limit = (v: number) => Math.max(0, Math.min(1, v));
const pathLength = (r: number) =>
  (r * Math.hypot(1, 2 * curvature * r) + Math.asinh(2 * curvature * r) / (2 * curvature)) / 2;
const lengthKm = pathLength(canopy.radius);
let coordinates: Float32Array | undefined;
function streamCoordinates() {
  if (coordinates) return coordinates;
  const data = new Float32Array(dustSize * dustSize * 6);
  for (let row = 0; row < dustSize; row++)
    for (let col = 0; col < dustSize; col++) {
      const x = (((col + 0.5) / dustSize) * 2 - 1) * halfField,
        y = (((row + 0.5) / dustSize) * 2 - 1) * halfField;
      const r = Math.hypot(x - canopy.x, y - canopy.y),
        cs = (x - canopy.x) / Math.max(0.01, r),
        sn = (y - canopy.y) / Math.max(0.01, r);
      // Tracers accelerate along the cap. Integrate ds/v(s) for the travel time.
      const time = (lengthKm / 0.33) * Math.log1p((0.33 * pathLength(r)) / (0.37 * lengthKm));
      data.set([x, y, cs, sn, time, limit((602 - r) / 75)], 6 * (row * dustSize + col));
    }
  return (coordinates = data);
}
export interface DustField {
  bytes: Uint8Array<ArrayBuffer>;
  seconds: number;
}
let last: DustField | undefined;
export function tvashtarDust(seconds: number): DustField {
  if (last?.seconds === seconds) return last;
  const points = streamCoordinates(),
    knots = tvashtarState(seconds).knots;
  const bytes = new Uint8Array(dustSize * dustSize * 2);
  for (let i = 0; i < bytes.length / 2; i++) {
    const j = 6 * i,
      x = points[j],
      y = points[j + 1],
      cs = points[j + 2],
      sn = points[j + 3];
    if (!points[j + 5]) continue;
    const drift = (points[j + 4] - seconds) / 125;
    const broad = noise(4.2 * cs + 10, 4.2 * sn + 11, drift * 0.57 + 4);
    const threads = noise(15 * cs + 2.8 * broad, 15 * sn - 2 * broad, drift + 2.5 * broad);
    const fine = noise(36 * cs + 3.5 * threads, 36 * sn + 4 * threads, 2.3 * drift);
    let dust = 0.44 + 0.9 * (broad - 0.5) + 0.92 * (threads - 0.5) + 0.4 * (fine - 0.5);
    for (const k of knots) {
      const dx = x - k[0],
        dy = y - k[1],
        along = cs * dx + sn * dy,
        across = -sn * dx + cs * dy;
      dust += 0.72 * Math.exp(-0.5 * ((along * along) / (45 * 45) + (across * across) / (19 * 19)));
    }
    bytes[2 * i] = Math.round(255 * limit((dust - 0.12) * 1.25) * points[j + 5]);
    bytes[2 * i + 1] = Math.round(255 * limit(0.5 + 0.92 * (broad - 0.5) + 0.47 * (threads - 0.5)));
  }
  return (last = { seconds, bytes });
}
function texel(bytes: Uint8Array, x: number, y: number, k: number) {
  const u = limit(0.5 + x / (2 * halfField)) * dustSize - 0.5,
    v = limit(0.5 + y / (2 * halfField)) * dustSize - 0.5;
  const i = Math.max(0, Math.min(dustSize - 2, Math.floor(u))),
    j = Math.max(0, Math.min(dustSize - 2, Math.floor(v)));
  const a = limit(u - i),
    b = limit(v - j),
    p = 2 * (i + dustSize * j) + k,
    stride = 2 * dustSize;
  return (
    ((1 - b) * (bytes[p] * (1 - a) + bytes[p + 2] * a) +
      b * (bytes[p + stride] * (1 - a) + bytes[p + stride + 2] * a)) /
    255
  );
}
// Clip to the thin curved shock front first, then integrate extinction within
// the two possible crossings. All local distances and integration steps are km.
export function dustColumn(field: DustField, origin: Vec3, ray: Vec3, near: number, far: number) {
  if (far <= near) return 0;
  const unit = Math.hypot(...ray),
    scale = unit * ioRadiusKm;
  const x = dot3(origin, east) * ioRadiusKm - canopy.x,
    y = dot3(origin, north) * ioRadiusKm - canopy.y;
  const z = dot3(origin, vent) * ioRadiusKm - ventKm;
  const u = dot3(ray, east) / unit,
    v = dot3(ray, north) / unit,
    w = dot3(ray, vent) / unit;
  const bSphere = x * u + y * v + (z - 95) * w;
  const disc = bSphere * bSphere - (x * x + y * y + (z - 95) ** 2 - 650 ** 2);
  if (disc <= 0) return 0;
  const root = Math.sqrt(disc);
  let lo = Math.max(near * scale, -bSphere - root),
    hi = Math.min(far * scale, -bSphere + root);
  if (hi <= lo) return 0;
  const a = curvature * (u * u + v * v),
    b = w + 2 * curvature * (x * u + y * v);
  const c = z - canopy.height + curvature * (x * x + y * y);
  let gapLo = hi,
    gapHi = hi;
  if (a > 1e-8) {
    const mid = -b / (2 * a),
      minimum = c - (b * b) / (4 * a);
    if (minimum >= 48) return 0;
    const span = Math.sqrt((48 - minimum) / a);
    lo = Math.max(lo, mid - span);
    hi = Math.min(hi, mid + span);
    if (minimum < -76) {
      const gap = Math.sqrt((-76 - minimum) / a);
      gapLo = mid - gap;
      gapHi = mid + gap;
    }
  } else {
    const t0 = (-76 - c) / b,
      t1 = (48 - c) / b;
    lo = Math.max(lo, Math.min(t0, t1));
    hi = Math.min(hi, Math.max(t0, t1));
  }
  function integrate(start: number, end: number) {
    if (end <= start) return 0;
    const steps = Math.min(72, Math.max(2, Math.ceil((end - start) / 11))),
      dt = (end - start) / steps;
    let sum = 0;
    for (let k = 0; k < steps; k++) {
      const t = start + (k + 0.5) * dt,
        px = x + t * u + canopy.x,
        py = y + t * v + canopy.y;
      if (Math.abs(px) >= halfField || Math.abs(py) >= halfField) continue;
      const amount = texel(field.bytes, px, py, 0);
      const f = (a * t + b) * t + c - 32 * (texel(field.bytes, px, py, 1) - 0.5);
      sum +=
        amount *
        (0.0045 * Math.exp(-0.5 * (f / 11) ** 2) + 0.00074 * Math.exp(-0.5 * ((f + 21) / 21) ** 2));
    }
    return sum * dt;
  }
  return integrate(lo, Math.min(hi, gapLo)) + integrate(Math.max(lo, gapHi), hi);
}
export function dustLight(ray: Vec3, sun: Vec3, shine: number) {
  const cosine = -dot3(ray, sun) / Math.hypot(...ray),
    g = 0.48;
  return (0.3 * (1 - g * g)) / (1 + g * g - 2 * g * cosine) ** 1.5 + 0.18 * shine;
}
