import type { Vec3 } from '../types';

/** Domain of the spherical Earth equilibrium-tide preset. */
export interface EquilibriumTideDomain {
  readonly maxRadiusRatio: number;
  readonly maxHeightRatio: number;
}

export const EARTH_EQUILIBRIUM_TIDE_DOMAIN: EquilibriumTideDomain = Object.freeze({
  maxRadiusRatio: 0.05,
  maxHeightRatio: 0.01,
});
export const FLUID_ROCHE_FACTOR = 2.456;

export interface TidePerturber {
  readonly positionM: Vec3;
  readonly radiusM: number;
  readonly muM3S2: number;
}

const norm = ([x, y, z]: Vec3) => Math.hypot(x, y, z);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const p2 = (value: number) => (3 * value * value - 1) / 2;

export function differentialAcceleration(surfacePointM: Vec3, perturbers: readonly TidePerturber[]): Vec3 | null {
  const sum: [number, number, number] = [0, 0, 0];
  for (const body of perturbers) {
    const relative = subtract(body.positionM, surfacePointM);
    const nearby = norm(relative);
    const center = norm(body.positionM);
    if (nearby <= body.radiusM || center <= body.radiusM) return null;
    const u = dot(body.positionM,surfacePointM)/center**2, v = dot(surfacePointM,surfacePointM)/center**2;
    const d = nearby/center;
    // Rationalized 1-d³ retains the tidal term for a perturber many radii away.
    const difference = (2*u-v)*(1+d+d*d)/(1+d);
    for (const axis of [0, 1, 2] as const) {
      sum[axis] += body.muM3S2 / nearby**3 * (body.positionM[axis]*difference-surfacePointM[axis]);
    }
  }
  return sum;
}

/** Potentiel générateur exact, après retrait de la constante et du terme linéaire. */
export function exactTidePotential(surfacePointM: Vec3, body: TidePerturber): number | null {
  const nearby = norm(subtract(body.positionM, surfacePointM));
  const center = norm(body.positionM);
  if (nearby <= body.radiusM || center <= body.radiusM) return null;
  const u = dot(body.positionM,surfacePointM)/center**2, v = dot(surfacePointM,surfacePointM)/center**2;
  const d = nearby/center;
  // 1/d - 1 - u, rationalized to second order without subtracting nearly equal potentials.
  return (body.muM3S2/center) * (u*(2*u-v)*(2+d)/(1+d)-v)/(d*(1+d));
}

export function equilibriumTides(
  radiusM: number,
  primaryMuM3S2: number,
  perturbers: readonly TidePerturber[],
  domain: EquilibriumTideDomain = EARTH_EQUILIBRIUM_TIDE_DOMAIN,
) {
  const gravityMps2 = primaryMuM3S2 / radiusM ** 2;
  const distances = perturbers.map((body) => norm(body.positionM));
  if (gravityMps2 <= 0) return { gravityMps2, reason: 'gravity', heightM: null } as const;
  if (distances.some((distance, index) => radiusM / distance > domain.maxRadiusRatio
    || distance - radiusM <= perturbers[index].radiusM)) {
    return { gravityMps2, reason: 'distance', heightM: null } as const;
  }
  const factors = perturbers.map((body, index) => body.muM3S2 * radiusM ** 2 / (gravityMps2 * distances[index] ** 3));
  const upperBoundM = factors.reduce((sum, factor) => sum + factor, 0);
  if (upperBoundM > radiusM * domain.maxHeightRatio) {
    return { gravityMps2, reason: 'deformation', heightM: null } as const;
  }
  return {
    gravityMps2,
    reason: null,
    heightM: (surfaceNormal: Vec3) => perturbers.reduce((sum, body, index) =>
      sum + factors[index] * p2(dot(surfaceNormal, body.positionM) / distances[index]), 0),
  };
}

/** Les hauteurs quadrupolaires sur le cercle sont une sinusoïde de période π. */
export function equatorialTideRangeM(heightM: (surfaceNormal: Vec3) => number): number {
  const axis = heightM([1, 0, 0]);
  const perpendicular = heightM([0, 1, 0]);
  const diagonal = heightM([Math.SQRT1_2, Math.SQRT1_2, 0]);
  return Math.hypot(axis - perpendicular, 2 * diagonal - axis - perpendicular);
}

export function sphericalDensityKgM3(massKg: number, radiusM: number): number {
  return 3 * massKg / (4 * Math.PI * radiusM ** 3);
}

export function fluidRocheLimit(
  primaryRadiusM: number, primaryDensity: number, satelliteDensity: number, distanceM: number, gravityScale: number,
) {
  const positive = [primaryRadiusM, primaryDensity, satelliteDensity, distanceM, gravityScale]
    .every((value) => Number.isFinite(value) && value > 0);
  if (!positive) return null;
  const limitM = FLUID_ROCHE_FACTOR * primaryRadiusM * Math.cbrt(primaryDensity / satelliteDensity);
  const ratio = distanceM / limitM;
  return { limitM, ratio, belowLimit: ratio < 1 };
}
