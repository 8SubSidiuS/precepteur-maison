'use client';

/** 2.2 · La rangée du milieu (Q S D F G — H J K L M), guidée par le Clavier-Radar. */

import { WordSprint } from './WordSprint';
import type { GameProps } from '../scale';

// Paires de doigts en miroir sur un AZERTY, des index aux petits doigts, puis retour au centre.
const SEQUENCES = ['fjjf', 'dkkd', 'slls', 'qmmq', 'ghhg'] as const;

export function CentralRowGame({ onWin, scale }: GameProps) {
  return (
    <WordSprint
      words={SEQUENCES.slice(0, scale.centralWords)}
      onWin={onWin}
      progressLabel="Séries tapées"
      sequence
      guide="Recopie les quatre lettres dans l’ordre."
      large={scale.large}
    />
  );
}
