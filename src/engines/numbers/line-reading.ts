/**
 * Lire et placer sur la droite graduée : où se trouve un nombre à travers les niveaux de zoom, et comment aider
 * l'enfant qui lit mal l'abscisse d'un point. Fonctions pures, sans React.
 */

import {
  LINE_INTERVALS,
  canZoom,
  decimalText,
  describeZoom,
  isOnLine,
  locateValue,
  parsePoint,
  parseSpec,
  stepsFromStart,
  zoomSpec,
  type LineSpec,
} from './number-line';
import { ratAdd, ratEq, ratMul, ratSub, ratDiv, ratInt, ratIsZero, type Rat } from './rational';

/** La droite de départ puis, pour chaque zoom, la droite dix fois plus fine. Un zoom impossible arrête la liste. */
export function lineLevels(base: LineSpec, zooms: number[]): LineSpec[] {
  if (!parseSpec(base)) return [];
  const levels: LineSpec[] = [base];
  for (const index of zooms) {
    const next = zoomSpec(levels[levels.length - 1], index);
    if (!next) break;
    levels.push(next);
  }
  return levels;
}

export interface Placement {
  /** Le niveau de zoom le plus fin où le nombre se voit. */
  level: number;
  onTick: boolean;
  /** Une phrase qui dit où il est. */
  sentence: string;
  /** Le zoom proposé quand le nombre est entre deux graduations (ou `null`). */
  zoom: { lowerIndex: number; label: string } | null;
}

/** Où est ce nombre sur la droite (au niveau de zoom le plus fin qui le contient) ? */
export function placeNumber(levels: LineSpec[], value: Rat): Placement | null {
  if (levels.length === 0) return null;
  const text = decimalText(value);
  let deepest = -1;
  for (let i = 0; i < levels.length; i++) {
    const parsed = parseSpec(levels[i]);
    if (parsed && isOnLine(parsed, value)) deepest = i;
    else break;
  }
  if (deepest === -1) {
    const base = parseSpec(levels[0]);
    const end = base ? decimalText(ratAdd(base.start, ratMul(base.step, ratInt(LINE_INTERVALS)))) : '';
    return {
      level: -1,
      onTick: false,
      sentence: `${text} est en dehors de la droite, qui va de ${levels[0].start} à ${end}. Change son départ dans « Régler la droite ».`,
      zoom: null,
    };
  }
  const spec = levels[deepest];
  const location = locateValue(spec, value);
  if (!location) return null;
  if (location.tickIndex !== null) {
    const steps = stepsFromStart(spec, value);
    const count = steps ? decimalText(steps.steps) : String(location.tickIndex);
    const sentence =
      deepest > 0 && location.tickIndex > 0
        ? `Pour aller à ${text}, pars de ${spec.start} et fais ${count} petit${count === '1' ? '' : 's'} pas de ${spec.step}.`
        : `${text} est exactement sur une graduation.`;
    return { level: deepest, onTick: true, sentence, zoom: null };
  }
  const lower = location.lower;
  const upper = location.upper;
  if (!lower || !upper) return null;
  const sentence = `${text} est entre ${lower.text} et ${upper.text}.`;
  if (canZoom(spec)) {
    return {
      level: deepest,
      onTick: false,
      sentence,
      zoom: { lowerIndex: lower.index, label: `Zoomer entre ${lower.text} et ${upper.text}` },
    };
  }
  return { level: deepest, onTick: false, sentence: `${sentence} On ne peut pas zoomer plus.`, zoom: null };
}

export { describeZoom };

export interface ReadingCheck {
  status: 'juste' | 'pas-encore' | 'vide';
  kind: 'juste' | 'vide' | 'illisible' | 'presque' | 'echelle' | 'autre';
  /** Un indice court, sans « Pas encore » et sans la solution. */
  hint: string;
}

/** Compare l'abscisse lue par l'enfant à celle du point qu'elle a marqué. */
export function checkReading(spec: LineSpec, marked: Rat, answerRaw: string): ReadingCheck {
  const parsed = parseSpec(spec);
  if (answerRaw.trim() === '') return { status: 'vide', kind: 'vide', hint: 'Écris d’abord ta réponse.' };
  const answer = parsePoint(answerRaw);
  if (!answer) {
    return { status: 'pas-encore', kind: 'illisible', hint: 'Je ne lis pas ton nombre. Écris-le en chiffres, par exemple 2,37.' };
  }
  if (ratEq(answer, marked)) return { status: 'juste', kind: 'juste', hint: 'Ton abscisse est juste.' };
  const step = parsed?.step;
  if (step && !ratIsZero(step)) {
    const gap = ratDiv(ratSub(answer, marked), step);
    if (gap.d === BigInt(1) && (gap.n === BigInt(1) || gap.n === BigInt(-1))) {
      return {
        status: 'pas-encore',
        kind: 'presque',
        hint: 'Tu y es presque : tu as compté une graduation de trop, ou une de moins. Recompte les petits pas.',
      };
    }
    // Un nombre dix fois trop grand ou trop petit : la taille du petit pas a été mal lue.
    // (En 0, il n'y a pas de rapport à calculer : « réponse ÷ 0 » lèverait une erreur.)
    if (!ratIsZero(marked)) {
      const ratio = ratDiv(answer, marked);
      if (ratEq(ratio, ratInt(10)) || ratEq(ratio, ratDiv(ratInt(1), ratInt(10)))) {
        return {
          status: 'pas-encore',
          kind: 'echelle',
          hint: `Regarde la taille d’un petit pas : ici, un petit pas vaut ${spec.step}.`,
        };
      }
    }
  }
  return {
    status: 'pas-encore',
    kind: 'autre',
    hint: `Un petit pas vaut ${spec.step}. Pars d’une graduation écrite et compte les petits pas jusqu’au point.`,
  };
}

/** Le prochain nombre à toucher quand on range du plus petit au plus grand : les restants, du plus petit au plus grand. */
export function isNextInOrder(remaining: Rat[], candidate: Rat): boolean {
  return remaining.every((r) => ratEq(r, candidate) || ratSub(r, candidate).n > BigInt(0));
}
