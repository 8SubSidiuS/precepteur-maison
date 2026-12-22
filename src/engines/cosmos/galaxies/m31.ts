import dataset from './m31-trajectories.json';

export type M31CaseId = 'fusion' | 'passage' | 'without-m33';
export type M31BodyId = 'MW' | 'M31' | 'LMC' | 'M33';
export type M31Position = readonly [number, number, number];
export type M31Positions = readonly (M31Position | null)[];
export type M31Frame = readonly [step: number, positions: M31Positions];

interface M31Encounter {
  readonly step: number;
  readonly distanceKpc: number;
}

export interface M31MergeEvent extends M31Encounter {
  readonly kept: number;
  readonly removed: number;
}

interface M31InitialState {
  readonly id: M31BodyId;
  readonly mass1e10Solar: number;
  readonly concentration: number;
  readonly galactocentricPositionKpc: M31Position;
  readonly galactocentricVelocityKms: M31Position;
}

export interface M31Case {
  readonly id: M31CaseId;
  readonly drawIndex: number;
  readonly figure1: boolean;
  readonly initialState: readonly M31InitialState[];
  readonly radialKms: number;
  readonly transverseKms: number;
  readonly frames: readonly M31Frame[];
  readonly events: readonly M31MergeEvent[];
  readonly fusion: (M31MergeEvent & { readonly previousDistanceKpc: number }) | null;
  readonly fine: {
    readonly firstPericentre: M31Encounter;
    readonly distanceAtEndKpc: number | null;
    readonly heldOut: readonly M31Frame[];
  };
}

// The pinned Python exporter writes these fixed tuples. Keep this import local
// so callers always get the same validated samples and time convention.
export const M31_MODEL = dataset as unknown as Omit<typeof dataset, 'cases'> & {
  readonly cases: readonly M31Case[];
};
export const M31_FUSION = M31_MODEL.cases[0];
export const M31_PASSAGE = M31_MODEL.cases[1];
export const M31_WITHOUT_M33 = M31_MODEL.cases[2];

export const M31_BODY_LABELS: Record<M31BodyId, string> = {
  MW: 'Voie lactée',
  M31: 'Andromède',
  LMC: 'Grand Nuage de Magellan',
  M33: 'Galaxie du Triangle (M33)',
};

export function m31SeparationKpc(positions: M31Positions): number | null {
  const [mw, m31] = positions;
  return mw && m31 ? Math.hypot(m31[0] - mw[0], m31[1] - mw[1], m31[2] - mw[2]) : null;
}

export function m31StepAt(timeGyr: number): number {
  // Round numerical noise only, so a decimal time at a merger selects the
  // state just after the merger. Each duplicated event time has two states.
  const rawStep = Number.isFinite(timeGyr)
    ? Math.min(M31_MODEL.endGyr, Math.max(0, timeGyr)) / M31_MODEL.timeStepGyr
    : 0;
  const nearestStep = Math.round(rawStep);
  return Math.abs(rawStep - nearestStep) < 1e-9 ? nearestStep : rawStep;
}

export function m31PositionsAt(orbit: M31Case, timeGyr: number): M31Positions {
  const step = m31StepAt(timeGyr);
  const frames = orbit.frames;
  let lo = 0;
  let hi = frames.length;
  while (lo + 1 < hi) {
    const middle = Math.floor((lo + hi) / 2);
    if (frames[middle][0] <= step) lo = middle;
    else hi = middle;
  }
  const [before, positions] = frames[lo];
  if (hi === frames.length) return positions;

  const [after, next] = frames[hi];
  const fraction = (step - before) / (after - before);
  if (fraction === 0) return positions;
  const interpolated = positions.map((point, body): M31Position | null => {
    const target = next[body];
    if (!point || !target) return null;
    return [
      point[0] + fraction * (target[0] - point[0]),
      point[1] + fraction * (target[1] - point[1]),
      point[2] + fraction * (target[2] - point[2]),
    ];
  });

  // A chord near closest approach can be shorter than BOTH sampled radii,
  // producing a phantom reversal when stepping through the encounter.
  // Interpolate the pair's separation and direction separately. Keep its
  // geometric midpoint, all stored positions and the two sides of each event.
  const [a, b] = interpolated;
  if (!a || !b) return interpolated;
  const from = m31SeparationKpc(positions)!;
  const to = m31SeparationKpc(next)!;
  const chord = m31SeparationKpc(interpolated)!;
  if (chord > 0) {
    const shift = ((from + fraction * (to - from)) / chord - 1) / 2;
    const dx = (a[0] - b[0]) * shift, dy = (a[1] - b[1]) * shift, dz = (a[2] - b[2]) * shift;
    interpolated[0] = [a[0] + dx, a[1] + dy, a[2] + dz];
    interpolated[1] = [b[0] - dx, b[1] - dy, b[2] - dz];
  }
  return interpolated;
}

export function m31FirstSampledPericentre(orbit: M31Case): M31Encounter | null {
  const stride = Math.round(M31_MODEL.displayStepGyr / M31_MODEL.timeStepGyr);
  const distances = orbit.frames
    .filter(([step]) => step % stride === 0)
    .map(([step, positions]) => ({ step, distanceKpc: m31SeparationKpc(positions) }));
  for (let i = 1; i + 1 < distances.length; i++) {
    const previous = distances[i - 1].distanceKpc;
    const { step, distanceKpc } = distances[i];
    const next = distances[i + 1].distanceKpc;
    if (previous !== null && distanceKpc !== null && next !== null && distanceKpc < previous && distanceKpc < next) {
      return { step, distanceKpc };
    }
  }
  return null;
}
