/**
 * Division posée en potence, étape par étape.
 *
 * - Euclidienne : un quotient entier et un reste, avec la vérification « dividende = diviseur × quotient + reste ».
 * - Décimale : on continue après la virgule en ajoutant des 0, jusqu'à `decimals` chiffres ou jusqu'à ce que la
 *   division tombe juste. Un quotient qui ne finit jamais (1 ÷ 3) est coupé : c'est une valeur approchée.
 * - Si le diviseur a une virgule (12 ÷ 0,5), on multiplie les deux nombres par 10, 100… pour qu'il devienne entier.
 *
 * Le plan donne les tours (une division « combien de fois ? » par chiffre du quotient) et la liste plate des
 * étapes posées à l'enfant, une à la fois : le quotient, le produit, la soustraction, puis « j'abaisse le 3 ».
 */

import { columnPhrase, formatDigits, groupThousands, makeOperand, stripLeadingZeros, type Operand } from './decimal';
import type { PlanResult } from './types';

export type DivisionMode = 'euclidienne' | 'decimale';

export interface DivisionOptions {
  mode: DivisionMode;
  /** Division décimale : nombre de chiffres après la virgule visés (1 à 3, 2 par défaut). */
  decimals?: number;
}

export interface DivisionRound {
  index: number;
  /** Colonne (dans la ligne du dividende) du dernier chiffre pris ou abaissé. */
  column: number;
  /** Le nombre à diviser pendant ce tour, sans zéros devant (« 17 »). */
  current: string;
  /** Le chiffre abaissé pour former ce nombre (« » au premier tour). */
  broughtDown: string;
  /** Vrai quand ce chiffre est un 0 ajouté (division décimale) au lieu d'un chiffre du dividende. */
  addedZero: boolean;
  /** Vrai quand ce tour franchit la virgule : la virgule se met au quotient juste avant ce chiffre. */
  crossesComma: boolean;
  /** Le chiffre du quotient (« 4 »). */
  quotientDigit: string;
  /** Le produit diviseur × chiffre (« 16 »). */
  product: string;
  /** Le reste (« 1 »). */
  remainder: string;
  /** Le chiffre du quotient est 0 : pas de ligne de produit. */
  trivial: boolean;
  /** Ligne de la potence où vit le nombre à diviser (0 : la ligne du dividende). */
  workRow: number;
  /** Lignes du produit et du reste, quand elles existent. */
  productRow: number | null;
  remainderRow: number | null;
  /** Courte phrase qui explique la tranche prise au premier tour. */
  note: string;
}

export type DivisionStepKind = 'times' | 'product' | 'difference' | 'bring' | 'comma';

export interface DivisionStep {
  id: string;
  round: number;
  kind: DivisionStepKind;
  /** Ce que l'outil demande à l'enfant. */
  question: string;
  /** La réponse attendue ; vide pour une action (abaisser, mettre la virgule). */
  answer: string;
}

/** Une place du quotient : un chiffre à trouver, une virgule à poser ou un morceau déjà écrit. */
export type QuotientSlot =
  | { type: 'fixed'; text: string }
  | { type: 'digit'; round: number }
  | { type: 'comma'; round: number };

export interface DivisionPlan {
  kind: 'division';
  mode: DivisionMode;
  dividend: Operand;
  divisor: Operand;
  /** Quand le diviseur a une virgule : les deux nombres sont décalés. */
  shift: null | { sentence: string; dividend: Operand };
  /** Le diviseur entier réellement utilisé (« 4 »). */
  divisorValue: string;
  /** Les chiffres de la ligne du dividende, zéros ajoutés compris. */
  columns: string[];
  /** Combien de ces colonnes sont des zéros ajoutés (les dernières). */
  addedZeros: number;
  /** Nombre de colonnes avant la virgule du dividende ; null quand il n'y a pas de virgule. */
  commaAfter: number | null;
  rounds: DivisionRound[];
  steps: DivisionStep[];
  quotientSlots: QuotientSlot[];
  /** Nombre de lignes de la potence à gauche (ligne du dividende comprise). */
  rowCount: number;
  /** Le quotient écrit proprement (« 4,25 »). */
  quotient: string;
  /** Le reste final (« 1 ») ; « 0 » quand ça tombe juste. */
  remainder: string;
  /** La division tombe juste (reste nul). */
  exact: boolean;
  /** Nombre de chiffres après la virgule du quotient. */
  quotientDecimals: number;
  /** Quotient arrondi au même rang, quand la division ne tombe pas juste. */
  rounded: string | null;
  /** Euclidienne : « 17 = 4 × 4 + 1 » et le calcul à faire pour vérifier. */
  verification: null | { sentence: string; question: string; answer: string };
}

/** Un nombre lisible dans une phrase : « 246 340 », avec des espaces fines insécables (pas de coupure de ligne). */
function readable(text: string): string {
  return groupThousands(text).replace(/ /g, '\u202F');
}

/** Au plus 6 chiffres après la virgule : au-delà, on coupe (valeur approchée). */
export const MAX_QUOTIENT_DECIMALS = 6;

/** Décale la virgule de `k` rangs vers la droite (multiplie par 10^k). */
export function shiftComma(operand: Operand, k: number): Operand {
  if (operand.frac.length >= k) {
    return makeOperand(operand.int + operand.frac.slice(0, k), operand.frac.slice(k));
  }
  return makeOperand(operand.int + operand.frac + '0'.repeat(k - operand.frac.length), '');
}

export function buildDivisionPlan(
  dividend: Operand,
  divisor: Operand,
  options: DivisionOptions
): PlanResult<DivisionPlan> {
  const { mode } = options;
  if (divisor.digits === '0') {
    return { ok: false, code: 'division-par-zero', message: 'On ne peut pas diviser par 0. Choisis un autre diviseur.' };
  }
  if (mode === 'euclidienne' && (dividend.scale > 0 || divisor.scale > 0)) {
    return {
      ok: false,
      code: 'decimaux-euclidienne',
      message: 'Le quotient entier et le reste se calculent avec des nombres entiers. Pour des nombres à virgule, choisis « Quotient décimal ».',
    };
  }

  // Diviseur décimal : on décale les deux nombres pour que le diviseur devienne entier.
  let work = dividend;
  let shift: DivisionPlan['shift'] = null;
  if (divisor.scale > 0) {
    work = shiftComma(dividend, divisor.scale);
    const times = `1${'0'.repeat(divisor.scale)}`;
    const newDivisor = divisor.digits;
    shift = {
      sentence: `Le diviseur a une virgule : je multiplie les deux nombres par ${times}. ${readable(dividend.text)} ÷ ${readable(divisor.text)} devient ${readable(work.text)} ÷ ${readable(newDivisor)}.`,
      dividend: work,
    };
  }
  const d = BigInt(divisor.digits);
  const divisorValue = divisor.digits;

  // Les chiffres de la ligne du dividende. « 0,35 » : le 0 de tête est écrit d'avance au quotient, pas posé.
  const leadingZeroInt = work.int === '0' && work.frac.length > 0;
  const base = leadingZeroInt ? work.frac : work.int + work.frac;
  const commaAfter: number | null =
    work.frac.length > 0 || mode === 'decimale' ? (leadingZeroInt ? 0 : work.int.length) : null;

  const targetDecimals = Math.max(Math.min(Math.max(options.decimals ?? 2, 1), MAX_QUOTIENT_DECIMALS), work.scale);
  const columns = base.split('');

  // Première tranche : le plus court début de la partie entière qui contient le diviseur.
  const limit = Math.max(0, (commaAfter ?? columns.length) - 1);
  let first = limit;
  for (let i = 0; i <= limit; i++) {
    if (BigInt(base.slice(0, i + 1)) >= d) {
      first = i;
      break;
    }
  }

  const rounds: DivisionRound[] = [];
  let rowCount = 1;
  let remainder = 0n;
  let workRow = 0;
  let lastColumn = first;
  const decimalsOf = (column: number) => (commaAfter !== null && column >= commaAfter ? 1 : 0);
  let quotientDecimals = 0;

  const addRound = (column: number, current: bigint, digitText: string, addedZero: boolean) => {
    const times = current / d;
    const product = times * d;
    const rest = current - product;
    const trivial = times === 0n;
    const round: DivisionRound = {
      index: rounds.length,
      column,
      current: current.toString(),
      broughtDown: digitText,
      addedZero,
      crossesComma: commaAfter !== null && commaAfter > 0 && column === commaAfter,
      quotientDigit: times.toString(),
      product: product.toString(),
      remainder: rest.toString(),
      trivial,
      workRow,
      productRow: null,
      remainderRow: null,
      note: '',
    };
    if (!trivial) {
      round.productRow = rowCount++;
      round.remainderRow = rowCount++;
      workRow = round.remainderRow;
    }
    rounds.push(round);
    remainder = rest;
    quotientDecimals += decimalsOf(column);
    lastColumn = column;
  };

  // Tour 0 : la première tranche.
  const firstSlice = base.slice(0, first + 1);
  addRound(first, BigInt(firstSlice), '', false);
  const r0 = rounds[0];
  if (firstSlice.length > 1 && !r0.trivial) {
    r0.note = `${readable(stripLeadingZeros(base.slice(0, first)))} est trop petit pour ${readable(divisorValue)} : je prends un chiffre de plus, ${readable(r0.current)}.`;
  } else if (firstSlice.length === 1 && !r0.trivial) {
    r0.note = `Je prends ${readable(r0.current)}.`;
  }

  // Les chiffres du dividende qui restent.
  for (let i = first + 1; i < columns.length; i++) {
    addRound(i, remainder * 10n + BigInt(columns[i]), columns[i], false);
  }

  // Division décimale : on ajoute des zéros tant que ça ne tombe pas juste.
  let addedZeros = 0;
  if (mode === 'decimale') {
    while (remainder !== 0n && quotientDecimals < targetDecimals) {
      columns.push('0');
      addedZeros += 1;
      addRound(columns.length - 1, remainder * 10n, '0', true);
    }
  }
  const exact = remainder === 0n;

  // Le quotient, place par place.
  const quotientSlots: QuotientSlot[] = [];
  if (leadingZeroInt) {
    quotientSlots.push({ type: 'fixed', text: '0' }, { type: 'fixed', text: ',' });
  }
  for (const round of rounds) {
    if (round.crossesComma) quotientSlots.push({ type: 'comma', round: round.index });
    quotientSlots.push({ type: 'digit', round: round.index });
  }
  // Un dividende entier d'un seul tour (« 3 ÷ 4 ») n'a pas de virgule à franchir : rien d'autre à ajouter.

  const digitString = (leadingZeroInt ? '0' : '') + rounds.map((r) => r.quotientDigit).join('');
  const quotient = formatDigits(digitString, quotientDecimals);

  // Valeur arrondie au même rang quand ça ne tombe pas juste : le chiffre suivant décide.
  let rounded: string | null = null;
  if (!exact && mode === 'decimale') {
    const next = (remainder * 10n) / d;
    const base10 = BigInt(stripLeadingZeros(digitString));
    rounded = formatDigits((next >= 5n ? base10 + 1n : base10).toString(), quotientDecimals);
  }

  // Les étapes, une question à la fois.
  const steps: DivisionStep[] = [];
  for (const round of rounds) {
    const r = round.index;
    if (r > 0) {
      steps.push({
        id: `r${r}:bring`,
        round: r,
        kind: 'bring',
        question: round.addedZero ? 'Il n’y a plus de chiffre à abaisser : j’ajoute un 0.' : `J’abaisse le ${round.broughtDown}.`,
        answer: '',
      });
      if (round.crossesComma) {
        steps.push({
          id: `r${r}:comma`,
          round: r,
          kind: 'comma',
          question: 'Tu passes la virgule du dividende : mets une virgule au quotient.',
          answer: '',
        });
      }
    }
    steps.push({
      id: `r${r}:times`,
      round: r,
      kind: 'times',
      question: `Combien de fois ${readable(divisorValue)} dans ${readable(round.current)} ?`,
      answer: round.quotientDigit,
    });
    if (!round.trivial) {
      steps.push({
        id: `r${r}:product`,
        round: r,
        kind: 'product',
        question: `${round.quotientDigit} × ${readable(divisorValue)} = ?`,
        answer: round.product,
      });
      steps.push({
        id: `r${r}:difference`,
        round: r,
        kind: 'difference',
        question: `${readable(round.current)} − ${readable(round.product)} = ?`,
        answer: round.remainder,
      });
    }
  }

  const verification: DivisionPlan['verification'] =
    mode === 'euclidienne'
      ? {
          sentence: `${dividend.digits} = ${divisorValue} × ${quotient} + ${remainder}`,
          question: `${divisorValue} × ${quotient} + ${remainder}`,
          answer: dividend.digits,
        }
      : null;

  return {
    ok: true,
    plan: {
      kind: 'division',
      mode,
      dividend,
      divisor,
      shift,
      divisorValue,
      columns,
      addedZeros,
      commaAfter,
      rounds,
      steps,
      quotientSlots,
      rowCount,
      quotient,
      remainder: remainder.toString(),
      exact,
      quotientDecimals,
      rounded,
      verification,
    },
  };
}

/** Toutes les réponses, dans l'ordre des étapes (pour « Voir la solution »). */
export function solveDivision(plan: DivisionPlan): string[] {
  return plan.steps.map((s) => s.answer);
}

export interface StepCheck {
  ok: boolean;
  /** Un indice qui montre où regarder, sans donner la réponse. */
  hint: string;
}

const OK: StepCheck = { ok: true, hint: '' };

/** Premier rang (en partant de la droite) où deux nombres écrits en chiffres ne se ressemblent pas. */
function firstDifferentPower(given: string, expected: string): number | null {
  const g = given.split('').reverse();
  const e = expected.split('').reverse();
  for (let i = 0; i < Math.max(g.length, e.length); i++) {
    if (g[i] !== e[i]) return i;
  }
  return null;
}

/** Vérifie la réponse à une étape et donne un indice doux quand elle n'est pas encore bonne. */
export function checkDivisionStep(plan: DivisionPlan, stepIndex: number, given: string): StepCheck {
  const step = plan.steps[stepIndex];
  if (!step) return OK;
  if (step.kind === 'bring' || step.kind === 'comma') return OK;
  const typed = given.trim();
  if (typed === '') return { ok: false, hint: 'Écris ta réponse dans les cases.' };
  if (!/^\d+$/.test(typed)) return { ok: false, hint: 'Écris seulement des chiffres.' };
  const round = plan.rounds[step.round];
  const d = BigInt(plan.divisorValue);

  if (step.kind === 'times') {
    if (typed === step.answer) return OK;
    const n = BigInt(typed);
    const current = BigInt(round.current);
    if (n * d > current) {
      return { ok: false, hint: `Trop grand : ${typed} × ${readable(plan.divisorValue)} dépasse ${readable(round.current)}. Essaie un chiffre plus petit.` };
    }
    return {
      ok: false,
      hint: `Trop petit : tu peux encore mettre ${readable(plan.divisorValue)} au moins une fois de plus dans ${readable(round.current)}. Essaie un chiffre plus grand.`,
    };
  }

  if (typed === step.answer) return OK;
  const label =
    step.kind === 'product'
      ? `Refais ${round.quotientDigit} × ${readable(plan.divisorValue)}.`
      : `Refais ${readable(round.current)} − ${readable(round.product)}.`;
  const normalized = stripLeadingZeros(typed);
  if (normalized.length !== step.answer.length) {
    return { ok: false, hint: `${label} Ton nombre n’a pas le bon nombre de chiffres.` };
  }
  const power = firstDifferentPower(normalized, step.answer);
  return { ok: false, hint: power === null ? label : `${label} Regarde ${columnPhrase(power)}.` };
}

/** Vérifie le calcul final « diviseur × quotient + reste ». */
export function checkVerification(plan: DivisionPlan, given: string): StepCheck {
  if (!plan.verification) return OK;
  const typed = stripLeadingZeros(given.trim());
  if (given.trim() === '') return { ok: false, hint: 'Écris le résultat du calcul.' };
  if (typed === plan.verification.answer) return OK;
  return { ok: false, hint: `Refais ${plan.verification.question} : tu dois retrouver le dividende, le nombre que tu partages.` };
}
