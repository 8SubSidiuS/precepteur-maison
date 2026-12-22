import { scatteringPath, skyRadiance, RADIUS_KM } from '../physics/earthAtmosphere';
import { WGS84_ECCENTRICITY_SQ, WGS84_A_METERS } from '../physics/constants';

export const airWidth = 64,
  airHeight = 80;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export function airObserver(
  latitude: number,
  distance: number,
  solarLatitude: number,
  deltaLongitude: number,
) {
  const rad = Math.PI / 180,
    b = latitude * rad;
  const ellipsoid = Math.sqrt(1 + (WGS84_ECCENTRICITY_SQ / (1 - WGS84_ECCENTRICITY_SQ)) * Math.sin(b) ** 2);
  const height = ((distance * ellipsoid - 1) * WGS84_A_METERS) / 1000;
  const normal = Math.atan2(Math.sin(b), Math.cos(b) * (1 - WGS84_ECCENTRICITY_SQ));
  return {
    height,
    normal,
    muSun:
      Math.sin(normal) * Math.sin(solarLatitude * rad) +
      Math.cos(normal) * Math.cos(solarLatitude * rad) * Math.cos(deltaLongitude * rad),
  };
}
let cached: { h: number; mu: number; pixels: Uint8Array<ArrayBuffer> } | undefined;
export function viewAir(height: number, muSun: number) {
  // Rayleigh and aerosol single scattering and the same second-scatter source
  // as the orbital atmosphere, integrated outwards from the actual observer.
  const h = Math.max(0.01, Math.round(height * 5) / 5),
    mu = Math.max(-1, Math.min(1, Math.round(muSun * 500) / 500));
  if (cached?.h === h && cached.mu === mu) return cached.pixels;
  const pixels = new Uint8Array(airWidth * airHeight * 4);
  const dip = -Math.sqrt(h * (2 * RADIUS_KM + h)) / (RADIUS_KM + h),
    value = new Float64Array(6),
    beam = new Float64Array(3);
  for (let y = 0; y < airHeight; y++) {
    const up = dip + (1 - dip) * (y / (airHeight - 1)) ** 2;
    const path = scatteringPath(h, up, false);
    const horiz = Math.sqrt(Math.max(0, (1 - up * up) * (1 - mu * mu)));
    for (let x = 0; x < airWidth; x++) {
      const phase = up * mu + horiz * ((2 * x) / (airWidth - 1) - 1);
      skyRadiance(path, mu, phase, value, beam);
      for (let c = 0; c < 3; c++)
        pixels[4 * (x + airWidth * y) + c] = Math.round(255 * Math.sqrt(clamp(value[c] / 4)));
      pixels[4 * (x + airWidth * y) + 3] = 255;
    }
  }
  cached = { h, mu, pixels };
  return pixels;
}
export function flightAirSample(
  pixels: Uint8Array,
  height: number,
  mu: number,
  up: number,
  phase: number,
  out: Float64Array,
) {
  const dip = -Math.sqrt(height * (2 * RADIUS_KM + height)) / (RADIUS_KM + height);
  const x =
    clamp(0.5 + (0.5 * (phase - up * mu)) / Math.sqrt(Math.max(1e-8, (1 - up * up) * (1 - mu * mu)))) *
    (airWidth - 1);
  const y = Math.sqrt(clamp((up - dip) / (1 - dip))) * (airHeight - 1);
  const i = Math.min(airWidth - 2, Math.floor(x)),
    j = Math.min(airHeight - 2, Math.floor(y));
  const dx = x - i,
    dy = y - j,
    k = 4 * (i + j * airWidth);
  for (let c = 0; c < 3; c++) {
    const a = pixels[k + c] * (1 - dx) + pixels[k + 4 + c] * dx,
      b = pixels[k + 4 * airWidth + c] * (1 - dx) + pixels[k + 4 * airWidth + 4 + c] * dx;
    out[c] = 4 * ((a + dy * (b - a)) / 255) ** 2;
  }
}
