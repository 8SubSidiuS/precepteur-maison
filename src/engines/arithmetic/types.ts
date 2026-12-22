/** Types communs aux quatre opérations posées. */

export type OperationSymbol = '+' | '-' | '×' | '÷';

/** Une opération qu'on ne peut pas poser, avec une phrase douce pour l'enfant. */
export interface PlanFailure {
  ok: false;
  code: 'resultat-negatif' | 'division-par-zero' | 'decimaux-euclidienne' | 'operande';
  message: string;
}

export type PlanResult<T> = { ok: true; plan: T } | PlanFailure;

export type CellStatus = 'ok' | 'wrong' | 'empty';
/** Une petite case (retenue…) : juste, à revoir, ou attendue mais vide. Jamais une sanction. */
export type AidStatus = 'ok' | 'wrong' | 'missing' | 'extra';

/** Ce qu'une vérification dit à l'enfant, en douceur. */
export interface CheckSummary {
  /** Toutes les cases demandées sont remplies. */
  complete: boolean;
  /** Tout est juste. */
  correct: boolean;
  /** La première case à revoir, dans l'ordre où l'enfant calcule (null si rien à revoir). */
  firstWrong: string | null;
  /** La prochaine case vide, dans l'ordre du calcul (null si tout est rempli). */
  nextEmpty: string | null;
  /** Un indice qui montre où regarder, sans donner la réponse. */
  hint: string;
}
