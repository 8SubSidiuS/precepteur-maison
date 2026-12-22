import type { MonoconsigneStep } from '@/ai/schemas/monoconsigne.schema';
import type { Suggestion } from '@/shared/correction';
import type { Bluff } from './bluff';
import type { OwnCheck } from './selfcheck';

/** Ce que l'écran d'une étape remonte quand la réponse est juste (ou, pour un devoir saisi, simplement notée). */
export interface ValidatedStep {
  step: MonoconsigneStep;
  /** La ligne propre pour le cahier (« 1) Périmètre : … = 146 m. »). */
  line: string;
  /** La trace du raisonnement de l'enfant, pour les parents. */
  draft: string;
  hadErrors: boolean;
  /** Codex a reconnu une formulation juste, absente du corrigé. */
  codex?: Suggestion;
  /** L'essai que cette réponse remplace, pour reconnaître un progrès. */
  previousAnswer?: string;
  disputedErrors?: number;
  paperResult?: { status: import('@/shared/paper').PaperFeedback['status']; improved: boolean };
  /** Le bluff montré pendant l'étape (et s'il a été attrapé), sinon `null`. */
  bluff: { bluff: Bluff; caught: boolean } | null;
  /**
   * Réponse enregistrée sans verdict immédiat. L’indice local reste disponible
   * si la relecture de cette réponse n’est pas autorisée ou échoue.
   */
  noted?: { answer: string; instruction?: string; check: OwnCheck } | null;
  /** Correspondance au corrigé parent, ou réponse gardée sans verdict pour une relecture adulte. */
  parentCorrection?: 'matched' | 'adult-review';
}
