'use client';

/**
 * Les morceaux de la fiche d'une leçon, communs à l'escale (temps 1) et à la page « Ma fiche » :
 * l'objectif en tête, puis pour chaque escale la phrase « À retenir », l'exemple et l'astuce pour retenir.
 *
 * Pour un enfant, la phrase à retenir est la seule chose encadrée de l'escale : on sait tout de suite quoi apprendre.
 * Chaque texte passe par `ReadingPassage`, qui applique les réglages de lecture de l'enfant (taille, interligne, règle).
 */

import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import type { PlayableLesson } from './data';

function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[0.8rem] font-semibold uppercase tracking-wide', className)}>{children}</p>;
}

export function LessonObjective({ lesson, className }: { lesson: Pick<PlayableLesson, 'objective' | 'part'>; className?: string }) {
  if (!lesson.objective && !lesson.part) return null;
  return (
    <div data-fiche-objective className={cn('rounded-btn bg-kelp-soft/70 px-3.5 py-2', className)}>
      <Label className="text-ink-soft">
        {lesson.part ? `Partie ${lesson.part.number} sur ${lesson.part.total}` : null}
        {lesson.part && lesson.objective ? ' · ' : null}
        {lesson.objective ? 'À la fin, tu sauras' : null}
      </Label>
      {lesson.objective ? (
        <p className="reading mt-0.5 text-[1rem] leading-snug text-ink">
          <ReadingPassage follow text={lesson.objective} label="Objectif de la leçon" />
        </p>
      ) : null}
    </div>
  );
}

export function KeyPointBox({ text, className }: { text: string; className?: string }) {
  return (
    <div data-fiche-key-point className={cn('rounded-btn border-l-4 border-accent bg-accent-soft/60 px-3.5 py-2.5', className)}>
      <Label className="text-accent-deep">À retenir</Label>
      <p className="reading mt-0.5 text-[1.12rem] font-semibold leading-snug text-ink">
        <ReadingPassage follow text={text} label="À retenir" />
      </p>
    </div>
  );
}

export function FicheExtras({ example, memoryHook }: { example?: string; memoryHook?: string }) {
  if (!example && !memoryHook) return null;
  return (
    <div className="space-y-2.5">
      {example ? (
        <div data-fiche-example>
          <Label className="text-ink-soft">Par exemple</Label>
          <p className="reading mt-0.5 text-[1.02rem] leading-relaxed text-ink">
            <ReadingPassage follow text={example} label="Exemple" />
          </p>
        </div>
      ) : null}
      {memoryHook ? (
        <div data-fiche-memory-hook className="rounded-btn border border-line/70 bg-surface px-3 py-2">
          <Label className="text-ink-soft">Astuce pour retenir</Label>
          <p className="reading mt-0.5 text-[1.02rem] leading-relaxed text-ink">
            <ReadingPassage follow text={memoryHook} label="Astuce pour retenir" />
          </p>
        </div>
      ) : null}
    </div>
  );
}
