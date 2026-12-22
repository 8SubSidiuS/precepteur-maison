import { ArrowRight } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/ui/cn';

type Motif = 'radio' | 'embarquement' | 'atelier' | 'odyssee' | 'bureau' | 'fiche' | 'traverse' | 'observe' | 'allume' | 'accoste' | 'table-de-quart' | 'pont-ferry';
const ECLAIRAGE_DU_PORT = new Set<Motif>(['radio', 'embarquement', 'atelier', 'bureau', 'table-de-quart', 'pont-ferry']);

/** Les paysages du port suivent le thème. Les planches imprimées gardent leurs couleurs de papier. */
export function Illustration({ motif, className }: { motif: Motif; className?: string }) {
  const fichier = `/illustrations/gouache-v1/jeu-${motif}`;
  const eclairage = {
    '--jour': `url(${fichier}.webp)`,
    '--soir': ECLAIRAGE_DU_PORT.has(motif) ? `url(${fichier}-nuit.webp)` : 'var(--jour)',
  } as CSSProperties;

  return (
    <span
      aria-hidden="true"
      data-illustration={motif}
      style={eclairage}
      className={cn('dojo-planche pointer-events-none block w-full select-none rounded-btn bg-cover bg-center', className)}
    />
  );
}

/**
 * Repère visuel 1 → 2 → 3 d'un mini-jeu : permet à un enfant de comprendre la mécanique
 * en un coup d'œil avant même de lire un paragraphe. Double codage : numéro encerclé + flèche + geste court.
 */
export function GameSteps({
  steps,
  activeStep,
  className,
}: {
  steps: readonly ReactNode[];
  /** Étape en cours (0, 1, 2…) quand le jeu avance par phases. */
  activeStep?: number;
  className?: string;
}) {
  return (
    <ol
      aria-label="Étapes du geste"
      className={cn('flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.86rem] leading-snug', className)}
    >
      {steps.map((step, i) => {
        const isCurrent = activeStep === i;
        const isDone = activeStep !== undefined && i < activeStep;
        return (
          <li key={i} aria-current={isCurrent ? 'step' : undefined} className="flex items-center gap-2">
            {i > 0 ? <ArrowRight className="size-3.5 shrink-0 text-ink-faint" aria-hidden="true" /> : null}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-chip border px-2.5 py-1',
                isCurrent
                  ? 'border-accent bg-accent-soft font-semibold text-ink'
                  : isDone
                    ? 'border-kelp/40 bg-kelp-soft text-ink'
                    : 'border-line/80 bg-surface text-ink-soft'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.75rem] font-bold',
                  isCurrent
                    ? 'bg-accent text-on-accent'
                    : isDone
                      ? 'bg-kelp text-raised'
                      : 'bg-bg-deep text-ink'
                )}
              >
                {i + 1}
              </span>
              <span>{step}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
