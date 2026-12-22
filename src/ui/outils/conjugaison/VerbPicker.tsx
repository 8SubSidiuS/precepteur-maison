'use client';

/**
 * Saisie du verbe : un champ, une aide à l'écriture (verbes connus qui commencent pareil, accents facultatifs),
 * et un bouton « Conjuguer ». Un verbe connu s'affiche tout de suite ; pour un verbe qu'on ne connaît pas, c'est
 * l'enfant qui valide (Entrée ou le bouton), pour ne pas lui montrer des messages pendant qu'il tape.
 */

import { Search } from 'lucide-react';
import { useId, type RefObject } from 'react';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, ReadAloudButton } from '@/ui/kit';

export function VerbPicker({
  inputRef,
  value,
  onChange,
  onSubmit,
  suggestions,
  suggestionsTitle,
  onPick,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  suggestions: string[];
  suggestionsTitle: string;
  onPick: (verb: string) => void;
}) {
  const { band } = useAgeUi();
  const id = useId();
  const young = band === 'explorateur';
  const instruction = 'Écris un verbe à l’infinitif, par exemple finir.';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className={cn('font-semibold text-ink', young ? 'text-[1.25rem]' : 'text-[1.05rem]')}>
          Ton verbe
        </label>
        <ReadAloudButton text={instruction} compact />
        <span className="text-[0.9rem] text-ink-soft">À l’infinitif, comme « finir ».</span>
      </div>

      <div className="flex flex-wrap items-stretch gap-3">
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (!event.repeat && value.trim()) onSubmit();
            }
          }}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={40}
          placeholder="finir"
          className={cn(
            'tap min-w-0 flex-1 basis-48 rounded-btn border-2 border-line bg-raised px-4 text-ink outline-none focus:border-accent',
            young ? 'min-h-[3.5rem] text-[1.5rem]' : 'text-[1.2rem]'
          )}
        />
        <Button variant="primary" size={young ? 'xl' : 'lg'} icon={<Search />} onClick={onSubmit} disabled={value.trim() === ''}>
          Conjuguer
        </Button>
      </div>

      {suggestions.length > 0 ? (
        <div role="group" aria-label={suggestionsTitle} className="flex flex-wrap items-center gap-2">
          <span className="text-[0.9rem] text-ink-soft">{suggestionsTitle}</span>
          {suggestions.map((verb) => (
            <Button
              key={verb}
              variant="soft"
              size={young ? 'lg' : 'md'}
              aria-label={`Choisir le verbe ${verb}`}
              onClick={() => onPick(verb)}
            >
              {verb}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
