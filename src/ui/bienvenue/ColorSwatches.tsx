'use client';

/**
 * Les 5 couleurs préférées (lagon, corail, menthe, lilas, soleil) en pastilles rondes.
 * Sert au compagnon (rencontre, Mon compagnon) et à la couleur de l'interface.
 * Le choix se voit tout de suite : la pastille choisie reçoit un anneau épais, pas une coche.
 */

import { navigateRadios } from '@/ui/kit/Controls';
import type { AccentId } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { ACCENT_CHOICES } from './catalog';

export function ColorSwatches({
  value,
  onChange,
  label,
  className,
}: {
  value: AccentId;
  onChange: (id: AccentId) => void;
  label: string;
  className?: string;
}) {
  const play = useUiSound();
  return (
    <div role="radiogroup" onKeyDown={navigateRadios} aria-label={label} className={cn('flex flex-wrap gap-2 sm:gap-3', className)}>
      {ACCENT_CHOICES.map((choice) => {
        const selected = choice.id === value;
        return (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            aria-label={choice.label}
            onClick={() => {
              play('pick');
              onChange(choice.id);
            }}
            className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-btn p-1.5"
          >
            <span
              className={cn(
                'block size-14 rounded-full transition-transform duration-150',
                choice.swatch,
                selected
                  ? 'scale-105 ring-4 ring-ink ring-offset-2 ring-offset-bg'
                  : 'ring-1 ring-line group-hover:scale-105'
              )}
            />
            <span className={cn('text-[0.8rem]', selected ? 'font-semibold text-ink' : 'text-ink-soft')}>
              {choice.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
