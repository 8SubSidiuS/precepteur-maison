import { G0_M3_PER_KG_S2, JULIAN_YEAR_SECONDS, KM_TO_M, PARSEC_METERS } from '../physics/constants';
import type { Vec3 } from '../types';

export const KPC_METERS = 1000 * PARSEC_METERS;
export const MYR_SECONDS = 1e6 * JULIAN_YEAR_SECONDS;
export const ROTATION_REFERENCE_RADIUS_M = 8 * KPC_METERS;
export const ROTATION_REFERENCE_SPEED_MPS = 220 * KM_TO_M;
export const ROTATION_MAX_RADIUS_M = 50 * KPC_METERS;
export const ROTATION_MIN_RADIUS_M = PARSEC_METERS;
export const NFW_SERIES_LIMIT = 0.05;

export function nfwForceKernel(u: number): number {
  if (u <= NFW_SERIES_LIMIT) {
    // (ln(1+u) - u/(1+u)) / u² through order four. The first
    // omitted term has magnitude below 2.7e-7 at the switch.
    return 0.5 + u * (-2 / 3 + u * (0.75 + u * (-0.8 + u * (5 / 6))));
  }
  return (Math.log1p(u) - u / (1 + u)) / (u * u);
}

const bulgeScaleM = 0.6 * KPC_METERS;
const diskRadialScaleM = 4 * KPC_METERS;
const diskVerticalScaleM = 0.3 * KPC_METERS;
const haloScaleM = 36 * KPC_METERS;
const referenceR = ROTATION_REFERENCE_RADIUS_M;
const referenceV2 = ROTATION_REFERENCE_SPEED_MPS ** 2;

export interface SpiralModel {
  readonly version: string;
  readonly bulgeScaleM: number;
  readonly diskRadialScaleM: number;
  readonly diskVerticalScaleM: number;
  readonly haloScaleM: number;
  readonly bulgeMassKg: number;
  readonly diskMassKg: number;
  readonly haloDensityKgM3: number;
}

export const SPIRAL_MODEL: SpiralModel = Object.freeze({
  version: 'galpy-v1.12-spiral/1',
  bulgeScaleM,
  diskRadialScaleM,
  diskVerticalScaleM,
  haloScaleM,
  bulgeMassKg: 0.05 * referenceV2 * (referenceR + bulgeScaleM) ** 2 / (referenceR * G0_M3_PER_KG_S2),
  diskMassKg: 0.60 * referenceV2 * Math.hypot(referenceR, diskRadialScaleM + diskVerticalScaleM) ** 3
    / (referenceR ** 2 * G0_M3_PER_KG_S2),
  haloDensityKgM3: 0.35 * referenceV2
    / (referenceR * 4 * Math.PI * G0_M3_PER_KG_S2 * haloScaleM * nfwForceKernel(referenceR / haloScaleM)),
});

export interface RotationField {
  halo: number;
  gravityScale?: number;
  model?: SpiralModel;
}

function activeGravity({ halo, gravityScale = 1 }: RotationField): number {
  if (!(halo >= 0 && halo <= 2) || !Number.isFinite(gravityScale) || gravityScale < 0) {
    throw new RangeError('Champ galactique invalide');
  }
  return gravityScale * G0_M3_PER_KG_S2;
}

export function spiralPotential([x, y, z]: Vec3, field: RotationField): number {
  const model = field.model ?? SPIRAL_MODEL;
  const g = activeGravity(field);
  const r = Math.hypot(x, y, z);
  const u = r / model.haloScaleM;
  const nfwPotentialKernel = u < 1e-8 ? 1 - u / 2 : Math.log1p(u) / u;
  const diskHeight = model.diskRadialScaleM + Math.hypot(z, model.diskVerticalScaleM);
  return -g * (
    model.bulgeMassKg / (r + model.bulgeScaleM)
    + model.diskMassKg / Math.hypot(x, y, diskHeight)
    + field.halo * 4 * Math.PI * model.haloDensityKgM3 * model.haloScaleM ** 2 * nfwPotentialKernel
  );
}

export function spiralAccelerationComponents([x, y, z]: Vec3, field: RotationField) {
  const model = field.model ?? SPIRAL_MODEL;
  const g = activeGravity(field);
  const r = Math.hypot(x, y, z);
  if (!Number.isFinite(r) || r === 0) throw new RangeError('La force au centre de la cuspide est indéfinie');

  const vertical = Math.hypot(z, model.diskVerticalScaleM);
  const height = model.diskRadialScaleM + vertical;
  const bulgeFactor = -g * model.bulgeMassKg / (r + model.bulgeScaleM) ** 2 / r;
  const diskFactor = -g * model.diskMassKg / Math.hypot(x, y, height) ** 3;
  const haloFactor = -field.halo * 4 * Math.PI * g * model.haloDensityKgM3 * model.haloScaleM
    * nfwForceKernel(r / model.haloScaleM) / r;

  return {
    bulge: [x * bulgeFactor, y * bulgeFactor, z * bulgeFactor] as Vec3,
    disk: [x * diskFactor, y * diskFactor, z * diskFactor * height / vertical] as Vec3,
    halo: [x * haloFactor, y * haloFactor, z * haloFactor] as Vec3,
  };
}

export function spiralAcceleration(positionM: Vec3, field: RotationField): Vec3 {
  const { bulge, disk, halo } = spiralAccelerationComponents(positionM, field);
  return [
    bulge[0] + disk[0] + halo[0],
    bulge[1] + disk[1] + halo[1],
    bulge[2] + disk[2] + halo[2],
  ];
}

export function spiralCircularSpeedMps(radiusM: number, field: RotationField): number {
  return Math.sqrt(-radiusM * spiralAcceleration([radiusM, 0, 0], field)[0]);
}

export interface SpiralTracer {
  positionM: Vec3;
  velocityMps: Vec3;
}

export type TracerStatus = 'en-cours' | 'limite-interieure' | 'limite-exterieure';

export function circularSpiralTracer(radiusM: number): SpiralTracer {
  return { positionM: [radiusM, 0, 0], velocityMps: [0, spiralCircularSpeedMps(radiusM, { halo: 1 }), 0] };
}

const offset = (position: Vec3, velocity: Vec3, dt: number): Vec3 => [
  position[0] + dt * velocity[0],
  position[1] + dt * velocity[1],
  position[2] + dt * velocity[2],
];

export function advanceSpiralTracer(tracer: SpiralTracer, stepSeconds: number, field: RotationField):
  { tracer: SpiralTracer; status: TracerStatus } {
  if (!(stepSeconds > 0 && stepSeconds <= MYR_SECONDS)) throw new RangeError('Pas de temps hors limites');
  const halfVelocity = offset(tracer.velocityMps, spiralAcceleration(tracer.positionM, field), stepSeconds / 2);
  const positionM = offset(tracer.positionM, halfVelocity, stepSeconds);
  // Refuser aussi un segment qui traverserait le cœur entre deux positions valides.
  const displacement = offset(positionM, tracer.positionM, -1);
  const drift2 = displacement.reduce((sum, component) => sum + component ** 2, 0);
  const dot = displacement.reduce((sum, component, index) => sum + component * tracer.positionM[index], 0);
  const closest = drift2 > 0 ? Math.max(0, Math.min(1, -dot / drift2)) : 0;
  if (Math.hypot(...offset(tracer.positionM, displacement, closest)) < ROTATION_MIN_RADIUS_M) {
    return { tracer, status: 'limite-interieure' };
  }
  if (Math.hypot(...positionM) > ROTATION_MAX_RADIUS_M) return { tracer, status: 'limite-exterieure' };
  const velocityMps = offset(halfVelocity, spiralAcceleration(positionM, field), stepSeconds / 2);
  return { tracer: { positionM, velocityMps }, status: 'en-cours' };
}
