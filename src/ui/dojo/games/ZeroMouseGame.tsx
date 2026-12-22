'use client';

/**
 * 2.4 · Zéro souris — remplir une fiche de 4 cases avec Tab, Maj + Tab et Entrée.
 * Un clic de souris après le début ne punit rien : on propose simplement de refaire la fiche au clavier.
 * Remplace l'ancien bloc « Navigation Zéro Souris » du DojoErgotherapyHub.
 */

import { Illustration } from './Illustration';
import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useUiSound } from '@/ui/hooks';
import { Button, Kbd } from '@/ui/kit';
import { Hint, Stage } from './parts';
import type { GameProps } from '../scale';

const QUESTIONS = [
  { label: 'Combien de passagers ?', placeholder: 'ex. 12' },
  { label: 'Combien de voitures ?', placeholder: 'ex. 4' },
  { label: 'Quelle île ou ville ?', placeholder: 'ex. Bastia' },
  { label: 'Quel nom pour le bateau ?', placeholder: 'ex. Le Dauphin' },
];

export function ZeroMouseGame({ onWin }: GameProps) {
  const play = useUiSound();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const [values, setValues] = useState<string[]>(() => QUESTIONS.map(() => ''));
  const [started, setStarted] = useState(false);
  const [crossed, setCrossed] = useState<number[]>([]);
  const [mouseUsed, setMouseUsed] = useState(false);
  const [hint, setHint] = useState<{ text: string; tone: 'hint' | 'good' | 'info' } | null>(null);
  const [sent, setSent] = useState(false);

  const winTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    refs.current[0]?.focus();
    return () => window.clearTimeout(winTimer.current);
  }, []);

  const reset = () => {
    setStarted(false);
    setCrossed([]);
    setMouseUsed(false);
    setHint({ text: 'Tes réponses sont gardées. Parcours les quatre cases avec Tab.', tone: 'info' });
    refs.current[0]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (sent) return;
    setStarted(true);
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      // Tab et Maj + Tab restent ceux du navigateur : on note seulement que l'enfant les utilise.
      const index = refs.current.indexOf(event.currentTarget);
      const boundary = event.shiftKey ? index - 1 : index;
      if (boundary >= 0 && boundary < QUESTIONS.length - 1 && !mouseUsed) {
        setCrossed(prev => prev.includes(boundary) ? prev : [...prev, boundary]);
        setHint(null);
      }
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const firstEmpty = values.findIndex((v) => !v.trim());
    if (firstEmpty >= 0) {
      refs.current[firstEmpty]?.focus();
      setHint({ text: 'Remplis cette case, puis appuie sur Tab.', tone: 'info' });
      return;
    }
    if (mouseUsed) {
      setHint({ text: 'Choisis « Reprendre au clavier ». Tu garderas tes réponses.', tone: 'hint' });
      return;
    }
    const missing = QUESTIONS.findIndex((_, i) => i < QUESTIONS.length - 1 && !crossed.includes(i));
    if (missing !== -1) {
      refs.current[missing]?.focus();
      setHint({ text: `Passe de la case ${missing + 1} à la case ${missing + 2} avec Tab.`, tone: 'info' });
      return;
    }
    setSent(true);
    play('step');
    winTimer.current = window.setTimeout(onWin, 600);
  };

  return (
    <div
      className="space-y-3"
      onPointerDownCapture={(event) => {
        // Le bouton « Reprendre au clavier » est le seul clic permis.
        if ((event.target as HTMLElement).closest('[data-allow-mouse]')) return;
        if (started && !sent) {
          setMouseUsed(true);
          setHint({ text: 'Un clic de souris ? Reprends au clavier, tes réponses sont gardées.', tone: 'hint' });
        }
      }}
    >
      <Stage className="grid items-center gap-3 p-3 md:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
        <Illustration motif="embarquement" className="aspect-[3/1]" />
        <div className="min-w-0">
          <p className="mb-3 text-[0.82rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Fiche d’embarquement · invente tes réponses</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {QUESTIONS.map((q, i) => (
              <label key={q.label} className="block space-y-1">
                <span className="text-[0.92rem] font-medium text-ink">
                  {i + 1}. {q.label}
                </span>
                <input
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  type="text"
                  value={values[i]}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setValues(prev => prev.map((v, k) => k === i ? value : v));
                    if (!mouseUsed) setHint(null);
                  }}
                  onKeyDown={onKeyDown}
                  placeholder={q.placeholder}
                  autoComplete="off"
                  disabled={sent}
                  className="w-full rounded-btn border-2 border-line bg-raised px-3.5 py-3 text-[1.05rem] text-ink outline-none focus:border-accent"
                />
              </label>
            ))}
          </div>
          <p className="mt-2 text-[0.9rem] text-ink-soft">
            Pour revenir à la case précédente, garde <Kbd>Maj</Kbd> enfoncée et appuie sur <Kbd>Tab</Kbd>.
          </p>
        </div>
      </Stage>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Hint tone={hint?.tone} className="flex-1">
          {hint?.text}
        </Hint>
        {mouseUsed ? (
          <span data-allow-mouse>
            <Button variant="secondary" icon={<RotateCcw />} onClick={reset}>
              Reprendre au clavier
            </Button>
          </span>
        ) : null}
      </div>
    </div>
  );
}
