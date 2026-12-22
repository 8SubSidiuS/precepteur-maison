'use client';

/**
 * Clavier à l'écran (facultatif) : un clavier AZERTY. L'enfant choisit le caractère qu'elle cherche, la touche s'éclaire (avec les
 * repères en relief F et J) : elle garde les yeux sur l'écran. Pour l'enfant, c'est « le clavier » : « radar » ne nomme que le radar des
 * contrôles (K5), d'où le nom interne de ce fichier seul.
 * Il ne devine jamais la prochaine touche à sa place : ce serait donner la réponse.
 */

import { useMemo } from 'react';
import { AZERTY_VISUAL_KEYBOARD_ROWS, getVisualRadarKeyState } from '@/engines/hardware-ergonomics/writing-copilot';
import { cn } from '@/ui/cn';

export function RadarKeyboard({
  target,
  choices,
  onTarget,
  autoDigitsWithoutShift = true,
  preserveMathSymbols = false,
}: {
  target: string | null;
  /** Caractères proposés (« Je cherche… »). */
  choices: string[];
  onTarget: (char: string) => void;
  autoDigitsWithoutShift?: boolean;
  preserveMathSymbols?: boolean;
}) {
  const state = useMemo(() => (target ? getVisualRadarKeyState(target) : null), [target]);
  const highlighted = state?.highlightedKeyLabel.toUpperCase() ?? null;
  const digitKey = AZERTY_VISUAL_KEYBOARD_ROWS[0].find((cell) => cell.autoDigitLabel === target);
  const needsShift = !!digitKey && (!autoDigitsWithoutShift || (preserveMathSymbols && !/[\p{L}\p{N}]/u.test(digitKey.keyLabel)));
  const directionHint = needsShift
    ? `Maintiens Maj et appuie sur la touche « ${digitKey.keyLabel} », ou utilise le pavé numérique.`
    : state?.guidance.directionHint;

  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.9rem] font-medium text-ink-soft">Je cherche la touche…</span>
        {choices.map((char) => (
          <button
            key={char}
            type="button"
            onClick={() => onTarget(char)}
            aria-pressed={target === char}
            className={cn(
              'tap cursor-pointer rounded-lg border px-2.5 text-[0.95rem] font-semibold transition-colors',
              target === char ? 'border-wax bg-wax text-ink' : 'border-line bg-raised text-ink hover:border-ink-faint'
            )}
          >
            {char === ' ' ? 'Espace' : char}
          </button>
        ))}
      </div>

      <p className="min-h-[1.4em] text-[0.9rem] text-ink" aria-live="polite">
        {state ? (
          <>
            <strong className="rounded-md bg-wax-soft px-1.5 py-0.5">{state.guidance.targetKey}</strong>{' '}
            <span className="text-ink-soft">
              ({state.guidance.hand === 'MAIN_GAUCHE' ? 'main gauche' : 'main droite'}, index posé sur {state.guidance.anchorBar}).{' '}
              {directionHint}
            </span>
          </>
        ) : (
          <span className="text-ink-faint">Les petits traits bleus sont les repères en relief sous tes index (F et J).</span>
        )}
      </p>

      <div className="select-none space-y-1.5" aria-hidden="true">
        {AZERTY_VISUAL_KEYBOARD_ROWS.map((row, rowIndex) => (
          <div key={rowIndex} className="flex items-center justify-center gap-1" style={{ paddingLeft: rowIndex * 10 }}>
            {row.map((cell) => {
              const isTarget =
                highlighted !== null &&
                (cell.keyLabel.toUpperCase() === highlighted || cell.autoDigitLabel === target);
              return (
                <div
                  key={cell.keyLabel}
                  className={cn(
                    'relative flex h-10 min-w-8 flex-col items-center justify-center rounded-lg border px-1.5 text-[0.8rem] transition-colors sm:min-w-10',
                    isTarget
                      ? 'scale-110 border-wax bg-wax font-bold text-ink shadow-soft'
                      : cell.isTactileAnchorFJ
                        ? 'border-cap bg-cap-soft font-semibold text-ink'
                        : 'border-line bg-raised text-ink-soft'
                  )}
                >
                  {cell.autoDigitLabel ? (
                    <span className={cn('text-[0.6rem] leading-none', isTarget ? 'text-ink' : 'text-kelp')}>
                      {cell.autoDigitLabel}
                    </span>
                  ) : null}
                  <span className="leading-none">{cell.keyLabel}</span>
                  {cell.isTactileAnchorFJ ? (
                    <span className="absolute bottom-0.5 h-0.5 w-3.5 rounded-full bg-cap" />
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
        <div className="flex justify-center pt-0.5">
          <div
            className={cn(
              'rounded-lg border px-14 py-1.5 text-[0.7rem] font-semibold',
              highlighted === 'ESPACE' ? 'border-wax bg-wax text-ink' : 'border-line bg-raised text-ink-faint'
            )}
          >
            Espace · deux fois = un point
          </div>
        </div>
      </div>
    </div>
  );
}
