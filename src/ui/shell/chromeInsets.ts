'use client';

/**
 * Le focus clavier ne se cache jamais sous une barre fixe (WCAG 2.4.11).
 *
 * Sous 1024 px, l'en-tête collé en haut et la barre fixe du bas (la navigation de l'enfant, la télécommande du Mode Bulle)
 * recouvrent le bord de la fenêtre. Un navigateur fait défiler le minimum pour montrer l'élément qui prend le focus, sans
 * savoir que ces barres le recouvrent : mesuré dans Chrome à 375 × 700 sur l'outil Tables, 21 arrêts de tabulation sur 106
 * se posaient sous la barre du bas (un bouton entre 606 et 662 px sous une barre de 631 à 700 px).
 *
 * `scroll-padding` (voir `globals.css`) dit au navigateur de laisser cette place. Les hauteurs sont MESURÉES (comme celles de
 * la télécommande, voir `FocusShell`) : elles changent avec la taille du texte, l'encoche de l'écran et le passage à la ligne
 * des outils de l'en-tête. Une barre qui n'est pas affichée (`display: none` sur grand écran) mesure 0 et ne retient rien.
 */

import { useEffect, type RefObject } from 'react';

/** Marge gardée au-delà de la barre : l'anneau du focus (contour et décalage) ne touche pas la barre. */
export const CHROME_RING_MARGIN_PX = 8;

/** Valeur de `--chrome-top` ou `--chrome-bottom` pour une barre de cette hauteur ; rien à retenir pour une barre absente. */
export function chromeInset(height: number): string {
  return height > 0 ? `${Math.ceil(height) + CHROME_RING_MARGIN_PX}px` : '0px';
}

/**
 * Publie sur `<html>` la place prise par la barre du haut et celle du bas (`--chrome-top`, `--chrome-bottom`), et la retire au
 * démontage. `watch` : une valeur dont le changement fait relire les éléments (la télécommande qui apparaît ou disparaît).
 */
export function useChromeInsets(top: RefObject<HTMLElement | null>, bottom: RefObject<HTMLElement | null>, watch: unknown = null): void {
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty('--chrome-top', chromeInset(top.current?.getBoundingClientRect().height ?? 0));
      root.style.setProperty('--chrome-bottom', chromeInset(bottom.current?.getBoundingClientRect().height ?? 0));
    };
    apply();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    for (const element of [top.current, bottom.current]) if (element) observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--chrome-top');
      root.style.removeProperty('--chrome-bottom');
    };
  }, [top, bottom, watch]);
}
