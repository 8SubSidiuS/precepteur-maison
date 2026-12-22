import { isIsoDay } from '../daily-life/day-clock';
import { isRecord } from '@/stores/persistedShape';

export const TRIAL_SKILLS = ['instruction', 'length'] as const;
export type TrialSkill = typeof TRIAL_SKILLS[number];
export const TRIAL_LEVELS = ['debut', 'cycle3', 'college', 'lycee'] as const;
export type TrialLevel = typeof TRIAL_LEVELS[number];
export type TrialOutcome = 'first' | 'withCue' | 'shown';

export interface WelcomeTrial {
  level: TrialLevel;
  day: string;
  first: TrialOutcome;
  review: TrialOutcome | 'declined' | null;
  useCue: boolean;
}
export type WelcomeTrials = Partial<Record<TrialSkill, WelcomeTrial>>;

export const TRIAL_LABELS = {
  instruction: { task: 'Comprendre une consigne', cue: 'Repérer le mot qui dit quoi faire' },
  length: { task: 'Comparer des longueurs', cue: 'Voir les longueurs en barres' },
} as const;

export const OUTCOME_LABELS: Record<TrialOutcome, string> = {
  first: 'Réponse trouvée avant l’indice.',
  withCue: 'Réponse trouvée après l’indice.',
  shown: 'Solution expliquée après l’essai avec indice.',
};

function isOutcome(value: unknown): value is TrialOutcome {
  return value === 'first' || value === 'withCue' || value === 'shown';
}

export function readWelcomeTrials(raw: unknown): WelcomeTrials {
  const trials: WelcomeTrials = {};
  if (!isRecord(raw)) return trials;
  for (const skill of TRIAL_SKILLS) {
    const entry = raw[skill];
    if (!isRecord(entry)) continue;
    const { level, day, first, review, useCue } = entry;
    if ((level === 'debut' || level === 'cycle3' || level === 'college' || level === 'lycee') &&
      isIsoDay(day) && isOutcome(first) && typeof useCue === 'boolean' &&
      (review === null || review === 'declined' || isOutcome(review))) {
      trials[skill] = { level, day, first, review, useCue };
    }
  }
  return trials;
}

export function reviewDue(trial: WelcomeTrial, today: string): boolean {
  return trial.first !== 'first' && trial.review === null && today > trial.day;
}
