'use client';

import type { ReactNode } from 'react';
import { Kbd } from '@/ui/kit';
import { cn } from '@/ui/cn';

/**
 * Grande carte-réponse du Défi Flash. Une réponse déjà essayée devient ambre doux
 * (« Pas celle-là ») : jamais de rouge, jamais retirée, pour que l'enfant ne perde rien.
 */
export function AnswerButton({
  index,
  icon,
  children,
  tried,
  disabled,
  onClick,
  className,
  tone = 'accent',
  label,
}: {
  index?: number;
  icon?: ReactNode;
  children: ReactNode;
  tried?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  tone?: 'accent' | 'lilac' | 'cap';
  /** Texte continu du choix : les repères de lettres ne doivent pas fractionner son nom accessible. */
  label?: string;
}) {
  const hover = {
    accent: 'hover:border-accent hover:bg-accent-soft/60',
    lilac: 'hover:border-lilac hover:bg-lilac-soft',
    cap: 'hover:border-cap hover:bg-cap-soft',
  }[tone];
  return (
    <button
      type="button"
      aria-label={label ? `${label}${tried ? '. Pas celle-là, essaie une autre.' : ''}` : undefined}
      onClick={onClick}
      disabled={disabled || tried}
      className={cn(
        'flash-answer tap group flex w-full cursor-pointer items-start gap-3 rounded-btn border-2 px-4 py-3.5 text-left transition-colors',
        'disabled:cursor-not-allowed',
        tried ? 'border-hint/40 bg-hint-soft text-ink-soft' : cn('border-line bg-raised text-ink shadow-soft', hover),
        className
      )}
    >
      {icon ? (
        <span
          className={cn(
            'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full [&>svg]:size-5',
            tried ? 'bg-hint/15 text-hint' : 'bg-accent-soft text-accent-deep dark:text-accent'
          )}
        >
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block text-[1.02rem] font-medium leading-snug">{children}</span>
        {tried ? <span className="mt-1 block text-[0.78rem] font-semibold text-hint">Pas celle-là, essaie une autre.</span> : null}
      </span>
      {index !== undefined && !tried ? <Kbd className="mt-1 hidden shrink-0 sm:inline-flex">{index + 1}</Kbd> : null}
    </button>
  );
}
