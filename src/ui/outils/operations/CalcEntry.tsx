'use client';

/**
 * « Ton calcul » : l'enfant écrit SES nombres (premier nombre, opération, second nombre) avant tout.
 * Les exemples ne sont que de petites puces discrètes. Rien ne bouge dans la grille tant qu'il n'a pas demandé
 * à « Poser l'opération ».
 */

import { ChevronDown, Equal } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import type { DivisionMode, OperationSymbol, SubMethod } from '@/engines/arithmetic';
import { cn } from '@/ui/cn';
import { Button, Card, ReadAloudButton, Segmented } from '@/ui/kit';
import { AzertyInput } from '../shared';
import { UNTIL_THE_END, type Entry } from './draft';
import type { Example } from './examples';

const OPERATORS: Array<{ symbol: OperationSymbol; label: string; name: string }> = [
  { symbol: '+', label: '+', name: 'plus' },
  { symbol: '-', label: '−', name: 'moins' },
  { symbol: '×', label: '×', name: 'fois' },
  { symbol: '÷', label: '÷', name: 'divisé par' },
];

const INSTRUCTION = 'Écris les deux nombres de ton exercice, avec une virgule s’il y en a une.';

export function CalcEntry({
  entry,
  onChange,
  onPose,
  allOps,
  integers,
  onMoreOps,
  examples,
  onExample,
  compactMethods,
}: {
  entry: Entry;
  onChange: (change: Partial<Entry>) => void;
  onPose: () => void;
  /** Toutes les opérations sont visibles (sinon seulement + et −, avec « Plus d'opérations »). */
  allOps: boolean;
  /** Les deux nombres tapés sont entiers : la division peut alors donner un quotient et un reste. */
  integers: boolean;
  onMoreOps: () => void;
  examples: Example[];
  onExample: (example: Example) => void;
  /** Cache le choix de méthode de la soustraction (palier Ludique). */
  compactMethods: boolean;
}) {
  const visible = allOps ? OPERATORS : OPERATORS.slice(0, 2);
  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onPose();
    }
  };

  return (
    <Card tone="tinted" className="calcul-saisie space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-ink-soft">{INSTRUCTION}</p>
        <ReadAloudButton text={INSTRUCTION} label="Lis-moi" />
      </div>
      <div className="calcul-champs flex flex-wrap items-center gap-3">
        <label className="flex flex-col gap-1 text-[0.85rem] font-medium text-ink-soft">
          Premier nombre
          <AzertyInput
            value={entry.a}
            onValueChange={(a) => onChange({ a })}
            onKeyDown={onEnter}
            inputMode="decimal"
            autoComplete="off"
            placeholder="ex. 23,4"
            aria-label="Premier nombre"
            className="tap w-36 text-center font-display text-xl"
          />
        </label>
        {/* `flex-wrap` : à 320 px avec le texte à 130 %, les quatre signes ne tiennent plus sur une ligne et ÷ sortait de la carte. */}
        <div role="radiogroup" aria-label="Opération" className="flex flex-wrap items-end gap-1.5 self-end">
          {visible.map((o) => (
            <button
              key={o.symbol}
              type="button"
              role="radio"
              aria-checked={entry.op === o.symbol}
              aria-label={o.name}
              onClick={() => onChange({ op: o.symbol })}
              className={cn(
                'tap cursor-pointer rounded-btn border-2 px-4 font-display text-xl transition-colors',
                entry.op === o.symbol
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-line bg-raised text-ink hover:border-ink-faint'
              )}
            >
              {o.label}
            </button>
          ))}
          {!allOps ? (
            <Button variant="ghost" size="sm" onClick={onMoreOps} iconRight={<ChevronDown />}>
              Plus d’opérations
            </Button>
          ) : null}
        </div>
        <label className="flex flex-col gap-1 text-[0.85rem] font-medium text-ink-soft">
          Second nombre
          <AzertyInput
            value={entry.b}
            onValueChange={(b) => onChange({ b })}
            onKeyDown={onEnter}
            inputMode="decimal"
            autoComplete="off"
            placeholder="ex. 12"
            aria-label="Second nombre"
            className="tap w-36 text-center font-display text-xl"
          />
        </label>
        <Button variant="primary" icon={<Equal />} onClick={onPose} className="self-end">
          Poser l’opération
        </Button>
      </div>

      {entry.op === '÷' ? (
        <div className="space-y-3">
          {integers ? (
            <Segmented<DivisionMode>
              label="Quel quotient ?"
              value={entry.mode}
              onChange={(mode) => onChange({ mode })}
              options={[
                { value: 'euclidienne', label: 'Quotient et reste' },
                { value: 'decimale', label: 'Quotient décimal' },
              ]}
            />
          ) : (
            <p className="text-[0.9rem] text-ink-soft">Avec une virgule, on cherche un quotient décimal.</p>
          )}
          {!integers || entry.mode === 'decimale' ? (
            <Segmented<number>
              label="Jusqu’où après la virgule ?"
              value={entry.decimals}
              onChange={(decimals) => onChange({ decimals })}
              options={[
                { value: 1, label: '1 chiffre' },
                { value: 2, label: '2 chiffres' },
                { value: 3, label: '3 chiffres' },
                { value: UNTIL_THE_END, label: 'Jusqu’au bout' },
              ]}
            />
          ) : null}
        </div>
      ) : null}

      {entry.op === '-' && !compactMethods ? (
        <Segmented<SubMethod>
          label="Méthode de la soustraction"
          value={entry.method}
          onChange={(method) => onChange({ method })}
          options={[
            { value: 'compensation', label: 'Par compensation (+10 et +1)' },
            { value: 'emprunt', label: 'Par emprunt' },
          ]}
        />
      ) : null}

      {examples.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[0.82rem] text-ink-faint">Pour essayer :</span>
          {examples.map((ex) => (
            <button
              key={`${ex.a}${ex.op}${ex.b}`}
              type="button"
              onClick={() => onExample(ex)}
              className="tap cursor-pointer rounded-chip bg-bg-deep/60 px-3 text-[0.85rem] text-ink-soft transition-colors hover:bg-bg-deep hover:text-ink"
            >
              {ex.a} {ex.op === '-' ? '−' : ex.op} {ex.b}
            </button>
          ))}
        </div>
      ) : null}
    </Card>
  );
}
