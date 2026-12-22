'use client';

/**
 * Régulation de la fatigue du soir (Tome 5, D7).
 * - La soirée est comptée en minutes (jamais affichées à l'enfant) et envoyées au store chaque minute.
 * - Fin de micro-sprint : une « Pause mouvement 60 s » ignorable, proposée quand l'enfant n'est pas en pleine frappe.
 * - Effondrement de la réserve : « atterrissage rapide » (assistance maximale), proposé une seule fois.
 * Les compteurs vivent hors React pour survivre au passage d'une mission à la suivante, et sont rangés par enfant.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';

const MINUTE_MS = 60_000;
/** Au-delà de cette absence, une nouvelle soirée commence (le compteur repart de zéro). */
const NEW_EVENING_GAP_MS = 45 * MINUTE_MS;

interface Evening {
  minutes: number;
  lastBeatMs: number;
  lastBreakAtMinute: number;
  landingShown: boolean;
  /** La dernière durée envoyée au régulateur par cette horloge (`null` : pas encore envoyée). */
  pushed: number | null;
}

/**
 * Une soirée par enfant : quand un frère ou une sœur prend la suite sur le même ordinateur, le temps déjà travaillé
 * par l'autre ne lui revient pas (ni sa pause mouvement, ni son « atterrissage rapide »).
 */
const evenings = new Map<string, Evening>();

function currentEvening(): Evening {
  const key = useFamilyStore.getState().activeProfileId ?? 'sans-profil';
  let evening = evenings.get(key);
  if (!evening) {
    evening = { minutes: 0, lastBeatMs: 0, lastBreakAtMinute: 0, landingShown: false, pushed: null };
    evenings.set(key, evening);
  }
  return evening;
}

/**
 * Quelqu'un d'autre a posé une durée dans le régulateur (le simulateur du Laboratoire, qui annonce agir sur la séance en
 * cours) : l'horloge repart de cette durée, au lieu de la remplacer par son propre compte à la minute suivante ou à l'ouverture
 * de la mission suivante. Une durée à zéro n'est pas un choix : c'est la mémoire d'un profil qu'on vient d'ouvrir ou de rouvrir
 * (le compte de l'enfant, lui, est conservé hors du store).
 */
function adoptDurationSetElsewhere(evening: Evening): void {
  const stored = usePrecepteurStore.getState().elapsedSessionMinutes;
  if (evening.pushed === null || stored === evening.pushed || !(stored > 0)) return;
  evening.minutes = stored;
  // Une durée plus courte que la dernière pause : le repère de pause repart avec elle, sinon la prochaine pause n'arriverait jamais.
  if (evening.lastBreakAtMinute > stored) evening.lastBreakAtMinute = 0;
}

/**
 * Un battement de l'horloge. Une absence de plus de 45 minutes ouvre une NOUVELLE soirée, à chaque battement et non au seul
 * montage de l'écran : un onglet laissé ouvert toute la nuit reprenait sinon à « 31 minutes de travail » le lendemain matin, et
 * le régulateur proposait aussitôt une pause ou la fin de soirée en douceur. `tick` : une minute de plus vient d'être travaillée.
 */
function beat(tick: boolean): void {
  const evening = currentEvening();
  const now = Date.now();
  if (evening.lastBeatMs === 0 || now - evening.lastBeatMs > NEW_EVENING_GAP_MS) {
    evening.minutes = 0;
    evening.lastBreakAtMinute = 0;
    evening.landingShown = false;
  } else {
    adoptDurationSetElsewhere(evening);
    if (tick) evening.minutes += 1;
  }
  evening.lastBeatMs = now;
  evening.pushed = evening.minutes;
  usePrecepteurStore.getState().updateSessionElapsedMinutes(evening.minutes);
}

/** Compte les minutes de soirée (onglet visible) et les envoie au régulateur chaque minute. */
export function useEveningClock(): void {
  useEffect(() => {
    beat(false);
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      beat(true);
    }, MINUTE_MS);
    // L'onglet redevient visible après une longue absence : la nouvelle soirée commence tout de suite, sans attendre la minute suivante.
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}

/**
 * Le temps passé sur CETTE mission, en minutes entières, onglet visible seulement : un onglet resté ouvert en arrière-plan
 * ou une pause goûter ne sont pas du travail. Il alimente la durée de la bandelette du professeur (« temps de travail
 * effectif ») et le temps de soirée gagné. Aucune minuterie : seuls les changements de visibilité sont écoutés.
 */
export function useWorkedMinutes(): () => number {
  const clock = useRef<{ ms: number; since: number | null }>({ ms: 0, since: Date.now() });
  useEffect(() => {
    const state = clock.current;
    const onVisibility = () => {
      const now = Date.now();
      if (document.visibilityState === 'hidden') {
        if (state.since !== null) {
          state.ms += now - state.since;
          state.since = null;
        }
      } else if (state.since === null) {
        state.since = now;
      }
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  return useCallback(() => {
    const state = clock.current;
    const running = state.since === null ? 0 : Date.now() - state.since;
    return Math.round((state.ms + running) / 60_000);
  }, []);
}

export function useFatigueGate({ busy }: { busy: boolean }) {
  const decision = usePrecepteurStore((s) => s.eveningFatigueDecision);
  const [breakPending, setBreakPending] = useState(false);
  const [landingPending, setLandingPending] = useState(false);
  const [landing, setLanding] = useState(false);

  useEffect(() => {
    if (
      decision.action === 'TRIGGER_60S_MOVEMENT_BREAK' &&
      decision.elapsedMinutes - currentEvening().lastBreakAtMinute >= decision.recommendedSprintCapMinutes
    ) {
      setBreakPending(true);
    }
    if (decision.action === 'TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING' && !currentEvening().landingShown) {
      setLandingPending(true);
    }
  }, [decision]);

  const closeBreak = useCallback(() => {
    currentEvening().lastBreakAtMinute = usePrecepteurStore.getState().eveningFatigueDecision.elapsedMinutes;
    setBreakPending(false);
  }, []);

  const acceptLanding = useCallback(() => {
    currentEvening().landingShown = true;
    setLandingPending(false);
    setLanding(true);
  }, []);

  const landingOpen = landingPending && !busy;
  return {
    breakOpen: breakPending && !busy && !landingOpen && !landing,
    closeBreak,
    proposal: decision.movementBreakProposal,
    landingOpen,
    acceptLanding,
    landing,
  };
}
