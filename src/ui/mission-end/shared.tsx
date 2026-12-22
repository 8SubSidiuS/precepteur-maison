'use client';

/** Petits outils communs aux écrans de fin de mission (clavier, focus, lecture vocale). */

import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { DICTATION_ERROR_TEXT, useDictation, type DictationError } from '@/ui/lib/speech';

/** Vrai si la touche part d'un champ de saisie : on n'intercepte alors aucun raccourci. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  return (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.tagName === 'SELECT' ||
    element.isContentEditable
  );
}

/**
 * Vrai si une fenêtre modale (respiration, ambiance…) est ouverte par-dessus l'écran.
 * `scope` : l'élément qui écoute ; une modale qui le contient ne le bloque pas
 * (ex. la question éclair affichée dans sa propre feuille).
 */
export function isModalOpen(scope?: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false;
  const modal = document.querySelector('[role="dialog"][aria-modal="true"]');
  if (!modal) return false;
  return !(scope && modal.contains(scope));
}

/**
 * Choix rapides aux touches 1, 2, 3… Sur un clavier AZERTY, la rangée du haut donne
 * `& é " ' (` sans Maj : on les lit comme des chiffres.
 */
export function useChoiceHotkeys(
  count: number,
  onPick: (index: number) => void,
  enabled = true,
  scope?: RefObject<HTMLElement | null>
) {
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!enabled || count < 1) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Une touche tenue (événement répété) est un seul geste : un seul choix (sinon un mot choisi se défait, se refait…).
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || isModalOpen(scope?.current)) return;
      if (event.target instanceof Element && event.target.closest('[data-study-document]')) return;
      const digit = Number(translateAzertyTopRowToDigit(event.key).translatedChar);
      if (!Number.isInteger(digit) || digit < 1 || digit > count) return;
      event.preventDefault();
      pickRef.current(digit - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [count, enabled, scope]);
}

/**
 * Après un clic à la souris ou au trackpad, le bouton rend le focus : la barre Espace
 * reste alors disponible pour la page (sinon elle « re-cliquerait » le bouton).
 * Un clic au clavier (detail = 0) garde son focus.
 */
export function releaseFocusAfterPointer(event: MouseEvent<HTMLElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

/** Délai entre l'arrêt du micro et la remise du texte : la dernière syllabe arrive parfois juste après l'arrêt. */
const SETTLE_MS = 650;

/**
 * Dictée « un clic pour parler, un clic pour finir » (plus facile au trackpad que de maintenir
 * une touche). Quand l'enfant arrête, le texte entendu est remis à `onCommit` après un court délai :
 * la dernière syllabe arrive parfois juste après l'arrêt du micro.
 *
 * Ces mots ne se perdent jamais pendant ce délai :
 * - relancer le micro les remet d'abord à `onCommit` (le démarrage efface la dictée précédente), sauf avec
 *   `commitOnRestart: false` (une réponse à juger, comme le secret d'ouvreuse : on recommence, on ne l'envoie pas) ;
 * - `takePending()` rend ce qui a été entendu (micro encore ouvert compris, il est alors coupé) pour l'écran qui
 *   s'apprête à partir avec ce que l'enfant a écrit, sans attendre la minuterie.
 */
export function useDictationCommit(onCommit: (text: string) => void, options: { commitOnRestart?: boolean } = {}) {
  const { commitOnRestart = true } = options;
  const dictation = useDictation();
  const [heardNothing, setHeardNothing] = useState(false);
  const commitRef = useRef(onCommit);
  const transcriptRef = useRef('');
  const wasListening = useRef(false);
  const settleTimer = useRef<number | null>(null);

  useEffect(() => {
    commitRef.current = onCommit;
    transcriptRef.current = dictation.transcript;
  });

  const clearSettle = useCallback(() => {
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = null;
  }, []);

  // L'écran se ferme : plus personne à qui remettre le texte. (Pas de nettoyage à chaque changement d'écoute : la relance
  // du micro ne doit pas annuler la remise, voir `toggle`.)
  useEffect(() => clearSettle, [clearSettle]);

  useEffect(() => {
    if (dictation.listening) {
      wasListening.current = true;
      return;
    }
    if (!wasListening.current) return;
    wasListening.current = false;
    clearSettle();
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      const heard = transcriptRef.current.trim();
      if (heard) {
        setHeardNothing(false);
        commitRef.current(heard);
      } else {
        setHeardNothing(true);
      }
    }, SETTLE_MS);
  }, [dictation.listening, clearSettle]);

  const { start, stop, listening } = dictation;

  const takePending = useCallback((): string => {
    if (listening) {
      // Le micro est encore ouvert : ce qui a été entendu jusque-là part avec l'écran, et la remise tardive n'a plus lieu.
      wasListening.current = false;
      stop();
      clearSettle();
      return transcriptRef.current.trim();
    }
    if (settleTimer.current === null) return '';
    clearSettle();
    return transcriptRef.current.trim();
  }, [listening, stop, clearSettle]);

  const toggle = useCallback(() => {
    setHeardNothing(false);
    if (listening) {
      stop();
      return;
    }
    // Relance dans les instants qui suivent l'arrêt : le démarrage efface la dictée précédente, ses mots sont remis avant.
    const pending = takePending();
    if (pending && commitOnRestart) commitRef.current(pending);
    start();
  }, [listening, stop, start, takePending, commitOnRestart]);

  // Un micro refusé ou une dictée impossible n'est pas un silence : on dit pourquoi (et le repli), jamais « rien entendu ».
  // Une erreur arrivée après quelques mots déjà entendus ne s'affiche pas : ces mots sont posés, rien n'est perdu.
  const error = dictation.error && dictation.transcript.trim() === '' ? dictation.error : null;

  return {
    supported: dictation.supported,
    listening,
    transcript: dictation.transcript,
    heardNothing: heardNothing && error === null,
    error,
    toggle,
    takePending,
  };
}

/**
 * La phrase pour l'enfant quand la dictée échoue (micro refusé, pas de micro, pas de réseau), avec le repli de CET écran :
 * `write` quand un champ attend sa phrase, `choose` quand il ne reste que des mots à choisir.
 */
export function dictationErrorLine(error: DictationError, fallback: 'write' | 'choose'): string {
  if (fallback === 'write') return DICTATION_ERROR_TEXT[error];
  return error === 'denied'
    ? 'Le micro n’est pas autorisé. Un adulte peut l’autoriser dans les réglages du navigateur ; en attendant, choisis tes mots.'
    : 'La dictée ne marche pas pour l’instant. Choisis tes mots à la place.';
}
