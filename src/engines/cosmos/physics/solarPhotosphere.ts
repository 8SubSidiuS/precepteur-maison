export const SUN_VISUAL_MAG_AT_1_AU = -26.74;

/** Three measured continuum profiles, used as representative RGB bands. Neckel
 * & Labs (1994), table I, McMath Solar Telescope. https://doi.org/10.1007/BF00712494
 * Each column is a polynomial in the cosine of the angle to the local normal.
 * Intensities are relative to disk centre in the same band, before display transfer. */
export const SOLAR_LIMB_RGB = [
  [0.33644, 1.3059, -1.79238, 2.4504, -1.89979, 0.59943], // 640.970 nm
  [0.26073, 1.27428, -1.30352, 1.47085, -0.96618, 0.26384], // 541.760 nm
  [0.16604, 1.38544, -1.52275, 2.00232, -1.45969, 0.42864], // 457.345 nm
] as const;

// Normalize the last published decimal to unit intensity at disk centre.
const centre = SOLAR_LIMB_RGB.map((row) => row.reduce<number>((a, b) => a + b, 0));
export function solarContinuum(mu: number, channel: 0 | 1 | 2) {
  const c = SOLAR_LIMB_RGB[channel];
  const m = Math.max(0, Math.min(1, mu));
  return (c[0] + m * (c[1] + m * (c[2] + m * (c[3] + m * (c[4] + m * c[5]))))) / centre[channel];
}

// Representative active groups in the Carrington frame. These illustrate
// spots lasting weeks; their positions are synthetic, not a solar forecast.
export function solarActiveRegions(days: number) {
  return [0, 1].flatMap((i) => {
    const cycle = days / (i ? 31 : 23) + (i ? 0.72 : 0.38);
    const birth = Math.floor(cycle);
    const growth = Math.sin(Math.PI * (cycle - birth)) ** 0.7;
    const longitude = ((birth * 137.508 + i * 154 + 68) * Math.PI) / 180;
    const lat = (i ? -1 : 1) * (0.23 + 0.12 * (1 + Math.sin(birth * 2.3)) * 0.5);
    return [0, 1].map((k) => {
      const lon = longitude + k * 0.065,
        b = lat + k * 0.015;
      return {
        normal: [Math.cos(b) * Math.cos(lon), Math.cos(b) * Math.sin(lon), Math.sin(b)] as const,
        radius: growth * (i ? 0.036 : 0.047) * (k ? 0.54 : 1),
      };
    });
  });
}

// Ratio of Planck spectral radiances at the same wavelengths as the limb
// measurements. Fixed representative continuum temperatures for this experiment.
const contrast = (kelvin: number) =>
  [640.97, 541.76, 457.345].map((nm) => {
    const c2 = 1.438776877e-2 / (nm * 1e-9);
    return Math.expm1(c2 / 5772) / Math.expm1(c2 / kelvin);
  });
export const penumbraRadiance = contrast(5100);
export const umbraRadiance = contrast(4000);

/** Fraction of a uniform circular light source above a straight local horizon. */
export function visibleSolarDisc(centerInRadii: number) {
  if (centerInRadii <= -1) return 0;
  if (centerInRadii >= 1) return 1;
  return (Math.acos(-centerInRadii) + centerInRadii * Math.sqrt(1 - centerInRadii ** 2)) / Math.PI;
}
