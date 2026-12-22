/**
 * Le travail gardé de l'outil « Tables de multiplication » : la vue choisie, la case touchée, la table
 * regardée en grand et le jeu de cache-cache en cours (cases cachées, trouvées, montrées).
 */

import { parseKey, pickHiddenCells, TABLE_MAX, TABLE_MIN, type HideScope } from '@/engines/arithmetic';

export type TablesView = 'tableau' | 'une' | 'cache';

export interface HideState {
  /** Absent dans les parties commencées avec la grille. */
  single?: boolean;
  scope: HideScope;
  /** La table choisie quand `scope` vaut « une ». */
  table: number;
  /** Les cases cachées (identifiants du moteur). */
  hidden: string[];
  /** Retrouvées toutes seules. */
  found: string[];
  /** Montrées avec de l'aide : elles reviendront au prochain tour. */
  helped: string[];
}

export interface TablesDraft {
  v: 1;
  view: TablesView;
  /** La case touchée dans le tableau (ligne, colonne). */
  selected: [number, number] | null;
  /** La table regardée en grand. */
  table: number;
  factor?: number;
  hide: HideState | null;
  /** Les cases qu'il faut revoir : elles reviennent en premier au prochain « Encore ». */
  review: string[];
}

export const INITIAL_TABLES_DRAFT: TablesDraft = {
  v: 1,
  view: 'une',
  selected: null,
  table: 7,
  hide: null,
  review: [],
};

const inTable = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= TABLE_MIN && (n as number) <= TABLE_MAX;
/** Des cases du tableau (« 3,7 » : de 1 à 10 chacune) : une case qui n'existe pas ne se retrouverait jamais, et la partie ne finirait plus. */
const isKeys = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.every((k) => {
    const cell = typeof k === 'string' ? parseKey(k) : null;
    return cell !== null && inTable(cell[0]) && inTable(cell[1]);
  });

function isHideState(v: unknown): v is HideState {
  if (typeof v !== 'object' || v === null) return false;
  const h = v as Record<string, unknown>;
  return (
    (h.scope === 'tout' || h.scope === 'une') &&
    (h.single === undefined || typeof h.single === 'boolean') &&
    inTable(h.table) &&
    isKeys(h.hidden) &&
    isKeys(h.found) &&
    isKeys(h.helped)
  );
}

/** Protège contre un brouillon abîmé ou d'une ancienne version : on repart alors d'un tableau neuf. */
export function isTablesDraft(v: unknown): v is TablesDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Record<string, unknown>;
  const selectedOk =
    d.selected === null ||
    (Array.isArray(d.selected) && d.selected.length === 2 && inTable(d.selected[0]) && inTable(d.selected[1]));
  return (
    d.v === 1 &&
    (d.view === 'tableau' || d.view === 'une' || d.view === 'cache') &&
    selectedOk &&
    inTable(d.table) &&
    (d.factor === undefined || inTable(d.factor)) &&
    (d.hide === null || isHideState(d.hide)) &&
    isKeys(d.review)
  );
}

/** Le même tirage et les mêmes reprises, que l'on joue avec les cases ou avec une carte. */
export function newRound(prev: TablesDraft, scope: HideScope, table: number, count: number, single: boolean): TablesDraft {
  const review = new Set(prev.review);
  for (const key of prev.hide?.found ?? []) review.delete(key);
  for (const key of prev.hide?.helped ?? []) review.add(key);
  const hidden = pickHiddenCells({
    scope, table, count, random: Math.random, prefer: [...review], avoid: prev.hide?.hidden ?? [],
  });
  return { ...prev, view: 'cache', table, review: [...review],
    hide: { scope, table, hidden, found: [], helped: [], single } };
}

export const COUNT_BY_BAND = { explorateur: 4, aventurier: 6, pilote: 8 } as const;
