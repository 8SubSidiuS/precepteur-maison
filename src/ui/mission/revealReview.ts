import type { MouseEvent } from 'react';

/** À l’ouverture volontaire (clic ou clavier), garder le titre et son contenu
 * ensemble. Ne jamais défiler au montage du rappel après une erreur. */
export function revealReview(event: MouseEvent<HTMLElement>) {
  const panel = event.currentTarget.closest('details');
  if (!panel || panel.open) return;
  revealOpenReview(panel);
}

// Pour un document chargé à la demande, mesurer après le rendu de la figure.
export function revealOpenReview(panel: HTMLDetailsElement) {
  requestAnimationFrame(() => {
    if (!panel.isConnected || !panel.open || panel.closest('[inert]')) return;
    const rect = panel.getBoundingClientRect();
    const header = panel.closest('.focus-shell')?.querySelector('[data-barre="haut"]');
    const top = header?.getBoundingClientRect().bottom ?? 0;
    const height = window.visualViewport?.height ?? window.innerHeight;
    if (rect.top >= top && rect.bottom <= height) return;
    panel.scrollIntoView?.({ block: rect.height > height - top ? 'start' : 'nearest', behavior: 'instant' });
  });
}
