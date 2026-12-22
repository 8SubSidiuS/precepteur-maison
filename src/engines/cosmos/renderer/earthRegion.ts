import { verifiedTerrainAsset } from './terrainAsset';
import { terrainStops, type TerrainStop } from './earthTerrainFlight';
export interface EarthRegion {
  id: TerrainStop;
  size: number;
  u: number;
  v: number;
  du: number;
  dv: number;
  levels: { height: Uint16Array<ArrayBuffer>; rgb: Uint8Array<ArrayBuffer> }[];
}
export function regionAt(latitude: number, longitude: number): TerrainStop | undefined {
  for (const [key, s] of Object.entries(terrainStops))
    if (Math.abs(latitude - s.latitude) < 5 && Math.abs(longitude - s.longitude) < 6)
      return key as TerrainStop;
}
export function parseRegion(id: TerrainStop, bytes: ArrayBuffer): EarthRegion {
  if (bytes.byteLength < 20) throw Error('Relevé régional incomplet');
  const h = new DataView(bytes),
    size = h.getUint16(4, true),
    count = h.getUint16(6, true),
    west = h.getFloat32(8, true),
    north = h.getFloat32(12, true),
    span = h.getFloat32(16, true);
  const s = terrainStops[id];
  if (
    h.getUint32(0) !== 0x45524731 ||
    size !== 1536 ||
    count !== 10 ||
    Math.abs(span - 6.4) > 0.0001 ||
    !(Math.abs(west + span / 2 - s.longitude) < 0.003 && Math.abs(north - span / 2 - s.latitude) < 0.003)
  )
    throw Error('Référencement du relief incorrect');
  let off = 20;
  const levels: EarthRegion['levels'] = [];
  for (let l = 0; l < count; l++) {
    const n = (size >> l) ** 2;
    if (off + n * 5 > bytes.byteLength) throw Error('Niveau régional incomplet');
    levels.push({ height: new Uint16Array(bytes, off, n), rgb: new Uint8Array(bytes, off + 2 * n, 3 * n) });
    off += 5 * n;
  }
  if (off !== bytes.byteLength) throw Error('Taille du relevé régional incorrecte');
  return { id, size, u: 0.5 + west / 360, v: 0.5 - north / 180, du: span / 360, dv: span / 180, levels };
}
const active = new Map<TerrainStop, Promise<EarthRegion>>(),
  cache = new Map<TerrainStop, EarthRegion>();
export function loadRegion(id: TerrainStop): Promise<EarthRegion> {
  const cached = cache.get(id);
  if (cached) {
    cache.delete(id);
    cache.set(id, cached);
    return Promise.resolve(cached);
  }
  const pending = active.get(id);
  if (pending) return pending;
  const work = verifiedTerrainAsset('/cosmos/models/earth-' + id + '-v1.bin')
    .then(async (packed) => {
      const raw = await new Response(
        new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer();
      const result = parseRegion(id, raw);
      cache.set(id, result);
      if (cache.size > 2) cache.delete(cache.keys().next().value!);
      return result;
    })
    .finally(() => active.delete(id));
  active.set(id, work);
  return work;
}
export function regionWeight(r: EarthRegion, u: number, v: number) {
  const x = (u - r.u) / r.du,
    y = (v - r.v) / r.dv;
  const t = Math.max(0, Math.min(1, Math.min(x, y, 1 - x, 1 - y) * 24));
  return t * t * (3 - 2 * t);
}
// The global gradient is in metres per global texel. Convert regional
// derivatives to those same units before blending through the boundary.
export function mergeRegion(
  r: EarthRegion,
  u: number,
  v: number,
  globalWidth: number,
  level: number,
  cell: Float64Array | undefined,
  color?: Float32Array,
  physicalLod?: number,
) {
  const weight = regionWeight(r, u, v);
  if (!weight) return;
  const lod = Math.max(
    0,
    Math.min(
      r.levels.length - 1,
      physicalLod ?? (level === 0 ? 0 : Math.floor(Math.log2(r.size / (r.du * globalWidth))) + level),
    ),
  );
  const n = r.size >> lod,
    layer = r.levels[lod];
  const x = Math.max(0, Math.min(n - 1.000001, ((u - r.u) * n) / r.du - 0.5)),
    y = Math.max(0, Math.min(n - 1.000001, ((v - r.v) * n) / r.dv - 0.5));
  const i = Math.floor(x),
    j = Math.floor(y),
    p = i + n * j,
    fx = x - i,
    fy = y - j;
  const a = layer.height[p],
    b = layer.height[p + 1],
    c = layer.height[p + n],
    d = layer.height[p + n + 1];
  if (cell) {
    const h0 = (a & 4095) + fx * ((b & 4095) - (a & 4095)),
      h1 = (c & 4095) + fx * ((d & 4095) - (c & 4095));
    const wet0 = (a >> 12) + fx * ((b >> 12) - (a >> 12)),
      wet1 = (c >> 12) + fx * ((d >> 12) - (c >> 12));
    const w = globalWidth >> level;
    cell[0] += weight * (2.5 * (h0 + fy * (h1 - h0)) - 512.5 - cell[0]);
    cell[1] += weight * ((wet0 + fy * (wet1 - wet0)) / 15 - cell[1]);
    cell[2] +=
      weight *
      ((2.5 * ((1 - fy) * ((b & 4095) - (a & 4095)) + fy * ((d & 4095) - (c & 4095))) * n) / (r.du * w) -
        cell[2]);
    cell[3] += weight * ((2.5 * (h0 - h1) * n) / ((r.dv * w) / 2) - cell[3]);
  }
  if (color) {
    const b = layer.rgb;
    for (let k = 0; k < 3; k++) {
      const lo = b[3 * p + k] + fx * (b[3 * (p + 1) + k] - b[3 * p + k]),
        hi = b[3 * (p + n) + k] + fx * (b[3 * (p + n + 1) + k] - b[3 * (p + n) + k]);
      color[k] += weight * (lo + fy * (hi - lo) - color[k]);
    }
  }
}
