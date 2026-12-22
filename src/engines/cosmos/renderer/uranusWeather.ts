import type { PlanetSurface } from './planetMaterial';
import { iceGiantColour } from './neptuneWeather';
import { noise, terrain } from './terrainNoise';

// Sromovsky et al. (2015), Table 5, fit 1. Even Legendre terms in
// planetographic latitude, east-positive degrees per hour in the radio frame.
const coefficients = [
  -1.245225, -3.582487, -0.118185, 0.848593, 0.315199, -0.188857, -0.263077, -0.026728, 0.104192, 0.059944,
];
export function uranusDrift(latitude: number) {
  const x = Math.sin((latitude * Math.PI) / 180);
  let previous = 1,
    current = x,
    drift = coefficients[0];
  for (let n = 2; n <= 18; n++) {
    const next = ((2 * n - 1) * x * current - (n - 1) * previous) / n;
    if (n % 2 === 0) drift += coefficients[n / 2] * next;
    previous = current;
    current = next;
  }
  return drift;
}
export const uranusRates = Float32Array.from(
  { length: 181 },
  (_, i) => (uranusDrift(i - 90) * 24 * Math.PI) / 180,
);
// Irwin et al. (2024): larger green than blue disc brightening at solstice.
// The polar hood above ~45 degrees uses a smooth optical approximation.
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const hoodGain = [0.19, 0.17, 0.077];
export function uranusHood(sineLatitude: number, solarNorth: number) {
  return smooth(0.6, 0.8, sineLatitude * Math.sign(solarNorth)) * solarNorth ** 2;
}
const decks = new Map<number, PlanetSurface>();
export function uranusCloudSurface(size: number, moving = false): PlanetSurface {
  const width = moving || size <= 320 ? 512 : size <= 800 ? 1024 : 2048,
    height = width / 2;
  const cached = decks.get(width);
  if (cached) return cached;
  const rgb = new Uint8ClampedArray(width * height * 3),
    colour = iceGiantColour('uranus');
  for (let y = 0; y < height; y++) {
    const lat = (0.5 - (y + 0.5) / height) * Math.PI,
      z = Math.sin(lat),
      parallel = Math.cos(lat);
    for (let x = 0; x < width; x++) {
      const lon = ((x + 0.5) / width - 0.5) * 2 * Math.PI,
        dx = parallel * Math.cos(lon),
        dy = parallel * Math.sin(lon);
      const broad = terrain(dx * 4 + 2, dy * 4 - 3, z * 6);
      const fine = noise(19 * dx, 19 * dy, 65 * z + 3 * broad);
      const lane = lat + 0.038 * (broad - 0.5) * parallel;
      const bands =
        0.014 * Math.sin(22 * lane) + 0.009 * Math.sin(51 * lane + 1.8 * broad) + 0.021 * (fine - 0.5);
      const cells = terrain(38 * dx + 4, 38 * dy, 45 * z);
      const spots = 0.09 * Math.max(0, (cells - 0.61) * 5) ** 2 * smooth(0.52, 0.88, Math.abs(z));
      for (let ch = 0; ch < 3; ch++) rgb[3 * (y * width + x) + ch] = 255 * colour[ch] * (1 + bands + spots);
    }
  }
  const result = { width, height, rgb };
  decks.set(width, result);
  return result;
}
