'use client';

/**
 * Choix de l'ambiance (Doux / Jour / Soir / Auto). Le choix s'applique tout de suite :
 * l'écran lui-même sert d'aperçu, pas besoin de vignettes colorées.
 */

import { navigateRadios } from '@/ui/kit/Controls';
import { Moon, Sun, SunMoon, Sunrise } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ColorMode } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Kbd } from '@/ui/kit';

export const THEME_OPTIONS: Array<{ value: ColorMode; label: string; hint: string; icon: ReactNode }> = [
  { value: 'doux', label: 'Doux', hint: 'Crème, qui n’éblouit pas', icon: <Sunrise /> },
  { value: 'jour', label: 'Jour', hint: 'Clair et net', icon: <Sun /> },
  { value: 'soir', label: 'Soir', hint: 'Sombre, pour la nuit', icon: <Moon /> },
  { value: 'auto', label: 'Auto', hint: 'Doux le jour, Soir dès 18 h', icon: <SunMoon /> },
];

export function themeLabel(mode: ColorMode): string {
  return THEME_OPTIONS.find((o) => o.value === mode)?.label ?? mode;
}

export function ThemePicker({
  value,
  onChange,
  options = THEME_OPTIONS.map((o) => o.value),
  showKeys,
  label = 'Couleur du fond',
}: {
  value: ColorMode;
  onChange: (mode: ColorMode) => void;
  /** Modes proposés (les plus jeunes en voient 3). */
  options?: ColorMode[];
  /** Affiche les touches 1, 2, 3… (rencontre). */
  showKeys?: boolean;
  label?: string;
}) {
  const play = useUiSound();
  const shown = THEME_OPTIONS.filter((o) => options.includes(o.value));
  return (
    <div
      role="radiogroup" onKeyDown={navigateRadios} data-options=""
      aria-label={label}
      className="theme-options grid gap-3"
    >
      {shown.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (index === 0 && !options.includes(value)) ? 0 : -1}
            onClick={() => {
              play('pick');
              onChange(option.value);
            }}
            className={cn(
              'tap flex cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3 text-left transition-colors',
              selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-deep text-ink [&>svg]:size-5">
              {option.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{option.label}</span>
              <span className="block text-[0.82rem] text-ink-soft">{option.hint}</span>
            </span>
            {showKeys ? <Kbd>{index + 1}</Kbd> : null}
          </button>
        );
      })}
    </div>
  );
}
