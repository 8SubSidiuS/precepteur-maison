import { RADIUS_KM } from './earthAtmosphere';

// Optically thin OI emissions. The 557.7 nm profile follows the measured
// 96–98 km mesospheric layer. The 630.0 nm thermospheric layer is broader.
// Display strengths are representative; neither is a live radiance map.
// https://doi.org/10.1029/2009JA015236  https://doi.org/10.1080/22797254.2020.1752810
export const AIRGLOW_TOP_KM = 340;
const layers = [
  { height: 96, sigma: 4, emission: [0.000033, 0.000097, 0.000009] },
  { height: 245, sigma: 26, emission: [0.000017, 0.000002, 0.000001] },
];
// Integrate emissivity along a straight line; the solid Earth blocks the
// second crossing on nadir rays. At the limb the tangent chord is much longer.
export function airglowProfile(x: number, exterior: boolean) {
  const b = exterior ? RADIUS_KM + x * AIRGLOW_TOP_KM : RADIUS_KM * Math.sqrt(Math.max(0, 1 - x * x));
  const chord = (h: number) => Math.sqrt(Math.max(0, (RADIUS_KM + h - b) * (RADIUS_KM + h + b)));
  const light = [0, 0, 0];
  for (const layer of layers) {
    const lo = chord(layer.height - 4 * layer.sigma),
      hi = chord(Math.min(AIRGLOW_TOP_KM, layer.height + 4 * layer.sigma));
    const step = (hi - lo) / 96;
    let sum = 0;
    for (let j = 0; j < 96; j++) {
      const h = Math.hypot(b, lo + (j + 0.5) * step) - RADIUS_KM;
      sum += Math.exp(-0.5 * ((h - layer.height) / layer.sigma) ** 2) * step;
    }
    // At very low tangent heights the far emission crosses the dense lower air.
    // Use a continuous clear-air transition between one and two visible chords.
    const far = exterior ? Math.min(1, (x * AIRGLOW_TOP_KM) / 25) : 0;
    for (let c = 0; c < 3; c++) light[c] += layer.emission[c] * sum * (1 + far);
  }
  return light;
}
