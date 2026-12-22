'use client';

/**
 * Les retours de l'étape, juste sous le champ de réponse (là où l'enfant regarde) et annoncés doucement (aria-live) :
 * pause anti-clic-réflexe, rappel d'une réponse vide, « Pas encore » + indice, aide demandée.
 * Jamais de rouge : l'erreur est un indice. Le conteneur est repéré par `feedbackRef` : après une validation,
 * l'écran l'amène dans la zone visible (sans saut) si besoin.
 */

import type { Ref } from 'react';
import { Button } from '@/ui/kit';
import { HintPanel } from './HintPanel';

export function StepFeedback({
  feedbackRef,
  paused,
  reminder,
  emptyMessage,
  canPick,
  hints,
  shownHints,
  wrong,
  wrongLabel,
  helpLabel,
  preserveText = false,
  correctionMessage,
  onKeepForAdult,
}: {
  /** Pour `scrollIntoView` après une validation. */
  feedbackRef: Ref<HTMLDivElement>;
  paused: boolean;
  /** Rappel doux quand la réponse est vide ou garde un trou. */
  reminder: 'empty' | 'hole' | null;
  emptyMessage?: string;
  /** Devoir saisi : la réponse s'écrit, elle ne se choisit pas parmi des étiquettes. */
  canPick: boolean;
  hints: string[];
  shownHints: number;
  wrong: boolean;
  wrongLabel?: string;
  helpLabel: string;
  preserveText?: boolean;
  /** Verdict du corrigé parent, calculé localement sans dévoiler la réponse attendue. */
  correctionMessage?: string;
  onKeepForAdult?: () => void;
}) {
  const empty = canPick
    ? 'Choisis une étiquette ou écris ta réponse, puis valide.'
    : 'Écris ta réponse, puis valide.';
  return (
    // La marge de défilement dégage l'en-tête collant (haut) et la télécommande (bas).
    // Vide, il garde son rôle de zone annoncée mais n'ajoute aucun espace entre le champ et les étiquettes.
    <div ref={feedbackRef} aria-live="polite" className="scroll-mb-32 scroll-mt-28 space-y-3 empty:m-0">
      {paused ? (
        <p className="rounded-card bg-accent-soft px-4 py-3 text-[0.98rem] text-ink">
          Relis la consigne. Tu pourras valider dans un instant.
        </p>
      ) : null}
      {reminder ? (
        <p className="rounded-card bg-hint-soft px-4 py-3 text-[0.98rem] text-ink">
          {reminder === 'empty' ? (emptyMessage ?? empty) : 'Choisis un mot pour compléter ta phrase.'}
        </p>
      ) : null}
      {correctionMessage ? (
        <div className="space-y-2 rounded-card bg-hint-soft px-4 py-3 text-[0.98rem] text-ink">
          <p>{correctionMessage}</p>
          {onKeepForAdult ? (
            <Button variant="ghost" size="sm" onClick={onKeepForAdult}>Garder pour un adulte</Button>
          ) : null}
        </div>
      ) : null}
      <HintPanel hints={hints} shown={shownHints} wrong={wrong} wrongLabel={wrongLabel} helpLabel={helpLabel} preserveText={preserveText} />
    </div>
  );
}
