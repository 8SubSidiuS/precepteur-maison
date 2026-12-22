import field from './jupiter-storm.json';

const rad = Math.PI / 180;
export const jovianPolar = 66854 / 71492;
export const spotLatitude = -22.6 * rad;
const e2 = 1 - jovianPolar ** 2;
const denom = Math.sqrt(1 - e2 * Math.sin(spotLatitude) ** 2);
// Visible ellipse (Simon et al. 2024), registered to the HST wind collar.
export const spotHalfLon = 6700 / ((71492 * Math.cos(spotLatitude)) / denom);
export const spotHalfLat = 4950 / ((71492 * (1 - e2)) / denom ** 3);
export const stormExtent = field.extent;
export const flowSize = field.windSize;
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const winds = decode(field.wind), contrast = decode(field.contrast);

function gridIndex(position: number, size: number) {
  return Math.max(0, Math.min(size - 1, (position / (2 * stormExtent) + 0.5) * (size - 1)));
}

// Rows run south to north and columns west to east in all three local fields.
function interpolate(values: ArrayLike<number>, size: number, channels: number, x: number, y: number, k: number) {
  const col = gridIndex(x, size), row = gridIndex(y, size);
  const i = Math.min(size - 2, Math.floor(col)), j = Math.min(size - 2, Math.floor(row));
  const left = channels * (j * size + i) + k, right = left + channels, stride = channels * size;
  const tx = col - i, ty = row - j;
  return (1 - ty) * ((1 - tx) * values[left] + tx * values[right])
    + ty * ((1 - tx) * values[left + stride] + tx * values[right + stride]);
}
export function stormWind(x: number, y: number) {
  return {
    east: (interpolate(winds, flowSize, 2, x, y, 0) - 128) * field.stepMS,
    north: (interpolate(winds, flowSize, 2, x, y, 1) - 128) * field.stepMS,
  };
}
export function stormContrast(x: number, y: number) {
  return (interpolate(contrast, field.contrastSize, 1, x, y, 0) - 128) / 1500;
}
function rate(x: number, y: number) {
  const { east, north } = stormWind(x, y);
  const lat = spotLatitude + spotHalfLat * y, d = Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return {
    x: east * d / (71492000 * Math.cos(lat) * spotHalfLon),
    y: north * d ** 3 / (71492000 * (1 - e2) * spotHalfLat),
    speed: Math.hypot(east, north),
  };
}
// Midpoint integration in planetographic coordinates. Negative seconds backtrace a tracer.
export function traceStorm(x: number, y: number, seconds: number) {
  const steps = Math.max(1, Math.ceil(Math.abs(seconds) / 1800)), dt = seconds / steps;
  let distanceKm = 0;
  for (let i = 0; i < steps; i++) {
    const initial = rate(x, y);
    const mid = rate(x + 0.5 * dt * initial.x, y + 0.5 * dt * initial.y);
    x += dt * mid.x;
    y += dt * mid.y;
    distanceKm += Math.abs(dt) * mid.speed / 1000;
  }
  return { x, y, distanceKm };
}

export type StormTransport = { offsets: Float32Array<ArrayBuffer>; weight: number };
// Mean circulation on the fitted ellipse (98.68 m/s, GRS20 report). Each new
// tracer population inherits this phase; its local motion follows the 2D field.
const circumference = Math.PI * (3 * (6700 + 4950) - Math.sqrt((3*6700 + 4950) * (6700 + 3*4950)));
const periodDays = circumference / (98.68 * 86.4);
const referenceDay = (Date.UTC(2020, 8, 20, 8, 15) - Date.UTC(2026, 0, 1)) / 86400000;
let previous: { day: number; value: StormTransport } | undefined;
export function stormTransport(day: number): StormTransport {
  // Two overlapping six-hour windows. At renewal the outgoing tracer has zero weight.
  const phase = 4 * day - Math.floor(4 * day);
  if (previous?.day === day) return previous.value;
  const other = (phase + 0.5) % 1, ages = [phase - 0.5, other - 0.5];
  const rotations = ages.map(age => {
    const angle = 2 * Math.PI * ((day - age / 4 - referenceDay) / periodDays % 1);
    return { cos: Math.cos(angle), sin: Math.sin(angle) };
  });
  const offsets = new Float32Array(4 * flowSize * flowSize);
  for (let j = 0; j < flowSize; j++) {
    for (let i = 0; i < flowSize; i++) {
      const x = (2 * i / (flowSize - 1) - 1) * stormExtent;
      const y = (2 * j / (flowSize - 1) - 1) * stormExtent;
      if (x*x + y*y > 1.84 ** 2) continue; // includes off-axis rays into the upper deck
      for (let k = 0; k < 2; k++) {
        const src = traceStorm(x, y, -ages[k] * 21600), p = 4 * (j * flowSize + i) + 2 * k;
        const rotation = rotations[k];
        offsets[p] = rotation.cos * src.x + rotation.sin * src.y - x;
        offsets[p+1] = -rotation.sin * src.x + rotation.cos * src.y - y;
      }
    }
  }
  const value = { offsets, weight: Math.sin(Math.PI * phase) ** 2 };
  previous = { day, value };
  return value;
}
export function stormOffset(flow: StormTransport, x: number, y: number, channel: number) {
  return interpolate(flow.offsets, flowSize, 4, x, y, channel);
}
