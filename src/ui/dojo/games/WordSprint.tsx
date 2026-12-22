'use client';

/**
 * Frappe guidée mot à mot, avec le Clavier-Radar (2.2 la rangée du milieu, 2.3 les petits mots).
 * Une touche qui n'est pas la bonne est simplement ignorée : rien n'est effacé, rien ne se perd.
 */

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { isWordPrefix } from '../azerty';
import { KeyboardRadar } from '../KeyboardRadar';
import { Dots, Hint, SplitPane } from './parts';

export function WordSprint({
  words,
  onWin,
  progressLabel,
  guide,
  sequence = false,
  large,
}: {
  words: readonly string[];
  onWin: () => void;
  progressLabel: string;
  guide?: string;
  sequence?: boolean;
  large?: boolean;
}) {
  const play = useUiSound();
  const inputRef = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const done = index >= words.length;
  const word = words[Math.min(index, words.length - 1)];
  const prompt = sequence ? 'Tape les lettres' : 'Tape le mot';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!done) return;
    play('step');
    const id = window.setTimeout(onWin, 650);
    return () => window.clearTimeout(id);
  }, [done, onWin, play]);

  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (done) return;
    // Un espace après un mot est un réflexe naturel : on l'accepte sans remarque.
    const value = event.target.value.toLowerCase().replace(/^\s+/, '');
    if (value === '') {
      setTyped('');
      setHint(null);
      return;
    }
    if (!isWordPrefix(word, value)) {
      setHint(`Cherche la lettre « ${word[typed.length]} » sur le clavier.`);
      return;
    }
    setHint(null);
    if (value === word) {
      play('tap');
      setTyped('');
      setIndex((i) => i + 1);
      return;
    }
    setTyped(value);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dots done={Math.min(index, words.length)} total={words.length} label={progressLabel} />
        {guide ? <p className="text-[0.86rem] text-ink-soft">{guide}</p> : null}
      </div>

      {/* La série en cours à gauche, le clavier à droite : tout se voit sans défiler. */}
      <SplitPane
        left={
          <>
            <div className="space-y-2">
              <p role="status" className="sr-only">{!done && `${prompt} « ${word} »`}</p>
              <p className="text-center font-display text-[2rem] leading-tight tracking-[0.2em]" aria-hidden="true">
                {word.split('').map((ch, i) => (
                  <span key={i} className={cn(done || i < typed.length ? 'text-kelp' : i === typed.length ? 'text-ink underline decoration-accent decoration-4 underline-offset-8' : 'text-ink-faint')}>
                    {ch}
                  </span>
                ))}
              </p>
              <input
                ref={inputRef}
                type="text"
                value={typed}
                onChange={onChange}
                disabled={done}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={`${prompt} « ${word} »`}
                className="mx-auto block w-full max-w-sm rounded-btn border-2 border-line bg-raised px-4 py-2.5 text-center text-[1.3rem] text-ink outline-none focus:border-accent"
              />
            </div>
          </>
        }
        right={<KeyboardRadar target={done ? null : word[typed.length]} showAnchors showHands compact />}
      />
      <Hint tone={hint ? 'hint' : 'info'}>{hint ?? (done ? 'Série terminée !' : undefined)}</Hint>
    </div>
  );
}
