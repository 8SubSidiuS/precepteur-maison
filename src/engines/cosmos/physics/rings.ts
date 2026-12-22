/** Circular, thin, axisymmetric ring model. Distances in km, normal optical depths dimensionless.
 * Representative depths within the PDS ranges, not a reconstruction of an occultation profile. */
export type RingPlanet = 'saturn' | 'uranus';
export interface RingBand { name: string; innerKm: number; outerKm: number; tau: number }

const band = (name: string, innerKm: number, outerKm: number, tau: number): RingBand => ({ name, innerKm, outerKm, tau });
const centered = (name: string, radius: number, width: number, tau: number) =>
  band(name, radius - width / 2, radius + width / 2, tau);

export const RING_PROFILES = {
  saturn: {
    name: 'Saturne', equatorialRadiusKm: 60_268,
    source: 'https://pds-rings.seti.org/saturn/saturn_rings_table.html',
    bands: [
      band('D', 66_900, 74_491, 0.0005), band('C', 74_491, 91_975, 0.2),
      band('B', 91_975, 117_570, 2), band('Division de Cassini', 117_570, 122_050, 0.08),
      band('A', 122_050, 136_770, 0.7), band('Division d’Encke', 133_423, 133_745, 0),
      band('F', 139_826, 140_612, 0.08),
    ],
  },
  uranus: {
    name: 'Uranus', equatorialRadiusKm: 25_559,
    source: 'https://pds-rings.seti.org/uranus/uranus_rings_table.html',
    bands: [
      centered('Zêta', 39_600, 3_500, 0.0045), centered('6', 41_838, 1.53, 0.3),
      centered('5', 42_234, 2.28, 0.5), centered('4', 42_571, 2.33, 0.3),
      centered('Alpha', 44_718, 8.46, 0.4), centered('Bêta', 45_661, 9.49, 0.3),
      centered('Êta', 47_176, 1.6, 0.4), centered('Gamma', 47_627, 2.15, 0.3),
      centered('Delta', 48_300, 4.6, 0.5), centered('Lambda', 50_024, 2.3, 0.1),
      centered('Epsilon', 51_149, 58.1, 1.4), centered('Nu', 67_300, 3_800, 0.0000056),
      centered('Mu', 97_700, 17_000, 0.0000085),
    ],
  },
} as const;

// The narrow Encke gap overrides the broader A-ring entry it lies inside.
export function opticalDepthAt(bands: readonly RingBand[], radiusKm: number): number {
  for (let index = bands.length - 1; index >= 0; index--) {
    const entry = bands[index];
    if (radiusKm >= entry.innerKm && radiusKm < entry.outerKm) return entry.tau;
  }
  return 0;
}

export function ringTransmission(tau: number, sinElevation: number): number {
  if (tau === 0) return 1;
  return Math.exp(-tau / Math.abs(sinElevation));
}

/** Ray from the ring plane towards a unit light or sight direction, tested against a spheroid. */
export function planetShadowsRing(x: number, y: number, radius: number, sunX: number, sunY: number, polarRadius = radius): boolean {
  const along = -(x * sunX + y * sunY);
  const sinElevationSq = Math.max(0, 1 - sunX * sunX - sunY * sunY);
  const rayLengthSq = 1 + ((radius / polarRadius) ** 2 - 1) * sinElevationSq;
  return along > 0 && x * x + y * y - along * along / rayLengthSq <= radius * radius;
}

/** Ray from the planetary surface toward the Sun. Crossings behind the point cannot cast a shadow. */
export function ringLightAtSurface(bands: readonly RingBand[], x: number, y: number, z: number,
  sunX: number, sunY: number, sunZ: number): number {
  if (sunZ === 0) return 1;
  const travel = -z / sunZ;
  if (travel <= 0) return 1;
  const tau = opticalDepthAt(bands, Math.hypot(x + travel * sunX, y + travel * sunY));
  return ringTransmission(tau, sunZ);
}

// Integrate coverage in radius before sampling pixels. Even a ring much narrower
// than one pixel contributes its fraction of light instead of blinking in and out.
export function cumulativeRingOpacity(bands: readonly RingBand[], sinView: number) {
  const edges = [...new Set([0, ...bands.flatMap(band => [band.innerKm, band.outerKm])])].sort((a, b) => a - b);
  const opacity = edges.map((edge, i) => 1 - ringTransmission(opticalDepthAt(bands, (edge + (edges[i + 1] ?? edge)) / 2), sinView));
  const area = [0];
  for (let i = 1; i < edges.length; i++) area.push(area[i - 1] + opacity[i - 1] * (edges[i] - edges[i - 1]));
  return (radius: number) => {
    let lo = 0, hi = edges.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (edges[mid] <= radius) lo = mid;
      else hi = mid;
    }
    return area[lo] + (radius - edges[lo]) * opacity[lo];
  };
}
