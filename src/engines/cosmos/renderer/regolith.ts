import { noiseLattice } from './terrainNoise';

// A tileable 3D height field and its derivatives. Channels carry material
// variation and signed slopes. Using the sphere position avoids a polar seam.
const width = 32;
const index = (x: number, y: number, z: number) => (x & 31) + width * ((y & 31) + width * (z & 31));
let field: Uint8Array<ArrayBuffer> | undefined;
export function grainVolume() {
  if (field) return field;
  field = new Uint8Array(4 * noiseLattice.length);
  for (let z = 0; z < width; z++)
    for (let y = 0; y < width; y++)
      for (let x = 0; x < width; x++) {
        const i = 4 * index(x, y, z);
        const height = (dx: number, dy: number, dz: number) => noiseLattice[index(x + dx, y + dy, z + dz)];
        field[i] = Math.round(255 * height(0, 0, 0));
        field[i + 1] = Math.round(128 + 127 * (height(1, 0, 0) - height(-1, 0, 0)));
        field[i + 2] = Math.round(128 + 127 * (height(0, 1, 0) - height(0, -1, 0)));
        field[i + 3] = Math.round(128 + 127 * (height(0, 0, 1) - height(0, 0, -1)));
      }
  return field;
}

// World-fixed relief at successively smaller scales. Fade each band as the
// projected pixel footprint grows, including the long footprints on the limb.
export const rockBands = [
  { frequency: 310, slope: 0.47, albedo: 0.29 },
  { frequency: 1120, slope: 0.34, albedo: 0.24 },
  { frequency: 4210, slope: 0.24, albedo: 0.19 },
] as const;
// Sub-grid variations of reflectance and optical slope for close ice flybys.
// The scales are illustrative physical lengths, independent of moon size.
export const iceGrains = [
  { metres: 85, slope: .32, albedo: .19 },
  { metres: 19, slope: .23, albedo: .15 },
  { metres: 4, slope: .16, albedo: .10 },
] as const;
// Optical roughness of dust and fractured basalt, filtered by pixel footprint.
// Sub-resolution optical roughness of frost on Triton; physical relief remains in the Voyager field.
export const tritonGrains = [
  { metres: 110, slope: .13, albedo: .13 },
  { metres: 32, slope: .10, albedo: .10 },
  { metres: 7, slope: .075, albedo: .065 },
] as const;
// The measured fracture walls carry most of the contrast. Filter these
// small illustrative frost variations as soon as the pixel spans them.
export const ventFrost = [
  {metres:56,slope:.065,albedo:.095},
  {metres:16,slope:.095,albedo:.12},
  {metres:5,slope:.105,albedo:.11},
  {metres:1.6,slope:.09,albedo:.075},
  {metres:.5,slope:.055,albedo:.055},
] as const;
// Optical slopes and albedo, never displacement. The physical lengths
// are below the Voyager stereo sampling, including at Inverness Corona.
export const uranianFrost = [
  {metres:172,slope:.18,albedo:.22},
  {metres:53,slope:.17,albedo:.19},
  {metres:17,slope:.15,albedo:.16},
  {metres:5.7,slope:.135,albedo:.14},
  {metres:1.9,slope:.115,albedo:.11},
  {metres:.6,slope:.085,albedo:.09},
] as const;
// Optical variations in the regolith only. Long waves modulate the
// albedo, never the silhouette or the altimeter.
export const lunarDust = [
  {metres:13.6,slope:.034,albedo:.105},
  {metres:4.7,slope:.075,albedo:.14},
  {metres:1.55,slope:.21,albedo:.19},
  {metres:.53,slope:.17,albedo:.14},
  {metres:.16,slope:.13,albedo:.10},
  {metres:.06,slope:.10,albedo:.08},
] as const;
export const mercuryGrains = [
  {metres:62,slope:.21,albedo:.17},
  {metres:15,slope:.15,albedo:.11},
  {metres:3,slope:.09,albedo:.07},
] as const;
// Illustrative sub-grid roughness only, below the 10–20 m SPC sampling.
export const smallMoonGrains = [
  {metres:3,slope:.09,albedo:.06},
  {metres:.7,slope:.06,albedo:.04},
] as const;
export const martianGrains = [
  {metres:92,slope:.19,albedo:.22},
  {metres:23,slope:.15,albedo:.15},
  {metres:5,slope:.10,albedo:.10},
] as const;
type GrainBand = {frequency: number; slope: number; albedo: number};
export function surfaceBands(radiusMetres: number, strength: number, grains:readonly {metres:number;slope:number;albedo:number}[]=iceGrains): readonly GrainBand[] {
  return [
    ...(strength ? rockBands.map(b => ({...b,slope:b.slope*strength,albedo:b.albedo*strength})) : []),
    ...grains.map(b => ({frequency:radiusMetres/b.metres,slope:b.slope,albedo:b.albedo})),
  ];
}
export function sampleRegolith(
  x: number,
  y: number,
  z: number,
  seed: number,
  footprint: number,
  out: Float32Array,
  bands: readonly GrainBand[] = rockBands,
) {
  const texels = grainVolume();
  out.fill(0);
  out[0] = 1;
  for (const { frequency, slope, albedo } of bands) {
    const weight = Math.max(0, Math.min(1, 1.3 - frequency * footprint));
    if (!weight) continue;
    const u = x * frequency + seed - 0.5,
      v = y * frequency + 2.3 * seed - 0.5,
      w = z * frequency - 0.7 * seed - 0.5;
    const ix = Math.floor(u),
      iy = Math.floor(v),
      iz = Math.floor(w);
    const a = u - ix,
      b = v - iy,
      c = w - iz;
    for (let k = 0; k < 2; k++)
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 2; i++) {
          const t = (i ? a : 1 - a) * (j ? b : 1 - b) * (k ? c : 1 - c) * weight;
          const p = 4 * index(ix + i, iy + j, iz + k);
          out[0] += t * albedo * (texels[p] / 255 - 0.5);
          const n = (t * slope) / 127;
          for (let axis = 1; axis <= 3; axis++) out[axis] += n * (texels[p + axis] - 128);
        }
  }
}
