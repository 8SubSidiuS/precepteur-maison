'use client';

/**
 * 1.4 · La vague — le réflexe Ctrl + Z : une vague efface la phrase, l'enfant la ramène.
 * Le réflexe est réussi dès que la phrase revient avec Ctrl + Z, aussi lentement que ce soit : le temps de
 * réaction est seulement mesuré et rendu à l'appelant, pour information.
 * Remplace l'ancien bloc « Vague Scélérate » du DojoErgotherapyHub.
 */

import { motion } from 'framer-motion';
import { Undo2, Waves } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Illustration } from './Illustration';
import { WaveFront } from '@/ui/illustrations/dojo/sea';
import { Button } from '@/ui/kit';
import { KeyCombo } from '../KeyCombo';
import { useAppleKeyboard } from '../useAppleKeyboard';
import type { GameResult } from '../rounds';
import { Dots, Hint, Stage } from './parts';
import type { GameProps } from '../scale';

type Phase = 'idle' | 'wave' | 'erased';

const SENTENCE = 'Mon ferry navigue vers la Corse.';

export function RogueWaveGame({ onWin, scale }: GameProps) {
  const play = useUiSound();
  const calm = useCalmMotion();
  const apple = useAppleKeyboard();
  const [phase, setPhase] = useState<Phase>('idle');
  const [reflexes, setReflexes] = useState(0);
  const [message, setMessage] = useState<{ text: string; tone: 'hint' | 'good' | 'info' } | null>(null);
  const erasedAt = useRef(0);
  const waveTimer = useRef<number | null>(null);
  const latencies = useRef<number[]>([]);

  useEffect(
    () => () => {
      if (waveTimer.current) window.clearTimeout(waveTimer.current);
    },
    []
  );

  const restore = useCallback(
    (viaShortcut: boolean) => {
      const latency = performance.now() - erasedAt.current;
      setPhase('idle');
      if (!viaShortcut) {
        setMessage({ text: 'La phrase est revenue. Pour réussir, utilise le clavier à la prochaine vague.', tone: 'info' });
        return;
      }
      // Ctrl + Z suffit : la vitesse n'est jamais exigée, elle est seulement notée pour information.
      latencies.current.push(latency);
      play('step');
      setMessage({ text: 'Bravo, tu as fait revenir la phrase !', tone: 'good' });
      setReflexes((r) => r + 1);
    },
    [play]
  );

  useEffect(() => {
    if (reflexes < scale.reflexes) return;
    const average = latencies.current.reduce((sum, ms) => sum + ms, 0) / Math.max(1, latencies.current.length);
    const result: GameResult = { durationMs: Math.round(average) };
    const id = window.setTimeout(() => onWin(result), 800);
    return () => window.clearTimeout(id);
  }, [reflexes, scale.reflexes, onWin]);

  // Ctrl + Z (ou Cmd + Z) : on ne touche à la touche que pendant que la phrase est effacée.
  useEffect(() => {
    if (phase !== 'erased') return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        restore(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, restore]);

  const launchWave = () => {
    setMessage(null);
    play('whoosh');
    if (calm) {
      erasedAt.current = performance.now();
      setPhase('erased');
      return;
    }
    setPhase('wave');
    waveTimer.current = window.setTimeout(() => {
      erasedAt.current = performance.now();
      setPhase('erased');
    }, 800);
  };

  const finished = reflexes >= scale.reflexes;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dots done={reflexes} total={scale.reflexes} label="Réflexes réussis" />
      </div>

      <Stage tone="sea" className="flex min-h-48 items-center justify-center px-5 py-6">
        <Illustration motif="table-de-quart" className="absolute inset-0 size-full rounded-none" />
        <div className="relative w-full max-w-lg overflow-hidden dojo-feuille-vague rounded-sm border text-center shadow-soft">
          {phase === 'erased' ? (
            <p className="px-6 py-8 font-display text-[1.25rem]">Fais revenir ta phrase.</p>
          ) : (
            // La crête entre à 93 % du calque mobile. Texte et vague partagent la largeur du panneau et sa courbe de déplacement.
            <motion.p
              initial={false}
              animate={{ clipPath: phase === 'wave' ? 'inset(0 0 0 198%)' : 'inset(0 0 0 -12%)' }}
              transition={phase === 'wave' ? { duration: 0.8, ease: 'easeInOut' } : { duration: 0 }}
              className="px-6 py-8 font-display text-[1.45rem] leading-snug"
            >
              {SENTENCE}
            </motion.p>
          )}
          {phase === 'wave' ? (
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 w-full"
              initial={{ x: '-105%' }}
              animate={{ x: '105%' }}
              transition={{ duration: 0.8, ease: 'easeInOut' }}
              aria-hidden="true"
            >
              <WaveFront className="size-full" />
            </motion.div>
          ) : null}
        </div>
      </Stage>

      {phase === 'erased' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <KeyCombo steps={[[apple ? '⌘' : 'Ctrl', 'Z']]} />
          <Button variant="ghost" icon={<Undo2 />} onClick={() => restore(false)}>
            Annuler à la souris
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="primary" icon={<Waves />} onClick={launchWave} disabled={phase === 'wave' || finished}>
            {reflexes === 0 ? 'Lancer la vague' : 'Une autre vague'}
          </Button>
        </div>
      )}
      <Hint tone={message?.tone}>{message?.text}</Hint>
    </div>
  );
}
