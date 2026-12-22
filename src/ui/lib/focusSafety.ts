'use client';

/**
 * Le focus clavier ne tombe jamais sur la page (WCAG 2.4.3, 3.2.2) : quand le bouton qu'on vient d'activer disparaît
 * (« Oui, effacer », une ligne qui change de liste, une confirmation qui se referme) ou devient inactif pendant qu'il a le focus
 * (un envoi en cours), le navigateur renvoie le focus à la page. Le lecteur d'écran se tait, et Tab repart du haut de l'écran :
 * sur une page de réglages longue comme douze écrans, le parent perd sa place.
 *
 * - `useFocusSafetyNet` : le filet commun d'une zone de contenu. Il retient quel élément avait le focus et dans quelle section il
 *   se trouvait ; si cet élément disparaît ou devient inactif, le focus va au TITRE de cette section (qui porte `tabIndex={-1}`
 *   et le dit en l'annonçant), à défaut à la zone de contenu elle-même. Un focus que l'écran a déjà placé ailleurs n'est jamais
 *   déplacé. C'est un filet : un geste qui a une vraie suite (le bouton qui avait ouvert la question, le champ suivant) donne
 *   lui-même le focus à cette suite.
 * - `useRestoreFocus` : rend le focus au bouton qui a ouvert une question de confirmation quand elle se referme.
 *
 * Même principe que `useFocusRescue` du kit (un élément retiré), étendu au bouton qui devient inactif et à la section d'origine.
 */

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** `useLayoutEffect` dans le navigateur ; côté serveur, un effet ordinaire (qui ne s'y exécute pas). */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * L'attribut que porte une section (`<section data-focus-home="<id du titre>">`) : l'identifiant de son titre, où le filet
 * ramène le focus. Le titre doit porter `tabIndex={-1}`.
 */
export const FOCUS_HOME_ATTRIBUTE = 'data-focus-home';

/** Les titres des sections qui contiennent `el` dans `root`, de la plus proche à la plus large. */
function homesOf(el: Element, root: HTMLElement): HTMLElement[] {
  const homes: HTMLElement[] = [];
  for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
    const id = node.getAttribute(FOCUS_HOME_ATTRIBUTE);
    const heading = id ? node.ownerDocument.getElementById(id) : null;
    if (heading) homes.push(heading);
  }
  return homes;
}

export function useFocusSafetyNet(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = root.current;
    if (!element || typeof MutationObserver === 'undefined') return;
    let last: { target: Element; homes: HTMLElement[] } | null = null;

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Element | null;
      last = target ? { target, homes: homesOf(target, element) } : null;
    };

    const rescue = () => {
      const home = last?.homes.find((heading) => heading.isConnected && element.contains(heading)) ?? element;
      last = null;
      if (home.isConnected) home.focus({ preventScroll: true });
    };

    const observer = new MutationObserver(() => {
      if (!last) return;
      const active = document.activeElement;
      if (!last.target.isConnected) {
        // Le focus est déjà ailleurs (l'écran l'a placé, ou le parent est parti dans la navigation) : rien à rattraper.
        if (active && active !== document.body) {
          last = null;
          return;
        }
        rescue();
        return;
      }
      // Un bouton qui devient inactif en gardant le focus : Chrome le rend à la page au rendu suivant, sans événement.
      if (last.target === active && active.matches(':disabled')) rescue();
    });
    element.addEventListener('focusin', onFocusIn);
    observer.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    return () => {
      element.removeEventListener('focusin', onFocusIn);
      observer.disconnect();
    };
  }, [root]);
}

/**
 * Le premier champ d'un formulaire : là où le focus va quand le formulaire vient de se vider de lui-même (« Ajouter », « Soumettre »).
 * Le bouton qu'on vient d'activer devient inactif (il n'y a plus rien à envoyer) : sans cela, le focus tomberait sur la page.
 */
export function focusFirstField(form: Element | null): void {
  // `preventScroll` : le premier champ est en haut du formulaire, souvent hors de l'écran quand on vient de cliquer sur son bouton, tout
  // en bas ; le focus y allait en faisant remonter la page sous les yeux du parent.
  form
    ?.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])')
    ?.focus({ preventScroll: true });
}

/**
 * Rend le focus à `target` (le bouton qui a ouvert une question de confirmation) quand la question se referme (`open` passe à
 * faux), si le focus est alors nulle part : la question a retiré le bouton qui l'avait, « Annuler » ou « Oui, … » comprise. Un
 * focus que l'écran a placé ailleurs n'est pas touché. Si `target` n'existe plus (la ligne est partie), le filet de la zone prend
 * le relais.
 */
export function useRestoreFocus(open: boolean, target: RefObject<HTMLElement | null>) {
  const wasOpen = useRef(false);
  // Un effet de mise en page, pas un effet ordinaire : il s'exécute dans la mise à jour même, AVANT l'observateur du filet de
  // sécurité. Quand la question se referme après une attente (un envoi), l'effet ordinaire arrivait plus tard, le filet avait
  // déjà ramené le focus au titre de la section, et le bouton ne le retrouvait pas.
  useBrowserLayoutEffect(() => {
    if (wasOpen.current && !open) {
      const active = document.activeElement;
      const lost = !active || active === document.body;
      if (lost && target.current?.isConnected) target.current.focus();
    }
    wasOpen.current = open;
  }, [open, target]);
}
