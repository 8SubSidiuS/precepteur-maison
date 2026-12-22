'use client';

import { useEffect, type KeyboardEvent as KeyEvent, type RefObject } from 'react';
import { isSheetOpen } from '@/ui/bienvenue/keys';

/** Le rail et le bandeau coexistent. N'ouvrir que la recherche visible,
 * sans interrompre une saisie ni ouvrir de deuxième fenêtre. */
export function useFinderShortcut(trigger: RefObject<HTMLButtonElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    function find(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey || event.altKey
        || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      const button = trigger.current;
      if (!button?.getClientRects().length || button.closest('[inert]') || isSheetOpen()) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable],[role="textbox"]')) return;
      event.preventDefault();
      button.focus({ preventScroll: true });
      button.click();
    }
    window.addEventListener('keydown', find);
    return () => window.removeEventListener('keydown', find);
  }, [enabled, trigger]);
}

/** Laisser les raccourcis visibles tant que l’enfant n’a pas touché le champ. */
export function focusSearchOnOpen() {
  return typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)').matches;
}

/** Garder de vrais liens (Tab, Entrée, nouvel onglet). Les flèches ne
 * déclenchent jamais un choix, même si les résultats changent. */
export function browseResults(event: KeyEvent<HTMLElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey
    || event.metaKey || event.shiftKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const root = event.currentTarget;
  const input = root.querySelector<HTMLInputElement>('input[type=search]');
  const choices = Array.from(root.querySelectorAll<HTMLElement>('a[href], [data-finder-choice]'));
  const index = choices.indexOf(event.target as HTMLElement);
  if (!input || !choices.length || (index === -1 && event.target !== input)) return;
  event.preventDefault();
  const next = event.key === 'ArrowDown' ? index + 1 : (index === -1 ? choices.length : index) - 1;
  (choices[next] ?? input).focus();
}
