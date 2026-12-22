'use client';

/**
 * Raccourcis et focus de la rencontre, partagés avec les autres parcours de l'enfant (leçons, dossiers du
 * Détective, fin de mission).
 *
 * Les chiffres se lisent sur la touche PHYSIQUE (`event.code`) : sur un clavier AZERTY, la rangée du haut
 * écrit « & é " » sans Maj, mais `Digit1`, `Digit2`… restent les mêmes. Aucun raccourci ne s'active pendant
 * la saisie dans un champ.
 *
 * Trois outils pour qu'un écran se pilote au clavier sans perdre l'enfant :
 * - `useEnterKey` : Entrée valide l'action principale de l'écran ;
 * - `useFocusOnMount` : à l'arrivée sur un écran, le focus va sur son titre (ou son action principale) ;
 * - `useFocusRescue` : quand le bouton qui avait le focus disparaît (étape suivante), le focus ne tombe pas
 *   sur la page : il revient au cadre de l'écran.
 */

import { useEffect, useRef, type RefObject } from 'react';

function isField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/** Un bouton, un lien… : Entrée l'active déjà tout seul, on ne le double pas. */
const ACTION =
  'a[href], button, summary, [role="button"], [role="radio"], [role="switch"], [role="checkbox"], [role="tab"], [role="menuitem"]';

function isAction(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el?.closest?.(ACTION));
}

/**
 * Une feuille (respiration, ajout d'un devoir…) est ouverte par-dessus l'écran : Entrée, les chiffres et les flèches lui
 * appartiennent. Un raccourci d'écran (étiquettes 1 à 5, vrai ou piège aux flèches) ne doit pas agir sur ce qui est derrière.
 */
export function isSheetOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

/**
 * Rien de cliquable ni de saisissable n'a le focus : la page, ou un ancrage de lecture que l'écran a lui-même focalisé (le titre
 * d'une étape, le contenu). Un raccourci d'écran (Entrée qui valide) peut alors agir ; sur un bouton, un lien ou un champ, il
 * laisse faire la touche.
 */
export function isIdleKeyTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || el === document.body) return true;
  return el.hasAttribute?.('data-step-title') === true || el.id === 'contenu';
}

const DIGIT = /^(?:Digit|Numpad)([1-9])$/;

/** 1, 2, 3… choisissent la 1re, 2e, 3e option (une touche tenue ne compte qu'une fois). */
export function useChoiceKeys(count: number, onPick: (index: number) => void, enabled = true) {
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Une touche tenue (événement répété) est un seul geste : un seul choix, un seul son de démonstration.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isField(event.target)) return;
      const match = DIGIT.exec(event.code);
      if (!match) return;
      const index = Number(match[1]) - 1;
      if (index < count) {
        event.preventDefault();
        pickRef.current(index);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [count, enabled]);
}

/**
 * Entrée valide l'action principale de l'écran. Elle laisse faire :
 * - un bouton ou un lien qui a le focus (Entrée l'active déjà) ;
 * - un champ de saisie (Entrée y valide le formulaire, ou ajoute une ligne dans un champ multiligne) ;
 * - une feuille ouverte par-dessus l'écran ;
 * - une touche tenue enfoncée (pas de répétition : un seul geste, une seule action).
 * À afficher avec `hint="Entrée"` sur le bouton qu'elle déclenche (seulement quand il est actif).
 */
export function useEnterKey(onEnter: () => void, enabled = true) {
  const enterRef = useRef(onEnter);
  useEffect(() => {
    enterRef.current = onEnter;
  });

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isField(event.target) || isAction(event.target) || isSheetOpen()) return;
      event.preventDefault();
      enterRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

/**
 * Place le focus sur le titre (ou l'action principale) d'un écran à son arrivée. Le titre porte
 * `tabIndex={-1}` : on peut le focaliser sans le mettre dans l'ordre de tabulation (la CSS masque
 * déjà le contour d'un titre focalisé). `preventScroll` : l'écran garde sa position.
 */
export function useFocusOnMount<T extends HTMLElement>(enabled = true): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: true });
  }, [enabled]);
  return ref;
}

/**
 * Filet de sécurité : si l'élément qui avait le focus dans un cadre (`tabIndex={-1}`) disparaît — le bouton
 * « Suivant » d'une étape remplacé par l'étape suivante —, le focus ne retombe pas sur la page : il va au
 * cadre. Défini avec la feuille du kit (qui s'en sert aussi) ; un focus déjà placé ailleurs n'est jamais déplacé.
 */
export { useFocusRescue } from '@/ui/kit/Controls';
