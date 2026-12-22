// Ring radii and normal optical depths from the PDS Ring-Moon Systems Node.
// Clear-filter equivalent widths (km) read from Smith et al. 1989, figure 19,
// at phase angles 14° and 135°. The plateau measurement spans 3,000 km.
import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import { J2000_JD_TDB } from './constants';

export const neptuneRadiusKm = 24764;
export const adamsRadiusKm = 62933;
export type ArcSurvey = 1989 | 2022;
export interface RingDetector { survey: ArcSurvey; gain: 1 | 256 }
const rad = Math.PI / 180;
export function fraterniteLongitude(day: number) {
  const tdb = planetariumEpochAtUtcDay(day) / 86400;
  // Souami et al. 2022: Voyager longitude at Neptune and fitted mean motion.
  const inertial = 251.88 + (tdb + (J2000_JD_TDB - 2447757)) * 820.11178;
  const argument = (357.85 + 52.316 * tdb / 36525) * rad;
  const meridian = 249.978 + 541.1397757 * tdb - .48 * Math.sin(argument);
  return ((inertial - meridian) % 360) * rad;
}
// centre, full width, normal optical depth, two phase measurements.
// Width of Le Verrier and the extra bright rim at Arago are model estimates.
export const neptuneRingBands = [
  [42000, 2000, .0001, .0085, .024],
  [53200, 80, .003, .025, .066],
  [55200, 4000, .0001, .029 * 4/3, .037 * 4/3],
  [57200, 80, .0002, .0015, .002],
  [adamsRadiusKm, 15, .003, .029, .043],
] as const;
// Angular centres relative to Fraternité, FWHM and relative excess brightness.
// Only morphology is compared across surveys; Webb measured near-infrared light.
export const arcGroups = {
  1989: [[0, 10, 1], [10.7, 3.5, .9], [13.5, 2.4, .7], [24.5, 4, .72], [32, 2, .30]],
  2022: [[0, 10, 1], [11, 4, .19], [-8, 2.3, .75]],
} as const;
export function arcDensity(offset: number, survey: ArcSurvey) {
  const degrees = Math.atan2(Math.sin(offset), Math.cos(offset)) / rad;
  let density = 0;
  for (const [centre, width, strength] of arcGroups[survey]) {
    const d = (degrees - centre) / width;
    density += strength * Math.exp(-4 * Math.LN2 * d * d);
  }
  return Math.min(1, density);
}
// Integral across a diffuse edge. Area normalisation preserves the published
// equivalent width at any pixel scale. Edge slopes are interpolated.
export function ringEdgeArea(x: number, width: number, ramp: number) {
  const u = Math.max(0,Math.min(width,x));
  if (u < ramp) return u*u/(2*ramp);
  if (u <= width-ramp) return u-ramp/2;
  return width-ramp-(width-u)**2/(2*ramp);
}
export function dustPath(tau: number, viewZ: number, sunZ: number) {
  if (!sunZ) return 0;
  const a=tau/Math.max(1e-5,Math.abs(viewZ)), b=tau/Math.max(1e-6,Math.abs(sunZ));
  const reflection = viewZ*sunZ>=0;
  const path = reflection ? a+b : Math.abs(a-b);
  const mean = path===0 ? 1 : -Math.expm1(-path)/path;
  return a*mean*(reflection ? 1 : Math.exp(-Math.min(a,b)));
}
export function neptuneRingSample(radiusKm: number, pixelKm: number, offset: number, survey: ArcSurvey,
  phaseCos: number, viewZ: number, sunZ: number) {
  const width = Math.max(.001, pixelKm), mu = Math.max(1e-5, Math.abs(viewZ));
  const phase = Math.max(0, Math.min(1, (Math.cos(14*rad)-phaseCos)/(Math.cos(14*rad)-Math.cos(135*rad))));
  let opacity = 0, light = 0;
  for (const [radius, span, baseTau, low, high] of neptuneRingBands) {
    let overlap = Math.min(radiusKm + width/2, radius + span/2) - Math.max(radiusKm - width/2, radius - span/2);
    if (overlap <= 0) continue;
    if (span>=2000) {
      const ramp=span*.1, x=radiusKm-radius+span/2;
      overlap=(ringEdgeArea(x+width/2,span,ramp)-ringEdgeArea(x-width/2,span,ramp))*span/(span-ramp);
    }
    const arc = radius === adamsRadiusKm ? arcDensity(offset, survey) : 0;
    const tau = baseTau + arc * (.1 - baseTau);
    const backgroundArea = low + (high-low)*phase;
    const arcArea = .120 + (.327-.120)*phase;
    const area = backgroundArea + arc*(arcArea-backgroundArea);
    const absorbed = (overlap / width) * -Math.expm1(-tau/mu);
    opacity += absorbed;
    light += (overlap / width) * area / (4*span*tau) * dustPath(tau,viewZ,sunZ);
  }
  return { opacity: Math.min(1, opacity), light };
}
