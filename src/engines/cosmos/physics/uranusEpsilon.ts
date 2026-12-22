import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import { dustPath } from './neptuneRings';
import { RING_PROFILES } from './rings';
import profiles from './epsilon-pps.json';

export const uranusOtherBands = RING_PROFILES.uranus.bands.filter((band) => band.name !== 'Epsilon');
export const epsilonChords = profiles.map((p) => ({ ...p, width: p.outerKm - p.innerKm }));
export const epsilonBins = profiles[0].tau.length;
// French et al. (2024), Table 5. Edges and centre in the angular-momentum frame.
export const epsilonOrbits = [
  { a: 51120.014, ae: 386.53, node: 307.089, rate: 1.363269 },
  { a: 51149.279, ae: 405.894, node: 307.076, rate: 1.3632575 },
  { a: 51178.588, ae: 425.242, node: 307.061, rate: 1.3632618 },
];
const rad = Math.PI / 180;
export function epsilonPeriapses(day: number) {
  const t = planetariumEpochAtUtcDay(day) / 86400;
  const meridian = 203.81 - 501.1600928 * t;
  // 1986-01-19 12:00 TDB = J2000 minus 5095 days. The IAU north pole
  // and its ascending node are opposite to the pole and node of the ring fit.
  return epsilonOrbits.map(({ node, rate }) => ((180 - node - rate * (t + 5095) - meridian) % 360) * rad);
}
export function epsilonEdges(longitude: number, periapses: number[]) {
  function radius(i: number) {
    const { a, ae } = epsilonOrbits[i],
      e = ae / a;
    return (a * (1 - e * e)) / (1 + e * Math.cos(longitude - periapses[i]));
  }
  return { inner: radius(0), outer: radius(2) };
}
// A grey single-scattering approximation; Smith et al. measured an approximately
// neutral ring with a low-phase reflectivity near two percent. At normal
// incidence and emission a thick slab has a path integral of one half.
export const epsilonScattering = 0.038;
export function epsilonSample(
  radius: number,
  pixelKm: number,
  longitude: number,
  periapses: number[],
  viewZ: number,
  sunZ: number,
) {
  const pixel = Math.max(0.001, pixelKm);
  if (radius + pixel / 2 < 50700 || radius - pixel / 2 > 51630) return { opacity: 0, light: 0 };
  const { inner, outer } = epsilonEdges(longitude, periapses),
    width = outer - inner;
  const x0 = Math.max(0, ((radius - pixel / 2 - inner) * epsilonBins) / width),
    x1 = Math.min(epsilonBins, ((radius + pixel / 2 - inner) * epsilonBins) / width);
  let opacity = 0,
    light = 0;
  if (x0 < x1) {
    let k = 0;
    while (k < epsilonChords.length - 2 && width > epsilonChords[k + 1].width) k++;
    const low = epsilonChords[k],
      high = epsilonChords[k + 1];
    const blend = Math.min(1, Math.max(0, (width - low.width) / (high.width - low.width)));
    for (let i = Math.floor(x0); i < Math.ceil(x1); i++) {
      const fraction = ((Math.min(x1, i + 1) - Math.max(x0, i)) * width) / (epsilonBins * pixel);
      const tau = low.tau[i] + blend * (high.tau[i] - low.tau[i]);
      opacity += fraction * -Math.expm1(-tau / Math.max(0.00001, Math.abs(viewZ)));
      light += fraction * epsilonScattering * dustPath(tau, viewZ, sunZ);
    }
  }
  return { opacity: Math.min(1, opacity), light };
}
