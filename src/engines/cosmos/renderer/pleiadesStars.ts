import { atlasApparentFlux, atlasStarColor } from '../galaxies/atlas-stars';
import { PARSEC_METERS, LIGHT_YEAR_METERS } from '../physics/constants';
import type { Vec3 } from '../types';
import catalogue from './pleiades-catalogue.json';

const distances = catalogue.distances as Record<number, number | undefined>;
export const pleiadesMembers = catalogue.measured;
export const pleiadesLamps = catalogue.lamps.map(({ position: [x, y, z], ...star }) => ({
  ...star,
  position: [x, y, z] as Vec3,
}));
export const pleiadesHip = Object.keys(distances).map(Number);
export function clusterParallax(hip: number, original: number) {
  const pc = distances[hip];
  return pc === undefined ? original : LIGHT_YEAR_METERS / (PARSEC_METERS * pc);
}

// The packed rows contain only members without a Hipparcos counterpart.
// Keep these small enough to include in the offline observatory itself.
export function pleiadesField() {
  const bytes = Uint8Array.from(atob(catalogue.field), (c) => c.charCodeAt(0));
  const data = new DataView(bytes.buffer);
  return Array.from({ length: data.getUint32(4, true) }, (_, row) => {
    const p = 8 + 20 * row,
      bv = data.getInt16(p + 18, true);
    return {
      hip: 0,
      stop: undefined,
      direction: [
        data.getFloat32(p, true),
        data.getFloat32(p + 4, true),
        data.getFloat32(p + 8, true),
      ] as Vec3,
      inverseDistanceLy: data.getFloat32(p + 12, true),
      flux: atlasApparentFlux(data.getInt16(p + 16, true) * 0.01),
      color: atlasStarColor(bv === -32768 ? null : bv * 0.001),
    };
  });
}
