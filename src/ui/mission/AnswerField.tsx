'use client';

/**
 * La zone de réponse : le début de la phrase est DÉJÀ écrit (jamais de page blanche),
 * l'enfant complète au clavier, avec une étiquette ou à la voix.
 * Les mots de l'énoncé se complètent en 1 clic (ou Tab).
 */

import { Keyboard } from 'lucide-react';
import { Button, Card, Kbd } from '@/ui/kit';
import { cn } from '@/ui/cn';
import { hasChoiceHole, parseChoiceHole } from './text';
import type { useAnswerInput } from './useAnswerInput';

type AnswerInput = ReturnType<typeof useAnswerInput>;

const offerAction = 'Dire mon idée';
const offerIntro = 'Pas facile de démarrer ?';
const offerLabel = `${offerIntro} ${offerAction}`;

export function AnswerField({
  starter,
  starterLabel,
  input,
  keyboardHidden,
  canRevealKeyboard,
  onRevealKeyboard,
  hitboxPx,
  disabled,
  stepNumber,
  holeOptions,
  onChooseHole,
  onOffer,
  emptyLabel = 'Choisis une étiquette ou dis ta réponse',
}: {
  /** Le début de la réponse, déjà écrit (vide pour un devoir saisi : le Précepteur n'en invente pas). */
  starter: string;
  starterLabel: string;
  input: AnswerInput;
  /** F4 / atterrissage : pas de champ clavier. */
  keyboardHidden: boolean;
  /** Fatigue des doigts : le champ est replié mais l'enfant peut le rouvrir. */
  canRevealKeyboard: boolean;
  onRevealKeyboard: () => void;
  hitboxPx: number;
  disabled: boolean;
  stepNumber: number;
  /** Le choix proposé à la place d'un trou dans la phrase (capteur d'esprit critique). */
  holeOptions: [string, string] | null;
  onChooseHole: (option: string) => void;
  /**
   * La proposition d'aide quand l'enfant semble bloqué : un petit lien dans une zone réservée à côté du titre,
   * donc sans aucun décalage de la page quand il apparaît.
   */
  onOffer?: () => void;
  /** Ce que dit la case quand le clavier est replié et qu'il n'y a encore rien. */
  emptyLabel?: string;
}) {
  const { value, inputRef, inputProps, suggestions, applyWord } = input;
  const showChips = !keyboardHidden && suggestions.activePrefix.length >= 2 && suggestions.suggestions.length > 0;
  const hole = hasChoiceHole(value);
  const parsed = parseChoiceHole(value);
  const options = holeOptions ?? parsed?.options ?? null;

  return (
    <div className="step-entry space-y-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <p className="text-[0.74rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">{starterLabel}</p>
        <div aria-live="polite" data-zone="proposition-aide" data-reserve={offerLabel} data-short={offerAction}
          className="min-w-0 text-right text-[.85rem] font-medium">
          {onOffer && <button type="button" onClick={onOffer} aria-label={offerLabel}
            className="relative cursor-pointer text-ink-soft underline underline-offset-4 before:absolute before:-inset-x-2 before:-inset-y-2 hover:text-ink">
            <span>{offerIntro} </span>{offerAction}
          </button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {starter.trim() ? (
          <span id={`debut-${stepNumber}`} className="rounded-btn bg-bg-deep/70 px-3.5 py-2.5 text-[1.05rem] font-medium leading-snug text-ink">
            {starter.trim()}
          </span>
        ) : null}
        {keyboardHidden ? (
          <div
            className={cn(
              'grid min-w-[min(10rem,100%)] flex-1 items-center rounded-btn border-2 border-dashed px-4 text-[1.1rem] font-semibold',
              value ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-faint'
            )}
            style={{ minHeight: hitboxPx }}
            aria-live="polite"
          >
            {/* Réserver la hauteur de la consigne sur deux ou trois lignes :
                la première réponse ne doit pas faire remonter les étiquettes. */}
            <span className="invisible col-start-1 row-start-1" aria-hidden="true" data-answer-space={emptyLabel} />
            <span className="col-start-1 row-start-1 min-w-0 [overflow-wrap:anywhere]">{value || emptyLabel}</span>
          </div>
        ) : (
          <>
            <label htmlFor={`reponse-${stepNumber}`} className="sr-only">
              Ta réponse pour l’étape {stepNumber}
            </label>
            <input
              id={`reponse-${stepNumber}`}
              ref={inputRef}
              type="text"
              value={value}
              disabled={disabled}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              placeholder={starter.trim() ? 'Écris la suite' : 'Ta réponse'}
              aria-describedby={starter.trim() ? `debut-${stepNumber}` : undefined}
              style={{ minHeight: hitboxPx }}
              className="min-w-[min(10rem,100%)] flex-1 rounded-btn border-2 border-line bg-raised px-4 text-[1.15rem] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint focus:border-accent disabled:opacity-60"
              {...inputProps}
            />
          </>
        )}
      </div>

      {canRevealKeyboard && keyboardHidden ? (
        <Button variant="ghost" size="sm" icon={<Keyboard />} onClick={onRevealKeyboard}>
          Écrire au clavier
        </Button>
      ) : null}

      {showChips ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Mots de l’énoncé">
          <span className="text-[0.8rem] text-ink-faint">Mots de l’énoncé</span>
          {suggestions.suggestions.map((suggestion) => (
            <button
              key={suggestion.word}
              type="button"
              onClick={() => applyWord(suggestion.word)}
              className="tap cursor-pointer rounded-chip border border-line bg-raised px-3 text-[0.92rem] font-medium text-ink transition-colors hover:border-accent hover:bg-accent-soft"
            >
              + {suggestion.word}
            </button>
          ))}
          <Kbd>Tab</Kbd>
        </div>
      ) : null}

      {hole && options ? (
        <Card tone="wax" className="space-y-2.5 p-3.5" role="group" aria-label="Choisis le bon mot">
          <p className="text-[0.92rem] text-ink">Il y a un trou dans ta phrase. Choisis le bon mot.</p>
          <div className="flex flex-wrap gap-2">
            {options.map((option) => (
              <Button key={option} variant="secondary" size="sm" onClick={() => onChooseHole(option)}>
                {option}
              </Button>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
