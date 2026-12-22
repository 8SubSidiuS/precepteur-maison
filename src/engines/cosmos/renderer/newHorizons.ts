import { plutoRadii, type PlutoBody } from '../physics/plutoSystem';
import type { SolarSlopes } from './solarTerrain';
import { regionAt, patchValue, type TerrainPatch } from './radialShape';

export const horizonsSites = {
  pluto: {
    tenzing: { label: 'Tenzing Montes', lat: -15.61, lon: 177.38 },
    sputnik: { label: 'Sputnik Planitia', lat: 19.51, lon: 178.69 },
  },
  charon: {
    kubrick: { label: 'Kubrick Mons', lat: 3.6, lon: 30.8 },
    dorothy: { label: 'Cratère Dorothy', lat: 58.53, lon: 40.58 },
    mandjet: { label: 'Mandjet Chasma', lat: 4.8, lon: -65.6 },
  },
} as const;
export function parseNewHorizons(id: PlutoBody, buffer: ArrayBuffer): SolarSlopes {
  const header = new DataView(buffer);
  const w = 2048,
    h = 1024,
    side = 1152,
    count = id === 'charon' ? 3 : 2;
  const shapeRadius = plutoRadii[id] * 1000;
  const min = 1 - 16000 / shapeRadius,
    max = 1 + 9000 / shapeRadius;
  const expected = 20 + w * h * 5 + 4096 * 2048 * 3 + count * (16 + side * side * 6);
  if (
    buffer.byteLength !== expected ||
    header.getUint32(0) !== (id === 'pluto' ? 0x504c5431 : 0x43485231) ||
    header.getUint16(4, true) !== w ||
    header.getUint16(6, true) !== h ||
    header.getUint16(8, true) !== side ||
    header.getUint16(10, true) !== count ||
    header.getFloat32(12, true) !== Math.fround(min) ||
    header.getFloat32(16, true) !== Math.fround(max)
  )
    throw Error('Relevé New Horizons invalide');
  let pos = 20;
  const take = (bytes: number) => {
    const data = new Uint8Array(buffer, pos, bytes);
    pos += bytes;
    return data;
  };
  const radii = take(w * h * 2),
    bytes = take(w * h * 2),
    coverage = take(w * h);
  const rgb = new Uint8ClampedArray(buffer, pos, 4096 * 2048 * 3);
  pos += rgb.length;
  const regions: TerrainPatch[] = [];
  for (let i = 0; i < count; i++) {
    const bounds = [0, 4, 8, 12].map((k) => header.getFloat32(pos + k, true)) as TerrainPatch['bounds'];
    if (
      !bounds.every(Number.isFinite) ||
      bounds.some((n) => n < 0 || n > 1) ||
      !bounds[2] ||
      !bounds[3] ||
      bounds[1] + bounds[3] > 1
    )
      throw Error('Emprise New Horizons invalide');
    pos += 16;
    regions.push({
      bounds,
      width: side,
      height: side,
      bytes: take(side * side * 4),
      optics: take(side * side * 2),
    });
  }
  return {
    id,
    width: w,
    height: h,
    bytes,
    coverage: { width: w, height: h, bytes: coverage },
    shape: { min, max, width: w, height: h, bytes: radii, regions },
    colour: { width: 4096, height: 2048, rgb },
  };
}
export function horizonsCoverage(terrain: SolarSlopes, lat: number, lon: number) {
  const u = (((0.5 + lon / 360) % 1) + 1) % 1,
    v = 0.5 - lat / 180,
    mask = terrain.coverage!;
  const value =
    mask.bytes[
      Math.min(mask.height - 1, Math.max(0, Math.floor(v * mask.height))) * mask.width +
        Math.floor(u * mask.width)
    ];
  const region = regionAt(terrain.shape!, u, v);
  return {
    visible: value === 127 || value === 255,
    stereo: region ? patchValue(region, u, v, 5) > 191 : value >= 128,
  };
}
