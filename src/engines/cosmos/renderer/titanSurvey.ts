import type { Vec3 } from '../types';
import { radarRadius, reliefSection } from './surfaceRadar';
export {
  surfaceNormal as titanNormal,
  surveyAltitude as titanGround,
  titanSites,
  radarFrame,
  readRadar,
  moveRadar,
  measurement,
} from './surfaceRadar';
import type { TerrainPatch } from './radialShape';
import type { SolarSlopes } from './solarTerrain';

// Cell centres of the trough and ridge in the T25/T28 stereo model.
export const sotraProfile = {
  trough: { lat: -14.609375, lon: -39.859375 },
  ridge: { lat: -14.890625, lon: -40.921875 },
};

type Bounds = [number, number, number, number];
export interface TitanAtlas {
  broad: Uint8Array<ArrayBuffer>;
  size: number;
  tiles: Uint8Array<ArrayBuffer>;
  tileSize: number;
  bounds: Bounds[];
  projection: Vec3;
  equatorial: { size: number; bounds: Bounds; bytes: Uint8Array<ArrayBuffer> };
  coverage: Uint8Array<ArrayBuffer>;
}
export const titanRadius = radarRadius.titan;
export function parseTitanTerrain(buffer: ArrayBuffer): SolarSlopes {
  const header = new DataView(buffer);
  const width = 1440,
    height = 720,
    count = width * height;
  if (
    buffer.byteLength < 36 ||
    header.getUint32(0) !== 0x54544e31 ||
    header.getUint16(4, true) !== width ||
    header.getUint16(6, true) !== height ||
    header.getUint16(8, true) !== 6 ||
    header.getUint16(10, true) !== 3072 ||
    header.getUint16(12, true) !== 1536 ||
    header.getUint16(14, true) !== 4
  )
    throw Error('Grille Cassini inconnue');
  const min = header.getFloat32(16, true),
    max = header.getFloat32(20, true);
  const projection: Vec3 = [
    header.getFloat32(24, true),
    header.getFloat32(28, true),
    header.getFloat32(32, true),
  ];
  if (
    !(
      min > 0.998 &&
      min < 1 &&
      max > 1 &&
      max < 1.001 &&
      Math.abs(projection[0] - 0.5) < 0.001 &&
      Math.abs(projection[1] - 0.5) < 0.001 &&
      projection[2] > 1.58 &&
      projection[2] < 1.59
    )
  )
    throw Error('Référence polaire de Titan invalide');
  let pos = 36;
  const take = (length: number) => {
    if (pos + length > buffer.byteLength) throw Error('Relevé Cassini incomplet');
    const part = new Uint8Array(buffer, pos, length);
    pos += length;
    return part;
  };
  const heights = take(2 * count),
    bytes = take(2 * count),
    coverage = take(count);
  function bounds(offset: number): Bounds {
    const b = [0, 4, 8, 12].map((i) => header.getFloat32(offset + i, true)) as Bounds;
    if (
      !b.every(Number.isFinite) ||
      b[0] < 0 ||
      b[1] < 0 ||
      b[2] <= 0 ||
      b[3] <= 0 ||
      b[0] + b[2] > 1.000001 ||
      b[1] + b[3] > 1.000001
    )
      throw Error('Emprise Cassini invalide');
    return b;
  }
  const regions: TerrainPatch[] = [];
  for (let i = 0; i < 6; i++) {
    const w = header.getUint16(pos, true),
      h = header.getUint16(pos + 2, true),
      box = bounds(pos + 4);
    pos += 20;
    if (!w || !h || w > 3000 || h > 768) throw Error('Emprise topographique invalide');
    const data = take(w * h * 4),
      optics = take(w * h * 2);
    regions.push({ width: w, height: h, bounds: box, bytes: data, optics });
  }
  const size = 3072,
    tileSize = 1536,
    broad = take(size * size * 2),
    boxes: Bounds[] = [];
  for (let i = 0; i < 4; i++) {
    boxes.push(bounds(pos));
    pos += 16;
  }
  const tiles = take(4 * tileSize * tileSize * 2);
  const side = header.getUint16(pos, true),
    box = bounds(pos + 2);
  if (side !== 2048) throw Error('Dimensions de la mosaïque de Sotra incorrectes');
  pos += 18;
  const equatorial = { size: side, bounds: box, bytes: take(side * side * 2) };
  if (pos !== buffer.byteLength) throw Error('Taille du relevé Cassini incorrecte');
  return {
    id: 'titan',
    width,
    height,
    bytes,
    shape: { min, max, width, height, bytes: heights, regions },
    titan: { broad, size, tiles, tileSize, bounds: boxes, projection, coverage, equatorial },
  };
}

export function sotraSection(terrain: SolarSlopes) {
  return reliefSection(terrain, sotraProfile.trough, sotraProfile.ridge, 48);
}
// Store echo intensity premultiplied by coverage. Black measured sea and gaps in a swath remain distinct.
function echoSample(data: Uint8Array, size: number, u: number, v: number, out: Float32Array, weight: number) {
  const x = Math.max(0, Math.min(size - 1.00001, u * size - 0.5)),
    y = Math.max(0, Math.min(size - 1.00001, v * size - 0.5));
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    p = 2 * (i + j * size);
  for (let c = 0; c < 2; c++) {
    const q = p + c,
      t0 = data[q] + a * (data[q + 2] - data[q]),
      t1 = data[q + 2 * size] + a * (data[q + 2 * size + 2] - data[q + 2 * size]);
    out[c] += weight * ((t0 + b * (t1 - t0)) / 255 - out[c]);
  }
}
export function titanEcho(
  atlas: TitanAtlas,
  nx: number,
  ny: number,
  nz: number,
  out: Float32Array,
  footprint = 0,
) {
  out[0] = out[1] = 0;
  if (nz < 0.8) {
    const eq = atlas.equatorial,
      [x, y, w, h] = eq.bounds;
    const u = (0.5 + Math.atan2(ny, nx) / (2 * Math.PI) - x) / w;
    const v = (0.5 - Math.asin(Math.max(-1, Math.min(1, nz))) / Math.PI - y) / h;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) echoSample(eq.bytes, eq.size, u, v, out, 1);
    return;
  }
  const k = atlas.projection[2] / (1 + nz),
    u = atlas.projection[0] + ny * k,
    v = atlas.projection[1] + nx * k;
  if (u <= 0 || v <= 0 || u >= 1 || v >= 1) return;
  echoSample(atlas.broad, atlas.size, u, v, out, 1);
  for (let i = 0; i < atlas.bounds.length; i++) {
    const [x, y, w, h] = atlas.bounds[i],
      s = (u - x) / w,
      t = (v - y) / h;
    const edge = Math.min(s, t, 1 - s, 1 - t);
    if (edge <= 0) continue;
    const blend = Math.max(0, Math.min(1, edge * 50)),
      lod = Math.min(1, Math.max(0, (2.4 - footprint) / 1.5));
    echoSample(
      atlas.tiles,
      2 * atlas.tileSize,
      (s + (i % 2)) / 2,
      (t + Math.floor(i / 2)) / 2,
      out,
      blend * blend * (3 - 2 * blend) * lod,
    );
    break;
  }
}
