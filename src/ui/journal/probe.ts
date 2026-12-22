/**
 * Sondes du journal des séances (logique pure, horloge injectée : testable sans navigateur).
 *
 * `createStepProbe` observe UNE étape, de son ouverture à sa réussite, et en tire un événement compact :
 * le temps avant la 1re action, les erreurs, les aides demandées, le mode de réponse, le plan A ou B.
 * Elle ne retient jamais ce que l'enfant écrit : seulement qu'il a écrit, cliqué une étiquette ou parlé.
 *
 * `createWorkTimer` compte les minutes réellement passées sur un travail (onglet visible).
 */

import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import type { JournalCran, JournalEventBody, JournalMode, JournalSubject } from '@/stores/journalEvents';

type Clock = () => number;

/** Au-delà, un temps avant la 1re action n'a plus de sens (l'enfant a quitté sa place) : on le plafonne. */
export const MAX_LATENCY_MS = 5 * 60_000;
const MAX_STEP_SECONDS = 10 * 60;
/** Une séance de travail ne compte pas plus de 90 minutes d'une traite (onglet laissé ouvert). */
export const MAX_SITTING_MINUTES = 90;

export interface StepProbe {
  /** Réponse composée d'un clic ou d'une phrase rangée (étiquette, « Dire mon idée ») : `text` est ce qui est posé dans le champ. */
  composed: (mode: Exclude<JournalMode, 'clavier'>, text: string) => void;
  /** Le contenu du champ a changé : si ce n'est pas ce qui vient d'être composé, c'est de la frappe au clavier. */
  value: (current: string) => void;
  /** L'enfant a commencé à parler. */
  listening: () => void;
  /** Une réponse « pas encore ». */
  error: () => void;
  /** Le bouton d'aide a été pressé. */
  help: () => void;
  /** Une touche de la télécommande a été pressée pendant l'étape. */
  remote: (key: RemoteKeyId) => void;
  /** Fige l'étape réussie ; ne renvoie un événement qu'une fois. */
  finish: (input: { hints: number; cran: JournalCran; planB: boolean }) => JournalEventBody | null;
}

export function createStepProbe(subject: JournalSubject, now: Clock = Date.now): StepProbe {
  const openedAt = now();
  let firstActionAt: number | null = null;
  let mode: JournalMode = 'clavier';
  let composedText: string | null = null;
  let errors = 0;
  let helps = 0;
  let finished = false;
  const remoteKeys = new Set<RemoteKeyId>();

  // « Démarrer », c'est commencer à construire sa réponse (frappe, étiquette, parole) : demander de l'aide n'en est pas un.
  const startAnswering = () => {
    if (firstActionAt === null) firstActionAt = now();
  };

  return {
    composed: (next, text) => {
      mode = next;
      composedText = text;
      startAnswering();
    },
    value: (current) => {
      if (current.trim() === '') return;
      if (composedText === null || current !== composedText) {
        mode = 'clavier';
        composedText = null;
      }
      startAnswering();
    },
    listening: startAnswering,
    error: () => {
      errors += 1;
    },
    help: () => {
      helps += 1;
    },
    remote: (key) => {
      remoteKeys.add(key);
    },
    finish: ({ hints, cran, planB }) => {
      if (finished) return null;
      finished = true;
      const end = now();
      const keys = [...remoteKeys].sort();
      return {
        k: 'st',
        s: subject,
        lat: firstActionAt === null ? null : Math.min(MAX_LATENCY_MS, Math.max(0, Math.round((firstActionAt - openedAt) / 100) * 100)),
        er: errors,
        ai: helps,
        ...(keys.length > 0 ? { rk: keys } : {}),
        hi: Math.max(0, Math.round(hints)),
        cr: cran,
        md: mode,
        pl: planB ? 'B' : 'A',
        du: Math.min(MAX_STEP_SECONDS, Math.max(0, Math.round((end - openedAt) / 1000))),
      };
    },
  };
}

export interface WorkTimer {
  start: () => void;
  pause: () => void;
  /**
   * Renvoie les minutes accumulées depuis le dernier appel (arrondies à la minute, plafonnées). Le reste (moins d'une demi-minute, ou
   * un peu moins que ce qui vient d'être arrondi) n'est pas perdu : il compte au relevé suivant. Un plafond atteint, lui, repart de zéro.
   */
  flushMinutes: () => number;
}

export function createWorkTimer(now: Clock = Date.now): WorkTimer {
  let runningSince: number | null = null;
  let accumulated = 0;

  const settle = () => {
    if (runningSince === null) return;
    const t = now();
    accumulated += Math.max(0, t - runningSince);
    runningSince = t;
  };

  return {
    start: () => {
      if (runningSince === null) runningSince = now();
    },
    pause: () => {
      settle();
      runningSince = null;
    },
    flushMinutes: () => {
      settle();
      const rounded = Math.max(0, Math.round(accumulated / 60_000));
      const minutes = Math.min(MAX_SITTING_MINUTES, rounded);
      // Relevés fréquents (chaque fois que la page se cache) : le reste d'une minute est reporté, sinon chaque relevé en perdrait
      // jusqu'à une demi.
      accumulated = rounded > MAX_SITTING_MINUTES ? 0 : accumulated - rounded * 60_000;
      return minutes;
    },
  };
}
