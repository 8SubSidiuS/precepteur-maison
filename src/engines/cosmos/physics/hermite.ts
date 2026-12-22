import type { EphemerisBodyTable, Vec3 } from '../types';

/** Hermite sur quatre états consécutifs (degré 7), ou tous les états d'une table plus courte.
 * Principe des segments SPK 12/13 du NAIF. Les positions et vitesses sont des contraintes
 * du même polynôme ; la vitesse restituée est sa dérivée analytique.
 */
type HermiteTable = Pick<EphemerisBodyTable, 'samples'>;

interface HermiteWindow {
  originM: Vec3;
  times: number[];
  durationSec: number;
  coefficients: number[][];
}

// Les tables d'éphémérides sont immuables. Une nouvelle table a son propre cache.
const windows = new WeakMap<HermiteTable, Map<number, HermiteWindow>>();

function buildWindow(table: HermiteTable, first: number, count: number): HermiteWindow {
  const samples = table.samples.slice(first, first + count);
  const origin = samples[0];
  const durationSec = samples[count - 1].tdbSec - origin.tdbSec;
  // Doubler les abscisses impose valeur ET dérivée à chaque nœud.
  const times = samples.flatMap(s => {
    const u = (s.tdbSec - origin.tdbSec) / durationSec;
    return [u, u];
  });
  const coefficients = [0, 1, 2].map(axis => {
    const differences = samples.flatMap(s => {
      const offset = s.posM[axis] - origin.posM[axis];
      return [offset, offset];
    });
    // Différences divisées confluentes de Newton sur un temps normalisé.
    for (let order = 1; order < times.length; order++) {
      for (let j = times.length - 1; j >= order; j--) {
        differences[j] = order === 1 && j % 2 === 1
          ? samples[(j - 1) / 2].velMPerS[axis] * durationSec
          : (differences[j] - differences[j - 1]) / (times[j] - times[j - order]);
      }
    }
    return differences;
  });
  return { originM: origin.posM, times, durationSec, coefficients };
}

export function interpolateHermiteWindow(table: HermiteTable, bracket: number, tdbSec: number) {
  const count = Math.min(4, table.samples.length);
  const first = Math.min(Math.max(0, bracket - 1), table.samples.length - count);
  let byFirst = windows.get(table);
  if (!byFirst) {
    byFirst = new Map();
    windows.set(table, byFirst);
  }
  let window = byFirst.get(first);
  if (!window) {
    window = buildWindow(table, first, count);
    byFirst.set(first, window);
  }
  const { originM, times, durationSec, coefficients } = window;
  const u = (tdbSec - table.samples[first].tdbSec) / durationSec;
  const posM: [number, number, number] = [0, 0, 0];
  const velMPerS: [number, number, number] = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const c = coefficients[axis];
    let value = c[c.length - 1];
    let derivative = 0;
    for (let j = c.length - 2; j >= 0; j--) {
      const delta = u - times[j];
      derivative = value + delta * derivative;
      value = c[j] + delta * value;
    }
    posM[axis] = originM[axis] + value;
    velMPerS[axis] = derivative / durationSec;
  }
  return { posM, velMPerS };
}
