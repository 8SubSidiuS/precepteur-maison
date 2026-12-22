import type { MouseEvent } from 'react';

/** Le scroll-padding de la page réserve les deux barres fixes. Si la zone est
 * plus haute que l'écran, privilégier son début (la question ou la correction). */
export function revealPanel(panel: HTMLElement, focus?: HTMLElement | null) {
  if (!panel.isConnected || panel.closest('[inert]')) return;
  const style = getComputedStyle(document.documentElement);
  const top = parseFloat(style.getPropertyValue('--chrome-top')) || 0;
  const bottom = (window.visualViewport?.height ?? window.innerHeight)
    - (parseFloat(style.getPropertyValue('--chrome-bottom')) || 0);
  const rect = panel.getBoundingClientRect();
  if (rect.top < top || rect.bottom > bottom) {
    panel.scrollIntoView?.({ block: rect.height > bottom - top ? 'start' : 'nearest', behavior: 'instant' });
  }
  if (focus) {
    const target = focus.getBoundingClientRect();
    // Une zone qui tient en entier sera visible après le défilement, même
    // si le navigateur n’a pas encore recalculé la position du bouton.
    const visible = (panel.contains(focus) && rect.height <= bottom - top)
      || (target.top >= top && target.bottom <= bottom);
    (visible ? focus : panel).focus({ preventScroll: true });
  }
}

/** Seulement à l’ouverture demandée, jamais quand « Annuler » rétablit une fiche. */
export function revealOnOpen(event: MouseEvent<HTMLElement>) {
  const panel = event.currentTarget.closest('details');
  if (!panel || panel.open) return;
  requestAnimationFrame(() => { if (panel.open) revealPanel(panel); });
}
