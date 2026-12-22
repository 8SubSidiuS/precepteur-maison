import packed from './moon-preview.json';

export const MOON_ALBEDO_MAP = '/cosmos/textures/moon-lroc-v2.webp';
export const MOON_TERRAIN_MAP = '/cosmos/textures/moon-terrain-v3.webp';

function unpack(encoded: string) {
  const rgb = atob(encoded);
  const data = new Uint8Array(96 * 48 * 4);
  for (let p = 0; p < 96 * 48; p++) {
    for (let c = 0; c < 3; c++) data[4 * p + c] = rgb.charCodeAt(3 * p + c);
    data[4 * p + 3] = 255;
  }
  return { width: 96, height: 48, data };
}
export function moonPreview() {
  return { color: unpack(packed[0]), terrain: unpack(packed[1]) };
}
