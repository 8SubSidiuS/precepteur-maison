import { clusterParallax, pleiadesHip } from './pleiadesStars';
import { hipparcosRow } from './flightStarIndex';
import { flightAsset } from './flightAsset';
import { starStops, stellarNeighbours } from '../physics/stellarNeighbours';
import { AU_METERS, SUN_NOMINAL_RADIUS_M } from '../physics/constants';
import { dot3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { FlightWorld } from './planetFlight';

// Irradiance relative to sunlight at 1 AU (Stefan–Boltzmann and inverse square).
// A display exposure curve compresses the very large range near a photosphere.
export function stellarExposure(world: FlightWorld, eye: Vec3) {
  let irradiance = 0;
  for (const star of starStops) {
    const body = world[star],
      delta = sub3(eye, body.position);
    const distance2 = Math.max(body.radius ** 2, dot3(delta, delta));
    irradiance +=
      (((body.radius * AU_METERS) / SUN_NOMINAL_RADIUS_M) ** 2 *
        (stellarNeighbours[star].temperatureK / 5772) ** 4) /
      distance2;
  }
  return 1 / (1 + 0.08 * irradiance);
}

// A numeric exposure is an explicit stellar limiting magnitude, shared by the
// instrument and both renderers. The two existing naked-eye presets stay available.
export function catalogueMagnitude(exposure: boolean | number) {
  return typeof exposure === 'number' ? exposure : exposure ? 10 : 6.4;
}

// For the V<=10 long exposure, the faint shader tapers to zero at V=11.5.
// At that limit the farthest possible observer radius is d * (1 + 10^((11.5-V)/5)).
// The complete bundled HIP1 export bounds it at 27,318 ly, the bright catalogue at 142,716 ly.
export const faintSkyHorizonLy = 28_000;
export const brightSkyHorizonLy = 143_000;
export const angularSkyWeight = (distanceLy: number) => Math.max(0, 1 - Math.log1p(distanceLy / 3) / 5);

let pending: Promise<ArrayBuffer> | null = null;
export function loadFaintSky() {
  if (!pending)
    pending = flightAsset('/cosmos/stars/hipparcos-faint-v1.bin')
      .then((bytes) => {
        const header = new DataView(bytes);
        if (
          bytes.byteLength < 8 ||
          header.getUint32(0) !== 0x48495031 ||
          bytes.byteLength !== 8 + 20 * header.getUint32(4, true)
        )
          throw Error('Catalogue incomplet');
        for (const hip of pleiadesHip) {
          const row = hipparcosRow(hip);
          if (row >= 0 && row < header.getUint32(4,true)) header.setFloat32(8+20*row+12,clusterParallax(hip,0),true);
        }
        return bytes;
      })
      .catch((e) => {
        pending = null;
        throw e;
      });
  return pending;
}
