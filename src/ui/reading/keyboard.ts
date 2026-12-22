import type { KeyboardEvent } from 'react';

/** Garde les commandes de lecture dans leur panneau, sans empêcher les gestes natifs des contrôles. */
export function containReadingKeys(event: KeyboardEvent<HTMLElement>): void {
  if (['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
    || /^(?:Digit|Numpad)[1-9]$/.test(event.code) || /^[1-9]$/.test(event.key) || /^F[1-6]$/.test(event.key)) event.stopPropagation();
}
