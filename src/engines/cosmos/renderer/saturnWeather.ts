import data from './saturn-cloud-profiles.json';
import { terrain, noise } from './terrainNoise';
import { neptuneFlow } from './neptuneWeather';
import { cloudRadius, stormFlow, stormField, stormContrast } from './saturnStorm';
import type { Vec3 } from '../types';

export type SaturnBand = 'visible' | '727' | 'indice';
export function saturnFlow(day: number) {
  return { ...neptuneFlow(day), storms: stormFlow(day), field: stormField() };
}
export const hexagonLatitude = data.hexagonLatitude;
export const hexagonHarmonics = data.hexagonHarmonics;
export const upperCloudHeight = 60 / 60268; // Illustrative separation of the two cloud levels in equatorial radii.
const rad = Math.PI / 180;
const tau = 2 * Math.PI;
const polar = 54364 / 60268;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

// Texture row 0 stores linear display RGB and 727 nm. Row 1 keeps the
// original 631 nm continuum for the methane/continuum reflectance ratio.
export const saturnProfiles = Float32Array.from({ length: 721 * 8 }, (_, i) => {
  const channel = i % 4,
    latitude = Math.floor(i / 4) % 721;
  const profile =
    i >= 721 * 4
      ? data.ifTimes10000[0]
      : channel === 3
        ? data.ifTimes10000[3]
        : data.linearRGBTimes10000[channel];
  return profile[latitude] / 10000;
});
export const indexColours = [
  [43, 46, 84],
  [62, 147, 159],
  [252, 216, 142],
];

export const saturnRates = Float32Array.from({ length: 181 * 2 }, (_, i) => {
  const row = Math.floor(i / 2);
  const beta = (row - 90) * rad;
  const parallel = (60268000 * Math.cos(beta)) / Math.sqrt(1 - (1 - polar ** 2) * Math.sin(beta) ** 2);
  if (row === 0 || row === 180) return 0;
  return (86400 * data.windMetresPerSecond[i % 2][row]) / parallel;
});

export function hexagonOffset(lon: number) {
  let offset = 0;
  for (let i = 0; i < hexagonHarmonics.length; i += 2) {
    const angle = (i / 2 + 1) * 6 * lon;
    offset += hexagonHarmonics[i] * Math.cos(angle) + hexagonHarmonics[i + 1] * Math.sin(angle);
  }
  return offset;
}

// A pair of spherical scalar fields, not rendered colours. The lower field
// bends the cloud lanes and the upper one represents the optically bright haze.
const width = 1024,
  height = 512;
let tracers: Uint8Array<ArrayBuffer> | undefined;
export function saturnTracers() {
  if (!tracers) {
    tracers = new Uint8Array(width * height * 2);
    for (let j = 0; j < height; ++j) {
      const beta = Math.PI * (0.5 - (j + 0.5) / height);
      const z = Math.sin(beta),
        c = Math.cos(beta);
      for (let i = 0; i < width; ++i) {
        const a = tau * ((i + 0.5) / width - 0.5);
        const x = c * Math.cos(a),
          y = c * Math.sin(a);
        const bend = terrain(5 * x, 5 * y, 8 * z + 3) - 0.5;
        const eddy = terrain(13 * x + 3 * bend, 13 * y - 3 * bend, 32 * z + 4 * bend) - 0.5;
        const plume = noise(31 * x + 4 * eddy, 31 * y - 3 * eddy, 81 * z + 6 * bend);
        const index = 2 * (j * width + i);
        tracers[index] = Math.round(255 * clamp(0.5 + 0.85 * bend + 0.78 * eddy));
        tracers[index + 1] = Math.round(255 * clamp(0.4 + 0.76 * eddy + 0.47 * plume));
      }
    }
  }
  return { width, height, bytes: tracers };
}
function advectedTexel(bytes: Uint8Array, u: number, beta: number, channel: number) {
  const x = (u - Math.floor(u)) * width - 0.5;
  const y = Math.max(0, Math.min(height - 1, (0.5 - beta / Math.PI) * height - 0.5));
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy;
  const a = 2 * (iy * width + (ix & (width - 1))) + channel;
  const b = 2 * (iy * width + ((ix + 1) & (width - 1))) + channel;
  const stride = iy < height - 1 ? 2 * width : 0;
  return (
    ((1 - fy) * ((1 - fx) * bytes[a] + fx * bytes[b]) +
      fy * ((1 - fx) * bytes[a + stride] + fx * bytes[b + stride])) /
    255
  );
}

export function saturnCloudLayer(
  bytes: Uint8Array,
  flow: ReturnType<typeof saturnFlow>,
  lon: number,
  beta: number,
  layer: number,
  footprint: number,
) {
  const index = Math.max(0, Math.min(180, 90 + beta / rad)),
    i = Math.floor(index);
  const rate =
    saturnRates[2 * i + layer] +
    (index - i) * (saturnRates[2 * Math.min(180, i + 1) + layer] - saturnRates[2 * i + layer]);
  const a = lon - flow.seed - rate * flow.age,
    b = a + 4 * rate - 2.399963229728653;
  const first = advectedTexel(bytes, 0.5 + a / tau, beta, layer) - 0.5;
  const second = advectedTexel(bytes, 0.5 + b / tau, beta, layer) - 0.5;
  const cell = first + flow.weight * (second - first);
  // Filter subpixel filaments at the limb. Each population carries its own
  // phase through the four-day renewal, so clock scrubbing is reversible.
  const weight = clamp(1 - footprint * 270) * Math.cos(beta);
  if (weight <= 0) return cell;
  const filament = (east: number, curl: number) =>
    Math.sin(
      412 * beta + 22 * curl + 3 * Math.sin(17 * east + 8 * beta) + 2 * Math.cos(9 * east - 11 * beta),
    );
  return cell + 0.096 * weight * ((1 - flow.weight) * filament(a, first) + flow.weight * filament(b, second));
}
export function sampleSaturnClouds(
  bytes: Uint8Array,
  flow: ReturnType<typeof saturnFlow>,
  band: SaturnBand,
  lon: number,
  beta: number,
  eastView: number,
  northView: number,
  mu: number,
  footprint: number,
  out: Float32Array,
  sun?: Vec3,
  quick = false,
) {
  const dh = upperCloudHeight * (2 + upperCloudHeight);
  const t = dh / (Math.sqrt(mu * mu + dh) + mu);
  const low = saturnCloudLayer(bytes, flow, lon, beta, 0, footprint);
  const upperLat = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, beta + t * northView));
  const high = saturnCloudLayer(
    bytes,
    flow,
    lon + (t * eastView) / Math.max(0.035, Math.cos(beta)),
    upperLat,
    1,
    footprint,
  );
  let latitude = beta / rad;
  if (Math.abs(latitude - hexagonLatitude) < 16)
    latitude -= hexagonOffset(lon) * Math.exp(-(((latitude - hexagonLatitude) / 4) ** 2));
  const warp = Math.cos(beta) * (band === 'visible' ? 1.4 * low : 0.85 * high);
  const index = Math.max(0, Math.min(720, 4 * (latitude + warp + 90))),
    i = Math.floor(index);
  const along = sun ? sun[0] * Math.cos(lon) + sun[1] * Math.sin(lon) : 0;
  const light = sun && band !== 'indice' ? sun[2]*Math.sin(beta)+along*Math.cos(beta) : 0;
  const indexWind = Math.max(0, Math.min(180, 90 + beta / rad));
  const wind = Math.floor(indexWind);
  const rate = saturnRates[2*wind+1] + (indexWind-wind) *
    (saturnRates[2*Math.min(180, wind+1)+1]-saturnRates[2*wind+1]);
  const detail = stormContrast(flow.field,flow.storms,lon,beta,footprint*cloudRadius,rate,
    low,high,mu,eastView,northView,light,
    sun ? sun[1]*Math.cos(lon)-sun[0]*Math.sin(lon) : 0,
    sun ? sun[2]*Math.cos(beta)-along*Math.sin(beta) : 0,latitude-hexagonLatitude,quick);
  if (band === 'indice') {
    const f = index - i,
      a = 4 * i,
      b = 4 * Math.min(720, i + 1);
    const absorption = saturnProfiles[a + 3] + f * (saturnProfiles[b + 3] - saturnProfiles[a + 3]);
    const continuum =
      saturnProfiles[721 * 4 + a] + f * (saturnProfiles[721 * 4 + b] - saturnProfiles[721 * 4 + a]);
    const ratio = (absorption * (1 + 0.24 * high) * (1 + .61*detail)) / (continuum * (1 + 0.08 * low));
    const tone = 2 * clamp((ratio - 0.23) / 0.34),
      stop = Math.min(1, Math.floor(tone));
    for (let ch = 0; ch < 3; ch++)
      out[ch] =
        indexColours[stop][ch] + (tone - stop) * (indexColours[stop + 1][ch] - indexColours[stop][ch]);
    return;
  }
  const modulation = band === '727' ? 1 + 0.4 * high + 0.045 * low : 1 + 0.12 * low + 0.085 * high;
  for (let ch = 0; ch < 3; ch++) {
    const k = band === '727' ? 3 : ch;
    const base =
      saturnProfiles[4 * i + k] +
      (index - i) * (saturnProfiles[4 * Math.min(720, i + 1) + k] - saturnProfiles[4 * i + k]);
    const contrast = 1 + detail * (band === '727' ? 1 : .78+.15*ch);
    out[ch] = 255 * (base * modulation * contrast) ** (1 / 2.2);
  }
}
