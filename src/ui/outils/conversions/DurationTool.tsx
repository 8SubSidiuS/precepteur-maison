'use client';

/**
 * Les durées : jours, heures, minutes, secondes. Pas de tableau en base dix ici : « 1 h = 60 min ».
 * L'enfant tape sa durée, choisit l'unité d'arrivée, calcule, puis tape SA réponse : l'outil dit si elle est juste et,
 * sinon, où est le piège (le plus fréquent : 2,30 h n'est pas 2 h 30 min). Voir le calcul demande deux gestes.
 */

import { Check, Clock } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import {
  DURATION_RULES,
  DURATION_UNITS,
  checkDurationAnswer,
  convertDuration,
  convertMixedDuration,
  partsText,
  type DurationConversion,
  type DurationUnit,
} from '@/engines/numbers/duration';
import { ratDiv, ratInt } from '@/engines/numbers/rational';
import { MinuteDial } from './MinuteDial';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Card, Chip, Segmented } from '@/ui/kit';
import { AzertyInput, CopyResultButton } from '../shared';
import { NumberField, TwoStepButton, UndoBar, UnitChoice } from '../nombres/parts';
import { useUndo } from '../nombres/useUndo';
import { useToolInHomework } from '../place';
import { useToolDraft } from '../useToolDraft';

export interface DurationDraft {
  mode: 'une' | 'ensemble';
  value: string;
  from: DurationUnit;
  to: DurationUnit;
  parts: Record<DurationUnit, string>;
  answer: string;
  checked: boolean;
  revealed: boolean;
}

export const EMPTY_DURATION: DurationDraft = {
  mode: 'une',
  value: '',
  from: 'min',
  to: 'h',
  parts: { j: '', h: '', min: '', s: '' },
  answer: '',
  checked: false,
  revealed: false,
};

const UNIT_SYMBOLS: DurationUnit[] = ['j', 'h', 'min', 's'];

/** « 1/3 h » : 20 min en heures ne s'écrit ni avec une virgule ni en unités entières. */
function fractionOfUnit({ seconds, to }: DurationConversion): string {
  const one = DURATION_UNITS.find((u) => u.symbol === to)?.seconds ?? 1;
  const { n, d } = ratDiv(seconds, ratInt(one));
  return `${n}/${d} ${to}`;
}

export function isDurationDraft(v: unknown): v is DurationDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Partial<DurationDraft>;
  const isUnit = (x: unknown): x is DurationUnit => typeof x === 'string' && (UNIT_SYMBOLS as string[]).includes(x);
  return (
    (d.mode === 'une' || d.mode === 'ensemble') &&
    typeof d.value === 'string' &&
    isUnit(d.from) &&
    isUnit(d.to) &&
    typeof d.parts === 'object' &&
    d.parts !== null &&
    UNIT_SYMBOLS.every((u) => typeof (d.parts as Record<string, unknown>)[u] === 'string') &&
    typeof d.answer === 'string' &&
    typeof d.checked === 'boolean' &&
    typeof d.revealed === 'boolean'
  );
}

export interface DurationSeed {
  nonce: number;
  value: string;
  unit: DurationUnit;
}

export function DurationTool({
  seed,
  onSeedUsed,
  onSuccess,
  onKeep,
}: {
  seed: DurationSeed | null;
  /** La durée venue d'ailleurs est posée : elle n'a plus à être rapportée quand on revient sur cet onglet. */
  onSeedUsed?: () => void;
  onSuccess: (key: string) => void;
  onKeep?: (numberText: string, unit: string, source: { numberText: string; unit: string }) => void;
}) {
  const inHomework = useToolInHomework();
  const [draft, setDraft] = useToolDraft<DurationDraft>('conversions/durees', EMPTY_DURATION, isDurationDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<DurationDraft>(setDraft);

  const conversion: DurationConversion = useMemo(
    () => (draft.mode === 'une' ? convertDuration(draft.value, draft.from, draft.to) : convertMixedDuration(draft.parts, draft.to)),
    [draft.mode, draft.value, draft.from, draft.to, draft.parts]
  );
  const verdict = useMemo(
    () => (draft.checked && conversion.ok ? checkDurationAnswer(conversion, draft.answer) : null),
    [draft.checked, draft.answer, conversion]
  );

  const lastSeed = useRef<number | null>(null);
  useEffect(() => {
    if (!seed || lastSeed.current === seed.nonce) return;
    lastSeed.current = seed.nonce;
    apply({ ...EMPTY_DURATION, mode: 'une', value: seed.value, from: seed.unit, to: seed.unit === 'h' ? 'min' : 'h' });
    onSeedUsed?.();
  }, [seed, apply, onSeedUsed]);

  const key = conversion.ok ? `duree|${conversion.given}|${conversion.to}` : '';
  const success = verdict?.status === 'juste' && conversion.ok && conversion.seconds.n > BigInt(0);
  useEffect(() => {
    if (success && key) onSuccess(key);
  }, [success, key, onSuccess]);

  const hasWork = draft.value !== '' || draft.answer !== '' || UNIT_SYMBOLS.some((u) => draft.parts[u] !== '');
  const reset = { answer: '', checked: false, revealed: false };

  const resultLine = conversion.ok
    ? `${conversion.givenDisplay} = ${[conversion.exactDisplay ? `${conversion.exactDisplay} ${conversion.to}` : null, conversion.parts && conversion.parts.length > 1 && partsText(conversion.parts) !== conversion.givenDisplay ? partsText(conversion.parts) : null]
        .filter(Boolean)
        .join(' = ') || fractionOfUnit(conversion)}`
    : '';

  return (
    <div className="space-y-5" onKeyDown={onKeyDown}>
      <Card tone="wax" className="space-y-2 p-4">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Clock className="size-5" aria-hidden="true" /> À retenir
        </p>
        <ul className="flex flex-wrap gap-2" aria-label="Les égalités à retenir">
          {DURATION_RULES.map((rule) => (
            <li key={rule}>
              <Chip tone="plain" className="bg-raised/80 text-[1rem] font-semibold text-ink">
                {rule}
              </Chip>
            </li>
          ))}
        </ul>
        <p className="text-[0.92rem] text-ink-soft">Une demi-heure dure 30 minutes. Donc 2,5 h, c’est 2 h 30 min.</p>
      </Card>

      <Segmented<DurationDraft['mode']>
        label="Comment est écrite ta durée ?"
        value={draft.mode}
        onChange={(mode) => apply({ ...draft, ...reset, mode })}
        options={[
          { value: 'une', label: 'Une seule unité' },
          { value: 'ensemble', label: 'Plusieurs unités' },
        ]}
      />

      {draft.mode === 'une' ? (
        <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
          <label className="space-y-1">
            <span className="block text-[0.85rem] font-medium text-ink-soft">Ma durée</span>
            <NumberField
              value={draft.value}
              onValueChange={(value) => apply({ ...draft, ...reset, value }, { coalesce: 'duree' })}
              label="Ma durée à convertir"
              className="w-36"
            />
          </label>
          <div className="space-y-3">
            <UnitChoice label="Je pars de" units={UNIT_SYMBOLS} value={draft.from} onPick={(from) => apply({ ...draft, ...reset, from: from as DurationUnit })} tone="from" />
            <UnitChoice label="Je vais vers" units={UNIT_SYMBOLS} value={draft.to} onPick={(to) => apply({ ...draft, ...reset, to: to as DurationUnit })} tone="to" />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            {DURATION_UNITS.map((u) => (
              <label key={u.symbol} className="space-y-1">
                <span className="block text-[0.85rem] font-medium text-ink-soft">{u.symbol}</span>
                <NumberField
                  value={draft.parts[u.symbol]}
                  onValueChange={(v) => apply({ ...draft, ...reset, parts: { ...draft.parts, [u.symbol]: v } }, { coalesce: `partie-${u.symbol}` })}
                  label={`Nombre de ${u.name}s`}
                  placeholder="0"
                  maxLength={6}
                  className="w-24"
                />
              </label>
            ))}
          </div>
          <UnitChoice label="Je veux le total en" units={UNIT_SYMBOLS} value={draft.to} onPick={(to) => apply({ ...draft, ...reset, to: to as DurationUnit })} tone="to" />
        </div>
      )}

      {!conversion.ok ? (
        <Hint tone="info">{conversion.problem ?? 'Écris une durée, puis choisis les unités.'}</Hint>
      ) : (
        <div className="space-y-4">
          <div className="rounded-card border-2 border-accent/40 bg-accent-soft/60 p-4">
            <p className="mb-3 font-display text-[1.2rem] text-ink">
              {conversion.givenDisplay} = ? {conversion.to}
            </p>
            <div className="flex flex-wrap items-end gap-3">
              {/* min-w-0 / max-w-full : à 320 px, le champ de 13 rem (davantage avec le texte agrandi) sortait de la carte et la page défilait de côté. */}
              <label className="min-w-0 max-w-full space-y-1">
                <span className="block text-[0.85rem] font-medium text-ink-soft">Ma réponse</span>
                <AzertyInput
                  value={draft.answer}
                  onValueChange={(answer) => apply({ ...draft, answer, checked: false }, { coalesce: 'reponse-duree' })}
                  aria-label="Ma réponse"
                  placeholder={draft.to === 'h' ? '2,5 ou 2 h 30 min' : 'ex. 90'}
                  autoComplete="off"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') apply({ ...draft, checked: true });
                  }}
                  className="tap w-52 max-w-full text-center text-lg"
                />
              </label>
              <Button variant="primary" size="lg" onClick={() => apply({ ...draft, checked: true })}>
                Vérifier ma réponse
              </Button>
            </div>
          </div>

          {verdict?.status === 'juste' ? (
            <div className="space-y-3">
              <Hint tone="good">Ta réponse est juste : {resultLine}.</Hint>
              <div className="flex flex-wrap items-center gap-3">
                <CopyResultButton text={resultLine} label="Copier pour mon cahier" />
                {onKeep && conversion.exact ? (
                  <Button variant="soft" icon={<Check />} onClick={() => onKeep(conversion.exact ?? '', conversion.to, { numberText: draft.mode === 'une' ? draft.value : '', unit: draft.mode === 'une' ? draft.from : '' })}>
                    Garder {conversion.exactDisplay ?? conversion.exact} {conversion.to} pour mon problème
                  </Button>
                ) : null}
              </div>
            </div>
          ) : verdict?.status === 'pas-encore' ? (
            <Hint tone="hint">Pas encore. {verdict.hint}</Hint>
          ) : verdict?.status === 'vide' ? (
            <Hint tone="info">{verdict.hint}</Hint>
          ) : (
            <Hint tone="info">Calcule dans ta tête ou sur ton cahier, puis tape ta réponse.{draft.to === 'h' ? ' Tu peux écrire 2,5 h ou 2 h 30 min.' : ''}</Hint>
          )}

          {(draft.revealed || verdict?.status === 'juste') && <MinuteDial key={conversion.seconds.n + '/' + conversion.seconds.d} seconds={conversion.seconds} />}
          {draft.revealed ? (
            <Card tone="plain" className="space-y-1.5 p-4" aria-live="polite">
              <p className="font-semibold text-ink">Le calcul</p>
              {conversion.steps.map((line) => (
                <p key={line} className="text-ink-soft">
                  {line}
                </p>
              ))}
              <p className="font-display text-[1.3rem] text-ink">{resultLine}</p>
              {conversion.trap ? <p className="text-[0.92rem] text-ink-soft">{conversion.trap}</p> : null}
            </Card>
          ) : inHomework ? null : (
            <TwoStepButton
              label="Voir le calcul"
              confirmLabel="Oui, montre-moi le calcul"
              question="Tu veux vraiment voir le calcul ?"
              variant="secondary"
              onConfirm={() => apply({ ...draft, revealed: true })}
            />
          )}
        </div>
      )}

      <UndoBar
        onUndo={undo}
        canUndo={canUndo}
        onRestart={() => {
          forget();
          setDraft(EMPTY_DURATION);
        }}
        hasWork={hasWork}
      />
    </div>
  );
}
