'use client';

/**
 * Les étiquettes (« briques magnétiques ») : un clic pour la poser dans la réponse, les touches 1/2/3 aussi.
 * En duel (F3), deux choix A/B : un seul clic suffit pour répondre.
 */

import { Check } from 'lucide-react';
import { cn } from '@/ui/cn';
import { Kbd } from '@/ui/kit';
import { shortcutKey } from './useStepShortcuts';

export function Bricks({
  bricks,
  picked,
  onPick,
  showShortcuts,
  hitboxPx,
  duel,
  disabled,
  emphasized,
  label,
}: {
  bricks: string[];
  picked: string | null;
  onPick: (brick: string) => void;
  showShortcuts: boolean;
  hitboxPx: number;
  duel: boolean;
  disabled: boolean;
  /** Mode cordée : les étiquettes sont mises en avant. */
  emphasized: boolean;
  label: string;
}) {
  return (
    <div data-step-choices="" role="group" tabIndex={-1} aria-label={label} className={cn('flex flex-wrap gap-2.5 rounded-btn', duel && 'grid grid-cols-1 sm:grid-cols-2')}>
      {bricks.map((brick, index) => {
        const selected = picked === brick;
        const shortcut = showShortcuts ? shortcutKey(index) : undefined;
        return (
          <button
            key={brick}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            aria-keyshortcuts={shortcut}
            onClick={(event) => {
              onPick(brick);
              // Au clic souris, on rend le focus à la page : Entrée valide alors la réponse (au clavier, le focus reste).
              if (event.detail > 0) event.currentTarget.blur();
            }}
            style={{ minHeight: hitboxPx, minWidth: hitboxPx }}
            className={cn(
              'btn-thick relative inline-flex min-w-0 max-w-full cursor-pointer items-center justify-center gap-2.5 rounded-btn border-2 bg-raised px-5 py-2 text-[1.08rem] font-semibold text-ink [--btn-depth:var(--c-line)] disabled:cursor-not-allowed disabled:opacity-50',
              selected ? 'border-accent bg-accent-soft' : 'border-line hover:border-ink-faint',
              emphasized && !selected && 'ring-2 ring-accent/40',
              duel && 'min-h-[4rem] text-[1.2rem]'
            )}
          >
            {duel ? (
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-accent-soft font-display text-[0.95rem] text-accent-deep">
                {index === 0 ? 'A' : 'B'}
              </span>
            ) : null}
            <span>{brick}</span>
            {/* Le numéro de touche ne fait pas partie du nombre ou de la fraction. */}
            {shortcut ? <Kbd aria-hidden="true" className="text-[0.72rem] max-sm:hidden">{shortcut}</Kbd> : null}
            {/* La coche ne change ni la largeur du choix ni la place de ses voisins. */}
            {selected && <Check className="absolute -top-2 right-1 size-5 rounded-full bg-accent p-0.5 text-on-accent" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
