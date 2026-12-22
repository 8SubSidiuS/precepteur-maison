/**
 * L'état de la droite graduée gardé pour l'enfant, et les petits calculs d'affichage (quelles graduations écrire, où
 * poser les points). Pas de React ici.
 */

import { LINE_INTERVALS, isOnLine, lineTicks, parsePoint, parseSpec, positionOf, type LineSpec } from '@/engines/numbers/number-line';
import type { Rat } from '@/engines/numbers/rational';
import type { MarkDef, TickDef } from '../nombres/TickLine';

export type LineMode = 'placer' | 'lire' | 'ranger';

export interface LineDraft {
  /** Le début de la droite et la taille d'un petit pas, tels qu'elle les a tapés. */
  start: string;
  step: string;
  mode: LineMode;
  /** Les zooms successifs : la graduation de gauche de chaque intervalle agrandi. */
  zoom: number[];
  /** Les nombres placés (Placer et Ranger). */
  points: string[];
  typed: string;
  /** Lire : la graduation qu'elle a marquée, puis l'abscisse qu'elle propose. */
  marked: string | null;
  reading: string;
  checked: boolean;
  revealed: boolean;
  /** Ranger : les nombres dans l'ordre où elle les a touchés. */
  order: string[];
}

export const EMPTY_LINE: LineDraft = {
  start: '0',
  step: '1',
  mode: 'placer',
  zoom: [],
  points: [],
  typed: '',
  marked: null,
  reading: '',
  checked: false,
  revealed: false,
  order: [],
};

export const MAX_POINTS = 8;

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function isLineDraft(v: unknown): v is LineDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Partial<LineDraft>;
  return (
    typeof d.start === 'string' &&
    typeof d.step === 'string' &&
    (d.mode === 'placer' || d.mode === 'lire' || d.mode === 'ranger') &&
    Array.isArray(d.zoom) &&
    d.zoom.every((i) => Number.isInteger(i)) &&
    isStrings(d.points) &&
    typeof d.typed === 'string' &&
    (d.marked === null || typeof d.marked === 'string') &&
    typeof d.reading === 'string' &&
    typeof d.checked === 'boolean' &&
    typeof d.revealed === 'boolean' &&
    isStrings(d.order)
  );
}

/**
 * Les graduations d'une droite avec leurs nombres. Si les nombres sont longs, on n'en écrit qu'un sur deux, ou un sur cinq.
 * `ends` n'écrit que le premier et le dernier (pour lire un point sans que la droite donne la réponse).
 */
export function tickDefs(spec: LineSpec, labels: 'all' | 'ends'): TickDef[] {
  const ticks = lineTicks(spec);
  const longest = Math.max(0, ...ticks.map((t) => t.text.length));
  const every = longest <= 4 ? 1 : longest <= 6 ? 2 : 5;
  return ticks.map((t) => {
    const major = t.index === 0 || t.index === LINE_INTERVALS || t.index === LINE_INTERVALS / 2;
    const written = labels === 'ends' ? t.index === 0 || t.index === LINE_INTERVALS : t.index % every === 0;
    return { pos: t.index / LINE_INTERVALS, label: written ? t.text : undefined, major };
  });
}

export interface PointOnLine {
  id: string;
  value: Rat;
  label: string;
  tone: MarkDef['tone'];
}

/** Les points qui se voient sur cette droite, prêts à dessiner. */
export function marksOnLine(spec: LineSpec, points: PointOnLine[]): MarkDef[] {
  const parsed = parseSpec(spec);
  if (!parsed) return [];
  return points.filter((p) => isOnLine(parsed, p.value)).map((p) => ({ id: p.id, pos: positionOf(parsed, p.value), label: p.label, tone: p.tone }));
}

/** Lit les nombres de la liste (ceux qu'on ne sait pas lire sont ignorés). */
export function readPoints(points: string[]): Array<{ text: string; value: Rat }> {
  return points.flatMap((text) => {
    const value = parsePoint(text);
    return value ? [{ text, value }] : [];
  });
}
