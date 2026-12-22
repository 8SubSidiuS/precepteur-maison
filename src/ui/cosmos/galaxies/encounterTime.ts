import { M31_FUSION, M31_MODEL, M31_PASSAGE, m31PositionsAt, m31SeparationKpc, type M31Case } from '@/engines/cosmos/galaxies/m31';

export const firstPass = M31_FUSION.fine.firstPericentre.step * M31_MODEL.timeStepGyr;
export const fusion = M31_FUSION.fusion!.step * M31_MODEL.timeStepGyr;
export const secondPass = M31_PASSAGE.fine.firstPericentre.step * M31_MODEL.timeStepGyr;
// The first pair separates again before returning. Find its turning point
// from the recorded separations, independently of film speed.
const farthest = M31_FUSION.frames.reduce((best, [step, positions]) => {
  const distance = m31SeparationKpc(positions);
  return step >= M31_FUSION.fine.firstPericentre.step && distance !== null && distance > best.distance
    ? { step, distance } : best;
}, { step: 0, distance: 0 });
export const returnTime = farthest.step * M31_MODEL.timeStepGyr;

// Keep the six existing positions in saved films. The time slider, unlike the film, is linear.
const dates = [0, firstPass, 5.5, fusion, secondPass, M31_MODEL.endGyr];
const span = 120 / (dates.length - 1);
export const stops = dates.map((_, i) => span * i);

export function timeAtFrame(frame: number) {
  const index = Math.min(dates.length - 2, Math.floor(frame / span));
  const t = dates[index] + (dates[index + 1] - dates[index]) * (frame / span - index);
  return Math.round(1000 * t) / 1000;
}

export function frameAtTime(time: number) {
  const index = dates.findIndex(t => t >= time);
  if (index < 1) return index === 0 ? 0 : stops[stops.length - 1];
  return (index - 1 + (time - dates[index - 1]) / (dates[index] - dates[index - 1])) * span;
}

// Project the actual 3D separation on a common ruler. The galaxies are enlarged
// illustrations. Neither the size of their disks nor their overlap triggers a merger.
export function encounter(orbit: M31Case, time: number) {
  const distance = m31SeparationKpc(m31PositionsAt(orbit, time));
  if (distance === null) return { distance, movement: 'Fusion', left: 164, right: null } as const;
  const half = distance * .145;
  const passage = orbit.fine.firstPericentre.step * M31_MODEL.timeStepGyr;
  const movement = time === passage ? 'Premier passage'
    : time < passage || (orbit === M31_FUSION && time >= returnTime) ? 'Se rapprochent' : 'S’éloignent';
  return { distance, movement, left: 164 - half, right: 164 + half } as const;
}
