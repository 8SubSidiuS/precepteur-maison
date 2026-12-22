import { mergeRegion, regionWeight, type EarthRegion } from './earthRegion';
import { verifiedTerrainAsset } from './terrainAsset';
import { WGS84_A_METERS, WGS84_ECCENTRICITY_SQ } from '../physics/constants';

export interface EarthTopography {
  region?: EarthRegion;
  width: number;
  levels: Uint16Array<ArrayBuffer>[];
}
export const earthTerrain4k = '/cosmos/models/earth-terrain-4k-v1.bin';
export const earthTerrain8k = '/cosmos/models/earth-terrain-8k-v1.bin';
const tau = 2 * Math.PI;
export function parseTopography(bytes: ArrayBuffer, width: 4096 | 8192): EarthTopography {
  if (bytes.byteLength < 8) throw Error('Relief terrestre incomplet');
  const h = new DataView(bytes),
    count = h.getUint16(6, true);
  if (
    h.getUint32(0) !== 0x45545031 ||
    h.getUint16(4, true) !== width ||
    count !== (width === 4096 ? 12 : 1)
  )
    throw Error('Grille terrestre inconnue');
  let offset = 8;
  const levels: Uint16Array<ArrayBuffer>[] = [];
  for (let i = 0; i < count; i++) {
    const side = width >> i,
      texels = (side * side) / 2;
    if (offset + texels * 2 > bytes.byteLength) throw Error('Niveau terrestre incomplet');
    levels.push(new Uint16Array(bytes, offset, texels));
    offset += texels * 2;
  }
  if (offset !== bytes.byteLength) throw Error('Taille du relief terrestre incorrecte');
  return { width, levels };
}
const pending = new Map<number, Promise<EarthTopography>>();
export function loadTopography(width: 4096 | 8192): Promise<EarthTopography> {
  const saved = pending.get(width);
  if (saved) return saved;
  async function load() {
    const raw = await verifiedTerrainAsset(width === 8192 ? earthTerrain8k : earthTerrain4k);
    const bytes = await new Response(
      new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
    const map = parseTopography(bytes, width);
    if (width === 4096) return map;
    return { width, levels: [...map.levels, ...(await loadTopography(4096)).levels] };
  }
  const work = load().catch((error) => {
    pending.delete(width);
    throw error;
  });
  pending.set(width, work);
  return work;
}
export function terrainLod(map: EarthTopography, footprintMetres: number) {
  return Math.min(
    map.levels.length - 1,
    Math.max(0, Math.floor(Math.log2(Math.max(1, (footprintMetres * map.width) / (tau * WGS84_A_METERS))))),
  );
}
// Height in metres, wetted area and derivatives in metres per cell towards east and north.
export function sampleTopography(
  map: EarthTopography,
  u: number,
  v: number,
  level: number,
  out: Float64Array,
) {
  const width = map.width >> level,
    height = width / 2,
    data = map.levels[level];
  const x = (u - Math.floor(u)) * width - 0.5,
    y = Math.min(height - 1, Math.max(0, v * height - 0.5));
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy;
  const col = ix & (width - 1),
    next = (ix + 1) & (width - 1),
    j = iy * width,
    k = Math.min(iy + 1, height - 1) * width;
  const a = data[j + col],
    b = data[j + next],
    c = data[k + col],
    d = data[k + next];
  const ha = a & 4095,
    hb = b & 4095,
    hc = c & 4095,
    hd = d & 4095;
  const top = ha + fx * (hb - ha),
    bottom = hc + fx * (hd - hc);
  const wa = (a >> 12) + fx * ((b >> 12) - (a >> 12)),
    wb = (c >> 12) + fx * ((d >> 12) - (c >> 12));
  out[0] = 2.5 * (top + fy * (bottom - top)) - 512.5;
  out[1] = (wa + fy * (wb - wa)) / 15;
  out[2] = 2.5 * ((1 - fy) * (hb - ha) + fy * (hd - hc));
  out[3] = 2.5 * (top - bottom);
  if (map.region) mergeRegion(map.region, u - Math.floor(u), v, map.width, level, out);
}
// Local WGS84 metric, refraction-free solar ray, and fall of the curved
// surface below the tangent plane. The regional Everest mesh handles its own shadows.
export function terrainLighting(
  map: EarthTopography,
  u: number,
  v: number,
  level: number,
  sinLat: number,
  cosLat: number,
  sunEast: number,
  sunNorth: number,
  mu: number,
  result: Float64Array,
  scratch: Float64Array,
) {
  sampleTopography(map, u, v, level, result);
  if (mu <= 0 || cosLat < 1e-5) return 1;
  const latitudeTerm = 1 - WGS84_ECCENTRICITY_SQ * sinLat * sinLat;
  const prime = WGS84_A_METERS / Math.sqrt(latitudeTerm);
  const eastMetres = tau * prime * cosLat,
    northMetres = (Math.PI * prime * (1 - WGS84_ECCENTRICITY_SQ)) / latitudeTerm;
  const w = map.width >> level;
  const ex = (result[2] * w) / eastMetres,
    ny = (result[3] * (w / 2)) / northMetres;
  const incidence = Math.max(0, (mu - ex * sunEast - ny * sunNorth) / Math.hypot(1, ex, ny));
  let light = 1 + (1 - result[1]) * (incidence / Math.max(0.008, mu) - 1);
  if (light <= 0 || mu > 0.27 || level > 3 || cosLat < 0.02) return light;
  const local = map.region ? regionWeight(map.region, u - Math.floor(u), v) : 0;
  const farStep = Math.max(3200, ((tau * prime) / w) * 0.8);
  const step = farStep + (Math.max(450, farStep * 0.12) - farStep) * local;
  const startHeight = result[0];
  let visibility = 1;
  for (let i = 1; i <= 14; i++) {
    const distance = i * step * (1 + local * 0.085 * i);
    sampleTopography(
      map,
      u + (sunEast * distance) / eastMetres,
      v - (sunNorth * distance) / northMetres,
      level,
      scratch,
    );
    const clearance = startHeight + mu * distance + (distance * distance) / (2 * prime) - scratch[0];
    visibility = Math.min(visibility, Math.max(0, Math.min(1, 0.5 + clearance / (0.0093 * distance))));
    if (visibility === 0) break;
  }
  return light * visibility;
}

// Slide the sight ray through concentric WGS84 shells. At a grazing angle a
// finite traverse is needed, since a high ridge may sit beyond the tangent point.
export function terrainRay(
  map: EarthTopography,
  chord: number,
  eyeDepth: number,
  visit: (depth: number) => number,
) {
  const shell = (h: number) => (h / WGS84_A_METERS) * (2 + h / WGS84_A_METERS);
  if (chord + shell(9100) < 0) return NaN;
  if (chord > 0.0625) {
    let t = Math.sqrt(chord);
    for (let i = 0; i < 4; i++) {
      const next = Math.sqrt(chord + shell(visit(t)));
      if (Math.abs(next - t) < 0.00000018) return next <= eyeDepth ? next : NaN;
      t = next;
    }
    return t <= eyeDepth ? t : NaN;
  }
  const outer = Math.sqrt(Math.max(0, chord + shell(9100)));
  const low = chord + shell(-520) > 0 ? Math.sqrt(chord + shell(-520)) : -outer;
  let t = Math.min(eyeDepth, outer);
  if (t < low) return NaN;
  const gap = (s: number) =>
    ((s * s - chord) / (Math.sqrt(Math.max(0, 1 + s * s - chord)) + 1)) * WGS84_A_METERS - visit(s);
  let previous = t;
  const cell = tau / map.width;
  for (let i = 0; i < 220; i++) {
    const clear = gap(t);
    if (clear <= 0.8) {
      let a = t,
        b = previous;
      for (let j = 0; j < 6; j++) {
        const mid = (a + b) / 2;
        if (gap(mid) > 0) b = mid;
        else a = mid;
      }
      return (a + b) / 2;
    }
    if (t <= low) break;
    // At least two samples per equatorial terrain cell around the first crossing.
    previous = t;
    t = Math.max(low, t - Math.max(cell * 0.36, Math.min(cell * 5, clear / WGS84_A_METERS)));
  }
  return NaN;
}
