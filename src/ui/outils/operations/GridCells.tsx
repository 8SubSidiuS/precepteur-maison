'use client';

import type { FocusEvent, KeyboardEvent } from 'react';
import { cn } from '@/ui/cn';
import { DigitCell } from '../DigitCell';

/** Retour d'une vérification demandée par l'enfant : juste (vert), à revoir (ambre). Jamais rouge. */
export type Tone = 'neutral' | 'ok' | 'wrong';

// Quand le cahier est plus large que l’écran, la case de droite peut être hors champ.
// Laisser la grille en place tant que la case suivante reste visible.
export function focusGridCell(cell?: HTMLElement | null) {
  if (!cell || cell.matches(':disabled')) return;
  cell.focus({ preventScroll: true });
  cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}

interface CommonProps {
  cellId: string;
  value: string;
  label: string;
  onDigit: (digit: string) => void;
  onClear: () => void;
  onDigits?: (digits: string[]) => void;
  onKey?: (event: KeyboardEvent<HTMLInputElement>) => boolean;
  onFocus?: (event: FocusEvent<HTMLInputElement>) => void;
}

/** Une case du résultat : grande, surlignée quand c'est la prochaine à remplir. */
export function ResultBox({
  tone = 'neutral',
  current,
  big,
  compact,
  className,
  ...rest
}: CommonProps & { tone?: Tone; current?: boolean; big?: boolean; compact?: boolean; className?: string }) {
  return (
    <DigitCell
      {...rest}
      placeholder="?"
      current={current}
      className={cn(
        'tap',
        compact ? 'h-12 w-11 text-xl' : big ? 'h-14 w-12 text-2xl sm:h-16 sm:w-14' : 'h-12 w-11 text-xl sm:h-14 sm:w-12',
        tone === 'ok'
          ? 'border-kelp bg-kelp-soft text-ink'
          : tone === 'wrong'
            ? 'border-hint bg-hint-soft text-ink'
            : current
              ? 'border-accent bg-accent-soft text-ink'
              : 'border-accent/40 bg-raised text-ink',
        className
      )}
    />
  );
}

/**
 * Une petite case au-dessus d'un nombre (retenue, +10…). On y accède avec la flèche Haut. Une fois la colonne
 * calculée, la petite case se barre toute seule : elle a servi.
 */
export function AidBox({
  tone = 'neutral',
  crossed,
  className,
  ...rest
}: CommonProps & { tone?: Tone; crossed?: boolean; className?: string }) {
  return (
    <DigitCell
      {...rest}
      tabIndex={-1}
      placeholder=""
      className={cn(
        // 44 px minimum (cible tactile confortable) et 1 rem au moins pour éviter le zoom automatique sur mobile.
        'tap h-11 w-11 text-base font-semibold',
        crossed
          ? 'border-line bg-bg-deep text-ink-faint line-through decoration-2'
          : tone === 'wrong'
            ? 'border-hint bg-hint-soft text-ink'
            : rest.value
              ? 'border-wax bg-wax-soft text-ink'
              : 'border-dashed border-line/75 bg-bg/45 text-ink-faint',
        className
      )}
    />
  );
}
