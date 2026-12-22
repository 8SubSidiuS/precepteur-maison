import { atlasApparentFlux, atlasStarColor, hipparcosStars } from '../galaxies/atlas-stars';
import { auPerLightYear, equatorialToFlight } from './planetFlight';
import { scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { clusterParallax } from './pleiadesStars';
import membership from './hipparcos-identifiers.json';
import named from './hipparcos-names.json';

export type HipTarget = `hip-${number}`;
export function hipTarget(id: string): id is HipTarget {
  return /^hip-[1-9]\d{0,5}$/.test(id) && Number(id.slice(4)) <= membership.highest;
}
export interface FlightStar {
  hip: number;
  row: number;
  direction: Vec3;
  inverseDistanceLy: number;
  flux: number;
  color: Vec3;
}
const names = named as Record<string, string[]>;
const bright = new Map<number, FlightStar>(
  hipparcosStars.map((star) => [
    star.hip,
    { ...star, inverseDistanceLy: clusterParallax(star.hip,star.inverseDistanceLy), row: -1, direction: equatorialToFlight(star.direction) },
  ]),
);
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const namedStars = Object.entries(names).map(([hip, labels]) => ({
  hip: Number(hip),
  text: fold(labels.join(' ')),
}));
export const starLabel = (hip: number) => names[hip]?.join(' / ') || 'HIP ' + hip;

let faintRows: Int32Array | undefined;
export function hipparcosRow(hip: number) {
  if (!faintRows) {
    const bits = atob(membership.bits),
      rows = new Int32Array(membership.highest + 1).fill(-1);
    let row = 0;
    for (let id = 1; id < rows.length; id++) if (bits.charCodeAt(id >> 3) & (1 << (id % 8))) rows[id] = row++;
    if (row !== membership.count) throw Error('Index Hipparcos incomplet');
    faintRows = rows;
  }
  return faintRows[hip] ?? -1;
}
export function indexedStar(hip: number, data: DataView | null): FlightStar | null {
  if (!Number.isInteger(hip) || hip < 1 || hip > membership.highest) return null;
  const bundled = bright.get(hip);
  if (bundled) return bundled;
  if (!data) return null;
  const row = hipparcosRow(hip);
  if (
    row < 0 ||
    data.byteLength !== 8 + membership.count * 20 ||
    data.getUint32(4, true) !== membership.count ||
    data.getUint32(0) !== 0x48495031
  )
    return null;
  const i = 8 + row * 20,
    bv = data.getInt16(i + 18, true);
  return {
    hip,
    row,
    direction: [data.getFloat32(i, true), data.getFloat32(i + 4, true), data.getFloat32(i + 8, true)],
    inverseDistanceLy: clusterParallax(hip, data.getFloat32(i + 12, true)),
    flux: atlasApparentFlux(data.getInt16(i + 16, true) / 100),
    color: atlasStarColor(bv === -32768 ? null : bv / 1000),
  };
}
export function searchStars(query: string, data: DataView | null): FlightStar[] {
  const q = fold(query);
  const numeric = /^(?:hip\s*[- ]?\s*)?(\d{1,6})$/.exec(q);
  const ids = numeric
    ? [Number(numeric[1])]
    : q
      ? namedStars
          .filter((s) => s.text.includes(q))
          .sort((a, b) => Number(b.text.startsWith(q)) - Number(a.text.startsWith(q)))
          .map((s) => s.hip)
      : [91262, 97649, 30438, 11767];
  return ids
    .flatMap((id) => {
      const result = indexedStar(id, data);
      return result ? [result] : [];
    })
    .slice(0, 12);
}
export function stellarWaypoint(star: FlightStar) {
  if (!star.inverseDistanceLy) throw Error('Distance stellaire indéterminée');
  return {
    id: ('hip-' + star.hip) as HipTarget,
    name: starLabel(star.hip),
    position: scale3(star.direction, auPerLightYear / star.inverseDistanceLy),
    radius: 0,
    solid: false,
    standOff: 0.1 * auPerLightYear,
  };
}
