// A full-disc render need not grow with the invisible part of a planet.
// Size the detector from the actual display and bound work while travelling.
export function solarDiscPixels(diameter: number, density: number, moving: boolean, immersive = false) {
  return Math.max(
    64,
    Math.min(moving ? 896 : immersive ? 2880 : 2048, 32 * Math.ceil((diameter * Math.min(2, Math.max(1.25, density))) / 32)),
  );
}
export function solarLensPixels(w: number, h: number, density: number, moving: boolean, motionPixels = 600000, immersive = false) {
  const pixelBudget = moving ? motionPixels : immersive ? 3840 * 2160 : 2600000;
  const scale = Math.min(Math.max(immersive ? 1 : 1.25, density), 2, Math.sqrt(pixelBudget / (w * h)));
  return Math.max(1, Math.round(Math.min(moving ? 1152 : immersive ? 3840 : 2560, Math.max(w, h) * scale)));
}
// These optical material parameters describe illustrative unresolved texture.
const rock: Record<string, readonly [number, number]> = {
  miranda: [73,.11], ariel: [79,.1], umbriel: [83,.12], titania: [89,.11], oberon: [97,.11],
  moon: [101,.085],
  triton: [71, .12],
  tethys: [41, 0.09],
  dione: [47, 0.12],
  rhea: [53, 0.12],
  phobos: [61,.15],
  deimos: [67,.11],
  iapetus: [59, 0.20],
  mimas: [43, 0.10],
  enceladus: [41, 0.16],
  mercury: [13, 0.94],
  mars: [17, 0.20],
  io: [11, 0.62],
  europa: [23, 0.27],
  ganymede: [29, 0.62],
  callisto: [37, 0.87],
  'proxima-b': [19, 1],
  'proxima-d': [31, 1],
};
export const surfaceGrain = (id: string) => rock[id];
const atmosphere: Record<string, number> = {
  venus: 0.28,
  saturn: 0.61,
  neptune: 0.09,
};
export const cloudContrast = (id: string) => atmosphere[id] ?? 0;

// Differentially sheared cloud filaments. Three spherical bands are filtered
// by the projected size of a pixel so the limb and distant discs stay stable.
export const cloudScales = [
  { frequency: 96, gain: 0.14 },
  { frequency: 264, gain: 0.088 },
  { frequency: 710, gain: 0.054 },
];
export function cloudFilaments(x: number, y: number, z: number, epoch: number, footprint: number) {
  const warp = 0.065 * Math.sin(7 * z + 2 * x) + 0.032 * Math.sin(13 * x + 8 * y + 4 * z);
  const phase = 2 * x + 1.4 * y + 0.09 * Math.sin(9 * z + epoch * 0.09);
  let contrast = 0;
  for (const { frequency: f, gain } of cloudScales) {
    const weight = Math.max(0, Math.min(1, 1.15 - f * footprint));
    if (!weight) break;
    const v = (z + warp) * f + 3 * Math.sin(phase + f * 0.066 * x) + 1.6 * Math.sin(phase + f * 0.044 * y);
    contrast += gain * weight * Math.sin(v) * Math.cos(phase + 0.043 * f * z);
  }
  return contrast;
}
