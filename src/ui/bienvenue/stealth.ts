/**
 * Mesures furtives de la rencontre (Tome 3 §1.2) : rien n'est affiché à l'enfant, rien ne
 * déclenche de re-rendu. Tout est gardé dans des variables de fermeture, puis lu une seule fois à la fin.
 * - Mesure n°1 : vitesse de frappe naturelle (IKI) sur la saisie facultative du prénom.
 * - Mesure n°2 : trajectoire du pointeur vers les bulles (Loi de Fitts) : rectitude, dépassements.
 */

import {
  analyzeFittsTrajectory,
  type FittsTrajectoryPoint,
} from '@/engines/telemetry-n1/implicit-sensors';

/** Minimum technique pour calculer un indicateur de saisie ou de pointage. */
/** 3 frappes = 2 intervalles : assez pour un prénom court (Léa, Max), trop peu en dessous. */
export const MIN_KEYSTROKES = 3;
export const MIN_FITTS_SAMPLES = 3;
const MAX_KEYSTROKES = 40;
const MAX_POINTER_POINTS = 80;

export interface StealthSnapshot {
  /** IKI médian intra-mot en ms, ou `null` si trop peu de frappes. */
  neutralIkiMs: number | null;
  /** Part de clics qui ont dépassé la cible (0-100), ou `null` si trop peu de clics. */
  fittsOvershootRatePct: number | null;
  /** Rectitude moyenne du trajet (0-100), ou `null`. Gardée pour d'éventuelles analyses futures. */
  straightnessPct: number | null;
}

export interface TargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function createStealthMeasures() {
  let intervals: number[] = [];
  let lastLetterAt: number | null = null;
  let path: FittsTrajectoryPoint[] = [];
  const clicks: Array<{ straightness: number; overshoot: boolean }> = [];
  let ikiMedianMs: number | null = null;

  return {
    /** À appeler sur chaque touche d'un champ de texte « neutre ». */
    recordKey(key: string, _currentTextLength: number, now: number = performance.now()) {
      if (!/^\p{L}$/u.test(key)) {
        lastLetterAt = null;
        return;
      }
      const delta = lastLetterAt === null ? 0 : now - lastLetterAt;
      lastLetterAt = now;
      if (delta <= 0 || delta > 15_000) return;
      intervals.push(delta);
      if (intervals.length >= MAX_KEYSTROKES) intervals.shift();
      if (intervals.length >= MIN_KEYSTROKES - 1) {
        const sorted = [...intervals].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        ikiMedianMs = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      }
    },

    resetKeys() {
      intervals = [];
      lastLetterAt = null;
    },

    resetPointer() {
      path = [];
    },

    /** Un point de la trajectoire du pointeur (mouvement libre sur l'écran des bulles). */
    recordPointer(x: number, y: number, now: number = performance.now()) {
      path.push({ x, y, timestampMs: now });
      if (path.length > MAX_POINTER_POINTS) path.shift();
    },

    /** L'enfant a cliqué sur une bulle : on analyse le trajet qui y a mené. */
    recordTargetClick(rect: TargetRect) {
      if (path.length < 2 || rect.width <= 0 || rect.height <= 0) {
        path = [];
        return;
      }
      const result = analyzeFittsTrajectory({
        points: path.slice(-60),
        targetCenter: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        targetRadiusPx: Math.min(rect.width, rect.height) / 2,
      });
      path = [];
      if (result.actualPathDistancePx <= 0) return;
      clicks.push({
        straightness: result.trajectoryStraightnessRatio,
        overshoot: result.didOvershootTarget,
      });
    },

    snapshot(): StealthSnapshot {
      const enoughClicks = clicks.length >= MIN_FITTS_SAMPLES;
      return {
        neutralIkiMs: ikiMedianMs === null ? null : Math.round(ikiMedianMs),
        fittsOvershootRatePct: enoughClicks
          ? Math.round((clicks.filter((c) => c.overshoot).length / clicks.length) * 100)
          : null,
        straightnessPct: enoughClicks
          ? Math.round((clicks.reduce((sum, c) => sum + c.straightness, 0) / clicks.length) * 100)
          : null,
      };
    },
  };
}

export type StealthMeasures = ReturnType<typeof createStealthMeasures>;
