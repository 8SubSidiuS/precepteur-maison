'use client';

/**
 * Enregistrement discret du journal des séances : de petits crochets appelés depuis les flux de
 * l'enfant (mission, étape, Défi Flash, leçon, Permis PC, énergie). Aucun ne change ce que l'enfant voit
 * ni ne peut le gêner : une erreur d'enregistrement est avalée (voir `recordJournal`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { EnergyCheckinState } from '@/engines/data-intelligence/context-vector-ct';
import type { IntraStepScaffoldingCran } from '@/engines/scaffolding-6e/fading-4-stages';
import type { JournalCran, JournalEnergy, JournalSubject } from '@/stores/journalEvents';
import type { FlashEvidenceScope } from '@/stores/learningEvidence';
import { recordJournal } from '@/stores/useJournalStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { createStepProbe, createWorkTimer, type StepProbe } from './probe';

const CRAN_NUMBER: Record<IntraStepScaffoldingCran, JournalCran> = { E1: 1, E2: 2, E3: 3, E4: 4 };

/* ---------- Minutes travaillées ---------- */

/**
 * Compte les minutes pendant que `active` est vrai et que l'onglet est visible. `flush` enregistre les
 * minutes accumulées (une seule ligne `mn`) ; il est aussi appelé tout seul à la fermeture de l'écran,
 * pour ne rien perdre quand l'enfant fait « Pause » en cours de route.
 */
export function useWorkSitting(subject: JournalSubject | null, active: boolean): () => void {
  const [timer] = useState(() => createWorkTimer());
  const subjectRef = useRef(subject);
  useEffect(() => {
    subjectRef.current = subject;
  }, [subject]);

  const flush = useCallback(() => {
    const minutes = timer.flushMinutes();
    if (minutes >= 1) recordJournal({ k: 'mn', s: subjectRef.current, v: minutes });
  }, [timer]);

  useEffect(() => {
    if (!active) {
      timer.pause();
      return;
    }
    // L'enfant quitte sa place sans passer par « Pause » (il ferme l'onglet, le couvercle, l'application de la tablette) : la page
    // se cache, puis il n'est plus certain qu'elle revienne ou qu'elle ferme proprement (un onglet fermé ou un processus arrêté n'exécute
    // pas le démontage). Les minutes déjà travaillées sont donc gardées dès qu'elle se cache.
    const sync = () => {
      if (document.visibilityState === 'visible') {
        timer.start();
        return;
      }
      timer.pause();
      flush();
    };
    const leave = () => {
      timer.pause();
      flush();
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pagehide', leave);
      timer.pause();
    };
  }, [active, timer, flush]);

  // Fermeture de l'écran (Pause, retour à la base) : les minutes déjà travaillées sont gardées.
  useEffect(() => flush, [flush]);

  return flush;
}

/* ---------- Mission ---------- */

/**
 * Mission démarrée (une fois, jamais à la reprise d'une mission commencée) et minutes travaillées.
 * `started` passe à vrai quand l'enfant quitte l'écran de départ ; `ended` à l'arrivée (les minutes sont alors gardées).
 * La mission « bouclée » n'est PAS enregistrée ici : voir `recordMissionEnded`.
 */
export function useMissionJournal(params: {
  subject: JournalSubject;
  started: boolean;
  resumed: boolean;
  ended: boolean;
}): void {
  const { subject, started, resumed, ended } = params;
  const flush = useWorkSitting(subject, started && !ended);
  const sentStart = useRef(false);
  const sentEnd = useRef(false);

  useEffect(() => {
    if (!started || sentStart.current) return;
    sentStart.current = true;
    if (!resumed) recordJournal({ k: 'ms', s: subject });
  }, [started, resumed, subject]);

  useEffect(() => {
    if (!ended || sentEnd.current) return;
    sentEnd.current = true;
    flush();
  }, [ended, flush]);
}

/**
 * Mission bouclée (étapes + Défi Flash). À appeler UNE fois, au moment où le Défi Flash vient d'être réussi, au même
 * endroit que le décompte de la soirée (`MissionFlow`) : un Défi Flash déjà réussi est mémorisé avec la progression de
 * l'enfant, donc une page rechargée, une mission rouverte ou un deuxième passage devant l'écran d'arrivée ne passent
 * plus par là. (Enregistrer à l'arrivée, avec une mémoire de la visite en cours, comptait la mission une 2e fois dès
 * que la page était rechargée, et la faisait apparaître deux fois dans le journal des parents.)
 */
export function recordMissionEnded(subject: JournalSubject): void {
  recordJournal({ k: 'me', s: subject });
}

/* ---------- Étape ---------- */

export interface StepJournal extends Omit<StepProbe, 'finish'> {
  /** À appeler quand l'étape est réussie : `hints` = indices vus, `planB` = plan de l'étape. */
  finish: (input: { hints: number; planB: boolean }) => void;
}

/** Observe une étape (une instance par étape : `StepView` est remonté à chaque étape). */
export function useStepJournal(subject: JournalSubject): StepJournal {
  const [probe] = useState(() => createStepProbe(subject));

  // Les touches de la télécommande pressées PENDANT l'étape (celle qui restait active d'avant ne compte pas).
  useEffect(
    () =>
      usePrecepteurStore.subscribe((state, previous) => {
        const trigger = state.lastRemoteTrigger;
        if (trigger && trigger !== previous.lastRemoteTrigger) probe.remote(trigger.key);
      }),
    [probe]
  );

  const [journal] = useState<StepJournal>(() => ({
    composed: probe.composed,
    value: probe.value,
    listening: probe.listening,
    error: probe.error,
    help: probe.help,
    remote: probe.remote,
    finish: ({ hints, planB }) => {
      // Lire le réglage et sa provenance à la fin de l'étape. Un cran inconnu compte comme E4
      // (aide maximale), comme dans le moteur ; cette observation ne retire aucune aide.
      const state = usePrecepteurStore.getState();
      const cran = CRAN_NUMBER[state.activeIntraStepCran] ?? 4;
      const event = probe.finish({ hints, cran, planB });
      if (event) recordJournal(event.k === 'st' ? { ...event, cs: state.cranSemantics } : event);
    },
  }));
  return journal;
}

/* ---------- Défi Flash ---------- */

/** Réussite du Défi Flash : `firstTry` est vrai si l'enfant n'a eu aucune erreur avant. */
export function recordFlashPassed(subject: JournalSubject, firstTry: boolean, scope: FlashEvidenceScope = 'legacy-unverified'): void {
  recordJournal({ k: 'fl', s: subject, f: firstTry, scope });
}

/* ---------- Leçon ---------- */

/** Leçon terminée (une fois par passage à la fin) et minutes travaillées. */
export function useLessonJournal(subject: JournalSubject, finished: boolean): void {
  const flush = useWorkSitting(subject, !finished);
  const sent = useRef(false);
  useEffect(() => {
    if (!finished || sent.current) return;
    sent.current = true;
    recordJournal({ k: 'le', s: subject });
    flush();
  }, [finished, subject, flush]);
}

/* ---------- Permis PC, énergie ---------- */

/** Une compétence du Permis PC vient d'être validée pour la première fois. */
export function recordSkillValidated(skillId: string): void {
  recordJournal({ k: 'dj', sk: skillId });
}

const ENERGY_LEVEL: Record<Exclude<EnergyCheckinState, 'INFERRED_AUTO'>, JournalEnergy> = {
  SUMMIT_HIGH: 'haute',
  CRUISE_MEDIUM: 'moyenne',
  BIVOUAC_LOW: 'basse',
};

/** L'enfant a déclaré son énergie du soir. */
export function recordEnergyDeclared(energy: EnergyCheckinState): void {
  if (energy === 'INFERRED_AUTO') return;
  recordJournal({ k: 'en', v: ENERGY_LEVEL[energy] });
}
