import { hipparcosStars } from '../galaxies/atlas-stars';
import { DEG_TO_RAD, RAD_TO_DEG } from '../physics/constants';
import { dot3, trueOfDateToGcrs } from '../physics/ephemeris';
import { utcIsoToTdbSec } from '../physics/timeScales';
import { greenwichApparentSiderealDegrees } from '../physics/daylight';
import { atmosphereLayer, clamp01, scatteringPath, skyRadiance, transmit } from '../physics/earthAtmosphere';
import { refractionAtApparentElevation, visibleElevation } from '../physics/sunset';
import { solarContinuum, SUN_VISUAL_MAG_AT_1_AU } from '../physics/solarPhotosphere';
import type { ObserverSite } from '../types';

export const SKY_FIELD_DEG = 54;
const skyWidth = 91,
  skyHeight = 39;
const band = [0, 1, 2] as const;
const ground = atmosphereLayer(0);
const signedAngle = (a: number) => ((a + 540) % 360) - 180;
const srgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
// Exponential photographic response followed by standard display transfer.
const response = Float32Array.from({ length: 8193 }, (_, i) => 255 * srgb(1 - Math.exp((-8 * i) / 8192)));

export function observerSkyAxes(site: ObserverSite, utc: number) {
  const epoch = utcIsoToTdbSec(new Date(utc).toISOString());
  const clock = (greenwichApparentSiderealDegrees(utc, epoch) + site.longitudeDeg) * DEG_TO_RAD;
  const lat = site.latitudeDeg * DEG_TO_RAD,
    ct = Math.cos(clock),
    st = Math.sin(clock);
  const sl = Math.sin(lat),
    cl = Math.cos(lat);
  // Rotate the three local axes back to the reference epoch of Hipparcos.
  const east = trueOfDateToGcrs([-st, ct, 0], epoch);
  const north = trueOfDateToGcrs([-sl * ct, -sl * st, cl], epoch);
  const zenith = trueOfDateToGcrs([cl * ct, cl * st, sl], epoch);
  return { east, north, zenith };
}

/** Cylindrical horizon panorama. Integrate transport on a smooth angular grid;
 * the occulted Sun and point-source stars are resolved at output pixel scale. */
export function createSunsetSky(frame: ImageData) {
  const { width, height, data } = frame,
    pixelDeg = SKY_FIELD_DEG / width,
    top = height * pixelDeg;
  const elevations = Array.from(
    { length: skyHeight },
    (_, i) => top * (1 - i / (skyHeight - 1)) * DEG_TO_RAD,
  );
  const rows = elevations.map((e) => ({
    sin: Math.sin(e),
    cos: Math.cos(e),
    path: scatteringPath(0, Math.sin(e), false),
  }));
  const samples = new Float64Array(skyWidth * skyHeight * 3);
  const rgb = new Float64Array(6),
    beam = new Float64Array(3);
  const cosAz = new Float64Array(skyWidth);
  const angularPixelArea = (pixelDeg * DEG_TO_RAD) ** 2;
  const xIndex = Float32Array.from({ length: width }, (_, i) => ((i + 0.5) / width) * (skyWidth - 1));

  return (
    elevation: number,
    azimuth: number,
    bearing: number,
    radius: number,
    distanceAu: number,
    site: ObserverSite,
    utc: number,
  ) => {
    const muSun = Math.sin(elevation * DEG_TO_RAD),
      cosSun = Math.cos(elevation * DEG_TO_RAD);
    const sunX = signedAngle(azimuth - bearing);
    for (let x = 0; x < skyWidth; x++)
      cosAz[x] = Math.cos(((x / (skyWidth - 1) - 0.5) * SKY_FIELD_DEG - sunX) * DEG_TO_RAD);
    const flux = 1 / distanceAu ** 2;
    for (let y = 0; y < skyHeight; y++)
      for (let x = 0; x < skyWidth; x++) {
        const { sin, cos, path } = rows[y];
        skyRadiance(path, muSun, sin * muSun + cos * cosSun * cosAz[x], rgb, beam);
        const i = 3 * (y * skyWidth + x);
        for (const c of band) samples[i + c] = rgb[c] * flux;
      }
    // A slowly compressive exposure curve models the eye adapting to dim light.
    const exposure = Math.min(38000, 1.55 / Math.max(0.00000001, samples[1]) ** 0.56);
    for (let y = 0; y < height; y++) {
      const gy = ((y + 0.5) / height) * (skyHeight - 1),
        iy = Math.floor(gy),
        fy = gy - iy;
      for (let x = 0; x < width; x++) {
        const gx = xIndex[x],
          ix = Math.floor(gx),
          fx = gx - ix;
        const a = 3 * (iy * skyWidth + ix),
          b = a + 3 * skyWidth,
          i = 4 * (y * width + x);
        // Static sub-LSB dithering avoids posterisation on wide, slowly fading skies.
        const dither = ((x * 23 + y * 41 + (x ^ y) * 7) % 31) / 31 - 0.5;
        for (const c of band) {
          const upper = samples[a + c] + fx * (samples[a + c + 3] - samples[a + c]);
          const lower = samples[b + c] + fx * (samples[b + c + 3] - samples[b + c]);
          const light = upper + fy * (lower - upper);
          data[i + c] = response[Math.min(8192, Math.round(light * exposure * 1024))] + dither;
        }
        data[i + 3] = 255;
      }
    }
    // Finite solar disc, refracted at each apparent elevation. The differential
    // correction naturally flattens the disc just before the last limb sets.
    const centreX = width * (0.5 + sunX / SKY_FIELD_DEG),
      sunPixels = radius / pixelDeg;
    if (elevation + radius + refractionAtApparentElevation(0) > 0) {
      for (let y = 0; y < height; y++) {
        const apparent = (height - y - 0.5) * pixelDeg;
        const dy = (apparent - refractionAtApparentElevation(apparent) - elevation) / radius;
        if (Math.abs(dy) > 1 + 0.6 / sunPixels) continue;
        transmit(ground, Math.sin(apparent * DEG_TO_RAD), beam);
        const halfWidth = sunPixels / Math.max(0.1, cosSun);
        for (
          let x = Math.max(0, Math.floor(centreX - halfWidth - 1));
          x < Math.min(width, centreX + halfWidth + 1);
          x++
        ) {
          const dx = (x + 0.5 - centreX) / halfWidth,
            r2 = dx * dx + dy * dy;
          const cover = clamp01(0.5 + (1 - Math.sqrt(r2)) * sunPixels);
          if (!cover) continue;
          const mu = Math.sqrt(Math.max(0, 1 - r2)),
            i = 4 * (y * width + x);
          for (const c of band) {
            // Solar radiance / Lambert reference = 1/sin(radius)^2.
            const sun = (beam[c] * flux * solarContinuum(mu, c)) / Math.sin(radius * DEG_TO_RAD) ** 2;
            data[i + c] +=
              cover * (response[Math.min(8192, Math.round(exposure * sun * 1024))] - data[i + c]);
          }
        }
      }
    }
    // Johnson V zero point relative to the Sun (V = −26.74). Flux per pixel
    // accounts for solid angle, extinction and the same exposure as the sky.
    if (elevation < -2) {
      const { east, north, zenith } = observerSkyAxes(site, utc);
      const horizon = -Math.sin(refractionAtApparentElevation(0) * DEG_TO_RAD);
      for (const { direction, flux: stellar, color } of hipparcosStars) {
        const up = dot3(zenith, direction);
        if (up < horizon) continue;
        const geometric = Math.asin(Math.min(1, up)) * RAD_TO_DEG;
        if (geometric >= top) continue;
        const az = Math.atan2(dot3(east, direction), dot3(north, direction)) * RAD_TO_DEG;
        const px = width * (0.5 + signedAngle(az - bearing) / SKY_FIELD_DEG);
        if (px < 0 || px >= width) continue;
        const alt = visibleElevation(geometric);
        if (alt === null || alt >= top) continue;
        const py = height - alt / pixelDeg;
        transmit(ground, Math.sin(alt * DEG_TO_RAD), beam);
        const power =
          (Math.PI * 10 ** (0.4 * SUN_VISUAL_MAG_AT_1_AU) * stellar * exposure) /
          (angularPixelArea * Math.cos(alt * DEG_TO_RAD));
        for (let y = Math.max(0, Math.floor(py) - 2); y < Math.min(height, py + 2); y++) {
          for (let x = Math.max(0, Math.floor(px) - 2); x < Math.min(width, px + 2); x++) {
            const weight = Math.exp(-((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2) / 0.85) / 2.67;
            const i = 4 * (y * width + x);
            for (const c of band) {
              const base = data[i + c] / 255;
              const linear = base < 0.04045 ? base / 12.92 : ((base + 0.055) / 1.055) ** 2.4;
              data[i + c] = 255 * srgb(1 - (1 - linear) * Math.exp(-weight * power * beam[c] * color[c]));
            }
          }
        }
      }
    }
  };
}
