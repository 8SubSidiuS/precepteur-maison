import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { FlashValidation15sItem } from '@/engines/scaffolding-6e/flash-validation-15s';
import type { FlashOptionView } from './derive';

/**
 * Ce qu'un format renvoie quand l'enfant répond. L'orchestrateur le traduit en appel au moteur
 * (`evaluateFlashValidation15sAttempt`), seul juge de la réponse.
 */
export type FlashAnswer =
  /** Une carte-réponse choisie. */
  | { kind: 'option'; optionId: string }
  /** La vue a reconnu la bonne zone / les bons mots (segment, mots-clés). */
  | { kind: 'right' }
  /** La vue a reconnu une mauvaise zone / de mauvais mots. */
  | { kind: 'wrong' }
  /** Réponse dictée à voix haute. */
  | { kind: 'speech'; transcript: string; selectedWords?: true };

export interface FormatViewProps {
  challenge: FlashValidation15sItem;
  mission: SlicedHomeworkMission;
  /** Question nettoyée (sans préfixe technique ni emoji). */
  prompt: string;
  options: FlashOptionView[];
  /** Clés déjà essayées sans succès : on les grise doucement, on ne les efface jamais. */
  tried: ReadonlySet<string>;
  /** Vrai pendant la pause douce : on ne peut pas répondre. */
  locked: boolean;
  onAnswer: (answer: FlashAnswer, triedKeys?: string[]) => void;
}
