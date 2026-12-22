'use client';

/**
 * Le champ où l'enfant écrit son calcul. Elle peut y taper (« 12 : 4 », « 3 x 4 », « (146 - 3,5) ÷ 3,75 ») ou y poser
 * des pastilles et des signes d'un clic : le texte s'insère là où est le curseur, avec les espaces qu'il faut.
 */

import type { RefObject } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { AzertyInput } from '../shared';

/** Le texte après avoir inséré `token` à la place de la sélection, et où mettre le curseur. */
export function insertToken(value: string, start: number, end: number, token: string): { next: string; caret: number } {
  const before = value.slice(0, start).trimEnd();
  const after = value.slice(end).trimStart();
  const last = before.slice(-1);
  let left: string;
  let inserted: string;
  if (/^[+−×÷]$/.test(token)) {
    left = before === '' ? '' : `${before} `;
    inserted = `${token} `;
  } else if (token === ')') {
    left = before;
    inserted = ')';
  } else if (token === '(') {
    left = before === '' || last === '(' ? before : /[\d)]/.test(last) ? `${before} × ` : `${before} `;
    inserted = '(';
  } else {
    left = before === '' || last === '(' ? before : `${before} `;
    inserted = token;
  }
  const glued = inserted.endsWith(' ') || token === '(' || after.startsWith(')');
  const tail = after === '' ? '' : glued ? after : ` ${after}`;
  return { next: `${left}${inserted}${tail}`, caret: left.length + inserted.length };
}

/** Efface le dernier signe ou nombre écrit. */
export function eraseLast(value: string): string {
  const trimmed = value.trimEnd();
  if (trimmed === '') return '';
  // Un nombre entier ou un signe à la fois, pas un seul chiffre.
  const match = /(\d[\d,.  ]*|[+−×÷()\-:x*/])\s*$/.exec(trimmed);
  return match ? trimmed.slice(0, match.index).trimEnd() : trimmed.slice(0, -1);
}

export function ExpressionField({
  value,
  onValueChange,
  label,
  wrapRef,
  onEnter,
}: {
  value: string;
  onValueChange: (next: string) => void;
  label: string;
  wrapRef: RefObject<HTMLDivElement | null>;
  onEnter?: () => void;
}) {
  const auto = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  return (
    <div ref={wrapRef}>
      <AzertyInput
        value={value}
        onValueChange={onValueChange}
        aria-label={label}
        placeholder="par exemple (12 + 3) × 4"
        autoComplete="off"
        spellCheck={false}
        maxLength={160}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && onEnter) {
            event.preventDefault();
            onEnter();
            return;
          }
          // Avec les chiffres du haut sans Maj, la touche « - » écrit 6 : le moins vient du pavé numérique ou du bouton −.
          if (event.key === '-' && (event.code === 'NumpadSubtract' || !auto) && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            const input = event.currentTarget;
            const start = input.selectionStart ?? value.length;
            const end = input.selectionEnd ?? value.length;
            const { next, caret } = insertToken(value, start, end, '−');
            onValueChange(next);
            window.requestAnimationFrame(() => input.setSelectionRange(caret, caret));
          }
        }}
        className="tap w-full text-center font-display text-xl"
      />
    </div>
  );
}

/** Insère un morceau de calcul là où est le curseur du champ, puis remet le curseur dedans. */
export function insertInto(wrap: HTMLElement | null, value: string, token: string, onValueChange: (next: string) => void) {
  const input = wrap?.querySelector('input') ?? null;
  const start = input?.selectionStart ?? value.length;
  const end = input?.selectionEnd ?? value.length;
  const { next, caret } = insertToken(value, start, end, token);
  onValueChange(next);
  if (input) {
    window.requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  }
}
