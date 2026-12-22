'use client';

/**
 * Le bluff du Mode Détective, tel que l'enfant le voit :
 * - `live` : la phrase du compagnon, sans rien révéler ;
 * - `caught` : bien vu, le passage faux est surligné ;
 * - `reveal` : l'enfant l'a laissé passer, révélation douce en `bg-hint-soft` (jamais une sanction).
 */

import { Search } from 'lucide-react';
import { FicheDuJeu } from '@/ui/hors-piste/FicheDuJeu';
import type { Bluff } from './bluff';

export type BluffState = 'live' | 'caught' | 'reveal';

function QuoteWithSpan({ bluff, marked }: { bluff: Bluff; marked: boolean }) {
  const at = bluff.text.indexOf(bluff.span);
  if (!marked || at === -1) return <>{bluff.text}</>;
  return (
    <>
      {bluff.text.slice(0, at)}
      <mark className="rounded-md bg-hint-soft px-1 font-semibold text-ink underline decoration-hint decoration-2 underline-offset-4">
        {bluff.span}
      </mark>
      {bluff.text.slice(at + bluff.span.length)}
    </>
  );
}

export function BluffNote({
  bluff,
  state,
  speaker,
  onHover,
  className,
}: {
  bluff: Bluff;
  state: BluffState;
  /** Nom du compagnon qui « parle ». */
  speaker: string;
  onHover?: (hovering: boolean) => void;
  className?: string;
}) {
  const marked = state === 'caught' || state === 'reveal';
  return (
    <div className={className}>
      <blockquote
        className="rounded-card border border-dashed border-line bg-surface/70 px-3.5 py-2.5 text-[0.95rem] leading-relaxed text-ink"
        onPointerEnter={() => onHover?.(true)}
        onPointerLeave={() => onHover?.(false)}
      >
        <span className="font-semibold text-ink-soft">{speaker} ajoute : </span>
        <span>
          «&nbsp;
          <QuoteWithSpan bluff={bluff} marked={marked} />
          &nbsp;»
        </span>
      </blockquote>

      {bluff.sourceExcerpt && <FicheDuJeu texte={bluff.sourceExcerpt} />}

      {/* La zone vive est toujours là, avant son texte (créée avec lui, il ne serait pas annoncé) ; vide, elle ne prend aucune place. */}
      <div role="status" aria-live="polite" className="empty:sr-only">
        {state === 'caught' ? (
          <p className="mt-2 flex items-start gap-2 rounded-card bg-kelp-soft px-3 py-2 text-[0.9rem] text-ink">
            <Search className="mt-0.5 size-4 shrink-0 text-kelp" aria-hidden="true" />
            <span>
              <strong>Bien vu, détective !</strong> C’était un bluff glissé exprès. {bluff.fact}
            </span>
          </p>
        ) : null}

        {state === 'reveal' ? (
          <p className="mt-2 rounded-card bg-hint-soft px-3.5 py-2.5 text-[0.92rem] text-ink">
            <strong>C’était un bluff !</strong> J’avais glissé un faux détail exprès. {bluff.fact}
          </p>
        ) : null}
      </div>
    </div>
  );
}
