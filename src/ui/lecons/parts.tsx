'use client';

/**
 * Petites pièces communes aux temps d'une leçon : titre qui reçoit le focus, retour d'une
 * réponse (« Bien vu » ou « Presque » + indice, jamais de rouge).
 */

import { Check, Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { cn } from '@/ui/cn';
import { Eyebrow } from '@/ui/kit';
import { usePracticeStart } from './practiceFocus';

/**
 * À passer en `className` à une bulle du compagnon (`CompanionSays`) : sur un petit écran ou en texte agrandi, la bulle
 * descend sous le compagnon dès qu'elle aurait moins de 13 rem de large, au lieu de laisser son bouton « Lis-moi »
 * dépasser de l'écran. (Le défaut est dans la bulle du kit, qui reste côte à côte quelle que soit la place.)
 */
export const WRAPPING_SPEECH = 'flex-wrap [&>div:last-child]:basis-[13rem]';

/** Titre d'un temps : le focus clavier / lecteur d'écran y arrive quand l'écran change. */
export function StageHeading({
  eyebrow,
  title,
  compact = false,
  action,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  compact?: boolean;
  action?: ReactNode;
}) {
  const ref = usePracticeStart<HTMLHeadingElement>();
  return (
    <header className={cn(compact ? 'flex flex-wrap items-center justify-between gap-2' : 'space-y-1.5')}>
      <div className={cn('min-w-0', compact ? 'flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5' : 'space-y-1.5')}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2
          ref={ref}
          tabIndex={-1}
          className={cn(
            'text-ink outline-none',
            compact ? 'text-[1.25rem] leading-tight sm:text-[1.45rem]' : 'text-[1.7rem] sm:text-[2rem]'
          )}
        >
          {title}
        </h2>
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </header>
  );
}

/**
 * Retour sur une réponse. « ok » = vert doux ; « hint » = ambre doux (« Presque… » + indice).
 * Annoncé aux lecteurs d'écran, jamais rouge, jamais accompagné d'un son d'échec.
 */
export function Feedback({
  tone,
  title,
  children,
  className,
}: {
  tone: 'ok' | 'hint';
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-start gap-3 rounded-card border px-4 py-3',
        tone === 'ok' ? 'border-kelp/30 bg-kelp-soft' : 'border-hint/30 bg-hint-soft',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-surface [&>svg]:size-5',
          tone === 'ok' ? 'bg-kelp' : 'bg-hint'
        )}
      >
        {tone === 'ok' ? <Check strokeWidth={3} /> : <Lightbulb />}
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="font-semibold text-ink">{title}</p>
        {children ? <div className="reading text-[0.98rem] leading-relaxed text-ink-soft">{children}</div> : null}
      </div>
    </div>
  );
}

/** Touches 1-5, y compris sans Maj sur un clavier AZERTY, → index de proposition. */
export function choiceIndexFromKey(key: string): number | null {
  const { translatedChar } = translateAzertyTopRowToDigit(key);
  return /^[1-5]$/.test(translatedChar) ? Number(translatedChar) - 1 : null;
}
