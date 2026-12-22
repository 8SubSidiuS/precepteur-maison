// LORRI 607.6 nm, Cheng et al. (2017), Table 4, doi:10.1016/j.icarus.2017.02.024.
// Peak limb I/F and I/F at 45 km. Hold the end values beyond the measured phases.
const measurements = [
  [20, 0.02, 0.004],
  [67, 0.014, 0.004],
  [148, 0.05, 0.02],
  [167, 0.3, 0.15],
] as const;
const radius = 1188.3;
export const plutoAir = [50, radius, 0.004, 1, 1.55, 2.5] as const;

// A spherical exponential column at tangent height z is proportional to
// sqrt((R+z)*H)*exp(-z/H). Infer the emissivity scale from the two observations.
// Extinction uses a separate 50 km scale height. Red and blue span the MVIC
// filter ratio near 167 degrees. Green interpolates between those two filters.
const profiles = measurements.map(([angle, peak, high]) => {
  const h = 45 / radius / Math.log((peak / high) * Math.sqrt(1 + 45 / radius));
  return { angle, invScale: 1 / h, source: peak / Math.sqrt(2 * Math.PI * h) };
});
export function plutoHazeProfile(viewSunCos: number) {
  const angle = (Math.acos(Math.max(-1, Math.min(1, viewSunCos))) * 180) / Math.PI;
  for (let i = 1; i < profiles.length; i++) {
    const a = profiles[i - 1],
      b = profiles[i];
    if (angle <= b.angle) {
      const t = Math.max(0, (angle - a.angle) / (b.angle - a.angle));
      return {
        invScale: a.invScale + t * (b.invScale - a.invScale),
        source: a.source * (b.source / a.source) ** t,
      };
    }
  }
  return profiles[profiles.length - 1];
}
const coefficients = (i: number) =>
  'vec2(' + profiles[i].invScale.toFixed(8) + ',' + Math.log(profiles[i].source).toFixed(8) + ')';
export const plutoHazeGlsl = `
vec2 hazeProfile(float cosine){
  float angle=degrees(acos(clamp(cosine,-1.,1.)));
  vec2 profile=${coefficients(0)};
  ${profiles
    .slice(1)
    .map(
      (p, i) =>
        'profile=mix(profile,' +
        coefficients(i + 1) +
        ',clamp((angle-' +
        profiles[i].angle.toFixed(1) +
        ')/' +
        (p.angle - profiles[i].angle).toFixed(1) +
        ',0.,1.));',
    )
    .join('\n  ')}
  return vec2(profile.x,exp(profile.y));
}`;
