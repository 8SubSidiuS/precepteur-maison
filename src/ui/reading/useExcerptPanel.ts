'use client';

import { useLayoutEffect, useRef } from 'react';

/** Un seul mouvement après un choix, jamais au fil de la frappe ou de la sélection.
 * La zone de travail peut défiler indépendamment de la fenêtre entre les deux barres. */
export function revealExcerpt(target: HTMLElement) {
  const available = Math.min(
    target.closest('main')?.clientHeight || window.innerHeight,
    window.visualViewport?.height ?? window.innerHeight,
  );
  target.scrollIntoView?.({ block: target.getBoundingClientRect().height + 40 > available ? 'start' : 'nearest' });
}

export function useExcerptPanel(open: boolean, capture?: object | null) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (open && panel.current) revealExcerpt(panel.current);
  }, [open]);
  useLayoutEffect(() => {
    if (!capture) return;
    const result = panel.current?.querySelector<HTMLElement>('[data-excerpt-result]');
    if (result) {
      result.focus({ preventScroll: true });
      revealExcerpt(result);
    }
  }, [capture]);
  return panel;
}
