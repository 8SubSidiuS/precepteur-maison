/**
 * Float64 Multi-Scale Camera, RTE Common-Frame Subtraction & Reverse-Z Math
 * for Précepteur's Observatoire cosmique.
 *
 * Key guarantees:
 * - All camera state and world coordinates remain in Float64 (SI meters).
 * - Relative-To-Eye (RTE) subtraction ALWAYS happens in the Lowest Common Ancestor
 *   (LCA) frame in Float64 before dividing by `stratum.unitMeters` and casting to Float32.
 *   This preserves sub-meter precision at 10 km above the Moon even when M31 is at 2.54 Mly.
 * - Reverse-Z projection strictly maps `z_view = -near -> z_ndc = 1.0` and
 *   `z_view = -far -> z_ndc = 0.0`, paired with WebGPU depth viewport `[0, 1]`,
 *   `depthClearValue: 0`, and `depthCompare: 'greater'`.
 * - Non-overlapping / controlled multi-scale strata with clean starfield handoff
 *   (zero duplicate stars across scale transitions).
 * - Independent per-camera exposure controllers (manual EV + auto adaptation) for main
 *   view and synchronized secondary "Depuis la Terre" PiP view.
 */

import type {
  BodyId,
  CameraBasis,
  CameraMode,
  CosmosFrameId,
  ExposureSettings,
  FrameHierarchyState,
  HierarchicalPosition,
  ObserverSite,
  Quat,
  RteOffset,
  ScaleStratum,
  Vec3,
  WorldSnapshot,
} from '../types';

import {
  AU_METERS, DEG_TO_RAD, LIGHT_YEAR_METERS, MOON_MEAN_RADIUS_M as MOON_MEAN_RADIUS_METERS,
  M31_DISTANCE_METERS, PARSEC_METERS, RAD_TO_DEG, WGS84_A_METERS as EARTH_WGS84_A,
  WGS84_ECCENTRICITY_SQ as EARTH_WGS84_E2, WGS84_FLATTENING as EARTH_WGS84_F,
} from '../physics/constants';
import {
  computeEnuBasisItrs, geodeticToItrsM, scale3, trueOfDateToGcrs,
} from '../physics/ephemeris';

export {
  AU_METERS, DEG_TO_RAD, EARTH_WGS84_A, EARTH_WGS84_E2, EARTH_WGS84_F,
  LIGHT_YEAR_METERS, M31_DISTANCE_METERS, MOON_MEAN_RADIUS_METERS, PARSEC_METERS, RAD_TO_DEG,
};
export const KPC_METERS = PARSEC_METERS * 1e3;

/**
 * WebGPU depth state constants for Reverse-Z rendering.
 */
export const REVERSE_Z_DEPTH_CONFIG = {
  depthFormat: 'depth32float' as const,
  depthClearValue: 0.0,
  depthCompare: 'greater' as const,
  depthWriteEnabled: true,
  viewportMinDepth: 0.0,
  viewportMaxDepth: 1.0,
};

export type RenderableObjectKind =
  | 'moon'
  | 'earth-proxy'
  | 'sun-proxy'
  | 'orbit-line'
  | 'horizon-ring'
  | 'starfield-skybox'
  | 'milky-way-proxy'
  | 'm31-proxy';

export interface ScaleStratumDefinition {
  readonly id: ScaleStratum;
  readonly labelFr: string;
  /** Minimum camera distance (inclusive) in meters where this stratum is primary. */
  readonly minDistanceM: number;
  /** Maximum camera distance (exclusive, except local-group) in meters. */
  readonly maxDistanceM: number;
  /** Recommended camera distance when jumping directly to this stratum. */
  readonly defaultDistanceM: number;
  /**
   * Stratum rendering unit in meters.
   * After Float64 RTE subtraction, deltas are divided by `unitMeters` before casting
   * to Float32 so GPU coordinates remain well-conditioned.
   */
  readonly unitMeters: number;
  /** Reverse-Z near clip plane in stratum units (maps to z_ndc = 1.0). */
  readonly nearUnits: number;
  /** Reverse-Z far clip plane in stratum units (maps to z_ndc = 0.0). */
  readonly farUnits: number;
  /** Object kinds owned and rendered in this stratum (prevents duplicate rendering). */
  readonly renderedKinds: readonly RenderableObjectKind[];
}

/**
 * Contiguous, non-overlapping scale strata spanning 10 km above the Moon to > 2.54 Mly (M31).
 */
export const SCALE_STRATA_DEFINITIONS: readonly ScaleStratumDefinition[] = [
  {
    id: 'body',
    labelFr: 'Survol lunaire',
    minDistanceM: 0,
    maxDistanceM: 3.0e7, // up to 30,000 km from Moon center
    defaultDistanceM: MOON_MEAN_RADIUS_METERS + 10_000, // 10 km altitude
    unitMeters: 1.0, // 1 unit = 1 meter
    nearUnits: 50.0, // 50 m
    farUnits: 2.0e12, // 2e12 m (> 13 AU; comfortably covers Moon, Earth, and Sun)
    renderedKinds: ['starfield-skybox', 'moon', 'earth-proxy', 'sun-proxy', 'horizon-ring'],
  },
  {
    id: 'earth-moon',
    labelFr: 'Terre–Lune',
    minDistanceM: 3.0e7,
    maxDistanceM: 5.0e9, // 30,000 km -> 5,000,000 km
    defaultDistanceM: 9.0e8, // ~900,000 km framing Earth-Moon system
    unitMeters: 1.0e3, // 1 unit = 1 km
    nearUnits: 10.0, // 10 km
    farUnits: 5.0e9, // 5e12 m (> 33 AU)
    renderedKinds: ['starfield-skybox', 'moon', 'earth-proxy', 'sun-proxy', 'orbit-line'],
  },
  {
    id: 'solar-system',
    labelFr: 'Système solaire',
    minDistanceM: 5.0e9,
    maxDistanceM: 1.0e14, // 5e9 m -> ~668 AU
    defaultDistanceM: 2.6 * AU_METERS,
    unitMeters: 1.0e6, // 1 unit = 1,000 km (1 Mm)
    nearUnits: 1.0, // 1,000 km
    farUnits: 5.0e8, // 5e14 m
    renderedKinds: ['starfield-skybox', 'sun-proxy', 'earth-proxy', 'moon', 'orbit-line'],
  },
  {
    id: 'galaxy',
    labelFr: 'Voie lactée',
    minDistanceM: 1.0e14,
    maxDistanceM: 5.0e21, // ~160 kpc
    defaultDistanceM: 1.5e21, // ~50 kpc framing Milky Way
    unitMeters: PARSEC_METERS, // 1 unit = 1 parsec
    nearUnits: 1.0e-3, // 0.001 pc (~206 AU)
    farUnits: 2.0e6, // 2 Mpc
    renderedKinds: ['milky-way-proxy', 'm31-proxy', 'sun-proxy'],
  },
  {
    id: 'local-group',
    labelFr: 'Groupe local (M31)',
    minDistanceM: 5.0e21,
    maxDistanceM: 2.0e23, // ~6.5 Mpc (> 2.54 Mly M31)
    defaultDistanceM: M31_DISTANCE_METERS,
    unitMeters: KPC_METERS, // 1 unit = 1 kpc
    nearUnits: 0.1, // 100 pc
    farUnits: 2.5e4, // 25 Mpc
    renderedKinds: ['milky-way-proxy', 'm31-proxy'],
  },
] as const;

const STRATUM_MAP = new Map<ScaleStratum, ScaleStratumDefinition>(
  SCALE_STRATA_DEFINITIONS.map((s) => [s.id, s]),
);

export function getScaleStratumDefinition(id: ScaleStratum): ScaleStratumDefinition {
  const def = STRATUM_MAP.get(id);
  if (!def) {
    throw new Error(`Unknown scale stratum '${id}'.`);
  }
  return def;
}

/**
 * Selects the unique primary scale stratum for a given camera distance in meters.
 * Guarantees non-overlapping partition across `[0, Infinity)`.
 */
export function selectScaleStratum(distanceMeters: number): ScaleStratumDefinition {
  const d = Math.max(0, Number.isFinite(distanceMeters) ? distanceMeters : 0);
  for (let i = 0; i < SCALE_STRATA_DEFINITIONS.length - 1; i++) {
    const stratum = SCALE_STRATA_DEFINITIONS[i];
    if (d >= stratum.minDistanceM && d < stratum.maxDistanceM) {
      return stratum;
    }
  }
  return SCALE_STRATA_DEFINITIONS[SCALE_STRATA_DEFINITIONS.length - 1];
}

/**
 * Computes normalized complementary transition weights between the celestial skybox
 * starfield (solar-neighborhood view) and galactic proxy layers so stars NEVER duplicate
 * when crossing from `solar-system` to `galaxy`.
 *
 * Strictly satisfies:
 *  - `skyboxWeight + galaxyProxyWeight === 1` in the handoff band `[5e13 m, 2e14 m]`
 *  - `skyboxWeight === 1, galaxyProxyWeight === 0` below `5e13 m`
 *  - `skyboxWeight === 0, galaxyProxyWeight === 1` above `2e14 m`
 */
export function computeStarfieldHandoffWeights(distanceMeters: number): {
  skyboxWeight: number;
  galaxyProxyWeight: number;
} {
  const handoffStart = 5.0e13;
  const handoffEnd = 2.0e14;
  if (distanceMeters <= handoffStart) {
    return { skyboxWeight: 1, galaxyProxyWeight: 0 };
  }
  if (distanceMeters >= handoffEnd) {
    return { skyboxWeight: 0, galaxyProxyWeight: 1 };
  }
  const logD = Math.log(distanceMeters);
  const log0 = Math.log(handoffStart);
  const log1 = Math.log(handoffEnd);
  const t = Math.max(0, Math.min(1, (logD - log0) / (log1 - log0)));
  // Smoothstep while strictly preserving complementary sum = 1.0
  const s = t * t * (3 - 2 * t);
  return {
    skyboxWeight: 1 - s,
    galaxyProxyWeight: s,
  };
}

// ---------------------------------------------------------------------------
// Hierarchical Frame Common-Frame Float64 RTE Subtraction
// ---------------------------------------------------------------------------

const FRAME_DEPTH: Record<CosmosFrameId, number> = {
  'local-group': 0,
  galaxy: 1,
  'solar-system': 2,
  body: 3,
};

function getGalaxyOffsetInLocalGroup(
  galaxyId: BodyId | undefined,
  hierarchy: FrameHierarchyState,
): Vec3 {
  if (!galaxyId || galaxyId === 'milky-way') {
    return hierarchy.galaxyInLocalGroupM;
  }
  const extra = hierarchy.galaxiesInLocalGroupM?.[galaxyId];
  return extra ?? hierarchy.galaxyInLocalGroupM;
}

function getBodyOffsetInSolarSystem(
  bodyId: BodyId | undefined,
  hierarchy: FrameHierarchyState,
): Vec3 {
  if (!bodyId) return [0, 0, 0];
  return hierarchy.bodiesInSolarSystemM[bodyId] ?? [0, 0, 0];
}

function liftPositionOneLevel(
  pos: HierarchicalPosition,
  hierarchy: FrameHierarchyState,
): HierarchicalPosition {
  if (pos.frame === 'body') {
    const bodyPos = getBodyOffsetInSolarSystem(pos.anchorId, hierarchy);
    return {
      frame: 'solar-system',
      localPosM: [
        bodyPos[0] + pos.localPosM[0],
        bodyPos[1] + pos.localPosM[1],
        bodyPos[2] + pos.localPosM[2],
      ],
    };
  }
  if (pos.frame === 'solar-system') {
    const ssPos = hierarchy.solarSystemInGalaxyM;
    return {
      frame: 'galaxy',
      anchorId: 'milky-way',
      localPosM: [
        ssPos[0] + pos.localPosM[0],
        ssPos[1] + pos.localPosM[1],
        ssPos[2] + pos.localPosM[2],
      ],
    };
  }
  if (pos.frame === 'galaxy') {
    const galPos = getGalaxyOffsetInLocalGroup(pos.anchorId, hierarchy);
    return {
      frame: 'local-group',
      localPosM: [
        galPos[0] + pos.localPosM[0],
        galPos[1] + pos.localPosM[1],
        galPos[2] + pos.localPosM[2],
      ],
    };
  }
  return pos;
}

function sameFrameAnchor(a: HierarchicalPosition, b: HierarchicalPosition): boolean {
  if (a.frame !== b.frame) return false;
  if (a.frame === 'body') {
    return a.anchorId === b.anchorId;
  }
  if (a.frame === 'galaxy') {
    return (a.anchorId ?? 'milky-way') === (b.anchorId ?? 'milky-way');
  }
  return true;
}

/**
 * Computes the Relative-To-Eye (RTE) displacement `target - eye` strictly in their
 * Lowest Common Ancestor (LCA) frame in Float64 before casting to Float32.
 *
 * Example: When both `eye` and `target` are in `{ frame: 'body', anchorId: 'moon' }`,
 * subtraction happens directly in Moon-body coordinates without ever adding Solar System,
 * Milky Way, or Local Group offsets — preserving sub-millimeter accuracy at 10 km altitude.
 */
export function computeCommonFrameRteOffset(
  eye: HierarchicalPosition,
  target: HierarchicalPosition,
  hierarchy: FrameHierarchyState,
  unitMeters = 1.0,
): RteOffset {
  let a = eye;
  let b = target;

  // Lift the deeper frame until both are at the same hierarchical depth
  while (FRAME_DEPTH[a.frame] > FRAME_DEPTH[b.frame]) {
    a = liftPositionOneLevel(a, hierarchy);
  }
  while (FRAME_DEPTH[b.frame] > FRAME_DEPTH[a.frame]) {
    b = liftPositionOneLevel(b, hierarchy);
  }

  // Lift both together until they share the exact same frame AND anchor
  while (!sameFrameAnchor(a, b) && a.frame !== 'local-group') {
    a = liftPositionOneLevel(a, hierarchy);
    b = liftPositionOneLevel(b, hierarchy);
  }

  const dx = b.localPosM[0] - a.localPosM[0];
  const dy = b.localPosM[1] - a.localPosM[1];
  const dz = b.localPosM[2] - a.localPosM[2];
  const distanceM = Math.hypot(dx, dy, dz);
  const invUnit = 1.0 / (unitMeters > 0 ? unitMeters : 1.0);

  return {
    commonFrame: a.frame,
    commonAnchorId: a.anchorId,
    deltaM: [dx, dy, dz],
    deltaF32: [
      Math.fround(dx * invUnit),
      Math.fround(dy * invUnit),
      Math.fround(dz * invUnit),
    ],
    distanceM,
  };
}

// ---------------------------------------------------------------------------
// Reverse-Z & Float64 Matrix Math (Column-Major for WGSL `mat4x4<f32>`)
// ---------------------------------------------------------------------------

/**
 * Right-handed WebGPU Reverse-Z perspective projection matrix in Float64 (column-major).
 *
 * View space convention: +X right, +Y up, -Z forward.
 * WebGPU NDC depth convention: [0, 1] with Reverse-Z:
 *   - z_view = -near  =>  z_ndc = 1.0
 *   - z_view = -far   =>  z_ndc = 0.0
 *
 * Paired with `depthClearValue: 0` and `depthCompare: 'greater'`.
 */
export function createReverseZPerspectiveMatrix64(
  fovYRad: number,
  aspect: number,
  near: number,
  far: number,
): Float64Array {
  if (!(near > 0) || !(far > near)) {
    throw new Error(`Invalid Reverse-Z clip planes: near=${near}, far=${far}`);
  }
  const safeAspect = Math.max(1e-4, aspect);
  const f = 1.0 / Math.tan(fovYRad * 0.5);
  const invRange = 1.0 / (far - near);

  const m = new Float64Array(16);
  // Column 0
  m[0] = f / safeAspect;
  // Column 1
  m[5] = f;
  // Column 2: z_clip = (near / (far - near)) * z_view + (near * far) / (far - near), w_clip = -z_view
  m[10] = near * invRange;
  m[11] = -1.0;
  // Column 3
  m[14] = near * far * invRange;
  m[15] = 0.0;
  return m;
}

/**
 * Pure rotation view matrix (camera at RTE origin `[0, 0, 0]`) from an orthonormal CameraBasis.
 * Column-major Float64Array.
 */
export function createRteViewRotationMatrix64(basis: CameraBasis): Float64Array {
  const [rx, ry, rz] = basis.right;
  const [ux, uy, uz] = basis.up;
  const [fx, fy, fz] = basis.forward;

  // View space looks down -Z, so row 2 is -forward
  const m = new Float64Array(16);
  // Column 0 (X world axis in view space)
  m[0] = rx;
  m[1] = ux;
  m[2] = -fx;
  m[3] = 0;
  // Column 1 (Y world axis in view space)
  m[4] = ry;
  m[5] = uy;
  m[6] = -fy;
  m[7] = 0;
  // Column 2 (Z world axis in view space)
  m[8] = rz;
  m[9] = uz;
  m[10] = -fz;
  m[11] = 0;
  // Column 3 (RTE camera at origin)
  m[12] = 0;
  m[13] = 0;
  m[14] = 0;
  m[15] = 1;
  return m;
}

/**
 * Builds a column-major 4x4 Float64 model matrix from RTE translation (in stratum units),
 * unit Hamilton quaternion `[x, y, z, w]`, and non-uniform scale `[sx, sy, sz]`.
 */
export function createModelMatrix64(
  translationUnits: Vec3,
  orientation: Quat,
  scaleUnits: Vec3,
): Float64Array {
  const [qx, qy, qz, qw] = orientation;
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  const [sx, sy, sz] = scaleUnits;
  const m = new Float64Array(16);
  // Column 0
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[3] = 0;
  // Column 1
  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[7] = 0;
  // Column 2
  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[11] = 0;
  // Column 3
  m[12] = translationUnits[0];
  m[13] = translationUnits[1];
  m[14] = translationUnits[2];
  m[15] = 1;
  return m;
}

export function multiplyMat4_64(a: Float64Array, b: Float64Array): Float64Array {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[row] * b0 +
        a[4 + row] * b1 +
        a[8 + row] * b2 +
        a[12 + row] * b3;
    }
  }
  return out;
}

export function mat4ToFloat32(m: Float64Array): Float32Array {
  const out = new Float32Array(16);
  for (let i = 0; i < 16; i++) {
    out[i] = m[i];
  }
  return out;
}

/**
 * Projects a 3D point `(x, y, z, 1)` through a column-major 4x4 matrix into clip space & NDC.
 */
export function projectPointMat4(
  m: Float64Array | Float32Array,
  x: number,
  y: number,
  z: number,
): { clip: [number, number, number, number]; ndc: [number, number, number] } {
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  const invW = Math.abs(cw) > 1e-30 ? 1 / cw : 0;
  return {
    clip: [cx, cy, cz, cw],
    ndc: [cx * invW, cy * invW, cz * invW],
  };
}

// ---------------------------------------------------------------------------
// Quaternion & Vector Helpers (Float64)
// ---------------------------------------------------------------------------

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len <= 1e-30) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function rotateVec3ByQuat(v: Vec3, q: Quat): Vec3 {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

export function conjugateQuat(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

export function buildLookBasis(forwardInput: Vec3, preferredUp: Vec3 = [0, 0, 1]): CameraBasis {
  const forward = normalizeVec3(forwardInput);
  let upHint = normalizeVec3(preferredUp);
  if (Math.hypot(...crossVec3(forward, upHint)) <= 1e-6) {
    upHint = Math.abs(forward[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  }
  const right = normalizeVec3(crossVec3(forward, upHint));
  const up = normalizeVec3(crossVec3(right, forward));
  return { right, up, forward };
}

// ---------------------------------------------------------------------------
// Per-Camera Independent Exposure Controller
// ---------------------------------------------------------------------------

export class CameraExposureController {
  private settings: ExposureSettings;
  private adaptedEv: number;
  private readonly minEv: number;
  private readonly maxEv: number;

  constructor(
    initial: ExposureSettings = { mode: 'auto', manualEv: 0 },
    bounds: { minEv?: number; maxEv?: number } = {},
  ) {
    this.settings = { ...initial };
    this.minEv = bounds.minEv ?? -8;
    this.maxEv = bounds.maxEv ?? 10;
    this.adaptedEv = this.clampEv(initial.manualEv);
  }

  setSettings(settings: ExposureSettings): void {
    this.settings = {
      mode: settings.mode,
      manualEv: this.clampEv(settings.manualEv),
    };
    if (settings.mode === 'manual') {
      this.adaptedEv = this.settings.manualEv;
    }
  }

  getSettings(): ExposureSettings {
    return { ...this.settings };
  }

  getCurrentEv(): number {
    return this.settings.mode === 'manual' ? this.settings.manualEv : this.adaptedEv;
  }

  /**
   * Returns the linear post-exposure multiplier `2^EV`.
   */
  getExposureMultiplier(): number {
    return Math.pow(2, this.getCurrentEv());
  }

  /**
   * Updates auto-exposure smoothly toward the target key luminance (in linear scene radiance).
   * In manual mode, this is a strict no-op so manual captures stay reproducible.
   */
  updateAuto(sceneKeyLuminance: number, dtSeconds: number, reducedMotion = false): number {
    if (this.settings.mode === 'manual') {
      return this.getExposureMultiplier();
    }
    const safeLuma = Math.max(1e-4, Math.min(1e4, sceneKeyLuminance));
    // Middle-grey target ~0.18 in linear pre-tonemap space
    const targetEv = this.clampEv(Math.log2(0.18 / safeLuma));
    if (reducedMotion || dtSeconds <= 0) {
      this.adaptedEv = targetEv;
    } else {
      const alpha = 1 - Math.exp(-Math.min(dtSeconds, 0.25) * 4.0);
      this.adaptedEv = this.adaptedEv + (targetEv - this.adaptedEv) * alpha;
    }
    return this.getExposureMultiplier();
  }

  private clampEv(ev: number): number {
    if (!Number.isFinite(ev)) return 0;
    return Math.max(this.minEv, Math.min(this.maxEv, ev));
  }
}

// ---------------------------------------------------------------------------
// Orbital Multi-Scale Camera (Float64, Logarithmic Zoom, Reduced-Motion Aware)
// ---------------------------------------------------------------------------

export interface CameraFrameState {
  readonly mode: CameraMode;
  readonly eye: HierarchicalPosition;
  readonly basis: CameraBasis;
  readonly stratum: ScaleStratumDefinition;
  readonly fovYRad: number;
  readonly aspect: number;
  readonly distanceToAnchorM: number;
  readonly viewRot64: Float64Array;
  readonly proj64: Float64Array;
  readonly viewProj64: Float64Array;
  readonly zenithIcrf?: Vec3;
  /** Target body tracked in Earth-surface topocentric sky view (`'moon'` or `'sun'`). */
  readonly targetBodyId?: BodyId;
  /** Apparent site-to-Moon offset in ICRF axes at reception, including light time and aberration. */
  readonly apparentMoonOffsetM?: Vec3;
  /** Apparent site-to-Sun offset in ICRF axes at reception, including light time and aberration. */
  readonly apparentSunOffsetM?: Vec3;
}

export interface OrbitalCameraOptions {
  anchorFrame?: CosmosFrameId;
  anchorId?: BodyId;
  anchorLocalPosM?: Vec3;
  minDistanceM?: number;
  maxDistanceM?: number;
  distanceM?: number;
  yawRad?: number;
  pitchRad?: number;
  fovYDeg?: number;
}

export class OrbitalCamera {
  private anchorFrame: CosmosFrameId;
  private anchorId?: BodyId;
  private anchorLocalPosM: Vec3;

  private yawRad: number;
  private pitchRad: number;
  private distanceM: number;

  private targetYawRad: number;
  private targetPitchRad: number;
  private targetDistanceM: number;

  private minDistanceM: number;
  private maxDistanceM: number;
  private fovYRad: number;
  private mode: CameraMode = 'orbital';

  constructor(options: OrbitalCameraOptions = {}) {
    this.anchorFrame = options.anchorFrame ?? 'body';
    this.anchorId = options.anchorId ?? 'moon';
    this.anchorLocalPosM = options.anchorLocalPosM ?? [0, 0, 0];
    this.minDistanceM = options.minDistanceM ?? MOON_MEAN_RADIUS_METERS + 10_000;
    this.maxDistanceM = options.maxDistanceM ?? 1.5e23;
    this.distanceM = this.clampDistance(
      options.distanceM ?? MOON_MEAN_RADIUS_METERS * 4.2,
    );
    this.yawRad = options.yawRad ?? 0.6;
    this.pitchRad = this.clampPitch(options.pitchRad ?? 0.22);
    this.targetYawRad = this.yawRad;
    this.targetPitchRad = this.pitchRad;
    this.targetDistanceM = this.distanceM;
    this.fovYRad = (options.fovYDeg ?? 45) * DEG_TO_RAD;
  }

  getMode(): CameraMode {
    return this.mode;
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  getAnchor(): HierarchicalPosition {
    return {
      frame: this.anchorFrame,
      anchorId: this.anchorId,
      localPosM: this.anchorLocalPosM,
    };
  }

  getDistanceM(): number {
    return this.distanceM;
  }

  getTargetDistanceM(): number {
    return this.targetDistanceM;
  }

  getAngles(): { yawRad: number; pitchRad: number } {
    return { yawRad: this.yawRad, pitchRad: this.pitchRad };
  }

  resetOrientation(): void {
    this.yawRad = this.targetYawRad = 0.6;
    this.pitchRad = this.targetPitchRad = 0.22;
  }

  setFovYDeg(fovYDeg: number): void {
    this.fovYRad = Math.max(2, Math.min(110, fovYDeg)) * DEG_TO_RAD;
  }

  /**
   * Orbits the camera smoothly (or instantaneously when `reducedMotion === true`).
   */
  orbitBy(deltaYawRad: number, deltaPitchRad: number, reducedMotion = false): void {
    this.targetYawRad += deltaYawRad;
    this.targetPitchRad = this.clampPitch(this.targetPitchRad + deltaPitchRad);
    if (reducedMotion) {
      this.yawRad = this.targetYawRad;
      this.pitchRad = this.targetPitchRad;
    }
  }

  /**
   * Logarithmic zoom supporting continuous navigation from 10 km above the Moon
   * to 2.54 Mly (M31). `wheelStep > 0` zooms out, `< 0` zooms in.
   */
  zoomByLogStep(wheelStep: number, sensitivity = 0.14, reducedMotion = false): void {
    const factor = Math.exp(wheelStep * sensitivity);
    this.targetDistanceM = this.clampDistance(this.targetDistanceM * factor);
    if (reducedMotion) {
      this.distanceM = this.targetDistanceM;
    }
  }

  /**
   * Jumps or smoothly transitions to a specific scale stratum and target anchor.
   */
  focusTarget(
    anchor: HierarchicalPosition,
    distanceM: number,
    minDistanceM?: number,
    reducedMotion = false,
  ): void {
    this.anchorFrame = anchor.frame;
    this.anchorId = anchor.anchorId;
    this.anchorLocalPosM = anchor.localPosM;
    if (minDistanceM !== undefined) {
      this.minDistanceM = Math.max(1, minDistanceM);
    }
    this.targetDistanceM = this.clampDistance(distanceM);
    if (reducedMotion) {
      this.distanceM = this.targetDistanceM;
    }
  }

  jumpToStratum(stratumId: ScaleStratum, reducedMotion = false): void {
    const def = getScaleStratumDefinition(stratumId);
    if (stratumId === 'body') {
      this.mode = 'moon-flyby';
      this.focusTarget(
        { frame: 'body', anchorId: 'moon', localPosM: [0, 0, 0] },
        def.defaultDistanceM,
        MOON_MEAN_RADIUS_METERS + 10_000,
        reducedMotion,
      );
    } else if (stratumId === 'earth-moon') {
      this.mode = 'orbital';
      this.focusTarget(
        { frame: 'body', anchorId: 'earth', localPosM: [0, 0, 0] },
        def.defaultDistanceM,
        EARTH_WGS84_A + 500_000,
        reducedMotion,
      );
    } else if (stratumId === 'solar-system') {
      this.mode = 'orbital';
      this.focusTarget(
        { frame: 'solar-system', localPosM: [0, 0, 0] },
        def.defaultDistanceM,
        1.0e9,
        reducedMotion,
      );
    } else if (stratumId === 'galaxy') {
      this.mode = 'orbital';
      this.focusTarget(
        { frame: 'galaxy', anchorId: 'milky-way', localPosM: [0, 0, 0] },
        def.defaultDistanceM,
        1.0e14,
        reducedMotion,
      );
    } else {
      this.mode = 'orbital';
      this.focusTarget(
        { frame: 'local-group', localPosM: [0, 0, 0] },
        def.defaultDistanceM,
        1.0e18,
        reducedMotion,
      );
    }
  }

  /**
   * Advances smooth exponential damping (instant snap if `reducedMotion === true`).
   */
  update(dtSeconds: number, reducedMotion = false): void {
    if (reducedMotion || dtSeconds <= 0) {
      this.yawRad = this.targetYawRad;
      this.pitchRad = this.targetPitchRad;
      this.distanceM = this.targetDistanceM;
      return;
    }
    const clampedDt = Math.min(dtSeconds, 0.1);
    const t = 1 - Math.exp(-clampedDt * 12.0);
    this.yawRad += (this.targetYawRad - this.yawRad) * t;
    this.pitchRad += (this.targetPitchRad - this.pitchRad) * t;
    // Interpolate logarithmically in distance for perceptually constant zoom speed
    const logCurr = Math.log(Math.max(1, this.distanceM));
    const logTarget = Math.log(Math.max(1, this.targetDistanceM));
    this.distanceM = this.clampDistance(Math.exp(logCurr + (logTarget - logCurr) * t));
  }

  /**
   * Computes the full Float64 RTE camera state and Reverse-Z matrices for a frame.
   */
  buildFrameState(aspect: number): CameraFrameState {
    const cosPitch = Math.cos(this.pitchRad);
    const sinPitch = Math.sin(this.pitchRad);
    const cosYaw = Math.cos(this.yawRad);
    const sinYaw = Math.sin(this.yawRad);

    // Offset from anchor to eye in ICRF axes (Z = celestial north / up)
    const offsetX = this.distanceM * cosPitch * cosYaw;
    const offsetY = this.distanceM * cosPitch * sinYaw;
    const offsetZ = this.distanceM * sinPitch;

    const eye: HierarchicalPosition = {
      frame: this.anchorFrame,
      anchorId: this.anchorId,
      localPosM: [
        this.anchorLocalPosM[0] + offsetX,
        this.anchorLocalPosM[1] + offsetY,
        this.anchorLocalPosM[2] + offsetZ,
      ],
    };

    const forward = normalizeVec3([-offsetX, -offsetY, -offsetZ]);
    const basis = buildLookBasis(forward, [0, 0, 1]);
    const stratum = selectScaleStratum(this.distanceM);

    // Adaptive near plane for close-up Moon flyby so 10 km altitude stays crisp without clipping
    const nearUnits =
      stratum.id === 'body'
        ? Math.max(
            50.0,
            Math.min(stratum.nearUnits * 100, (this.distanceM - MOON_MEAN_RADIUS_METERS) * 0.05),
          )
        : stratum.nearUnits;
    const effectiveNear = Math.max(1e-3, Math.min(nearUnits, stratum.farUnits * 0.01));

    const viewRot64 = createRteViewRotationMatrix64(basis);
    const proj64 = createReverseZPerspectiveMatrix64(
      this.fovYRad,
      aspect,
      effectiveNear,
      stratum.farUnits,
    );
    const viewProj64 = multiplyMat4_64(proj64, viewRot64);

    return {
      mode: this.mode,
      eye,
      basis,
      stratum,
      fovYRad: this.fovYRad,
      aspect,
      distanceToAnchorM: this.distanceM,
      viewRot64,
      proj64,
      viewProj64,
    };
  }

  private clampPitch(pitch: number): number {
    const limit = Math.PI * 0.5 - 0.015;
    return Math.max(-limit, Math.min(limit, pitch));
  }

  private clampDistance(d: number): number {
    if (!Number.isFinite(d)) return this.minDistanceM;
    return Math.max(this.minDistanceM, Math.min(this.maxDistanceM, d));
  }
}

// ---------------------------------------------------------------------------
// "Depuis la Terre" Topocentric Camera (WGS84 -> ITRS -> GCRS/ICRF)
// ---------------------------------------------------------------------------

/**
 * Converts WGS84 geodetic coordinates (lat North+, lon East+, altitude m)
 * into ITRS Earth-fixed Cartesian meters and local ENU unit basis in ITRS.
 */
export function wgs84SiteToItrs(site: ObserverSite): {
  positionItrsM: Vec3;
  eastItrs: Vec3;
  northItrs: Vec3;
  zenithItrs: Vec3;
} {
  const basis = computeEnuBasisItrs(site);
  return {
    positionItrsM: geodeticToItrsM(site),
    eastItrs: basis.east,
    northItrs: basis.north,
    zenithItrs: basis.up,
  };
}

export interface TopocentricCameraOptions {
  targetBodyId?: BodyId;
  fovYDeg?: number;
  orientationConvention?: 'local-vertical' | 'celestial-north-to-east';
}

/**
 * Builds the "Depuis la Terre" topocentric camera state directly from a confirmed
 * `WorldSnapshot` so main view, PiP view, and 2D sky view consume the exact same revision.
 */
export function buildTopocentricCameraState(
  snapshot: WorldSnapshot,
  aspect: number,
  options: TopocentricCameraOptions = {},
): CameraFrameState {
  const targetBodyId = options.targetBodyId ?? 'moon';
  const fovYRad = (options.fovYDeg ?? 3.2) * DEG_TO_RAD;
  const convention = options.orientationConvention ?? 'local-vertical';

  const siteItrs = wgs84SiteToItrs(snapshot.meta.site);
  const qItrsToGcrs = snapshot.earthOrientationItrsToGcrs;

  const siteOffsetGcrsM = rotateVec3ByQuat(siteItrs.positionItrsM, qItrsToGcrs);
  const zenithIcrf = normalizeVec3(rotateVec3ByQuat(siteItrs.zenithItrs, qItrsToGcrs));

  const eye: HierarchicalPosition = {
    frame: 'body',
    anchorId: 'earth',
    localPosM: siteOffsetGcrsM,
  };

  const targetPos: HierarchicalPosition = {
    frame: 'body',
    anchorId: targetBodyId,
    localPosM: [0, 0, 0],
  };

  const { enuUnit, distanceM } = snapshot.lunar.topocentric;
  const [east, north, up] = enuUnit;
  const apparentItrs: Vec3 = [
    east * siteItrs.eastItrs[0] + north * siteItrs.northItrs[0] + up * siteItrs.zenithItrs[0],
    east * siteItrs.eastItrs[1] + north * siteItrs.northItrs[1] + up * siteItrs.zenithItrs[1],
    east * siteItrs.eastItrs[2] + north * siteItrs.northItrs[2] + up * siteItrs.zenithItrs[2],
  ];
  const apparentMoonDir = normalizeVec3(rotateVec3ByQuat(apparentItrs, qItrsToGcrs));
  const apparentMoonOffsetM = scale3(apparentMoonDir, distanceM);

  let apparentSunOffsetM: Vec3;
  if (snapshot.sunTopocentric) {
    const [sEast, sNorth, sUp] = snapshot.sunTopocentric.enuUnit;
    const sunApparentItrs: Vec3 = [
      sEast * siteItrs.eastItrs[0] + sNorth * siteItrs.northItrs[0] + sUp * siteItrs.zenithItrs[0],
      sEast * siteItrs.eastItrs[1] + sNorth * siteItrs.northItrs[1] + sUp * siteItrs.zenithItrs[1],
      sEast * siteItrs.eastItrs[2] + sNorth * siteItrs.northItrs[2] + sUp * siteItrs.zenithItrs[2],
    ];
    const apparentSunDir = normalizeVec3(rotateVec3ByQuat(sunApparentItrs, qItrsToGcrs));
    apparentSunOffsetM = scale3(apparentSunDir, snapshot.sunTopocentric.distanceM);
  } else {
    apparentSunOffsetM = computeCommonFrameRteOffset(
      eye,
      { frame: 'body', anchorId: 'sun', localPosM: [0, 0, 0] },
      snapshot.frames,
      1,
    ).deltaM;
  }

  const targetOffset =
    targetBodyId === 'moon'
      ? apparentMoonOffsetM
      : targetBodyId === 'sun'
        ? apparentSunOffsetM
        : computeCommonFrameRteOffset(eye, targetPos, snapshot.frames, 1).deltaM;
  const forward = normalizeVec3(targetOffset);
  const northOfDate = snapshot.lunar.celestialNorthPoleGcrs ?? trueOfDateToGcrs([0, 0, 1], snapshot.meta.instantTdbSec);
  const atZenithOrNadir = Math.hypot(...crossVec3(forward, zenithIcrf)) <= 1e-6;
  const upHint = convention === 'celestial-north-to-east' || atZenithOrNadir ? northOfDate : zenithIcrf;
  const basis = buildLookBasis(forward, upHint);

  const stratum = getScaleStratumDefinition('earth-moon');
  const viewRot64 = createRteViewRotationMatrix64(basis);
  const proj64 = createReverseZPerspectiveMatrix64(
    fovYRad,
    aspect,
    stratum.nearUnits,
    stratum.farUnits,
  );
  const viewProj64 = multiplyMat4_64(proj64, viewRot64);

  return {
    mode: 'earth-surface',
    eye,
    basis,
    stratum,
    fovYRad,
    aspect,
    distanceToAnchorM: Math.hypot(...targetOffset),
    viewRot64,
    proj64,
    viewProj64,
    zenithIcrf,
    targetBodyId,
    apparentMoonOffsetM,
    apparentSunOffsetM,
  };
}

// ---------------------------------------------------------------------------
// 10 km Close-Flyby Perspective Lighting Verification Helper
// ---------------------------------------------------------------------------

export interface FlybyVertexLightingReport {
  altitudeM: number;
  moonRadiusM: number;
  maxVisibleNormalAngleDeg: number;
  theoreticalHorizonAngleDeg: number;
  visibleVertexCount: number;
  litVertexCount: number;
  darkVertexCount: number;
  allVisibleLit: boolean;
  allVisibleDark: boolean;
  minNdotL: number;
  maxNdotL: number;
}

/**
 * Evaluates perspective surface incidence on actual sphere mesh vertices from a camera
 * placed at `altitudeM` above the sub-camera point `[0, 0, 1]` on a sphere of radius
 * `moonRadiusM`.
 *
 * Matches the spec check (10 km altitude above R = 1,737.4 km):
 * - Visible cap normals deviate at most ~6.14° from vertical (`arccos(R / (R + h))`)
 * - With Sun at +10° above tangent horizon: all visible vertices are lit (`N·L > 0`)
 * - With Sun at -10° below tangent horizon: all visible vertices are dark (`N·L < 0`)
 */
export function evaluateMeshCloseFlybyLighting(
  sphereVertices: Float32Array,
  vertexStrideFloats: number,
  sunElevationDeg: number,
  altitudeM = 10_000,
  moonRadiusM = MOON_MEAN_RADIUS_METERS,
): FlybyVertexLightingReport {
  const camRatio = (moonRadiusM + altitudeM) / moonRadiusM;
  const camPos: Vec3 = [0, 0, camRatio];
  const elevRad = sunElevationDeg * DEG_TO_RAD;
  // Sub-camera normal is +Z; tangent horizon lies in XY plane; Sun lies in XZ plane
  const sunDir: Vec3 = [Math.cos(elevRad), 0, Math.sin(elevRad)];

  let visibleVertexCount = 0;
  let litVertexCount = 0;
  let darkVertexCount = 0;
  let maxVisibleNormalAngleRad = 0;
  let minNdotL = Infinity;
  let maxNdotL = -Infinity;

  const vertexCount = Math.floor(sphereVertices.length / vertexStrideFloats);
  for (let i = 0; i < vertexCount; i++) {
    const base = i * vertexStrideFloats;
    const px = sphereVertices[base];
    const py = sphereVertices[base + 1];
    const pz = sphereVertices[base + 2];
    const nx = sphereVertices[base + 3];
    const ny = sphereVertices[base + 4];
    const nz = sphereVertices[base + 5];

    // Perspective visibility test: ray from surface vertex toward camera has positive dot with normal
    const vx = camPos[0] - px;
    const vy = camPos[1] - py;
    const vz = camPos[2] - pz;
    const vDotN = vx * nx + vy * ny + vz * nz;
    if (vDotN <= 0) continue;

    visibleVertexCount += 1;
    const angleFromVertical = Math.acos(Math.max(-1, Math.min(1, nz)));
    if (angleFromVertical > maxVisibleNormalAngleRad) {
      maxVisibleNormalAngleRad = angleFromVertical;
    }

    const ndotl = nx * sunDir[0] + ny * sunDir[1] + nz * sunDir[2];
    if (ndotl < minNdotL) minNdotL = ndotl;
    if (ndotl > maxNdotL) maxNdotL = ndotl;
    if (ndotl > 0) {
      litVertexCount += 1;
    } else {
      darkVertexCount += 1;
    }
  }

  return {
    altitudeM,
    moonRadiusM,
    maxVisibleNormalAngleDeg: maxVisibleNormalAngleRad * RAD_TO_DEG,
    theoreticalHorizonAngleDeg: Math.acos(moonRadiusM / (moonRadiusM + altitudeM)) * RAD_TO_DEG,
    visibleVertexCount,
    litVertexCount,
    darkVertexCount,
    allVisibleLit: visibleVertexCount > 0 && litVertexCount === visibleVertexCount,
    allVisibleDark: visibleVertexCount > 0 && darkVertexCount === visibleVertexCount,
    minNdotL: visibleVertexCount > 0 ? minNdotL : 0,
    maxNdotL: visibleVertexCount > 0 ? maxNdotL : 0,
  };
}

// ---------------------------------------------------------------------------
// 3D Earth-View Horizon Clipping Measurement Helper (Mirror of `moon.wgsl.ts`)
// ---------------------------------------------------------------------------

export interface HorizonVisibilityMeasurement {
  readonly altitudeDeg: number;
  readonly angularRadiusDeg: number;
  readonly totalDiscSamples: number;
  readonly visibleAboveHorizonSamples: number;
  /** Fraction of projected lunar disc area strictly above the geometric horizon `[0, 1]`. */
  readonly visibleAreaFraction: number;
  /** Exact analytical circular-segment visible fraction `[0, 1]` for cross-check. */
  readonly analyticalAreaFraction: number;
}

/**
 * Exact analytical fraction of a small circular disc of angular radius `angularRadiusRad`
 * centered at altitude `altitudeRad` above a flat airless geometric horizon.
 */
export function computeAnalyticalHorizonVisibleFraction(
  altitudeRad: number,
  angularRadiusRad: number,
): number {
  if (!(angularRadiusRad > 0)) return altitudeRad >= 0 ? 1 : 0;
  const h = altitudeRad / angularRadiusRad;
  if (h <= -1) return 0;
  if (h >= 1) return 1;
  // Circular segment below horizon has normalized signed height -h
  const belowFraction = (Math.acos(h) - h * Math.sqrt(Math.max(0, 1 - h * h))) / Math.PI;
  return Math.max(0, Math.min(1, 1 - belowFraction));
}

/**
 * Raycasts the exact 3D lunar sphere from the observer at RTE origin `[0, 0, 0]` and
 * evaluates the exact WGSL `moon.wgsl.ts` horizon discard rule (`dot(normalize(worldPosRte), zenith) < 0`)
 * across a dense projected grid covering the lunar disc, completely independently of phase lighting.
 */
export function measureProjectedMoonHorizonVisibility(
  moonCenterRteM: Vec3,
  moonRadiusM: number,
  localZenithIcrf: Vec3,
  gridSamples = 240,
): HorizonVisibilityMeasurement {
  const zenith = normalizeVec3(localZenithIcrf);
  const distM = Math.hypot(moonCenterRteM[0], moonCenterRteM[1], moonCenterRteM[2]);
  const forward = normalizeVec3(moonCenterRteM);
  const sinAlt = Math.max(-1, Math.min(1, dotVec3(forward, zenith)));
  const altitudeRad = Math.asin(sinAlt);
  const angularRadiusRad = Math.asin(Math.max(0, Math.min(1, moonRadiusM / Math.max(distM, moonRadiusM))));

  const basis = buildLookBasis(forward, zenith);
  // Span slightly wider than the disc's angular tangent radius
  const tanMax = Math.tan(angularRadiusRad) * 1.05;

  let totalDiscSamples = 0;
  let visibleAboveHorizonSamples = 0;

  for (let iy = 0; iy < gridSamples; iy++) {
    const v = -1 + ((iy + 0.5) * 2) / gridSamples;
    for (let ix = 0; ix < gridSamples; ix++) {
      const u = -1 + ((ix + 0.5) * 2) / gridSamples;
      const rx = forward[0] + basis.right[0] * (u * tanMax) + basis.up[0] * (v * tanMax);
      const ry = forward[1] + basis.right[1] * (u * tanMax) + basis.up[1] * (v * tanMax);
      const rz = forward[2] + basis.right[2] * (u * tanMax) + basis.up[2] * (v * tanMax);
      const ray = normalizeVec3([rx, ry, rz]);

      // Ray-sphere intersection from origin 0 toward moonCenterRteM
      const b = dotVec3(ray, moonCenterRteM);
      const c = distM * distM - moonRadiusM * moonRadiusM;
      const disc = b * b - c;
      if (disc < 0) continue;

      const tHit = b - Math.sqrt(disc);
      if (tHit <= 0) continue;

      totalDiscSamples += 1;
      // Exact worldPosRte = ray * tHit; mirror moon.wgsl.ts: dot(normalize(worldPosRte), zenith) >= 0
      if (dotVec3(ray, zenith) >= 0) {
        visibleAboveHorizonSamples += 1;
      }
    }
  }

  return {
    altitudeDeg: altitudeRad * RAD_TO_DEG,
    angularRadiusDeg: angularRadiusRad * RAD_TO_DEG,
    totalDiscSamples,
    visibleAboveHorizonSamples,
    visibleAreaFraction:
      totalDiscSamples > 0 ? visibleAboveHorizonSamples / totalDiscSamples : 0,
    analyticalAreaFraction: computeAnalyticalHorizonVisibleFraction(
      altitudeRad,
      angularRadiusRad,
    ),
  };
}

// ---------------------------------------------------------------------------
// 3D Solar Eclipse Reverse-Z Occlusion Measurement Helper
// ---------------------------------------------------------------------------

export interface SolarEclipseReverseZOcclusionMeasurement {
  readonly sunTotalSamples: number;
  readonly sunVisibleSamples: number;
  readonly sunOccludedByMoonSamples: number;
  readonly photosphereOccludedFraction: number;
  readonly coronaVisibleSamples: number;
  readonly moonCenterNdcZ: number;
  readonly sunCenterNdcZ: number;
}

/**
 * Simulates the exact WebGPU Reverse-Z depth buffer (`depthClearValue = 0`, `depthCompare = 'greater'`)
 * in Earth-surface topocentric sky view for the Sun photosphere sphere, Moon sphere, and
 * Sun corona billboard quad (extending to `coronaExtentRadii * sunRadiusM` at the Sun's center depth).
 *
 * Verifies that:
 *  - Moon Reverse-Z depth (`~380,000 km`) strictly exceeds Sun depth (`~1 AU`),
 *  - During totality (e.g. León 12 Aug 2026 18:29 UTC), 100% of the solar photosphere is occluded
 *    while the outer solar corona remains visible,
 *  - During partial eclipse (e.g. Paris 18:17 UTC), ~92.1% of the photosphere is occluded,
 *  - In an inclined experimental variant, 0% of the photosphere is occluded!
 */
export function measureProjectedSolarEclipseOcclusion(
  sunCenterRteM: Vec3,
  sunRadiusM: number,
  moonCenterRteM: Vec3,
  moonRadiusM: number,
  localZenithIcrf: Vec3,
  stratum: ScaleStratumDefinition = getScaleStratumDefinition('earth-moon'),
  gridSamples = 200,
  coronaExtentRadii = 4.0,
): SolarEclipseReverseZOcclusionMeasurement {
  const zenith = normalizeVec3(localZenithIcrf);
  const sunDistM = Math.hypot(sunCenterRteM[0], sunCenterRteM[1], sunCenterRteM[2]);
  const moonDistM = Math.hypot(moonCenterRteM[0], moonCenterRteM[1], moonCenterRteM[2]);
  const forward = normalizeVec3(sunCenterRteM);
  const basis = buildLookBasis(forward, zenith);

  const sunAngRad = Math.asin(Math.max(0, Math.min(1, sunRadiusM / Math.max(sunDistM, sunRadiusM))));
  const fovYRad = Math.max(sunAngRad * coronaExtentRadii * 2.4, 1.2 * DEG_TO_RAD);
  const viewRot64 = createRteViewRotationMatrix64(basis);
  const proj64 = createReverseZPerspectiveMatrix64(fovYRad, 1.0, stratum.nearUnits, stratum.farUnits);
  const viewProj64 = multiplyMat4_64(proj64, viewRot64);

  const unit = stratum.unitMeters;
  const sunCenterNdcZ = Math.fround(
    projectPointMat4(
      viewProj64,
      sunCenterRteM[0] / unit,
      sunCenterRteM[1] / unit,
      sunCenterRteM[2] / unit,
    ).ndc[2],
  );
  const moonCenterNdcZ = Math.fround(
    projectPointMat4(
      viewProj64,
      moonCenterRteM[0] / unit,
      moonCenterRteM[1] / unit,
      moonCenterRteM[2] / unit,
    ).ndc[2],
  );

  // Sample densely across the solar disc + corona extent
  const spanRad = sunAngRad * Math.max(2.2, coronaExtentRadii * 0.85);
  const tanMax = Math.tan(spanRad);

  let sunTotalSamples = 0;
  let sunVisibleSamples = 0;
  let sunOccludedByMoonSamples = 0;
  let coronaVisibleSamples = 0;

  const projectRayHitDepth = (ray: Vec3, distM: number): number => {
    const px = (ray[0] * distM) / unit;
    const py = (ray[1] * distM) / unit;
    const pz = (ray[2] * distM) / unit;
    return Math.fround(projectPointMat4(viewProj64, px, py, pz).ndc[2]);
  };

  for (let iy = 0; iy < gridSamples; iy++) {
    const v = -1 + ((iy + 0.5) * 2) / gridSamples;
    for (let ix = 0; ix < gridSamples; ix++) {
      const u = -1 + ((ix + 0.5) * 2) / gridSamples;
      const ray = normalizeVec3([
        forward[0] + basis.right[0] * (u * tanMax) + basis.up[0] * (v * tanMax),
        forward[1] + basis.right[1] * (u * tanMax) + basis.up[1] * (v * tanMax),
        forward[2] + basis.right[2] * (u * tanMax) + basis.up[2] * (v * tanMax),
      ]);

      // Exact horizon clip rule shared by sun.wgsl.ts and moon.wgsl.ts
      if (dotVec3(ray, zenith) < 0) continue;

      let depthBuf = REVERSE_Z_DEPTH_CONFIG.depthClearValue; // 0.0
      let hitSun = false;
      let hitMoon = false;

      // 1. Ray-sphere test against Sun photosphere
      const bSun = dotVec3(ray, sunCenterRteM);
      const cSun = sunDistM * sunDistM - sunRadiusM * sunRadiusM;
      const discSun = bSun * bSun - cSun;
      let zSun = 0;
      if (discSun >= 0) {
        const tSun = bSun - Math.sqrt(discSun);
        if (tSun > 0) {
          zSun = projectRayHitDepth(ray, tSun);
          if (zSun > depthBuf) {
            depthBuf = zSun;
            hitSun = true;
          }
        }
      }

      // 2. Ray-sphere test against Moon sphere (Reverse-Z depthCompare: 'greater')
      const bMoon = dotVec3(ray, moonCenterRteM);
      const cMoon = moonDistM * moonDistM - moonRadiusM * moonRadiusM;
      const discMoon = bMoon * bMoon - cMoon;
      if (discMoon >= 0) {
        const tMoon = bMoon - Math.sqrt(discMoon);
        if (tMoon > 0) {
          const zMoon = projectRayHitDepth(ray, tMoon);
          if (zMoon > depthBuf) {
            depthBuf = zMoon;
            hitMoon = true;
          }
        }
      }

      if (hitSun) {
        sunTotalSamples += 1;
        if (hitMoon) {
          sunOccludedByMoonSamples += 1;
        } else {
          sunVisibleSamples += 1;
        }
      }

      // 3. Corona billboard quad at exact Sun center plane (depthCompare: 'greater', depthWrite: false)
      const rayDotFwd = dotVec3(ray, forward);
      if (rayDotFwd > 1e-6) {
        const tPlane = sunDistM / rayDotFwd;
        const hitX = ray[0] * tPlane - sunCenterRteM[0];
        const hitY = ray[1] * tPlane - sunCenterRteM[1];
        const hitZ = ray[2] * tPlane - sunCenterRteM[2];
        const radialSolarRadii = Math.hypot(hitX, hitY, hitZ) / sunRadiusM;
        if (radialSolarRadii >= 1.0 && radialSolarRadii < coronaExtentRadii) {
          const zCorona = projectRayHitDepth(ray, tPlane);
          if (zCorona > depthBuf) {
            coronaVisibleSamples += 1;
          }
        }
      }
    }
  }

  return {
    sunTotalSamples,
    sunVisibleSamples,
    sunOccludedByMoonSamples,
    photosphereOccludedFraction:
      sunTotalSamples > 0 ? sunOccludedByMoonSamples / sunTotalSamples : 0,
    coronaVisibleSamples,
    moonCenterNdcZ,
    sunCenterNdcZ,
  };
}
