'use client';

import { useLayoutEffect, useRef } from 'react';
import { isSheetOpen, useEnterKey } from '@/ui/bienvenue/keys';

function visibleArea() {
  const style = getComputedStyle(document.documentElement);
  const top = parseFloat(style.getPropertyValue('--chrome-top')) || 0;
  const bottom = window.innerHeight - (parseFloat(style.getPropertyValue('--chrome-bottom')) || 0);
  return { top, bottom };
}

/** Chaque question remplace la précédente dans le même écran, parfois après
 * l'animation de sortie. Remonter au montage, jamais à chaque choix ou indice.
 * Le titre présente la première question, sauf si celle-ci resterait hors champ. */
export function usePracticeStart<T extends HTMLElement>(questionIndex?: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const target = ref.current;
    if (!target || isSheetOpen()) return;
    if (questionIndex !== undefined) {
      // En paysage ou en gros caractères, l'en-tête peut occuper tout l'écran.
      const { top, bottom } = visibleArea();
      const box = target.getBoundingClientRect();
      if (box.bottom + window.scrollY > bottom || box.top + window.scrollY > bottom - (bottom - top) / 3) {
        target.focus({ preventScroll: true });
        target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
        return;
      }
      if (questionIndex === 0) return;
    }
    target.focus({ preventScroll: true });
    target.closest('main')?.scrollTo?.({ top: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [questionIndex]);
  return ref;
}

/** Inclure les actions de reprise lorsqu’elles tiennent avec le retour.
 * Pour une réponse longue, démarrer au début de l’explication. */
export function revealPracticeResult(result: HTMLElement) {
  const { top, bottom } = visibleArea();
  const box = result.getBoundingClientRect();
  if (!isSheetOpen() && (box.top < top || box.bottom > bottom)) {
    result.scrollIntoView?.({ block: box.height > bottom - top ? 'start' : 'nearest', behavior: 'instant' });
  }
  return { top, bottom };
}

/** Au nouvel essai, montrer l'indice avec le champ si possible.
 * Sur un écran très bas, la saisie garde la priorité. */
export function focusRetry(field: HTMLInputElement | HTMLTextAreaElement | null) {
  if (!field || isSheetOpen()) return;
  field.focus({ preventScroll: true });
  const area = field.closest<HTMLElement>('[data-retry-area]');
  const { top, bottom } = visibleArea();
  revealPracticeResult(area && area.getBoundingClientRect().height <= bottom - top ? area : field);
}

/** La carte mémo peut séparer l’explication de « Suivante » de toute une
 * hauteur d’écran. Donner la priorité au début de la correction et garder
 * Entrée disponible même quand le bouton est encore sous la fenêtre. */
export function usePracticeResult(solved: boolean) {
  const resultRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const result = resultRef.current;
    const next = nextRef.current;
    if (!solved || !result || !next || isSheetOpen()) return;
    const { top, bottom } = revealPracticeResult(result);
    const button = next.getBoundingClientRect();
    const target = button.top >= top && button.bottom <= bottom ? next : result;
    target.focus({ preventScroll: true });
  }, [solved]);
  useEnterKey(() => {
    if (document.activeElement === resultRef.current) nextRef.current?.click();
  }, solved);
  return { nextRef, resultRef };
}
