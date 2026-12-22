/**
 * État gardé de la Conjugaison (`useToolDraft('conjugaison/verbe')`) et choix des temps selon l'âge.
 */

import type { TenseId } from '@/engines/french/conjugaison';
import type { AgeBand } from '@/stores/useProfileStore';

export interface ConjugationState {
  /** Ce qui est tapé dans la zone de saisie. */
  verbe: string;
  /** Le verbe dont on montre la conjugaison (ce qui a été validé ou reconnu). */
  affiche: string;
  temps: TenseId;
  /** Tous les temps d'un coup, au lieu d'un seul. */
  tous: boolean;
  conditionnel: boolean;
  /** Mode « je m'entraîne ». */
  entrainement: boolean;
}

export const INITIAL_STATE: ConjugationState = {
  verbe: '',
  affiche: '',
  temps: 'present',
  tous: false,
  conditionnel: false,
  entrainement: false,
};

const TENSE_IDS: readonly TenseId[] = [
  'present',
  'imparfait',
  'futur',
  'passe-compose',
  'passe-simple',
  'imperatif',
  'conditionnel',
];

export function isConjugationState(value: unknown): value is ConjugationState {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.verbe === 'string' &&
    v.verbe.length <= 60 &&
    typeof v.affiche === 'string' &&
    v.affiche.length <= 60 &&
    typeof v.temps === 'string' &&
    (TENSE_IDS as readonly string[]).includes(v.temps) &&
    typeof v.tous === 'boolean' &&
    typeof v.conditionnel === 'boolean' &&
    typeof v.entrainement === 'boolean'
  );
}

/**
 * Les temps proposés dans le choix. Le programme de 6e demande surtout le présent, l'imparfait, le futur, le passé
 * composé, le passé simple (3e personne) et l'impératif ; le conditionnel est une option. Les plus jeunes n'ont
 * que les temps vus au cycle 2.
 */
export function tensesFor(band: AgeBand, conditionnel: boolean): TenseId[] {
  if (band === 'explorateur') return ['present', 'imparfait', 'futur', 'passe-compose'];
  const base: TenseId[] = ['present', 'imparfait', 'futur', 'passe-compose', 'passe-simple', 'imperatif'];
  return conditionnel ? [...base, 'conditionnel'] : base;
}

/** L'ordre des formes à retrouver : il et ils d'abord (3e personne, ce que demande la 6e), puis les autres. */
export const PRACTICE_ORDER = [2, 5, 0, 1, 3, 4] as const;
