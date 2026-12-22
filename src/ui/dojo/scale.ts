'use client';

/**
 * Taille des jeux selon le palier d'âge : plus petits et plus grands pour les Explorateurs,
 * entiers pour les Aventuriers, identiques et plus denses pour les Pilotes.
 * Les temps ne s'affichent jamais et ne décident jamais d'une réussite (voir `rounds.ts`).
 */

import { useAgeBand, type AgeBand } from '@/stores/useProfileStore';
import type { GameResult } from './rounds';

export interface GameScale {
  band: AgeBand;
  /** Bouées à cliquer (1.1). */
  buoys: number;
  /** Véhicules à embarquer (1.2). */
  vehicles: number;
  /** Petits mots à taper (2.3). */
  words: number;
  /** Séries de la rangée du milieu (2.2). */
  centralWords: number;
  /** Réflexes Ctrl + Z à réussir (1.4). */
  reflexes: number;
  /** Cibles et textes agrandis. */
  large: boolean;
}

export function gameScaleFor(band: AgeBand): GameScale {
  if (band === 'explorateur') {
    return { band, buoys: 6, vehicles: 5, words: 5, centralWords: 3, reflexes: 2, large: true };
  }
  return { band, buoys: 10, vehicles: 8, words: 10, centralWords: 5, reflexes: 3, large: false };
}

export function useGameScale(): GameScale {
  return gameScaleFor(useAgeBand());
}

export interface GameProps {
  /** Appelé une seule fois quand le critère est atteint ; `result` ne sert qu'à informer (journal). */
  onWin: (result?: GameResult) => void;
  scale: GameScale;
  /** L’étape suivante a sa propre consigne et remplace celle du début. */
  onIntroDone?: () => void;
}
