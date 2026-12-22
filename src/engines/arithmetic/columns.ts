/**
 * Addition et soustraction posées, alignées sur la virgule.
 *
 * - Addition : les retenues se notent en petit au-dessus de la colonne où elles arrivent.
 * - Soustraction « par compensation » (la méthode la plus enseignée en France) : quand le chiffre du haut est
 *   trop petit, on lui ajoute 10 et on ajoute 1 au chiffre du bas de la colonne de gauche. L'écart ne change pas.
 * - Soustraction « par emprunt » (autre méthode, plus rare en France) : on ajoute 10 au chiffre du haut et on
 *   enlève 1 au chiffre du haut de la colonne de gauche.
 *
 * Le plan décrit la grille (colonnes, chiffres, résultat attendu, petites cases d'aide) ; `checkColumns` compare
 * ce que l'enfant a écrit, case par case, et propose un indice sans donner la réponse.
 */

import { columnPhrase, type Operand } from './decimal';
import type { AidStatus, CellStatus, CheckSummary, PlanResult } from './types';

export type AddSubOp = '+' | '-';
export type SubMethod = 'compensation' | 'emprunt';

/** Une ligne de petites cases au-dessus du premier nombre. */
export interface AidRow {
  id: string;
  /** Étiquette de la ligne : « Retenues », « J’ajoute 10 en haut »… */
  label: string;
  /** Chiffre attendu dans chaque colonne (de gauche à droite), « » si rien à écrire. */
  expected: string[];
}

export interface ColumnsPlan {
  kind: 'columns';
  op: AddSubOp;
  method: SubMethod | null;
  a: Operand;
  b: Operand;
  /** Rang de chaque colonne, de gauche à droite (2 : centaines, 0 : unités, −1 : dixièmes…). */
  powers: number[];
  /** Nombre de colonnes avant la virgule (la virgule se trouve juste avant la colonne de ce numéro). */
  intColumns: number;
  /** Chiffre du premier nombre dans chaque colonne (« » : rien d'écrit). */
  top: string[];
  /** Chiffre du second nombre dans chaque colonne. */
  bottom: string[];
  /** Après la virgule, une colonne vide du nombre vaut 0 : on l'affiche en discret. */
  topPad: boolean[];
  bottomPad: boolean[];
  /** Chiffre attendu du résultat par colonne ; null quand la colonne n'est pas demandée (zéro de tête). */
  result: Array<string | null>;
  aidRows: AidRow[];
  /** Les cases du résultat dans l'ordre où l'enfant calcule : de droite à gauche. */
  order: string[];
  /** Le résultat, écrit proprement (« 172,5 »). */
  answer: string;
}

export const resultCellId = (column: number) => `r:${column}`;
export const aidCellId = (row: string, column: number) => `${row}:${column}`;

function digitOf(operand: Operand, power: number): { digit: string; pad: boolean } {
  if (power >= 0) {
    const idx = operand.int.length - 1 - power;
    return { digit: idx >= 0 ? operand.int[idx] : '', pad: false };
  }
  const idx = -power - 1;
  return idx < operand.frac.length ? { digit: operand.frac[idx], pad: false } : { digit: '', pad: true };
}

const scaled = (operand: Operand, scale: number): bigint => BigInt(operand.digits) * 10n ** BigInt(scale - operand.scale);

export function buildColumnsPlan(
  a: Operand,
  b: Operand,
  op: AddSubOp,
  method: SubMethod = 'compensation'
): PlanResult<ColumnsPlan> {
  const scale = Math.max(a.scale, b.scale);
  const bigA = scaled(a, scale);
  const bigB = scaled(b, scale);
  if (op === '-' && bigA < bigB) {
    return {
      ok: false,
      code: 'resultat-negatif',
      message: `On ne peut pas enlever ${b.text} à ${a.text} ici : le premier nombre doit être le plus grand. Change l’ordre des nombres.`,
    };
  }
  const resultScaled = op === '+' ? bigA + bigB : bigA - bigB;
  const resDigits = resultScaled.toString().padStart(scale + 1, '0');
  const resInt = resDigits.slice(0, resDigits.length - scale);
  const resFrac = resDigits.slice(resDigits.length - scale);

  const intColumns = Math.max(a.int.length, b.int.length, resInt.length);
  const n = intColumns + scale;
  const powers = Array.from({ length: n }, (_, i) => intColumns - 1 - i);

  const top: string[] = [];
  const bottom: string[] = [];
  const topPad: boolean[] = [];
  const bottomPad: boolean[] = [];
  const tn: number[] = [];
  const bn: number[] = [];
  for (const p of powers) {
    const t = digitOf(a, p);
    const u = digitOf(b, p);
    top.push(t.digit);
    bottom.push(u.digit);
    topPad.push(t.pad);
    bottomPad.push(u.pad);
    tn.push(t.digit === '' ? 0 : Number(t.digit));
    bn.push(u.digit === '' ? 0 : Number(u.digit));
  }

  const result: Array<string | null> = powers.map((p) => {
    if (p >= 0) {
      const idx = resInt.length - 1 - p;
      return idx >= 0 ? resInt[idx] : null;
    }
    return resFrac[-p - 1];
  });

  const empty = () => Array<string>(n).fill('');
  const aidRows: AidRow[] = [];

  if (op === '+') {
    const carries = empty();
    let carry = 0;
    for (let i = n - 1; i >= 0; i--) {
      carry = tn[i] + bn[i] + carry >= 10 ? 1 : 0;
      if (carry && i > 0) carries[i - 1] = '1';
    }
    aidRows.push({ id: 'ret', label: 'Retenues', expected: carries });
  } else if (method === 'emprunt') {
    const minus = empty();
    const ten = empty();
    let lent = 0;
    for (let i = n - 1; i >= 0; i--) {
      if (lent) minus[i] = '1';
      const needTen = tn[i] - lent < bn[i];
      if (needTen) ten[i] = '1';
      lent = needTen ? 1 : 0;
    }
    aidRows.push({ id: 'moins', label: 'J’enlève 1 en haut', expected: minus });
    aidRows.push({ id: 'dix', label: 'J’ajoute 10 en haut', expected: ten });
  } else {
    const plusOne = empty();
    const ten = empty();
    let r = 0;
    for (let i = n - 1; i >= 0; i--) {
      if (r) plusOne[i] = '1';
      const needTen = tn[i] < bn[i] + r;
      if (needTen) ten[i] = '1';
      r = needTen ? 1 : 0;
    }
    aidRows.push({ id: 'un', label: 'J’ajoute 1 en bas', expected: plusOne });
    aidRows.push({ id: 'dix', label: 'J’ajoute 10 en haut', expected: ten });
  }

  const order: string[] = [];
  for (let i = n - 1; i >= 0; i--) if (result[i] !== null) order.push(resultCellId(i));

  return {
    ok: true,
    plan: {
      kind: 'columns',
      op,
      method: op === '-' ? method : null,
      a,
      b,
      powers,
      intColumns,
      top,
      bottom,
      topPad,
      bottomPad,
      result,
      aidRows,
      order,
      answer: scale > 0 ? `${resInt},${resFrac}` : resInt,
    },
  };
}

export interface ColumnsState {
  /** Chiffres écrits dans le résultat, par identifiant de case (`r:3`). */
  cells: Record<string, string>;
  /** Petites cases d'aide, par identifiant (`ret:2`). */
  aids: Record<string, string>;
}

export interface ColumnsCheck extends CheckSummary {
  cellStatus: Record<string, CellStatus>;
  aidStatus: Record<string, AidStatus>;
}

const columnOfCell = (id: string) => Number(id.slice(id.indexOf(':') + 1));

/** La solution complète : tous les chiffres du résultat et toutes les petites cases utiles. */
export function solveColumns(plan: ColumnsPlan): ColumnsState {
  const cells: Record<string, string> = {};
  const aids: Record<string, string> = {};
  plan.result.forEach((digit, i) => {
    if (digit !== null) cells[resultCellId(i)] = digit;
  });
  for (const row of plan.aidRows) {
    row.expected.forEach((digit, i) => {
      if (digit) aids[aidCellId(row.id, i)] = digit;
    });
  }
  return { cells, aids };
}

/** Compare ce que l'enfant a écrit à la solution, case par case, dans l'ordre où il calcule. */
export function checkColumns(plan: ColumnsPlan, state: ColumnsState): ColumnsCheck {
  const cellStatus: Record<string, CellStatus> = {};
  for (const id of plan.order) {
    const typed = state.cells[id] ?? '';
    const expected = plan.result[columnOfCell(id)];
    cellStatus[id] = typed === '' ? 'empty' : typed === expected ? 'ok' : 'wrong';
  }

  const aidStatus: Record<string, AidStatus> = {};
  for (const row of plan.aidRows) {
    for (let i = 0; i < plan.powers.length; i++) {
      const id = aidCellId(row.id, i);
      const typed = state.aids[id] ?? '';
      const expected = row.expected[i];
      if (typed === '' && expected === '') continue;
      aidStatus[id] = typed === '' ? 'missing' : expected === '' ? 'extra' : typed === expected ? 'ok' : 'wrong';
    }
  }

  const firstWrong = plan.order.find((id) => cellStatus[id] === 'wrong') ?? null;
  const nextEmpty = plan.order.find((id) => cellStatus[id] === 'empty') ?? null;
  const complete = nextEmpty === null;
  const correct = complete && firstWrong === null;

  let hint = '';
  if (firstWrong) {
    const col = columnOfCell(firstWrong);
    hint = `Regarde ${columnPhrase(plan.powers[col])}.`;
    const aidsHere = plan.aidRows.some((row) => {
      const s = aidStatus[aidCellId(row.id, col)];
      return s === 'wrong' || s === 'missing' || s === 'extra';
    });
    if (aidsHere) hint += ' Regarde aussi les petites cases au-dessus.';
  } else if (nextEmpty) {
    hint = `Continue de droite à gauche : la prochaine case est dans ${columnPhrase(plan.powers[columnOfCell(nextEmpty)])}.`;
  }

  return { complete, correct, firstWrong, nextEmpty, hint, cellStatus, aidStatus };
}
