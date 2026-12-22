/**
 * « Étape 2 sur 4 » : où en est l'enfant dans son calcul, dit avec des mots simples.
 * Fonctions pures, calculées à partir du plan et de ce qui est écrit.
 */

import {
  columnPhrase,
  COMMA_ID,
  DECIMAL_COUNT_ID,
  placeName,
  type ColumnsPlan,
  type MultiplicationPlan,
} from '@/engines/arithmetic';
import type { Work } from './draft';

export interface Progress {
  /** Numéro de l'étape en cours (à partir de 1) ; égal à `total` + 1 quand tout est rempli. */
  index: number;
  total: number;
  /** « colonne des dizaines », « ligne 2 (× 1) »… ; vide quand tout est rempli. */
  label: string;
  /** Tout est rempli : il reste à vérifier. */
  full: boolean;
}

export function columnsProgress(plan: ColumnsPlan, work: Work): Progress {
  const total = plan.order.length;
  const filled = plan.order.filter((id) => work.cells[id]).length;
  const next = plan.order.find((id) => !work.cells[id]);
  if (!next) return { index: total + 1, total, label: '', full: true };
  const column = Number(next.slice(next.indexOf(':') + 1));
  return { index: filled + 1, total, label: columnPhrase(plan.powers[column]).replace(/^la /, ''), full: false };
}

export function multiplicationProgress(plan: MultiplicationPlan, work: Work): Progress {
  const stages = plan.rows.length + (plan.sum ? 1 : 0) + (plan.commaNeeded ? 1 : 0);
  const cellOrder = plan.order.filter((id) => id !== DECIMAL_COUNT_ID && id !== COMMA_ID);
  const next = cellOrder.find((id) => !work.cells[id]);
  if (next) {
    const head = next.slice(0, next.indexOf(':'));
    if (head === 's') return { index: plan.rows.length + 1, total: stages, label: 'l’addition des lignes', full: false };
    const j = Number(head.slice(1));
    const row = plan.rows[j];
    const places = j > 0 ? `, les ${placeName(j)}` : '';
    return { index: j + 1, total: stages, label: `ligne ${j + 1} (× ${row.digit}${places})`, full: false };
  }
  if (plan.commaNeeded && (work.decimalsCount === '' || work.commaAt === null)) {
    return { index: stages, total: stages, label: 'la virgule', full: false };
  }
  return { index: stages + 1, total: stages, label: '', full: true };
}

/** Le texte de l'étape en cours : « Étape 2 sur 4 : colonne des dizaines ». */
export function progressText(progress: Progress): string {
  if (progress.full) return 'Toutes les cases sont remplies : tu peux vérifier.';
  return `Étape ${progress.index} sur ${progress.total} : ${progress.label}`;
}
