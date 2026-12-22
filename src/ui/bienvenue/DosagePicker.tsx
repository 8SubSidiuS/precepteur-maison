'use client';

/**
 * Dosage des passions dans les devoirs, en mots d'enfant (règle 20/80).
 * « Souvent » = IMMERSIF_20_80, « Juste un peu » = TOUCHES_DISCRETES, « Pas du tout » = SOBRE_NEUTRE.
 */

import { navigateRadios } from '@/ui/kit/Controls';
import { Leaf, Sparkles, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Kbd } from '@/ui/kit';

export type DosageMode = 'IMMERSIF_20_80' | 'TOUCHES_DISCRETES' | 'SOBRE_NEUTRE';

export const DOSAGE_OPTIONS: Array<{ value: DosageMode; label: string; hint: string; icon: ReactNode }> = [
  {
    value: 'IMMERSIF_20_80',
    label: 'Souvent, ça m’aide',
    hint: 'Tu retrouves tes passions dans les exemples et les indices.',
    icon: <Sparkles />,
  },
  {
    value: 'TOUCHES_DISCRETES',
    label: 'Juste un peu',
    hint: 'Un exemple de temps en temps.',
    icon: <Leaf />,
  },
  {
    value: 'SOBRE_NEUTRE',
    label: 'Pas du tout, je préfère simple',
    hint: 'Les exemples restent sans lien avec tes passions.',
    icon: <Target />,
  },
];

export function DosagePicker({
  value,
  onChange,
  showKeys,
  label = 'Passions dans les devoirs',
}: {
  value: DosageMode;
  onChange: (mode: DosageMode) => void;
  showKeys?: boolean;
  label?: string;
}) {
  const play = useUiSound();
  return (
    <div role="radiogroup" onKeyDown={navigateRadios} data-options="" aria-label={label} className="grid gap-3">
      {DOSAGE_OPTIONS.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              play('pick');
              onChange(option.value);
            }}
            className={cn(
              'tap flex cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3.5 text-left transition-colors',
              selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
            )}
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-deep text-ink [&>svg]:size-5">
              {option.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{option.label}</span>
              <span className="block text-[0.85rem] text-ink-soft">{option.hint}</span>
            </span>
            {showKeys ? <Kbd>{index + 1}</Kbd> : null}
          </button>
        );
      })}
    </div>
  );
}
