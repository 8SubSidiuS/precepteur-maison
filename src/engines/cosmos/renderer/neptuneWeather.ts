import measurements from './ice-giants.json';
import { noise, terrain } from './terrainNoise';

export type NeptuneBand = 'visible' | '889';
export const methaneRatio = Math.round(measurements.band550 / measurements.band889);
const tau = 2 * Math.PI,
  rad = Math.PI / 180,
  radius = 24766000,
  polar = 24342000;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const iceGiantColour = (id: 'uranus' | 'neptune') =>
  measurements[id].map((value) => value ** (1 / 2.2));
export function neptuneWind(latitude: number) {
  const index = Math.min(18, Math.abs(latitude) / measurements.latitudeStep),
    i = Math.floor(index);
  return (
    measurements.eastMS[i] + (index - i) * (measurements.eastMS[Math.min(i + 1, 18)] - measurements.eastMS[i])
  );
}
export function neptuneWindRate(latitude: number) {
  // Neptune-GRAM's Voyager System III period is 16.11 h. Convert the tracked
  // motion into the IAU body's rotating longitude frame used by the renderer.
  const lat = Math.max(-89.9, Math.min(89.9, latitude));
  const parallel =
    (radius / Math.sqrt(1 - (1 - (polar / radius) ** 2) * Math.sin(rad * lat) ** 2)) * Math.cos(rad * lat);
  return (neptuneWind(lat) * 86400) / parallel + ((360 * 24) / 16.11 - 541.1397757) * rad;
}
export const neptuneRates = Float32Array.from({ length: 181 }, (_, i) => neptuneWindRate(i - 90));
export function neptuneFlow(day: number) {
  const cycle = Math.floor(day / 4),
    age = day - 4 * cycle;
  const t = age / 4;
  return { age, weight: t * t * (3 - 2 * t), seed: (cycle * 2.399963229728653) % tau };
}
export function neptuneCloudDeck(width: number, height: number, band: NeptuneBand = 'visible') {
  const base = iceGiantColour('neptune'),
    rgb = new Uint8ClampedArray(width * height * 3);
  const relative = band === '889' ? new Float32Array(width * height) : null;
  let integral = 0,
    totalWeight = 0;
  for (let y = 0; y < height; y++) {
    const lat = (0.5 - (y + 0.5) / height) * Math.PI,
      cl = Math.cos(lat),
      z = Math.sin(lat);
    for (let x = 0; x < width; x++) {
      const lon = ((x + 0.5) / width - 0.5) * tau,
        dx = cl * Math.cos(lon),
        dy = cl * Math.sin(lon);
      const eddy = terrain(4 * dx + 1, 4 * dy - 7, 7 * z);
      const belt = lat + 0.075 * (eddy - 0.5) * cl;
      const fine = noise(18 * dx, 18 * dy, 67 * z + 4 * eddy);
      const lanes =
        0.027 * Math.sin(19 * belt) + 0.018 * Math.sin(43 * belt + 2 * eddy) + 0.035 * (fine - 0.5);
      // Illustrative, discrete high-altitude condensate packets, stretched along parallels.
      const streak = terrain(7 * dx, 7 * dy, 83 * z + 2 * Math.sin(3 * lon) * cl + 4 * eddy);
      const banks = terrain(4.4 * dx + 3, 4.4 * dy - 1, 8 * z);
      const zone = Math.exp(-((Math.abs(lat) - 0.6) ** 2) / 0.14);
      const veil = noise(32 * dx + 2 * eddy, 32 * dy, 176 * z + 2 * fine);
      const cloud =
        zone * clamp((banks - 0.43) * 3.9) * clamp((streak - 0.51) * 4.8) * (0.33 + 0.4 * fine + 0.27 * veil);
      if (relative) {
        // Light returned from the deep deck is attenuated by methane. High
        // clouds have less absorbing gas above them. Local contrasts are modelled.
        const value = 0.22 + 0.55 * lanes + 14 * cloud;
        relative[y * width + x] = value;
        integral += value * cl ** 3;
        totalWeight += cl ** 3;
        continue;
      }
      for (let ch = 0; ch < 3; ch++) {
        const colour = base[ch] * (1 + lanes);
        rgb[3 * (y * width + x) + ch] = 255 * (colour + (0.95 - colour) * cloud * 0.92);
      }
    }
  }
  if (relative) {
    const scale = (measurements.band889 * totalWeight) / integral;
    for (let i = 0; i < relative.length; i++) {
      const display = 255 * (scale * relative[i]) ** (1 / 2.2);
      rgb[3 * i] = rgb[3 * i + 1] = rgb[3 * i + 2] = display;
    }
  }
  return rgb;
}
