'use client';

/**
 * « Pas encore » + 1 indice : jamais de rouge, jamais une sanction (ambre doux).
 * Le bouton d'aide et les erreurs révèlent les mêmes indices, un par un, du plus doux au plus explicite.
 */

import { Lightbulb } from 'lucide-react';
import { useByAge } from '@/ui/age';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';

export function HintPanel({
  hints,
  shown,
  wrong,
  wrongLabel,
  helpLabel,
  preserveText = false,
}: {
  hints: string[];
  /** Nombre d'indices déjà révélés. */
  shown: number;
  /** Vrai après une réponse qui n'est pas encore la bonne. */
  wrong: boolean;
  wrongLabel?: string;
  helpLabel: string;
  preserveText?: boolean;
}) {
  const byAge = useByAge();
  if (!wrong && shown === 0) return null;
  const visible = hints.slice(0, Math.max(shown, wrong ? 1 : 0));
  const item = (hint: string, index: number) => (
    <li key={index} className="flex items-start gap-2.5 text-[1rem] leading-snug text-ink">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-hint" aria-hidden="true" />
      <span className={preserveText ? 'min-w-0 whitespace-pre-wrap break-words' : 'min-w-0'}><ReadingPassage text={hint} label="Indice" compact /></span>
    </li>
  );

  return (
    <section className="step-hint space-y-2.5 rounded-card bg-hint-soft px-4 py-3.5">
      <div data-current-hint className="space-y-1 scroll-mb-32 scroll-mt-28 lg:scroll-mb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="hint-label font-display text-[1.15rem] text-hint">
            {wrong
              ? wrongLabel ?? byAge({
                  explorateur: 'Essaie encore.',
                  aventurier: 'Pas encore. Regarde cet indice.',
                  pilote: 'Essaie encore.',
                })
              : helpLabel}
          </p>
          {hints.length > 1 && <span className="text-sm font-semibold text-ink-soft">Indice {visible.length} sur {hints.length}</span>}
        </div>
        <ul>{visible.slice(-1).map(item)}</ul>
      </div>
      {visible.length > 1 && (
        <details key={visible.length}>
          <summary className="tap cursor-pointer text-sm font-semibold text-ink">Revoir mes indices ({visible.length - 1})</summary>
          <ul className="space-y-2 pt-2">{visible.slice(0, -1).map(item)}</ul>
        </details>
      )}
    </section>
  );
}
