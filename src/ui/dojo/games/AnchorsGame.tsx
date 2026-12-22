'use client';

/**
 * 2.1 · Les repères F et J — les index retrouvent les deux petits reliefs sans que le regard descende.
 * L'enfant tape la lettre indiquée, cinq fois. La compétence se valide aux cinq bonnes lettres, quel que
 * soit le temps pris : une mauvaise touche est ignorée, rien ne se remet à zéro. Le temps actif est
 * seulement mesuré et rendu à l'appelant, pour information.
 * Remplace l'ancien bloc « Accostage dans le Brouillard » du DojoErgotherapyHub.
 */

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Kbd } from '@/ui/kit';
import { KeyboardRadar } from '../KeyboardRadar';
import { activeDurationMs } from '../rounds';
import { Dots, Hint, isTypingTarget, SplitPane } from './parts';
import type { GameProps } from '../scale';

type Letter = 'f' | 'j';
const HITS = 5;

function makeSequence(): Letter[] {
  const seq: Letter[] = Array.from({ length: HITS }, () => (Math.random() < 0.5 ? 'f' : 'j'));
  // Les deux index doivent travailler.
  if (!seq.includes('f')) seq[2] = 'f';
  if (!seq.includes('j')) seq[3] = 'j';
  return seq;
}

export function AnchorsGame({ onWin }: GameProps) {
  const play = useUiSound();
  const [seq] = useState<Letter[]>(makeSequence);
  const [index, setIndex] = useState(0);
  const [hint, setHint] = useState<{ text: string; tone: 'hint' | 'good' } | null>(null);
  const stamps = useRef<number[]>([]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Seules F et J réagissent : Tab, Ctrl+… et le reste passent sans être touchés. Une touche tenue enfoncée (le clavier
      // répète l'événement) est un seul geste : elle ne valide pas les lettres suivantes.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      if (index >= HITS) return;
      const key = event.key.toLowerCase();
      if (key !== 'f' && key !== 'j') return;
      if (key !== seq[index]) {
        setHint({ text: `C’est l’autre index : cherche ${seq[index].toUpperCase()}.`, tone: 'hint' });
        return;
      }
      stamps.current.push(performance.now());
      const next = index + 1;
      play('tap');
      setHint(null);
      setIndex(next);
      if (next >= HITS) {
        play('step');
        const result = { durationMs: activeDurationMs(stamps.current) };
        window.setTimeout(() => onWin(result), 500);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [seq, index, onWin, play]);

  const target = index < HITS ? seq[index] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Dots done={Math.min(index, HITS)} total={HITS} label="Touches trouvées" />
        <p className="text-[0.88rem] font-medium text-ink-soft">
          Tape la lettre en couleur.
        </p>
      </div>

      <SplitPane
        left={
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2 text-[0.84rem] font-semibold">
              <span className="rounded-chip border-2 border-cap bg-cap-soft px-3 py-1 text-ink">Index gauche = F</span>
              <span className="rounded-chip border-2 border-wax bg-wax-soft px-3 py-1 text-ink">Index droit = J</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 rounded-card bg-bg-deep/40 px-2 py-4" aria-live="polite">
              {seq.map((letter, i) => (
                <Kbd
                  key={i}
                  className={cn(
                    'min-w-11 px-2.5 py-3 text-[1.6rem] transition-all sm:min-w-14 sm:px-4',
                    i < index && 'border-kelp bg-kelp-soft text-kelp',
                    i === index && 'scale-110 border-accent bg-accent text-on-accent shadow-lift',
                    i > index && 'opacity-50'
                  )}
                >
                  {letter.toUpperCase()}
                </Kbd>
              ))}
            </div>
          </div>
        }
        right={<KeyboardRadar target={target} showHands compact />}
      />
      <Hint tone={hint?.tone ?? 'info'}>{hint?.text ?? (index >= HITS ? 'Repères trouvés !' : undefined)}</Hint>
    </div>
  );
}
