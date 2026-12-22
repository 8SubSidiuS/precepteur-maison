'use client';

/**
 * Prendre une fraction d'une quantité : « 3/4 de 20 ». La bande représente les 20, coupée en 4 parts égales. L'enfant trouve
 * d'abord une part, puis les 3 parts coloriées. L'outil vérifie chaque nombre et dit quoi regarder ; il n'écrit jamais
 * le résultat à sa place.
 */

import { useId, useLayoutEffect, useRef } from 'react';
import { ratFromDecimal, ratToNumber } from '@/engines/numbers/rational';
import { Hint } from '@/ui/dojo/games/parts';
import { Button } from '@/ui/kit';
import { CopyResultButton } from '../shared';
import { NumberField, UndoBar } from '../nombres/parts';
import { useUndo } from '../nombres/useUndo';
import { useToolDraft } from '../useToolDraft';
import { FractionBand, Frac, Stepper } from './parts';
import { FractionSettings } from './Settings';

export interface QuantityDraft {
  f: { n: number; d: number };
  whole: number;
  /** Ce qu'elle a écrit pour une part, puis pour toutes les parts coloriées. */
  one: string;
  all: string;
  /** Le champ qu'elle a demandé de vérifier (0 : aucun, 1 : une part, 2 : toutes les parts). */
  checked: 0 | 1 | 2;
}

export const EMPTY_QUANTITY: QuantityDraft = { f: { n: 3, d: 4 }, whole: 20, one: '', all: '', checked: 0 };

const between = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
export function isQuantityDraft(v: unknown): v is QuantityDraft {
  if (typeof v !== 'object' || v === null) return false;
  const q = v as Partial<QuantityDraft>;
  return typeof q.f === 'object' && q.f !== null && between(q.f.d, 2, 12) && between(q.f.n, 1, q.f.d) && between(q.whole, 1, 999)
    && typeof q.one === 'string' && q.one.length <= 12 && typeof q.all === 'string' && q.all.length <= 12 && between(q.checked, 0, 2);
}

export function QuantityTab() {
  const id = useId();
  const [draft, setDraft] = useToolDraft<QuantityDraft>('fractions/quantite', EMPTY_QUANTITY, isQuantityDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<QuantityDraft>(setDraft);
  const { f, whole } = draft;
  const exact = whole % f.d === 0;
  const onePart = whole / f.d;
  const isRight = (typed: string, n: number) => {
    const value = ratFromDecimal(typed);
    return value !== null && ratToNumber(value) === onePart * n;
  };
  const oneRight = exact && draft.checked >= 1 && isRight(draft.one, 1);
  const allRight = oneRight && draft.checked === 2 && isRight(draft.all, f.n);
  const several = f.n > 1;
  const done = several ? allRight : oneRight;
  const parts = `${f.n} part${several ? 's' : ''}`;

  // Une étape réussie ouvre la suivante : le champ qui servait disparaît, la main passe au nouveau champ, puis au résultat.
  const next = useRef<HTMLDivElement>(null);
  const stage = done ? 2 : oneRight ? 1 : 0;
  const before = useRef(stage);
  useLayoutEffect(() => {
    const forward = stage > before.current;
    before.current = stage;
    if (forward) (next.current?.querySelector('input') ?? next.current)?.focus();
  }, [stage]);

  const change = (patch: Partial<QuantityDraft>) => apply((q) => ({ ...q, one: '', all: '', checked: 0, ...patch }));
  const check = (step: 1 | 2) => apply((q) => ({ ...q, checked: step }));

  return (
    <div className="fraction-activite" onKeyDown={onKeyDown}>
      <FractionSettings label="Mettre mes nombres" back="Voir la bande">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="space-y-1">
            <span className="block text-[0.82rem] font-medium text-ink-soft">La quantité</span>
            <Stepper label="La quantité" value={whole} min={1} max={999} onChange={(value) => change({ whole: value })} />
          </div>
          <div className="space-y-1">
            <span className="block text-[0.82rem] font-medium text-ink-soft">En haut · parts prises</span>
            <Stepper label="Numérateur" value={f.n} min={1} max={f.d} onChange={(n) => change({ f: { ...f, n } })} />
          </div>
          <div className="space-y-1">
            <span className="block text-[0.82rem] font-medium text-ink-soft">En bas · parts en tout</span>
            <Stepper label="Dénominateur" value={f.d} min={2} max={12} onChange={(d) => change({ f: { n: Math.min(f.n, d), d } })} />
          </div>
        </div>
      </FractionSettings>

      <p className="flex flex-wrap items-center gap-3 font-display text-[1.35rem] text-ink">
        <Frac n={f.n} d={f.d} size="md" /> <span>de {whole}</span>
      </p>
      <div className="space-y-1.5">
        <p className="text-center text-sm font-semibold text-ink" aria-hidden="true">La bande entière : {whole}</p>
        <FractionBand n={f.n} d={f.d} label={`Une bande pour ${whole}, coupée en ${f.d} parts égales, dont ${f.n} en couleur`} />
        <div className="grid text-center text-sm text-ink-soft" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${f.d}, minmax(0,1fr))` }}>
          {Array.from({ length: f.d }, (_, i) => <span key={i}>{oneRight ? onePart : '?'}</span>)}
        </div>
      </div>

      {!exact ? (
        <div data-fraction-task="">
          <Hint tone="info">
            {whole} ne se partage pas en {f.d} parts entières. Calcule d’abord {f.n} × {whole}. Divise ensuite par {f.d}, avec l’outil Opérations.
          </Hint>
        </div>
      ) : (
        <>
          {!oneRight ? (
            <div className="space-y-2" data-fraction-task="">
              <label htmlFor={`${id}-une`} className="block font-semibold text-ink">
                Partage {whole} en {f.d} parts égales. Combien vaut une part ?
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <NumberField id={`${id}-une`} value={draft.one} label="Une part" placeholder="?" className="w-28"
                  onValueChange={(one) => apply((q) => ({ ...q, one, all: '', checked: 0 }), { coalesce: 'une' })} onEnter={() => check(1)} />
                <Button variant="primary" onClick={() => check(1)}>Vérifier</Button>
              </div>
              {draft.checked === 1 && (
                <Hint tone="hint">
                  {draft.one.trim() ? `Pas encore. Une part, c’est ${whole} divisé par ${f.d}.` : 'Écris d’abord ton nombre.'}
                </Hint>
              )}
            </div>
          ) : !done ? (
            <div className="space-y-2" ref={next} data-fraction-task="">
              <p className="text-ink-soft">Une part vaut {onePart}.</p>
              <label htmlFor={`${id}-toutes`} className="block font-semibold text-ink">Combien valent les {parts} en couleur ?</label>
              <div className="flex flex-wrap items-center gap-3">
                <NumberField id={`${id}-toutes`} value={draft.all} label={`Les ${parts}`} placeholder="?" className="w-28"
                  onValueChange={(all) => apply((q) => ({ ...q, all, checked: 1 }), { coalesce: 'toutes' })} onEnter={() => check(2)} />
                <Button variant="primary" onClick={() => check(2)}>Vérifier</Button>
              </div>
              {draft.checked === 2 && (
                <Hint tone="hint">
                  {draft.all.trim() ? `Pas encore. Compte les parts en couleur : il y en a ${f.n}.` : 'Écris d’abord ton nombre.'}
                </Hint>
              )}
            </div>
          ) : (
            <div className="space-y-2" ref={next} tabIndex={-1} role="group" aria-label="Résultat" data-fraction-task="">
              <Hint tone="good">
                <strong>{f.n}/{f.d} de {whole} = {onePart * f.n}</strong><br />
                Oui ! Tu as divisé par {f.d}{several ? `, puis multiplié par ${f.n}` : ''}.
              </Hint>
              <div className="flex flex-wrap gap-2">
                <CopyResultButton text={`${f.n}/${f.d} de ${whole} = ${onePart * f.n}`} showText={false} label="Copier pour mon cahier" />
                <Button variant="soft" onClick={() => change({})}>Refaire la question</Button>
              </div>
            </div>
          )}
        </>
      )}

      <UndoBar hideInactive onUndo={undo} canUndo={canUndo} restartLabel="Recommencer" restartQuestion="Revenir aux nombres du départ ?"
        onRestart={() => { forget(); setDraft(EMPTY_QUANTITY); }}
        hasWork={draft.one !== '' || draft.all !== '' || whole !== EMPTY_QUANTITY.whole || f.n !== EMPTY_QUANTITY.f.n || f.d !== EMPTY_QUANTITY.f.d} />
    </div>
  );
}
