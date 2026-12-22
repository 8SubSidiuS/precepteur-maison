'use client';

/**
 * « Mes mots » : la liste de mots anglais de l'enfant (50 au plus). Chaque mot a son sens en français, tapé par
 * elle, et un bouton pour l'écouter. Retirer un mot propose toujours « Annuler ».
 */

import { Trash2, Undo2, Volume2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { hasLocalVoice } from '@/ui/lib/voicePlayer';
import { Button } from '@/ui/kit';
import type { MotAnglais } from './etat';
import { revealOnOpen } from '../reveal';

/**
 * « Le mot est retiré de ta liste » et « Annuler ». Le bouton « Retirer » qui avait le focus vient de disparaître, et le mot
 * retiré pouvait être loin dans la liste (50 mots au plus) alors que cette phrase est en haut : le focus vient ici, et la
 * page défile avec lui, comme pour un devoir retiré de la soute. Sans cela, ni la confirmation ni « Annuler » ne se voient.
 */
function RemovedNote({ word, onUndo }: { word: MotAnglais; onUndo: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      className="flex scroll-mt-24 flex-wrap items-center gap-3 rounded-btn border border-line bg-bg-deep/50 px-4 py-2.5 outline-none"
    >
      <span className="text-[0.95rem] text-ink">« {word.en} » est retiré de ta liste.</span>
      <Button variant="secondary" size="sm" icon={<Undo2 />} onClick={onUndo}>
        Annuler
      </Button>
    </div>
  );
}

export function MesMots({
  practicing,
  words,
  removed,
  canListen,
  onListen,
  onRemove,
  onUndo,
}: {
  practicing: boolean;
  words: MotAnglais[];
  /** Le dernier mot retiré, pour pouvoir le remettre. */
  removed: MotAnglais | null;
  canListen: boolean;
  onListen: (word: MotAnglais) => void;
  onRemove: (word: MotAnglais) => void;
  onUndo: () => void;
}) {
  const { band } = useAgeUi();
  const young = band === 'explorateur';
  const section = useRef<HTMLElement>(null);
  /** Le mot qu'« Annuler » vient de remettre : la phrase du retrait (et son bouton) disparaît, le focus va sur le « Retirer » de ce mot. */
  const restored = useRef<string | null>(null);
  const undo = () => {
    restored.current = removed?.id ?? null;
    onUndo();
  };
  useEffect(() => {
    const id = restored.current;
    if (id === null) return;
    restored.current = null;
    const notebook = section.current?.querySelector('details');
    if (notebook) notebook.open = true;
    section.current?.querySelector<HTMLElement>(`[data-mot="${id}"] [data-retirer-mot]`)?.focus();
  });

  return (
    <section ref={section} aria-label="Mes mots" className="space-y-4">
      {removed ? <RemovedNote key={removed.id} word={removed} onUndo={undo} /> : null}

      {words.length > 0 && (
        <details className="child-options">
          <summary onClick={revealOnOpen}>
            <h2>{practicing ? 'Gérer mes mots' : <>Mes mots ({words.length})</>}</h2>
          </summary>
          <ul className="space-y-2">
            {words.map((word) => (
              <li
                key={word.id}
                data-mot={word.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-line/70 bg-raised px-4 py-3"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className={cn('font-semibold text-ink', young ? 'text-[1.6rem]' : 'text-[1.3rem]')} lang="en">
                    {word.en}
                  </p>
                  {word.fr ? <p className="text-ink-soft">{word.fr}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size={young ? 'lg' : 'md'}
                    icon={<Volume2 />}
                    disabled={!canListen || !hasLocalVoice(word.en, 'en')}
                    aria-label={`Écouter ${word.en}`}
                    onClick={() => onListen(word)}
                  >
                    Écouter
                  </Button>
                  <Button
                    variant="ghost"
                    size={young ? 'lg' : 'md'}
                    icon={<Trash2 />}
                    aria-label={`Retirer ${word.en} de ma liste`}
                    data-retirer-mot=""
                    onClick={() => onRemove(word)}
                    className="max-sm:gap-0 max-sm:px-3"
                  >
                    <span className="sr-only sm:not-sr-only">Retirer</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
