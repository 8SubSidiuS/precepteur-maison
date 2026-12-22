'use client';

import { forwardRef, useCallback, type FocusEvent, type KeyboardEvent } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { digitFromKey } from '@/ui/dojo/azerty';

/**
 * Traduit une touche en chiffre : un vrai chiffre, ou une touche de la rangée du haut AZERTY (& é " ' ( écrivent
 * 1 2 3 4 5 sans Maj) quand l'enfant a activé cette aide. Renvoie null pour toute autre touche.
 */
export function useDigitFromKey() {
  const auto = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  const countConverted = usePrecepteurStore((s) => s.incrementAutoConvertedDigits);
  return useCallback(
    (key: string): string | null => {
      const mapped = digitFromKey(key, auto);
      if (!mapped) return null;
      if (mapped.converted) countConverted();
      return mapped.digit;
    },
    [auto, countConverted]
  );
}

/**
 * Une case à un seul chiffre. Les touches de la rangée du haut AZERTY écrivent leur chiffre sans Maj,
 * Retour arrière efface, Tab passe à la suite. `onKey` laisse la grille gérer les flèches.
 */
export const DigitCell = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onDigit: (digit: string) => void;
    onClear: () => void;
    /** Renvoie vrai quand la grille a géré la touche (flèches, virgule…). */
    onKey?: (event: KeyboardEvent<HTMLInputElement>) => boolean;
    /** Plusieurs chiffres d'un coup (collage, dictée vocale) : la grille les range case après case. */
    onDigits?: (digits: string[]) => void;
    onFocus?: (event: FocusEvent<HTMLInputElement>) => void;
    label: string;
    placeholder?: string;
    className?: string;
    /** Identifiant de la case dans la grille (pour la retrouver et lui donner le focus). */
    cellId?: string;
    tabIndex?: number;
    /** La case en cours : la prochaine à remplir. */
    current?: boolean;
    disabled?: boolean;
  }
>(function DigitCell(
  { value, onDigit, onClear, onKey, onDigits, onFocus, label, placeholder, className, cellId, tabIndex, current, disabled },
  ref
) {
  const toDigit = useDigitFromKey();

  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      aria-current={current ? 'step' : undefined}
      data-cell={cellId}
      data-current={current ? 'true' : undefined}
      placeholder={placeholder}
      tabIndex={tabIndex}
      disabled={disabled}
      value={value}
      onFocus={onFocus}
      onKeyDown={(event) => {
        if (onKey?.(event)) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === 'Backspace' || event.key === 'Delete') {
          event.preventDefault();
          onClear();
          return;
        }
        if (event.key.length !== 1) return;
        event.preventDefault();
        // Une touche tenue un peu trop longtemps répète la frappe : sans cela, un seul appui remplissait toute la ligne
        // du même chiffre (Retour arrière, lui, répète toujours).
        if (event.repeat) return;
        const digit = toDigit(event.key);
        if (digit) onDigit(digit);
      }}
      // Repli pour les claviers qui n'envoient pas de touche (dictée, clavier tactile, collage).
      onChange={(event) => {
        const text = event.target.value;
        if (!text) {
          onClear();
          return;
        }
        // Ce qui vient d'être ajouté à côté du chiffre déjà écrit : un seul chiffre, ou plusieurs d'un coup. Le curseur
        // dit où : une case touchée à gauche reçoit le chiffre AVANT l'ancien (« 72 »), pas après (« 27 »).
        const added = text.length - value.length;
        const caret = event.target.selectionStart ?? text.length;
        const inserted = value !== '' && added > 0 ? text.slice(Math.max(0, caret - added), caret) : text;
        const digits = Array.from(inserted)
          .map((char) => toDigit(char))
          .filter((d): d is string => d !== null);
        if (digits.length > 1 && onDigits) {
          onDigits(digits);
          return;
        }
        const last = digits[digits.length - 1] ?? toDigit(text.slice(-1));
        if (last) onDigit(last);
      }}
      className={cn(
        'rounded-btn border-2 text-center font-bold outline-none transition-colors focus:ring-4 focus:ring-accent/30',
        current && 'ring-4 ring-accent/40',
        className
      )}
    />
  );
});
