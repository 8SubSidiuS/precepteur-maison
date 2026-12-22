'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Filet de sécurité du focus pour un contrôle qui devient inactif PENDANT qu'il a le focus : « Annuler » une fois le dernier
 * geste défait, « Un tout de plus » à sa limite, « Ligne suivante » sur la dernière ligne, « Choisir 3 » une fois le nombre rangé.
 *
 * `useFocusRescue` (le kit) ne voit que les éléments retirés de la page. Un bouton `disabled` y reste, mais le navigateur ne
 * peut plus lui donner les touches : il renvoie le focus à la page (Chrome, au rendu suivant, sans événement), le lecteur
 * d'écran se tait et Tab repart du haut de l'écran. Ici, le focus va à `root` (qui doit porter `tabIndex={-1}`), comme pour
 * un élément retiré. Un focus que l'écran a déjà placé ailleurs n'est jamais déplacé.
 *
 * Au moment où l'observateur est appelé, le contrôle inactif est encore `document.activeElement` : c'est ce qui permet
 * de le reconnaître sans suivre tous les focus.
 */
export function useDisabledFocusRescue(root: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    const element = root.current;
    if (!enabled || !element || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active === element || !element.contains(active)) return;
      if (!active.matches(':disabled')) return;
      element.focus({ preventScroll: true });
    });
    observer.observe(element, { attributes: true, attributeFilter: ['disabled'], subtree: true });
    return () => observer.disconnect();
  }, [root, enabled]);
}
