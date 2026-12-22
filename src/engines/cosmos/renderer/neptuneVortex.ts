import spectra from "./ice-giants.json";
import observation from "./neptune-vortex.json";
import { neptuneWindRate } from "./neptuneWeather";

const rad = Math.PI / 180,
  turn = 2 * Math.PI;
const width = observation.columns.length,
  height = 209;
export const vortexSpan = (width - 1) * observation.step * rad;
export const vortexSouth = observation.south * rad,
  vortexHeight = (observation.north - observation.south) * rad;
const drift = neptuneWindRate(-20);
export const vortexWest = (day: number) =>
  (observation.longitude0 * rad + day * drift) % turn;
// Voyager's clear filter gives the relative deficit. The red contribution is
// smaller, following the <650 nm darkening of the deep layer (Irwin et al. 2023).
// These broadband weights are illustrative and do not apply at 889 nm.
export const vortexBands = [0.36, 1.12, 1.3] as const;
export const deficitScale = 0.125;
export const vortexContinuum = spectra.neptune.map((v) => v ** (1 / 2.2));
export const methaneContinuum = spectra.band889 ** (1 / 2.2);
export function vortexWeight(lon: number, lat: number, west: number) {
  const offset = lon - west,
    u = (offset - turn * Math.floor(offset / turn)) / vortexSpan,
    v = (lat - vortexSouth) / vortexHeight;
  const t = Math.max(
    0,
    Math.min(1, 10 * u, 10 * (1 - u), 10 * v, 10 * (1 - v)),
  );
  return t * t * (3 - 2 * t);
}
let field: Uint8Array | undefined;
function regionalField() {
  if (field) return field;
  field = new Uint8Array(2 * width * height);
  for (let x = 0; x < width; x++) {
    const [bounds, crests] = observation.columns[x];
    for (let y = 0; y < height; y++) {
      const lat =
        observation.south +
        ((observation.north - observation.south) * y) / (height - 1);
      let deficit = 0,
        excess = 0;
      for (let i = 0; i < bounds.length; i++) {
        if (!bounds[i].length) continue;
        const [lo, hi] = bounds[i];
        const edge = Math.min(lat - lo * 0.001, hi * 0.001 - lat);
        const t = Math.max(0, Math.min(1, 0.5 + edge / 1.1));
        deficit +=
          (observation.deficit[i] - (observation.deficit[i - 1] ?? 0)) *
          t *
          t *
          (3 - 2 * t);
      }
      for (const [middle, fwhm, peak] of crests) {
        const offset = (1000 * lat - middle) / fwhm;
        if (Math.abs(offset) < 2)
          excess += 0.001 * peak * Math.exp(-4 * Math.LN2 * offset * offset);
      }
      const k = 2 * (x + y * width);
      field[k] = Math.round((255 * deficit) / deficitScale);
      // Relative crest contrast is a proxy for optical thickness, not a retrieval.
      field[k + 1] = Math.round(255 * Math.min(1, excess / 0.18));
    }
  }
  return field;
}
export function vortexTexel(u: number, v: number, channel: 0 | 1) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const tx = u * (width - 1),
    ty = v * (height - 1),
    x = Math.min(width - 2, Math.floor(tx)),
    y = Math.min(height - 2, Math.floor(ty));
  const fx = tx - x,
    fy = ty - y,
    i = 2 * (x + y * width) + channel,
    b = regionalField();
  return (
    ((1 - fy) * ((1 - fx) * b[i] + fx * b[i + 2]) +
      fy * ((1 - fx) * b[i + 2 * width] + fx * b[i + 2 * width + 2])) /
    255
  );
}
export function vortexSample(
  lon: number,
  lat: number,
  west: number,
  channel: 0 | 1,
) {
  const offset = lon - west;
  return vortexTexel(
    (offset - turn * Math.floor(offset / turn)) / vortexSpan,
    (lat - vortexSouth) / vortexHeight,
    channel,
  );
}
const kmPerDegree = 24764 * rad;
export function vortexTarget(view: "vortex" | "cirrus", trackKm: number) {
  const cirrus = view === "cirrus";
  const centerLat = cirrus ? -24.125 : -18.5;
  const longitude =
    (cirrus ? 139.5 : 146) +
    trackKm / (kmPerDegree * Math.cos(centerLat * rad));
  if (!cirrus) return { longitude, latitude: centerLat };
  const { first, indices } = observation.flightCrest;
  const x = Math.max(
    0,
    Math.min(
      indices.length - 1,
      (longitude - observation.longitude0) / observation.step - first,
    ),
  );
  const i = Math.min(Math.floor(x), indices.length - 2);
  const a = observation.columns[first + i][1][indices[i]];
  const b = observation.columns[first + i + 1][1][indices[i + 1]];
  const latitude = (a[0] + (x - i) * (b[0] - a[0])) * 0.001;
  const widthKm = (a[1] + (x - i) * (b[1] - a[1])) * 0.001 * kmPerDegree;
  return { longitude, latitude, widthKm };
}
