/**
 * Les quatre opérations posées de l'école française, en fonctions pures.
 * `buildOperation` lit les nombres tapés par l'enfant et choisit la bonne façon de poser le calcul.
 */

import { buildColumnsPlan, type ColumnsPlan, type SubMethod } from './columns';
import { formatDigits, groupThousands, parseOperand, type Operand } from './decimal';
import { buildDivisionPlan, type DivisionMode, type DivisionPlan } from './division';
import { buildMultiplicationPlan, type MultiplicationPlan } from './multiplication';
import type { OperationSymbol, PlanResult } from './types';

export * from './columns';
export * from './decimal';
export * from './division';
export * from './multiplication';
export * from './tables';
export * from './types';

export type OperationPlan = ColumnsPlan | MultiplicationPlan | DivisionPlan;

export interface OperationInput {
  a: string;
  op: OperationSymbol;
  b: string;
  /** Division : quotient entier et reste, ou quotient décimal. */
  mode?: DivisionMode;
  /** Division décimale : chiffres visés après la virgule. */
  decimals?: number;
  /** Soustraction : par compensation (par défaut) ou par emprunt. */
  method?: SubMethod;
}

/** Lit les deux nombres et prépare la grille qui convient à l'opération. */
export function buildOperation(input: OperationInput): PlanResult<OperationPlan> {
  const a = parseOperand(input.a);
  if (!a.ok) return { ok: false, code: 'operande', message: a.issue === 'vide' ? 'Écris le premier nombre.' : `Regarde le premier nombre. ${a.message}` };
  const b = parseOperand(input.b);
  if (!b.ok) return { ok: false, code: 'operande', message: b.issue === 'vide' ? 'Écris le second nombre.' : `Regarde le second nombre. ${b.message}` };
  return buildFromOperands(a.value, b.value, input);
}

export function buildFromOperands(
  a: Operand,
  b: Operand,
  input: Omit<OperationInput, 'a' | 'b'>
): PlanResult<OperationPlan> {
  switch (input.op) {
    case '+':
    case '-':
      return buildColumnsPlan(a, b, input.op, input.method ?? 'compensation');
    case '×':
      return buildMultiplicationPlan(a, b);
    case '÷': {
      // Sans choix, des nombres entiers donnent un quotient et un reste ; des décimaux, un quotient décimal.
      const integers = a.scale === 0 && b.scale === 0;
      const mode: DivisionMode = input.mode ?? (integers ? 'euclidienne' : 'decimale');
      return buildDivisionPlan(a, b, { mode, decimals: input.decimals });
    }
  }
}

/** Le symbole de l'opération tel qu'on l'écrit sur le cahier (le vrai signe moins). */
export const symbolText = (op: OperationSymbol): string => (op === '-' ? '−' : op);

/** La ligne de résultat à recopier dans le cahier ; pour la division, la phrase de vérification en plus. */
export function resultStatement(plan: OperationPlan): string {
  if (plan.kind === 'columns') {
    return `${groupThousands(plan.a.text)} ${symbolText(plan.op)} ${groupThousands(plan.b.text)} = ${groupThousands(plan.answer)}`;
  }
  if (plan.kind === 'multiplication') {
    const trimmed = formatDigits(plan.product, plan.decimals.total, true);
    return `${groupThousands(plan.a.text)} × ${groupThousands(plan.b.text)} = ${groupThousands(trimmed)}`;
  }
  const head = `${groupThousands(plan.dividend.text)} ÷ ${groupThousands(plan.divisor.text)}`;
  if (plan.mode === 'euclidienne') {
    const line = `${head} : quotient ${groupThousands(plan.quotient)}, reste ${groupThousands(plan.remainder)}`;
    return plan.verification
      ? `${line}\nVérification : ${plan.verification.sentence.replace(/\d+/g, (m) => groupThousands(m))}`
      : line;
  }
  if (plan.exact) return `${head} = ${groupThousands(plan.quotient)}`;
  const unit = formatDigits('1', plan.quotientDecimals);
  const rounded = plan.rounded ? `, arrondi : ${groupThousands(plan.rounded)}` : '';
  return `${head} ≈ ${groupThousands(plan.quotient)} (valeur approchée par défaut à ${unit} près${rounded})`;
}
