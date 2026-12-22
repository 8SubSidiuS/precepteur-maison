/**
 * Multiplication posée à la française.
 *
 * 1. Les deux nombres sont alignés à DROITE, sans tenir compte des virgules (23,4 × 12 se pose comme 234 × 12).
 * 2. Une ligne de produit partiel par chiffre du multiplicateur, en commençant par les unités. Chaque ligne est
 *    décalée d'un rang de plus (le « zéro de décalage » est déjà posé) et a ses propres retenues, notées en petit
 *    juste au-dessus de la ligne.
 * 3. On additionne les lignes (avec leurs retenues), ce qui donne le produit sans virgule.
 * 4. On place la virgule : autant de chiffres après la virgule qu'il y en a en tout dans les deux nombres
 *    (« 1 + 0 = 1 chiffre après la virgule »).
 */

import { columnPhrase, formatDigits, type Operand } from './decimal';
import type { AidStatus, CellStatus, CheckSummary, PlanResult } from './types';

export interface MulRow {
  /** 0 pour le chiffre des unités du multiplicateur, 1 pour les dizaines… */
  index: number;
  /** Le chiffre du multiplicateur qui sert à cette ligne. */
  digit: string;
  /** Chiffre attendu à chaque position (0 : colonne de droite), de `index` vers la gauche. */
  cells: Record<number, string>;
  /** Retenue attendue au-dessus de chaque position (les positions sans retenue sont absentes). */
  carries: Record<number, string>;
}

export interface MultiplicationPlan {
  kind: 'multiplication';
  a: Operand;
  b: Operand;
  /** Chiffres du multiplicande et du multiplicateur, virgules oubliées. */
  multiplicand: string;
  multiplier: string;
  /** Nombre de colonnes de la grille. La position 0 est la colonne de droite. */
  width: number;
  rows: MulRow[];
  /** L'addition finale ; absente quand il n'y a qu'une seule ligne. */
  sum: { cells: Record<number, string>; carries: Record<number, string> } | null;
  /** Le produit, virgules oubliées (« 2808 »). */
  product: string;
  decimals: { a: number; b: number; total: number };
  /** Vrai quand il faut placer une virgule. */
  commaNeeded: boolean;
  /** Le produit complété par des zéros devant s'il manque des chiffres pour la virgule (« 006 » pour 0,06). */
  paddedProduct: string;
  /** Le résultat écrit proprement (« 280,8 »). */
  answer: string;
  /** Les cases à remplir, dans l'ordre : ligne 1 de droite à gauche, ligne 2…, addition, puis la virgule. */
  order: string[];
}

export const productCellId = (row: number, pos: number) => `p${row}:${pos}`;
export const productCarryId = (row: number, pos: number) => `pc${row}:${pos}`;
export const sumCellId = (pos: number) => `s:${pos}`;
export const sumCarryId = (pos: number) => `sc:${pos}`;
/** « Combien de chiffres après la virgule en tout ? » */
export const DECIMAL_COUNT_ID = 'dec';
/** « Où va la virgule ? » */
export const COMMA_ID = 'comma';

export function buildMultiplicationPlan(a: Operand, b: Operand): PlanResult<MultiplicationPlan> {
  const multiplicand = a.digits;
  const multiplier = b.digits;
  const aDigits = multiplicand.split('').reverse().map(Number);
  const bDigits = multiplier.split('').reverse().map(Number);

  const rows: MulRow[] = bDigits.map((d, j) => {
    const cells: Record<number, string> = {};
    const carries: Record<number, string> = {};
    const produced: string[] = [];
    let carry = 0;
    aDigits.forEach((ad, k) => {
      const p = ad * d + carry;
      produced.push(String(p % 10));
      carry = Math.floor(p / 10);
      // La retenue de ce chiffre se note au-dessus du chiffre suivant du multiplicande.
      if (carry > 0 && k + 1 < aDigits.length) carries[j + k + 1] = String(carry);
    });
    if (carry > 0) produced.push(String(carry));
    // Un produit nul s'écrit avec un seul zéro (« 5 × 0 = 0 »).
    stripTopZeros(produced).forEach((digit, k) => {
      cells[j + k] = digit;
    });
    return { index: j, digit: String(d), cells, carries };
  });

  const product = (BigInt(multiplicand) * BigInt(multiplier)).toString();

  let sum: MultiplicationPlan['sum'] = null;
  if (rows.length > 1) {
    const sumCells: Record<number, string> = {};
    const sumCarries: Record<number, string> = {};
    let carry = 0;
    for (let pos = 0; pos < product.length; pos++) {
      const column = rows.reduce((acc, row) => acc + Number(row.cells[pos] ?? 0), 0) + carry;
      sumCells[pos] = String(column % 10);
      carry = Math.floor(column / 10);
      if (carry > 0 && pos + 1 < product.length) sumCarries[pos + 1] = String(carry);
    }
    sum = { cells: sumCells, carries: sumCarries };
  }

  const total = a.scale + b.scale;
  const extents = rows.flatMap((row) => Object.keys(row.cells).map((k) => Number(k) + 1));
  const width = Math.max(multiplicand.length, multiplier.length, product.length, ...extents);

  const order: string[] = [];
  for (const row of rows) {
    const positions = Object.keys(row.cells).map(Number).sort((x, y) => x - y);
    for (const pos of positions) order.push(productCellId(row.index, pos));
  }
  if (sum) for (let pos = 0; pos < product.length; pos++) order.push(sumCellId(pos));
  if (total > 0) order.push(DECIMAL_COUNT_ID, COMMA_ID);

  return {
    ok: true,
    plan: {
      kind: 'multiplication',
      a,
      b,
      multiplicand,
      multiplier,
      width,
      rows,
      sum,
      product,
      decimals: { a: a.scale, b: b.scale, total },
      commaNeeded: total > 0,
      paddedProduct: product.padStart(total + 1, '0'),
      answer: formatDigits(product, total),
      order,
    },
  };
}

/** Retire les zéros inutiles tout en haut d'un produit partiel écrit du plus petit au plus grand rang. */
function stripTopZeros(digitsLowToHigh: string[]): string[] {
  const out = [...digitsLowToHigh];
  while (out.length > 1 && out[out.length - 1] === '0') out.pop();
  return out;
}

export interface MultiplicationState {
  cells: Record<string, string>;
  aids: Record<string, string>;
  /** Ce que l'enfant a écrit pour « combien de chiffres après la virgule en tout ». */
  decimalsCount: string;
  /** Combien de chiffres il a laissés à droite de la virgule qu'il a placée (null : pas encore placée). */
  commaAt: number | null;
}

export interface MultiplicationCheck extends CheckSummary {
  cellStatus: Record<string, CellStatus>;
  aidStatus: Record<string, AidStatus>;
  /** État de chaque ligne : « ok », « wrong » (au moins une case à revoir), « empty » ou « partial ». */
  rowStatus: Record<string, 'ok' | 'wrong' | 'empty' | 'partial'>;
  decimalsStatus: CellStatus | 'na';
  commaStatus: CellStatus | 'na';
}

/** Les cases de résultat attendues, par identifiant. */
function expectedCells(plan: MultiplicationPlan): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of plan.rows) for (const [pos, digit] of Object.entries(row.cells)) out[productCellId(row.index, Number(pos))] = digit;
  if (plan.sum) for (const [pos, digit] of Object.entries(plan.sum.cells)) out[sumCellId(Number(pos))] = digit;
  return out;
}

function expectedAids(plan: MultiplicationPlan): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of plan.rows) for (const [pos, digit] of Object.entries(row.carries)) out[productCarryId(row.index, Number(pos))] = digit;
  if (plan.sum) for (const [pos, digit] of Object.entries(plan.sum.carries)) out[sumCarryId(Number(pos))] = digit;
  return out;
}

export function solveMultiplication(plan: MultiplicationPlan): MultiplicationState {
  return {
    cells: expectedCells(plan),
    aids: expectedAids(plan),
    decimalsCount: plan.commaNeeded ? String(plan.decimals.total) : '',
    commaAt: plan.commaNeeded ? plan.decimals.total : null,
  };
}

/** Où se trouve une case (ligne et position) à partir de son identifiant. */
function locate(id: string): { section: 'row' | 'sum' | 'dec' | 'comma'; row: number; pos: number } {
  if (id === DECIMAL_COUNT_ID) return { section: 'dec', row: -1, pos: -1 };
  if (id === COMMA_ID) return { section: 'comma', row: -1, pos: -1 };
  const [head, pos] = id.split(':');
  if (head === 's') return { section: 'sum', row: -1, pos: Number(pos) };
  return { section: 'row', row: Number(head.slice(1)), pos: Number(pos) };
}

export function checkMultiplication(plan: MultiplicationPlan, state: MultiplicationState): MultiplicationCheck {
  const expected = expectedCells(plan);
  const cellStatus: Record<string, CellStatus> = {};
  for (const id of Object.keys(expected)) {
    const typed = state.cells[id] ?? '';
    cellStatus[id] = typed === '' ? 'empty' : typed === expected[id] ? 'ok' : 'wrong';
  }

  const wantedAids = expectedAids(plan);
  const aidStatus: Record<string, AidStatus> = {};
  const aidIds = new Set([...Object.keys(wantedAids), ...Object.keys(state.aids)]);
  for (const id of aidIds) {
    const typed = state.aids[id] ?? '';
    const want = wantedAids[id] ?? '';
    if (typed === '' && want === '') continue;
    aidStatus[id] = typed === '' ? 'missing' : want === '' ? 'extra' : typed === want ? 'ok' : 'wrong';
  }

  const rowStatus: MultiplicationCheck['rowStatus'] = {};
  const rowIds = plan.rows.map((r) => `p${r.index}`).concat(plan.sum ? ['s'] : []);
  for (const rowId of rowIds) {
    const ids = Object.keys(expected).filter((id) => id.split(':')[0] === rowId);
    const statuses = ids.map((id) => cellStatus[id]);
    rowStatus[rowId] = statuses.includes('wrong')
      ? 'wrong'
      : statuses.every((s) => s === 'ok')
        ? 'ok'
        : statuses.every((s) => s === 'empty')
          ? 'empty'
          : 'partial';
  }

  const decimalsStatus: CellStatus | 'na' = !plan.commaNeeded
    ? 'na'
    : state.decimalsCount === ''
      ? 'empty'
      : state.decimalsCount === String(plan.decimals.total)
        ? 'ok'
        : 'wrong';
  const commaStatus: CellStatus | 'na' = !plan.commaNeeded
    ? 'na'
    : state.commaAt === null
      ? 'empty'
      : state.commaAt === plan.decimals.total
        ? 'ok'
        : 'wrong';

  const statusOf = (id: string): CellStatus | 'na' =>
    id === DECIMAL_COUNT_ID ? decimalsStatus : id === COMMA_ID ? commaStatus : cellStatus[id];
  const firstWrong = plan.order.find((id) => statusOf(id) === 'wrong') ?? null;
  const nextEmpty = plan.order.find((id) => statusOf(id) === 'empty') ?? null;
  const complete = nextEmpty === null;
  const correct = complete && firstWrong === null;

  const describe = (id: string): string => {
    const at = locate(id);
    if (at.section === 'row') return `Regarde la ligne ${at.row + 1}, ${columnPhrase(at.pos)}.`;
    if (at.section === 'sum') return `Regarde l’addition des lignes, ${columnPhrase(at.pos)}.`;
    if (at.section === 'dec') {
      return `Compte les chiffres après la virgule dans ${plan.a.text}, puis dans ${plan.b.text}. Additionne les deux.`;
    }
    return 'Pars de la droite et compte les chiffres à garder après la virgule. Place la virgule juste à leur gauche.';
  };

  let hint = '';
  if (firstWrong) {
    hint = describe(firstWrong);
    const at = locate(firstWrong);
    if (at.section === 'row' || at.section === 'sum') {
      const carryHere = at.section === 'row' ? productCarryId(at.row, at.pos) : sumCarryId(at.pos);
      const s = aidStatus[carryHere];
      if (s === 'wrong' || s === 'missing' || s === 'extra') hint += ' Regarde aussi la retenue au-dessus.';
    }
  } else if (nextEmpty) {
    const at = locate(nextEmpty);
    if (at.section === 'row') {
      hint = `Continue : la prochaine case est dans la ligne ${at.row + 1}, ${columnPhrase(at.pos)}.`;
    } else if (at.section === 'sum') {
      hint = `Continue : additionne les lignes. La prochaine case est dans ${columnPhrase(at.pos)}.`;
    } else if (at.section === 'dec') {
      hint = 'Dernière étape : compte les chiffres après la virgule dans les deux nombres.';
    } else {
      hint = 'Place la virgule dans le résultat.';
    }
  }

  return { complete, correct, firstWrong, nextEmpty, hint, cellStatus, aidStatus, rowStatus, decimalsStatus, commaStatus };
}

/** Phrase d'explication du comptage des décimales : « 1 + 0 = 1 chiffre après la virgule ». */
export function decimalCountSentence(plan: MultiplicationPlan): string {
  const { a, b, total } = plan.decimals;
  return `${a} + ${b} = ${total} chiffre${total > 1 ? 's' : ''} après la virgule`;
}

