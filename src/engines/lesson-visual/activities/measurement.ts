/** Compare the answer shown by the instrument using the same tolerance as the pupil's input. */
export function withinTolerance(n: number, answer: { value: number; tolerance: number }) {
  const delta = Math.abs(n - answer.value);
  return Number.isFinite(n) &&
    delta <= answer.tolerance + Number.EPSILON * Math.max(1, Math.abs(n), Math.abs(answer.value)) * 2;
}
