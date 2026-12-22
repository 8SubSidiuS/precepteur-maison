import preview from './earth-preview.json';

export const EARTH_DIAGRAM_MAP = '/cosmos/textures/earth-blue-marble-v1.webp';
export const EARTH_DAY_MAP = '/cosmos/textures/earth-blue-marble-v2.webp';
export const EARTH_MATERIAL_MAP = '/cosmos/textures/earth-material-v1.webp';
export const BLUE_MARBLE_SOURCE = 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/';
export const BLACK_MARBLE_SOURCE = 'https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/';

export interface EarthMap {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** A small NASA surface preview, available before optional image downloads. */
export function earthPreview(): { ground: EarthMap; material: EarthMap } {
  const packed = atob(preview);
  const data = new Uint8Array(64 * 32 * 4);
  const fields = new Uint8Array(data.length);
  for (let i = 0; i < data.length / 4; i++) {
    const rgb = packed.charCodeAt(3 * i) | (packed.charCodeAt(3 * i + 1) << 8);
    data[4 * i] = Math.round((rgb >>> 11) * 255 / 31);
    data[4 * i + 1] = Math.round(((rgb >>> 5) & 63) * 255 / 63);
    data[4 * i + 2] = Math.round((rgb & 31) * 255 / 31);
    data[4 * i + 3] = 255;
    const layers = packed.charCodeAt(3 * i + 2);
    fields[4 * i] = ((layers >> 2) & 3) * 85;
    fields[4 * i + 1] = (layers >> 4) * 17;
    fields[4 * i + 2] = (layers & 3) * 85;
    fields[4 * i + 3] = 255;
  }
  return { ground: { width: 64, height: 32, data }, material: { width: 64, height: 32, data: fields } };
}
