import type { SolarSlopes } from './solarTerrain';
import type { TerrainPatch } from './radialShape';

export type RadarBounds = TerrainPatch['bounds'];
interface RadarTiles {
  side: number;
  bytes: Uint8Array<ArrayBuffer>;
  bounds: RadarBounds[];
}
export interface VenusRadar {
  // Premultiplied SAR brightness/coverage and microwave emissivity/coverage.
  globe: Uint8Array<ArrayBuffer>;
  coverage: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  regional: RadarTiles;
  native: RadarTiles;
}

export function parseVenusTerrain(buffer: ArrayBuffer): SolarSlopes {
  const view = new DataView(buffer);
  let pos = 0;
  const take = (n: number) => {
    if (pos + n > buffer.byteLength) throw Error('Relevé Magellan incomplet');
    const b = new Uint8Array(buffer, pos, n);
    pos += n;
    return b;
  };
  const box = (): RadarBounds => {
    const offset = pos;
    take(16);
    const b = [0, 4, 8, 12].map((i) => view.getFloat32(offset + i, true)) as RadarBounds;
    if (
      !b.every(Number.isFinite) ||
      b[0] < 0 ||
      b[1] < 0 ||
      b[2] <= 0 ||
      b[3] <= 0 ||
      b[0] + b[2] > 1.000001 ||
      b[1] + b[3] > 1.000001
    )
      throw Error('Emprise Magellan invalide');
    return b;
  };
  take(16);
  const width = view.getUint16(4, true),
    height = view.getUint16(6, true),
    min = view.getFloat32(8, true),
    max = view.getFloat32(12, true);
  if (
    view.getUint32(0) !== 0x564e5331 ||
    width !== 3072 ||
    height !== 1536 ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    Math.abs(min - (1 - 4500 / 6051800)) > 1e-7 ||
    Math.abs(max - (1 + 12200 / 6051800)) > 1e-7
  )
    throw Error('Grille de Vénus inconnue');
  const n = width * height,
    radii = take(2 * n),
    bytes = take(2 * n),
    coverage = take(n),
    globe = take(4 * n);
  const regions: TerrainPatch[] = [];
  for (let i = 0; i < 3; i++) {
    const offset = pos;
    take(4);
    const w = view.getUint16(offset, true),
      h = view.getUint16(offset + 2, true);
    if (!w || !h || w > 2400 || h > 1700) throw Error('Dimensions du relief vénusien invalides');
    regions.push({ width: w, height: h, bounds: box(), bytes: take(w * h * 4), optics: take(w * h * 2) });
  }
  const tiles = (side: number): RadarTiles => ({
    side,
    bounds: [box(), box(), box(), box()],
    bytes: take(8 * side * side),
  });
  const regional = tiles(1024),
    native = tiles(2048);
  if (pos !== buffer.byteLength) throw Error('Taille du relevé Magellan incorrecte');
  return {
    id: 'venus',
    width,
    height,
    bytes,
    shape: { min, max, width, height, bytes: radii, regions },
    venus: { width, height, globe, coverage, regional, native },
  };
}

// Bilinear filtering in recorded map coordinates. Preserve measured black and
// missing data separately, including at the date line and at tile boundaries.
function pair(
  data: Uint8Array,
  w: number,
  h: number,
  u: number,
  v: number,
  stride: number,
  channel: number,
  out: Float32Array,
  overlay: number,
  wrap: boolean,
) {
  const x = wrap ? u * w - 0.5 : Math.max(0, Math.min(w - 1, u * w - 0.5)),
    y = Math.max(0, Math.min(h - 1, v * h - 0.5));
  const ix = Math.floor(x),
    iy = Math.floor(y),
    a = x - ix,
    b = y - iy,
    l = (ix + w) % w,
    r = wrap ? (l + 1) % w : Math.min(w - 1, l + 1),
    bottom = Math.min(h - 1, iy + 1);
  function value(c: number) {
    const k = channel + c;
    return (
      ((1 - b) * ((1 - a) * data[(iy * w + l) * stride + k] + a * data[(iy * w + r) * stride + k]) +
        b * ((1 - a) * data[(bottom * w + l) * stride + k] + a * data[(bottom * w + r) * stride + k])) /
      255
    );
  }
  const signal = value(0),
    mask = value(1);
  out[0] = out[0] * (1 - overlay * mask) + signal * overlay;
  out[1] = out[1] * (1 - overlay * mask) + mask * overlay;
}
export function venusSignal(
  atlas: VenusRadar,
  u: number,
  v: number,
  out: Float32Array,
  emission = false,
  footprint = 0,
) {
  out[0] = out[1] = 0;
  pair(atlas.globe, atlas.width, atlas.height, u, v, 4, emission ? 2 : 0, out, 1, true);
  if (emission) return;
  function overlay(set: RadarTiles, maxKm: number) {
    const lod = Math.min(1, Math.max(0, (maxKm - footprint) / (0.75 * maxKm)));
    if (!lod) return;
    for (let i = 0; i < 4; i++) {
      const [left, top, w, h] = set.bounds[i],
        x = (u - left) / w,
        y = (v - top) / h;
      const edge = Math.min(x, y, 1 - x, 1 - y);
      if (edge <= 0) continue;
      const t = Math.min(1, edge * 32),
        pad = 0.5 / set.side;
      pair(
        set.bytes,
        2 * set.side,
        2 * set.side,
        (Math.max(pad, Math.min(1 - pad, x)) + (i % 2)) / 2,
        (Math.max(pad, Math.min(1 - pad, y)) + Math.floor(i / 2)) / 2,
        2,
        0,
        out,
        t * t * (3 - 2 * t) * lod,
        false,
      );
    }
  }
  overlay(atlas.regional, 12);
  overlay(atlas.native, 1.8);
}

// Native 600 m grid cell centres on the Maxwell summit and Cleopatra floor.
export const maxwellProfile = {
  ridge: { lat: 64.49477376, lon: 3.39527191 },
  trough: { lat: 65.8581024, lon: 7.44549407 },
};
