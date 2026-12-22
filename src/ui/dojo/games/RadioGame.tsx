'use client';

/**
 * 1.3 · Le code radio — accents (é è à ç), chiffres sans Maj et point par double-espace,
 * guidés par le Clavier-Radar. Une mauvaise touche ne casse rien : elle est simplement ignorée.
 * Remplace l'ancien bloc « Code Radio du Phare » du DojoErgotherapyHub.
 */

import { Illustration } from './Illustration';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { evaluateLighthouseRadioChallenge } from '@/engines/hardware-ergonomics/dojo-engine';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Chip } from '@/ui/kit';
import { expectsDoubleSpace, nextRadioTarget, RADIO_MODEL, stepRadioTyping, toDisplayText, toKeyboardText } from '../azerty';
import { KeyboardRadar } from '../KeyboardRadar';
import { Hint, SplitPane } from './parts';
import type { GameProps } from '../scale';

export function RadioGame({ onWin }: GameProps) {
  const play = useUiSound();
  const autoDigits = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  const countConverted = usePrecepteurStore((s) => s.incrementAutoConvertedDigits);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSpace = useRef(0);
  const [typed, setTyped] = useState('');
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const model = useMemo(() => toKeyboardText(RADIO_MODEL), []);
  // Le message affiché, mot par mot : chaque mot garde l'espace qui le suit, pour que cette espace se surligne aussi.
  const messageWords = useMemo(() => {
    const words = toDisplayText(model).split(' ');
    let start = 0;
    return words.map((word, w) => {
      const entry = { start, text: w < words.length - 1 ? `${word} ` : word };
      start += word.length + 1;
      return entry;
    });
  }, [model]);
  const shown = toDisplayText(typed);
  const checks = evaluateLighthouseRadioChallenge(shown);
  const target = nextRadioTarget(typed, RADIO_MODEL);
  const done = typed === model;

  useEffect(() => {
    if (!done) return;
    play('step');
    const id = window.setTimeout(onWin, 700);
    return () => window.clearTimeout(id);
  }, [done, onWin, play]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Les raccourcis et la navigation (Tab, Ctrl+…) passent sans être touchés.
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || e.key === 'Escape') return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      setTyped((t) => t.slice(0, -1));
      setHint(null);
      return;
    }
    if (e.key.length !== 1 || done) return;
    e.preventDefault();
    const now = performance.now();
    const since = now - lastSpace.current;
    if (e.key === ' ') lastSpace.current = now;
    const result = stepRadioTyping({
      typed,
      key: e.key,
      model: RADIO_MODEL,
      autoDigitsWithoutShift: autoDigits,
      sinceLastSpaceMs: since,
    });
    if (result.ok) {
      setTyped(result.typed);
      if (result.converted) countConverted();
      setHint(null);
      play('tap');
    } else if (result.reason === 'slow-double-space') {
      setHint('Appuie deux fois de suite sur Espace. Tu peux aussi taper un point.');
    } else {
      setHint(tip ?? 'Regarde la touche qui brille sur le clavier.');
    }
  };

  const doubleSpace = expectsDoubleSpace(typed, RADIO_MODEL);
  const secondSpace = typed.endsWith(' ') && model[typed.length - 1] === '.';
  const position = secondSpace ? typed.length - 1 : typed.length;
  const tip = secondSpace ? 'Encore une fois sur Espace pour le point.'
    : doubleSpace ? 'Pour le point, appuie deux fois sur Espace ou tape un point.'
    : target === ' ' ? 'Appuie sur Espace entre les mots.'
    : autoDigits && target === '1' ? 'Pour le 1, appuie sur la touche & du clavier AZERTY.'
    : autoDigits && target === '4' ? 'Pour le 4, appuie sur la touche de l’apostrophe.'
    : target === "'" ? 'Tape l’apostrophe. Sur un AZERTY, elle partage la touche du 4.'
    : null;

  return (
    <div className="space-y-3">
      {/* Le message à gauche, le clavier à droite (empilés sur un petit écran) : tout se voit sans défiler. */}
      <SplitPane
        left={
          <>
            <div className="space-y-2">
              <Illustration motif="radio" className="h-[clamp(4.5rem,12dvh,8rem)] bg-[position:40%_52%]" />
              <p className="text-[0.82rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Le message à envoyer</p>
              {/* Un mot = un bloc qui ne se coupe pas ; les blocs, eux, passent \u00e0 la ligne (t\u00e9l\u00e9phone, tablette). */}
              <p className="flex flex-wrap rounded-btn bg-bg-deep/50 px-4 py-2.5 font-display text-[1.25rem] leading-snug tracking-wide">
                <span className="sr-only">Message : {RADIO_MODEL}</span>
                {messageWords.map((word) => (
                  <span key={word.start} aria-hidden="true" data-word="" className="whitespace-nowrap">
                    {word.text.split('').map((ch, k) => {
                      const i = word.start + k;
                      return (
                        <span
                          key={i}
                          className={cn(
                            i < position ? 'text-kelp' : 'text-ink-faint',
                            i === position && 'rounded bg-accent-soft text-ink underline decoration-accent decoration-4 underline-offset-4'
                          )}
                        >
                          {ch === ' ' ? '\u00a0' : ch}
                        </span>
                      );
                    })}
                  </span>
                ))}
              </p>
              <p className="text-[0.95rem] text-ink-soft">Message radio : tout est en minuscules, c’est fait exprès.</p>
              <input
                ref={inputRef}
                type="text"
                readOnly
                value={shown}
                onKeyDown={onKeyDown}
                aria-label="Ton message radio : tape-le au clavier"
                placeholder="Tape ici, au clavier"
                className="w-full rounded-btn border-2 border-line bg-raised px-4 py-2.5 text-[1.1rem] text-ink outline-none focus:border-accent"
              />
            </div>

            <details className="child-options">
              <summary>Mes progrès dans le message</summary>
              <ul className="flex flex-wrap gap-2" aria-label="Ce que ton message contient déjà">
                {[
                  { ok: checks.hasAccents, label: 'Un accent' },
                  { ok: checks.hasNumbers, label: 'Un nombre' },
                  { ok: checks.hasPeriodOrApostrophe, label: 'Une apostrophe ou un point' },
                ].map((c) => (
                  <li key={c.label}>
                    {/* Le libellé peut passer sur deux lignes : en grande taille de texte, il dépasserait un petit écran. */}
                    <Chip tone={c.ok ? 'kelp' : 'plain'} icon={c.ok ? <Check /> : undefined} className="whitespace-normal leading-tight">
                      {c.label}
                    </Chip>
                  </li>
                ))}
              </ul>
            </details>
          </>
        }
        right={<KeyboardRadar target={target} showAnchors showHands compact />}
      />
      <Hint tone={hint ? 'hint' : 'info'}>
        {hint ?? (done ? 'Message transmis !' : tip)}
      </Hint>
    </div>
  );
}
