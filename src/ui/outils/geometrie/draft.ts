/**
 * Le brouillon de la feuille : la liste des opérations (la figure se rejoue à partir d'elle), jusqu'où on en est
 * (annuler / rétablir ne font que déplacer ce curseur), et les réglages du papier.
 * Rien d'autre n'est gardé : l'instrument en cours repart à zéro quand l'enfant revient.
 */

import type { Op } from '@/engines/geometry';
import type { Paper } from './layout';

export interface FeuilleDraft {
  v: 1;
  ops: Op[];
  /** Nombre d'opérations appliquées : de 0 (feuille vide) à `ops.length`. */
  cursor: number;
  paper: Paper;
  /** 1 = la feuille tient dans la largeur ; plus grand = zoom. */
  zoom: number;
  /** La feuille d'avant « Tout effacer », pour pouvoir la remettre. */
  backup: Op[] | null;
}

export const EMPTY_DRAFT: FeuilleDraft = { v: 1, ops: [], cursor: 0, paper: 'quadrille', zoom: 1, backup: null };

/** Au-delà, la feuille est pleine (le brouillon gardé a une taille limite). */
export const MAX_OPS = 260;

export const ZOOMS = [1, 1.5, 2] as const;

const OP_KINDS = new Set([
  'point',
  'segment',
  'line',
  'ray',
  'perp',
  'parallel',
  'circle',
  'arc',
  'measure',
  'angle',
  'build',
  'equal',
  'rename',
  'erase',
]);

const isOpList = (v: unknown): v is Op[] =>
  Array.isArray(v) && v.length <= MAX_OPS * 2 && v.every((o) => typeof o === 'object' && o !== null && OP_KINDS.has((o as { t?: string }).t ?? ''));

export function isFeuilleDraft(v: unknown): v is FeuilleDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Partial<FeuilleDraft>;
  return (
    d.v === 1 &&
    isOpList(d.ops) &&
    typeof d.cursor === 'number' &&
    Number.isInteger(d.cursor) &&
    d.cursor >= 0 &&
    d.cursor <= (d.ops as Op[]).length &&
    (d.paper === 'blanc' || d.paper === 'quadrille' || d.paper === 'pointe') &&
    typeof d.zoom === 'number' &&
    d.zoom >= 1 &&
    d.zoom <= 3 &&
    (d.backup === null || d.backup === undefined || isOpList(d.backup))
  );
}
