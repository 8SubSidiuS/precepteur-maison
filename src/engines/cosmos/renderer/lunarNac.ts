import type { TerrainPatch, RadialShape } from './radialShape';
import { patchWeight } from './radialShape';
import type { SolarSlopes } from './solarTerrain';
import { verifiedTerrainAsset } from './terrainAsset';
import type { Vec3 } from '../types';

export type NacSite = 'tycho-peak' | 'hadley';
export const isNacSite = (id: unknown): id is NacSite => id === 'tycho-peak' || id === 'hadley';
export const nacSites = {
  'tycho-peak': {
    name: 'Pic central de Tycho',
    file: 'tycho',
    lon: -11.35618,
    lat: -43.34195,
    bearing: 90,
    from: -4500,
    to: 4500,
    step: 8,
    source: 'TYCHOPK',
  },
  hadley: {
    name: 'Vallée de Hadley',
    file: 'hadley',
    lon: 3.6333,
    lat: 26.13239,
    bearing: 270,
    from: 0,
    to: 5600,
    step: 5,
    source: 'APOLLO15_2',
  },
} as const;
export const lunarRadius = 1737400;
export function nacNormal(site: NacSite, track: number): Vec3 {
  const p = nacSites[site],
    lon = (p.lon * Math.PI) / 180,
    lat = (p.lat * Math.PI) / 180;
  const arc = (p.bearing === 90 ? track : -track) / lunarRadius;
  const x = Math.cos(arc) * Math.cos(lat),
    y = Math.sin(arc);
  return [
    Math.cos(lon) * x - Math.sin(lon) * y,
    Math.sin(lon) * x + Math.cos(lon) * y,
    Math.cos(arc) * Math.sin(lat),
  ];
}
export type NacLayer = Pick<RadialShape, 'regions' | 'patch' | 'surroundings' | 'nac'>;

// Regional data are optional. Keep the 4K colour and LDEM fallback in
// place, replacing just the local height grids for the duration of a visit.
export function withNac(base: SolarSlopes, layer: NacLayer): SolarSlopes {
  if (base.id !== 'moon' || !base.shape) throw Error('Globe lunaire absent');
  return { ...base, shape: { ...base.shape, ...layer } };
}
export async function parseNac(site: NacSite, buffer: ArrayBuffer): Promise<NacLayer> {
  const header = new DataView(buffer);
  if (
    buffer.byteLength !== 5 + 3 * 36 + 4 * (2048 * 2048 * 2 + 1536 * 1536) + (2048 * 2048) / 8 ||
    header.getUint32(0) !== 0x4e414331 ||
    header.getUint8(4) !== (site === 'hadley' ? 2 : 1)
  )
    throw Error('Relevé NAC invalide');
  let start = 5;
  function read(size: number) {
    const bounds: [number, number, number, number] = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) bounds[i] = header.getFloat64(start + 4 + 8 * i, true);
    const p = nacSites[site];
    if (
      header.getUint16(start, true) !== size ||
      header.getUint16(start + 2, true) !== size ||
      !bounds.every((n) => n > 0 && n < 1) ||
      !(
        bounds[0] < 0.5 + p.lon / 360 &&
        bounds[0] + bounds[2] > 0.5 + p.lon / 360 &&
        bounds[1] < 0.5 - p.lat / 180 &&
        bounds[1] + bounds[3] > 0.5 - p.lat / 180
      )
    )
      throw Error('Emprise NAC invalide');
    const bytes = new Uint8Array(buffer, start + 36, size * size * 4);
    start += 36 + bytes.byteLength;
    return { width: size, height: size, bytes, bounds };
  }
  const fine = read(2048),
    patch = read(2048),
    surroundings = read(1536);
  // Restore deltas in place and keep input responsive during the 42 MB
  // decode, including on browsers without workers. No extra full-size copy.
  let deadline = performance.now() + 4;
  for (const { width, bytes } of [fine, patch, surroundings]) {
    const stride = 4 * width;
    for (let row = 0; row < bytes.length; row += stride) {
      for (let i = row + 4; i < row + stride; i++) bytes[i] += bytes[i - 4];
      if (row % (stride * 32) === 0 && performance.now() >= deadline) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        deadline = performance.now() + 4;
      }
    }
  }
  return { regions: [fine], patch, surroundings, nac: { site, coverage: new Uint8Array(buffer, start) } };
}
const pending = new Map<NacSite, Promise<NacLayer>>();
export function loadNac(site: NacSite) {
  const active = pending.get(site);
  if (active) return active;
  const promise = verifiedTerrainAsset('/cosmos/models/moon-' + nacSites[site].file + '-nac-v1.bin')
    .then((bytes) =>
      new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    )
    .then((raw) => parseNac(site, raw));
  pending.set(site, promise);
  const clear = () => pending.delete(site);
  void promise.then(clear, clear);
  return promise;
}
export function nacSample(shape: RadialShape, n: Vec3) {
  const { nac, regions, patch } = shape;
  if (!nac || !regions || !patch) return;
  const u = 0.5 + Math.atan2(n[1], n[0]) / (2 * Math.PI),
    v = 0.5 - Math.asin(n[2]) / Math.PI;
  const fine: TerrainPatch = regions[0];
  if (patchWeight(fine, u, v) === 1) {
    const [x, y, w, h] = fine.bounds;
    const index =
      Math.floor(((u - x) * fine.width) / w) + fine.width * Math.floor(((v - y) * fine.height) / h);
    if (nac.coverage[index >> 3] & (1 << (index & 7))) return '2 m';
    if (nac.site === 'tycho-peak') return 'interpolé';
  }
  if (patchWeight(patch, u, v) > 0) return nacSites[nac.site].step + ' m';
  return 'SLDEM2015';
}
