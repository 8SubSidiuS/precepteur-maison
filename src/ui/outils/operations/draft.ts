/**
 * Le calcul en cours, gardé pour l'enfant : ce qu'il a tapé (premier nombre, opération, second nombre),
 * l'opération posée, et tout ce qu'il a déjà écrit dans la grille. Un seul calcul à la fois, plus le précédent
 * (au cas où il en change trop vite) pour ne jamais perdre son travail.
 */

import type { DivisionMode, OperationSymbol, SubMethod } from '@/engines/arithmetic';

/** Ce que l'enfant a tapé en haut : il peut changer d'avis sans que la grille bouge. */
export interface Entry {
  a: string;
  op: OperationSymbol;
  b: string;
  /** Division de deux entiers : quotient et reste, ou quotient décimal. */
  mode: DivisionMode;
  /** Division décimale : chiffres visés après la virgule (7 : « jusqu'au bout »). */
  decimals: number;
  method: SubMethod;
}

/** Le calcul posé dans la grille. */
export interface Posed {
  a: string;
  op: OperationSymbol;
  b: string;
  mode: DivisionMode;
  decimals: number;
  method: SubMethod;
}

/** Tout ce que l'enfant a écrit dans la grille. */
export interface Work {
  /** Chiffres du résultat, par identifiant de case (`r:3`, `p1:2`, `s:0`). */
  cells: Record<string, string>;
  /** Petites cases au-dessus (retenues, +10…). */
  aids: Record<string, string>;
  /** Multiplication : combien de chiffres après la virgule, en tout. */
  decimalsCount: string;
  /** Multiplication : combien de chiffres à droite de la virgule qu'il a placée. */
  commaAt: number | null;
  /** Division : les réponses déjà acceptées, étape après étape. */
  div: string[];
  /** Division : les chiffres tapés pour l'étape en cours (dans l'ordre de frappe, de droite à gauche). */
  pending: string;
  /** Division : la vérification « diviseur × quotient + reste » tapée. */
  verify: string;
  /** Il a regardé la solution : la compétence ne se valide pas pour ce calcul. */
  usedSolution: boolean;
  /** Il a vérifié et tout était juste. */
  solved: boolean;
}

export interface OperationsDraft {
  v: 1;
  entry: Entry;
  posed: Posed | null;
  work: Work;
  previous: { posed: Posed; work: Work } | null;
}

export const EMPTY_WORK: Work = {
  cells: {},
  aids: {},
  decimalsCount: '',
  commaAt: null,
  div: [],
  pending: '',
  verify: '',
  usedSolution: false,
  solved: false,
};

export const INITIAL_ENTRY: Entry = {
  a: '',
  op: '+',
  b: '',
  mode: 'euclidienne',
  decimals: 2,
  method: 'compensation',
};

export const INITIAL_OPERATIONS_DRAFT: OperationsDraft = {
  v: 1,
  entry: INITIAL_ENTRY,
  posed: null,
  work: EMPTY_WORK,
  previous: null,
};

/** « Jusqu'au bout » : la valeur de `decimals` qui veut dire « tant que ça ne tombe pas juste ». */
export const UNTIL_THE_END = 7;

const isRecordOfStrings = (v: unknown): v is Record<string, string> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string');

const isOp = (v: unknown): v is OperationSymbol => v === '+' || v === '-' || v === '×' || v === '÷';

function isWork(v: unknown): v is Work {
  if (typeof v !== 'object' || v === null) return false;
  const w = v as Record<string, unknown>;
  return (
    isRecordOfStrings(w.cells) &&
    isRecordOfStrings(w.aids) &&
    typeof w.decimalsCount === 'string' &&
    (w.commaAt === null || typeof w.commaAt === 'number') &&
    Array.isArray(w.div) &&
    w.div.every((x) => typeof x === 'string') &&
    typeof w.pending === 'string' &&
    typeof w.verify === 'string' &&
    typeof w.usedSolution === 'boolean' &&
    typeof w.solved === 'boolean'
  );
}

function isPosed(v: unknown): v is Posed {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.a === 'string' &&
    typeof p.b === 'string' &&
    isOp(p.op) &&
    (p.mode === 'euclidienne' || p.mode === 'decimale') &&
    typeof p.decimals === 'number' &&
    (p.method === 'compensation' || p.method === 'emprunt')
  );
}

function isEntry(v: unknown): v is Entry {
  return isPosed(v);
}

/** Protège contre un brouillon abîmé ou d'une ancienne version : on repart alors d'un écran neuf. */
export function isOperationsDraft(v: unknown): v is OperationsDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Record<string, unknown>;
  const previousOk =
    d.previous === null ||
    (typeof d.previous === 'object' &&
      d.previous !== null &&
      isPosed((d.previous as Record<string, unknown>).posed) &&
      isWork((d.previous as Record<string, unknown>).work));
  return d.v === 1 && isEntry(d.entry) && (d.posed === null || isPosed(d.posed)) && isWork(d.work) && previousOk;
}

/** Combien de choses l'enfant a écrites (pour décider s'il faut demander avant d'effacer). */
export function workSize(work: Work): number {
  return (
    Object.values(work.cells).filter(Boolean).length +
    Object.values(work.aids).filter(Boolean).length +
    work.div.length +
    work.pending.length +
    (work.decimalsCount ? 1 : 0) +
    (work.commaAt !== null ? 1 : 0)
  );
}

export const sameCalc = (a: Posed, b: Posed) =>
  a.a === b.a && a.b === b.b && a.op === b.op && a.mode === b.mode && a.decimals === b.decimals && a.method === b.method;
