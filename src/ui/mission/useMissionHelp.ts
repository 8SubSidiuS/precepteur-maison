'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';

/** Chercher le morceau utile dans le défilement du devoir, entre les deux
 * barres. Si tout est déjà visible, garder le texte exactement à sa place. */
function reveal(start: HTMLElement, end: HTMLElement, priority: HTMLElement) {
  const main = start.closest('main');
  if (!main) return;
  const frame = main.getBoundingClientRect();
  const top = Math.max(0, frame.top);
  const bottom = Math.min(window.innerHeight, frame.bottom);
  const first = start.getBoundingClientRect().top;
  const last = end.getBoundingClientRect().bottom;
  if (first >= top && last <= bottom) return;
  // Conserver l'amorce avec les choix si possible. À très grande taille de
  // texte, laisser la priorité à l'aide demandée, sans sauter sa première ligne.
  const target = last - first <= bottom - top - 24 ? start : priority;
  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

/** Une demande explicite, une seule prise de focus. Une modification du
 * brouillon, une relecture ou le passage à l’étape suivante ne la rejoue pas. */
export function useMissionHelp(answer: RefObject<HTMLDivElement | null>) {
  const material = useRef<HTMLDivElement>(null);
  const request = usePrecepteurStore(s => s.lastRemoteTrigger);
  const previous = useRef(request);

  function showAnswer() {
    const area = answer.current;
    if (!area || area.closest('[inert]')) return;
    area.focus({ preventScroll: true });
    const actions = area.querySelector<HTMLElement>('[data-step-actions]');
    reveal(area, actions ?? area, area);
  }

  // Un retour depuis l’indice ne choisit jamais de réponse. Présenter
  // toutes les options ensemble et laisser Tab entrer dans le groupe.
  function showChoices() {
    const area = answer.current;
    const choices = area?.querySelector<HTMLElement>('[data-step-choices]');
    if (!area || !choices || area.closest('[inert]')) return;
    choices.focus({ preventScroll: true });
    const actions = area.querySelector<HTMLElement>('[data-step-actions]');
    const end = actions && choices.getBoundingClientRect().bottom <= actions.getBoundingClientRect().top
      ? actions : choices;
    reveal(choices.parentElement ?? choices, end, choices);
  }

  function showValidation() {
    // Une seule fois, quand le premier choix fait apparaître Valider.
    const area = answer.current;
    requestAnimationFrame(() => {
      if (!area?.isConnected || area.closest('[inert]')) return;
      const actions = area.querySelector<HTMLElement>('[data-step-actions]');
      if (actions && actions.getBoundingClientRect().bottom > (area.closest('main')?.getBoundingClientRect().bottom ?? window.innerHeight)) {
        actions.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
      }
    });
  }

  useEffect(() => {
    if (previous.current === request) return;
    previous.current = request;
    const key = request?.key;
    if (key !== 'F1' && key !== 'F2' && key !== 'F3' && key !== 'F4') return;
    // La feuille « Mes aides » doit avoir rendu le focus et libéré la page.
    const frame = requestAnimationFrame(() => {
      const area = answer.current;
      if (!area || area.closest('[inert]')) return;
      if (key === 'F1') {
        // Le compagnon remplace l'ancienne phrase après son fondu. Le cadre,
        // lui, reste en place. Ne pas interrompre une saisie au clavier.
        const step = area.parentElement;
        if (step) {
          if (!area.contains(document.activeElement)) step.focus({ preventScroll: true });
          const instruction = step.querySelector<HTMLElement>('[data-step-title]') ?? step;
          reveal(step, instruction, step);
        }
        return;
      }
      if (key === 'F2') {
        const visual = material.current;
        if (!visual) return;
        visual.focus({ preventScroll: true });
        const actions = area.querySelector<HTMLElement>('[data-step-actions]');
        const together = visual.getBoundingClientRect().right <= area.getBoundingClientRect().left;
        reveal(visual, together && actions ? actions : visual, visual);
        return;
      }
      const choices = area.querySelector<HTMLElement>('[data-step-choices]');
      const actions = area.querySelector<HTMLElement>('[data-step-actions]');
      // F3 au clavier conserve le curseur d’un brouillon en cours.
      if (!area.contains(document.activeElement) || !document.activeElement?.matches('input,textarea')) {
        (choices ?? area).focus({ preventScroll: true });
      }
      // Garder le début de la réponse à côté des étiquettes, même si les
      // commandes qui suivent doivent passer sous le bord de l'écran.
      reveal(area, choices ?? actions ?? area, choices?.parentElement ?? area);
    });
    return () => cancelAnimationFrame(frame);
  }, [answer, request]);

  return { material, showAnswer, showChoices, showValidation };
}
