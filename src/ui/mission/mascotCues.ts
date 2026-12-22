/**
 * Signaux de la mascotte émis pendant une mission (bus `emitMascot` du contrat, voir specs/11_mascotte_cap.md §5).
 * Seule la relance a besoin d'un garde-fou : un coup d'œil vers l'exercice, jamais plus d'un par minute,
 * même si l'enfant change d'étape entre-temps (d'où l'état au niveau du module).
 */

import { emitMascot, type MascotSignalKind } from '@/ui/mascotte/contract';

/** Écart minimal entre deux relances de la mascotte. */
export const RELANCE_MIN_GAP_MS = 60_000;

let lastRelanceAt = Number.NEGATIVE_INFINITY;

/** Émet `relance` si la précédente date d'au moins une minute ; renvoie vrai si le signal est parti. */
export function cueRelance(now: number = Date.now()): boolean {
  if (now - lastRelanceAt < RELANCE_MIN_GAP_MS) return false;
  lastRelanceAt = now;
  emitMascot('relance');
  return true;
}

/**
 * Émet après le prochain rendu. Quand l'écran qui émet est remplacé dans la foulée (étape validée => « C'est juste ! »),
 * la mascotte qui réagit est celle de l'écran suivant : on attend qu'elle soit montée pour qu'elle voie le signal.
 */
export function emitAfterRender(kind: MascotSignalKind): void {
  setTimeout(() => emitMascot(kind), 0);
}

/** Pour les tests : oublie la dernière relance. */
export function resetMascotCues(): void {
  lastRelanceAt = Number.NEGATIVE_INFINITY;
}
