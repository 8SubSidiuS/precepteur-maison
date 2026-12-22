'use client';

import { Check, Keyboard } from 'lucide-react';
import type { DojoLevelNumber } from '@/engines/hardware-ergonomics/dojo-engine';
import { cn } from '@/ui/cn';
import { MedailleArt } from '@/ui/illustrations/dojo/medaille';
import { levelTone, type LevelTone } from './curriculum';

const OBJETS: Record<string, string> = {
  'dojo-1-1': 'bouee',
  'dojo-1-2': 'ferry',
  'dojo-1-3': 'radio',
  'dojo-1-4': 'vague',
  'dojo-2-1': 'reperes',
  'dojo-2-2': 'rangee',
  'dojo-2-3': 'mots',
  'dojo-2-4': 'zero-souris',
  'dojo-3-1': 'gomme',
  'dojo-3-2': 'surligneur',
  'dojo-3-3': 'copies',
  'dojo-4-1': 'calculatrice',
  'dojo-4-2': 'conversion',
  'dojo-4-3': 'geometrie',
  'dojo-5-1': 'dossiers',
  'dojo-5-2': 'etiquette',
  'dojo-5-3': 'fiche',
};

/** Classes de teinte par niveau (jetons nommés uniquement). */
export const TONE_STYLES: Record<LevelTone, { soft: string; solid: string; text: string; ring: string }> = {
  cap: { soft: 'bg-cap-soft', solid: 'bg-cap', text: 'text-cap', ring: 'border-cap' },
  kelp: { soft: 'bg-kelp-soft', solid: 'bg-kelp', text: 'text-kelp', ring: 'border-kelp' },
  lilac: { soft: 'bg-lilac-soft', solid: 'bg-lilac', text: 'text-lilac', ring: 'border-lilac' },
  wax: { soft: 'bg-wax-soft', solid: 'bg-wax', text: 'text-ink', ring: 'border-wax' },
  buoy: { soft: 'bg-buoy-soft', solid: 'bg-buoy', text: 'text-buoy', ring: 'border-buoy' },
};

/** Une vignette peinte par compétence. Le contour pointillé ou la coche indiquent l'acquisition. */
export function SkillMedal({
  skillId,
  level,
  done,
  size = 48,
  className,
}: {
  skillId: string;
  level: DojoLevelNumber;
  done: boolean;
  size?: number;
  className?: string;
}) {
  const illustration = Object.hasOwn(OBJETS, skillId) ? `/illustrations/gouache-v1/permis-${OBJETS[skillId]}.webp` : null;
  const tone = TONE_STYLES[levelTone(level)];
  return (
    <span
      aria-hidden="true"
      className={cn('relative inline-flex shrink-0 items-center justify-center rounded-full', done ? tone.text : 'text-ink-faint', className)}
      style={{ width: size, height: size }}
    >
      <MedailleArt done={done} color={`var(--c-${levelTone(level)})`} soft={`var(--c-${levelTone(level)}-soft)`} px={size} className="pointer-events-none absolute inset-0 size-full" />
      {illustration ? (
        <span className="relative size-[71%] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${illustration})` }} />
      ) : (
        <Keyboard className="relative size-[42%]" />
      )}
      {done ? (
        <span className="absolute -bottom-1 -right-1 flex size-[38%] items-center justify-center rounded-full bg-kelp text-raised">
          <Check className="size-[70%]" strokeWidth={3.5} />
        </span>
      ) : null}
    </span>
  );
}
