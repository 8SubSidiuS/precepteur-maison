'use client';

import { Check } from 'lucide-react';
import { cn } from '@/ui/cn';
import type { LevelView } from './curriculum';

/**
 * Le chemin d'un niveau : une pastille par compétence (faite / en cours / à venir).
 * Remplace tout chronomètre : l'enfant voit où elle en est dans le niveau.
 */
export function LevelTrail({ level, currentSkillId }: { level: LevelView; currentSkillId?: string }) {
  return (
    // Les pastilles passent à la ligne : à 320 px, texte à 125 % et style 6-8 ans, elles dépassaient de 38 px sur une seule rangée.
    <ol className="level-trail flex flex-wrap items-center justify-center gap-2" aria-label={`Défis du niveau ${level.level}`}>
      {level.skills.map((skill) => {
        const current = skill.skillId === currentSkillId;
        return (
          <li
            key={skill.skillId}
            aria-current={current ? 'step' : undefined}
            aria-label={`${skill.text.title}${skill.done ? ', réussi' : current ? ', en cours' : ''}`}
            className={cn(
              'flex h-7 min-w-7 items-center justify-center rounded-full border-2 px-2 text-[0.72rem] font-semibold transition-colors',
              skill.done && 'border-kelp bg-kelp text-raised',
              !skill.done && current && 'border-accent bg-accent text-on-accent',
              !skill.done && !current && 'border-line text-ink-faint'
            )}
          >
            {skill.done ? <Check className="size-4" strokeWidth={3} /> : skill.code}
          </li>
        );
      })}
    </ol>
  );
}
