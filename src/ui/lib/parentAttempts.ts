/**
 * Les codes parent faux de suite, et l'attente qui s'ensuit. Partagé par la porte de l'Espace Parents (le pavé) et par
 * « Réglages › Code parent » (le code actuel) : les deux comptent dans le même total, sinon le second formulaire servait à
 * essayer des codes sans limite.
 *
 * Cinq essais libres. Au cinquième code faux de suite, une attente de 30 secondes ; chaque nouveau code faux la double (1 min,
 * 2 min, 4 min) jusqu'à 5 minutes. Un code juste remet tout à zéro. Le compte est gardé dans `localStorage` : recharger la
 * page ou ouvrir un autre onglet ne le remet pas à zéro. (Ce n'est pas un coffre-fort : effacer les données du site l'efface,
 * comme le code lui-même. Il retient un enfant qui devine, pas quelqu'un qui connaît l'appareil.)
 *
 * Fonctions pures autour d'un stockage ; un stockage absent ou refusé ne bloque jamais le parent (aucune attente, aucun compte).
 */

export const PARENT_ATTEMPTS_KEY = 'precepteur-parent-attempts';
/** Codes faux de suite permis avant la première attente. */
export const FREE_WRONG_CODES = 5;
export const FIRST_WAIT_MS = 30_000;
export const MAX_WAIT_MS = 5 * 60_000;
/** Des codes faux vieux de plus d'un jour ne comptent plus (un code oublié il y a une semaine n'est pas une devinette en cours). */
const FORGET_AFTER_MS = 24 * 60 * 60_000;

interface Attempts {
  /** Codes faux de suite. */
  fails: number;
  /** Instant avant lequel aucun essai n'est accepté ; 0 : aucune attente. */
  until: number;
  /** Instant du dernier code faux. */
  at: number;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** L'attente (en millisecondes) que mérite ce nombre de codes faux de suite : 0 jusqu'à cinq, puis 30 s doublées, 5 min au plus. */
export function waitAfter(fails: number): number {
  if (fails < FREE_WRONG_CODES) return 0;
  return Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** (fails - FREE_WRONG_CODES));
}

function read(): Attempts | null {
  try {
    const raw = storage()?.getItem(PARENT_ATTEMPTS_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Attempts> | null;
    if (!value || typeof value !== 'object') return null;
    const { fails, until, at } = value;
    if (typeof fails !== 'number' || !Number.isFinite(fails) || fails < 1) return null;
    return {
      fails: Math.floor(fails),
      until: typeof until === 'number' && Number.isFinite(until) ? until : 0,
      at: typeof at === 'number' && Number.isFinite(at) ? at : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Le temps qu'il reste à attendre, en millisecondes (0 : on peut essayer). Jamais plus que l'attente que mérite le compte : une
 * horloge remise en arrière ne transforme pas 30 secondes en une heure.
 */
export function remainingWaitMs(now: number = Date.now()): number {
  const attempts = read();
  if (!attempts) return 0;
  return Math.max(0, Math.min(attempts.until - now, waitAfter(attempts.fails)));
}

export interface WrongCodeOutcome {
  /** Codes faux de suite, celui-ci compris. */
  fails: number;
  /** Attente imposée à partir de maintenant (0 : encore des essais libres). */
  waitMs: number;
}

/** Un code faux de plus : le compte monte, et l'attente est posée dès le cinquième. */
export function recordWrongCode(now: number = Date.now()): WrongCodeOutcome {
  const before = read();
  const stale = before !== null && before.until <= now && now - before.at > FORGET_AFTER_MS;
  const fails = (before && !stale ? before.fails : 0) + 1;
  const waitMs = waitAfter(fails);
  try {
    const next: Attempts = { fails, until: waitMs > 0 ? now + waitMs : 0, at: now };
    storage()?.setItem(PARENT_ATTEMPTS_KEY, JSON.stringify(next));
  } catch {
    // stockage refusé : pas de mémoire des essais, donc pas d'attente (mieux qu'un parent enfermé dehors)
    return { fails, waitMs: 0 };
  }
  return { fails, waitMs };
}

/** Le bon code a été saisi : plus aucun code faux de suite. */
export function clearWrongCodes(): void {
  try {
    storage()?.removeItem(PARENT_ATTEMPTS_KEY);
  } catch {
    // stockage refusé : rien à effacer
  }
}

/** « 30 secondes », « 1 minute », « 2 minutes » : l'attente dite en toutes lettres (arrondie à la seconde supérieure). */
export function waitLabel(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds >= 60 && seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} ${minutes > 1 ? 'minutes' : 'minute'}`;
  }
  if (seconds > 60) return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
  return `${seconds} ${seconds > 1 ? 'secondes' : 'seconde'}`;
}

/** Ce que vaut un code saisi : accepté, faux (encore des essais libres), ou une attente à respecter. */
export type ParentCodeVerdict = { kind: 'accepted' } | { kind: 'wrong' } | { kind: 'wait'; waitMs: number };

/**
 * Juge un code parent saisi contre le code de l'appareil, avec le même compte de codes faux partout : la porte de l'Espace Parents
 * et les gestes de l'espace enfant qui demandent le code (ranger ou supprimer des leçons). Sans attente en cours, un code juste
 * remet le compte à zéro ; un code faux le fait monter. Aucun code enregistré (`expected` vide) : aucun code n'est juste.
 */
export function judgeParentCode(pin: string, expected: string | null | undefined): ParentCodeVerdict {
  const left = remainingWaitMs();
  if (left > 0) return { kind: 'wait', waitMs: left };
  if (expected && pin === expected) {
    clearWrongCodes();
    return { kind: 'accepted' };
  }
  const { waitMs } = recordWrongCode();
  return waitMs > 0 ? { kind: 'wait', waitMs } : { kind: 'wrong' };
}
