import { marsElevation } from './marsHeight';
export interface TerrainPatch {
  west: number;
  south: number;
  size: number;
  ppd: number;
  span: number;
  bytes: Uint8Array<ArrayBuffer>;
}
export function decodeTerrain(data: ArrayBuffer): TerrainPatch {
  const h = new DataView(data);
  const size = h.getUint16(8, true),
    ppd = h.getUint16(10, true);
  if (h.getUint32(0) !== 0x4d4f4c31 || ppd !== 32 || size !== 384 || data.byteLength !== 12 + size * size * 2)
    throw Error('Relief régional incomplet');
  return {
    west: h.getInt16(4, true),
    south: h.getInt16(6, true),
    size,
    ppd,
    span: size / ppd,
    bytes: new Uint8Array(data, 12),
  };
}
export function terrainKm(lon: number, lat: number, patch?: TerrainPatch | null) {
  const base = () => marsElevation(lon / 360 + 0.5, 0.5 - lat / 180) * 0.001;
  if (!patch) return base();
  const { west, south, ppd, size, span, bytes } = patch;
  const x = lon - west,
    y = south + span - lat;
  const edge = Math.min(x, y, span - x, span - y);
  if (edge <= 0) return base();
  const u = Math.max(0, Math.min(size - 1, x * ppd - 0.5)),
    v = Math.max(0, Math.min(size - 1, y * ppd - 0.5));
  const c = Math.floor(u),
    r = Math.floor(v),
    fx = u - c,
    fy = v - r;
  function at(i: number, j: number) {
    const k = 2 * (Math.min(size - 1, j) * size + Math.min(size - 1, i));
    return bytes[k] * 256 + bytes[k + 1] - 32768;
  }
  const z =
    0.001 *
    ((1 - fy) * ((1 - fx) * at(c, r) + fx * at(c + 1, r)) +
      fy * ((1 - fx) * at(c, r + 1) + fx * at(c + 1, r + 1)));
  if (edge >= 0.5) return z;
  const t = edge * 2,
    mix = t * t * (3 - 2 * t);
  return mix * z + (1 - mix) * base();
}
