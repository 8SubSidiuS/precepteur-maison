/**
 * Ce qu'on voit dans la potence à un moment de la division : quels chiffres sont déjà posés, où se trouve
 * la question en cours, quelle tranche du dividende est surlignée. Fonction pure : le plan de la division et le
 * nombre d'étapes déjà réussies suffisent.
 *
 * Les lignes et colonnes sont comptées à partir de 0. La ligne 0 est celle du dividende ; les colonnes sont
 * celles des chiffres du dividende (zéros ajoutés compris).
 */

import type { DivisionPlan, DivisionStep, QuotientSlot } from '@/engines/arithmetic';

export type StepState = 'done' | 'current' | 'todo';

export interface PotenceDigit {
  row: number;
  col: number;
  text: string;
  tone: 'dividend' | 'ghost' | 'brought' | 'product' | 'remainder';
}

export interface PotenceInput {
  kind: 'product' | 'difference';
  row: number;
  /** Première colonne de la zone de saisie (la plus à gauche). */
  col: number;
  length: number;
}

export interface PotenceQuotientItem {
  slot: QuotientSlot;
  /** Ce qui est écrit (chiffre, virgule ou rien). */
  text: string;
  state: StepState;
}

export interface PotenceView {
  digits: PotenceDigit[];
  /** Lignes où il faut dessiner le signe « − » (celles du produit déjà commencé). */
  minusRows: number[];
  /** Traits sous les produits : ligne et colonnes couvertes. */
  rules: Array<{ row: number; from: number; to: number }>;
  input: PotenceInput | null;
  /** La tranche du dividende dont on s'occupe (surlignée). */
  slice: { row: number; from: number; to: number } | null;
  /** Le chiffre du dividende à abaisser, quand c'est la question en cours. */
  bringTarget: { row: number; col: number } | null;
  quotient: PotenceQuotientItem[];
  /** Colonne de la virgule du dividende : la virgule se dessine après cette colonne (null : pas de virgule). */
  commaAfterColumn: number | null;
  /** Le dividende commence par « 0, » : écrit d'avance devant la première colonne. */
  leadingZeroComma: boolean;
}

export function stepState(index: number, doneCount: number): StepState {
  return index < doneCount ? 'done' : index === doneCount ? 'current' : 'todo';
}

export function buildPotenceView(plan: DivisionPlan, doneCount: number): PotenceView {
  const index = new Map<string, number>(plan.steps.map((s, i) => [s.id, i]));
  const state = (id: string): StepState => {
    const i = index.get(id);
    return i === undefined ? 'todo' : stepState(i, doneCount);
  };
  const current: DivisionStep | undefined = plan.steps[doneCount];

  const digits: PotenceDigit[] = [];
  const minusRows: number[] = [];
  const rules: PotenceView['rules'] = [];
  let input: PotenceInput | null = null;
  let bringTarget: PotenceView['bringTarget'] = null;

  // La ligne du dividende. Un zéro ajouté reste pâle jusqu'à ce qu'on l'ajoute.
  const firstAdded = plan.columns.length - plan.addedZeros;
  plan.columns.forEach((digit, col) => {
    if (col < firstAdded) {
      digits.push({ row: 0, col, text: digit, tone: 'dividend' });
      return;
    }
    const round = plan.rounds.find((r) => r.column === col);
    const added = round ? state(`r${round.index}:bring`) === 'done' : false;
    digits.push({ row: 0, col, text: '0', tone: added ? 'dividend' : 'ghost' });
  });

  for (const round of plan.rounds) {
    const r = round.index;
    if (r > 0) {
      const bring = state(`r${r}:bring`);
      if (bring === 'current') bringTarget = { row: 0, col: round.column };
      if (bring === 'done' && round.workRow > 0) {
        digits.push({ row: round.workRow, col: round.column, text: round.broughtDown, tone: 'brought' });
      }
    }
    if (round.trivial || round.productRow === null || round.remainderRow === null) continue;

    const product = state(`r${r}:product`);
    if (product !== 'todo') {
      const width = round.product.length;
      const span = Math.max(width, round.current.length);
      minusRows.push(round.productRow);
      rules.push({ row: round.productRow, from: Math.max(0, round.column - span + 1), to: round.column });
      if (product === 'done') {
        round.product.split('').forEach((text, k) => {
          digits.push({ row: round.productRow!, col: round.column - width + 1 + k, text, tone: 'product' });
        });
      } else {
        input = { kind: 'product', row: round.productRow, col: round.column - width + 1, length: width };
      }
    }

    const difference = state(`r${r}:difference`);
    const width = round.remainder.length;
    if (difference === 'done') {
      round.remainder.split('').forEach((text, k) => {
        digits.push({ row: round.remainderRow!, col: round.column - width + 1 + k, text, tone: 'remainder' });
      });
    } else if (difference === 'current') {
      input = { kind: 'difference', row: round.remainderRow, col: round.column - width + 1, length: width };
    }
  }

  const activeRound = current ? plan.rounds[current.round] : undefined;
  const slice = activeRound
    ? {
        row: activeRound.workRow,
        from: Math.max(0, activeRound.column - activeRound.current.length + 1),
        to: activeRound.column,
      }
    : null;

  const quotient: PotenceQuotientItem[] = plan.quotientSlots.map((slot) => {
    if (slot.type === 'fixed') return { slot, text: slot.text, state: 'done' };
    const round = plan.rounds[slot.round];
    if (slot.type === 'comma') {
      const s = state(`r${slot.round}:comma`);
      return { slot, text: s === 'done' ? ',' : '', state: s };
    }
    const s = state(`r${slot.round}:times`);
    return { slot, text: s === 'done' ? round.quotientDigit : '', state: s };
  });

  return {
    digits,
    minusRows,
    rules,
    input,
    slice,
    bringTarget,
    quotient,
    commaAfterColumn: plan.commaAfter !== null && plan.commaAfter > 0 ? plan.commaAfter - 1 : null,
    leadingZeroComma: plan.commaAfter === 0,
  };
}
