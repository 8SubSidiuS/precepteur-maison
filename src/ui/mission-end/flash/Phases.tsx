'use client';

import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import type { MemoryItem } from '@/ui/memory/items';

/**
 * Les « entre-deux » du Défi Flash : pause douce, Focus éclair après une erreur,
 * micro-arrêt réflexif, validation. Chaque écran n'a qu'une action principale.
 */

import { ArrowRight, Check, Lightbulb, Search, Wind } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, Card, Eyebrow, ReadAloudButton, Stamp } from '@/ui/kit';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';

/** Pause douce (« frein anti-clic réflexe ») : 1,5 s, sans donner la correction. */
export function PauseNote() {
  return (
    <div role="status" className="flex items-center gap-3 rounded-btn border border-cap/20 bg-cap-soft px-4 py-3 text-ink">
      <Wind className="size-5 shrink-0 text-cap" aria-hidden="true" />
      <p className="text-[0.98rem]">On respire une seconde. Relis les mots importants, puis choisis.</p>
    </div>
  );
}

/** Focus éclair : l'explication courte après une erreur réfléchie. Jamais de punition ni de remise à zéro. */
export function FocusEclairCard({ explanation, memory, onRetry }: { explanation: string; memory?: MemoryItem; onRetry: () => void }) {
  const byAge = useByAge();
  return (
    <Card tone="wax" className="space-y-4 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-raised text-hint shadow-soft">
          <Lightbulb className="size-6" aria-hidden="true" />
        </span>
        <h3 className="text-[1.3rem] text-ink">
          {byAge({ explorateur: 'Pour t’aider', aventurier: 'Un indice pour réessayer', pilote: 'À retenir' })}
        </h3>
      </div>
      <p className="reading break-words text-[1.12rem] leading-relaxed text-ink"><ReadingPassage text={explanation} label="Explication du défi" /></p>
      <MemoryPanel item={memory} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={onRetry} hint="Entrée" autoFocus>
          Je réessaie
        </Button>
        <ReadAloudButton text={explanation} />
      </div>
      <p className="text-sm text-ink-soft">Tes réponses sont gardées.</p>
    </Card>
  );
}

/** Micro-arrêt réflexif : l'enfant désigne le mot de l'énoncé qui prouve sa réponse. */
export function ProofStop({
  words,
  onContinue,
  beforeRetry,
}: {
  words: string[];
  onContinue: () => void;
  /** Vrai quand le micro-arrêt précède un nouvel essai (après une erreur). */
  beforeRetry: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  // Un mot désigné : le focus passe sur « Je continue ». Sans cela, la mention « Entrée » du bouton était fausse
  // (Entrée activait encore le mot qu'on venait de toucher, jamais le bouton).
  useEffect(() => {
    if (picked) continueRef.current?.focus();
  }, [picked]);
  return (
    <Card tone="lilac" className="space-y-4 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-raised text-lilac shadow-soft">
          <Search className="size-6" aria-hidden="true" />
        </span>
        <h3 className="text-[1.3rem] text-ink">Quel mot t’aide à répondre ?</h3>
      </div>
      <p className="text-[0.95rem] text-ink-soft">
        {beforeRetry ? 'Choisis un mot avant de réessayer.' : 'Choisis un mot de la consigne. Il y a plusieurs choix possibles.'}
      </p>
      <div role="group" aria-label="Les mots de l’énoncé" className="flex flex-wrap gap-2.5">
        {words.map((word) => {
          const selected = picked === word;
          return (
            <button
              key={word}
              type="button"
              aria-pressed={selected}
              onClick={() => setPicked(word)}
              className={cn(
                'tap inline-flex cursor-pointer items-center gap-2 rounded-chip border-2 px-5 text-[1.1rem] font-semibold transition-colors',
                selected ? 'border-lilac bg-raised text-ink ring-2 ring-lilac/40' : 'border-line bg-raised text-ink hover:border-lilac'
              )}
            >
              {selected ? <Check className="size-4 text-kelp" aria-hidden="true" /> : null}
              {word}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          ref={continueRef}
          variant="primary"
          size="lg"
          iconRight={<ArrowRight />}
          disabled={!picked}
          onClick={onContinue}
          hint={picked ? 'Entrée' : undefined}
        >
          {beforeRetry ? 'Je réessaie' : 'Je continue'}
        </Button>
        {picked ? (
          <p role="status" className="text-[0.92rem] text-kelp">
            C’est noté.
          </p>
        ) : null}
      </div>
    </Card>
  );
}

/** Validation : le tampon, ce qu'il fallait voir, un seul bouton pour continuer. */
export function WonCard({ recap, memory, hasOutput, onContinue }: {
  recap: string;
  memory?: MemoryItem;
  hasOutput: boolean;
  onContinue: () => void;
}) {
  const byAge = useByAge();
  return (
    <Card tone="kelp" className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <Stamp label="Réussi" sublabel="Défi Flash" tone="kelp" />
        <h3 className="text-[1.5rem] text-ink">
          {byAge({
            explorateur: 'Bravo, tu as trouvé !',
            aventurier: 'Bien vu, tu as trouvé.',
            pilote: 'Validé.',
          })}
        </h3>
      </div>
      {recap ? (
        <div className="space-y-1">
          <Eyebrow>À retenir</Eyebrow>
          <p className="reading break-words text-[1.08rem] leading-relaxed text-ink">{recap}</p>
        </div>
      ) : null}
      <MemoryPanel item={memory} />
      <Button variant="primary" size="xl" iconRight={<ArrowRight />} onClick={onContinue} sound="step" hint="Entrée" autoFocus className="max-sm:px-5">
        {hasOutput ? 'Je continue' : 'Terminer le devoir'}
      </Button>
    </Card>
  );
}
