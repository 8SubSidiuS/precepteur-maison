'use client';

/** 2.3 · Les petits mots : les 10 mots outils du collège (le, la, de, que, pour, dans, avec, mais, donc, car). */

import { TEN_CONNECTOR_WORDS_6E } from '@/engines/hardware-ergonomics/dojo-engine';
import { WordSprint } from './WordSprint';
import type { GameProps } from '../scale';

export function ConnectorsGame({ onWin, scale }: GameProps) {
  return (
    <WordSprint
      words={TEN_CONNECTOR_WORDS_6E.slice(0, scale.words)}
      onWin={onWin}
      progressLabel="Petits mots tapés"
      large={scale.large}
    />
  );
}
