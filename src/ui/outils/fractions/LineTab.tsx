'use client';

/**
 * Placer une fraction sur une demi-droite graduée : la droite est coupée en parts égales (le dénominateur), elle touche la
 * graduation qui convient. Les graduations ne portent que les nombres entiers, sinon placer la fraction serait trop facile :
 * un bouton permet d'afficher les fractions si elle veut de l'aide. Voir la réponse demande deux gestes.
 */

import { ArrowLeft, ArrowRight, Eye } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readFraction, type Fraction } from '@/engines/numbers/fractions';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Toggle } from '@/ui/kit';
import { TickLine, tickZones, type MarkDef, type TickDef } from '../nombres/TickLine';
import { TwoStepButton, UndoBar } from '../nombres/parts';
import { useUndo } from '../nombres/useUndo';
import { FractionSettings } from './Settings';
import { revealOnOpen, revealPanel } from '../reveal';
import { useToolDraft } from '../useToolDraft';
import { Frac, Stepper } from './parts';

export interface FractionLineDraft {
  f: Fraction;
  /** La droite va de 0 jusqu'à ce nombre entier. */
  max: number;
  /** La graduation touchée (nombre de parts depuis 0), ou `null`. */
  picked: number | null;
  revealed: boolean;
  showLabels: boolean;
}

export const EMPTY_FRACTION_LINE: FractionLineDraft = { f: { n: 3, d: 4 }, max: 1, picked: null, revealed: false, showLabels: false };

export function isFractionLineDraft(v: unknown): v is FractionLineDraft {
  if (typeof v !== 'object' || v === null) return false;
  const l = v as Partial<FractionLineDraft>;
  const f = l.f;
  return (
    !!f &&
    Number.isInteger(f.n) &&
    Number.isInteger(f.d) &&
    f.d >= 2 &&
    f.d <= 12 &&
    f.n >= 0 &&
    Number.isInteger(l.max) &&
    (l.max as number) >= 1 &&
    (l.max as number) <= 4 &&
    // Le haut va de 0 à d × (fin de la droite), et la graduation touchée est sur la droite : comme les boutons et les graduations.
    f.n <= f.d * (l.max as number) &&
    (l.picked === null || (Number.isInteger(l.picked) && (l.picked as number) >= 0 && (l.picked as number) <= f.d * (l.max as number))) &&
    typeof l.revealed === 'boolean' &&
    typeof l.showLabels === 'boolean'
  );
}

export function FractionLineTab() {
  const [draft, setDraft] = useToolDraft<FractionLineDraft>('fractions/droite', EMPTY_FRACTION_LINE, isFractionLineDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<FractionLineDraft>(setDraft);
  const { f, max, picked } = draft;
  const count = f.d * max;

  const [counting, setCounting] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  function walk(by: number, keyboard: boolean) {
    const next = Math.min(count, Math.max(0, (picked ?? 0) + by));
    if (keyboard && next === 0) forward.current?.focus();
    if (keyboard && next === count) back.current?.focus();
    setCounting(true);
    apply(l => ({ ...l, picked: next }));
  }

  const ticks = useMemo<TickDef[]>(
    () =>
      Array.from({ length: count + 1 }, (_, k) => ({
        pos: k / count,
        major: k % f.d === 0,
        label: k % f.d === 0 ? String(k / f.d) : draft.showLabels && (count <= 8 || Math.abs(k - (picked ?? 0)) <= 1) ? `${k}/${f.d}` : undefined,
      })),
    [count, f.d, draft.showLabels, picked]
  );
  const zones = useMemo(
    () => tickZones(ticks, (k) => (k % f.d === 0 ? `Graduation ${k / f.d}` : `Graduation ${k} sur ${f.d}`), (k) => k === picked),
    [ticks, f.d, picked]
  );

  const marks: MarkDef[] = [];
  if (picked !== null) marks.push({ id: 'mine', pos: picked / count, label: `${picked}/${f.d}`, tone: 'mine' });
  if (draft.revealed && picked !== f.n) marks.push({ id: 'target', pos: Math.min(1, f.n / count), label: `${f.n}/${f.d}`, tone: 'target' });

  const exercise = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (!draft.revealed || !exercise.current || !help.current?.open) return;
    help.current.open = false;
    revealPanel(exercise.current, exercise.current);
  }, [draft.revealed]);

  const right = picked !== null && picked === f.n;
  const wrong = picked !== null && picked !== f.n;
  const change = (patch: Partial<FractionLineDraft>) => {
    setCounting(false);
    apply(l => ({ ...l, picked: null, revealed: false, ...patch }));
  };

  return (
    <div className="fraction-activite" onKeyDown={onKeyDown}>
      <FractionSettings label="Changer la fraction ou la droite" back="Revenir à la droite">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="flex items-center gap-4">
            <span className="text-[0.85rem] font-medium text-ink-soft">Ma fraction</span>
            <Frac n={f.n} d={f.d} size="lg" />
          </div>
          <div className="space-y-1">
            <span className="block text-[0.82rem] font-medium text-ink-soft">En haut · petits pas</span>
            <Stepper
              label="Numérateur à placer"
              value={f.n}
              min={0}
              max={f.d * max}
              onChange={(n) => change({ f: { ...f, n } })}
              decLabel="Une part de moins à placer"
              incLabel="Une part de plus à placer"
            />
          </div>
          <div className="space-y-1">
            <span className="block text-[0.82rem] font-medium text-ink-soft">En bas · pas entre 0 et 1</span>
            <Stepper
              label="Dénominateur à placer"
              value={f.d}
              min={2}
              max={12}
              onChange={(d) => change({ f: { n: Math.min(f.n, d * max), d } })}
              decLabel="Diminuer le dénominateur"
              incLabel="Augmenter le dénominateur"
            />
          </div>
          <div className="space-y-1">
            <span className="block text-[0.82rem] font-medium text-ink-soft">La droite va jusqu’à</span>
            <Stepper
              label="Fin de la droite"
              value={max}
              min={1}
              max={4}
              onChange={(next) => change({ max: next, f: { ...f, n: Math.min(f.n, f.d * next) } })}
              decLabel="La droite un peu plus courte"
              incLabel="La droite un peu plus longue"
            />
          </div>
        </div>
      </FractionSettings>

      <div className="fraction-droite space-y-2" ref={exercise} tabIndex={-1} role="group" aria-label="Placer ma fraction">
        <div className="flex items-center gap-3">
          <Frac {...f} size="md" />
          <p className="font-semibold text-ink">Où placer {readFraction(f)} ?</p>
        </div>
        <p className="text-ink-soft">Touche un trait ou avance depuis 0.</p>
        <TickLine
          ticks={ticks}
          marks={marks}
          walkedSteps={picked ?? 0}
          zones={zones}
          label={`Demi-droite graduée de 0 à ${max}, coupée en ${f.d} parts entre deux entiers`}
          onPickZone={id => {
            setCounting(false);
            apply(l => ({ ...l, picked: Number(id) }));
          }}
        />
        <div data-fraction-task="" className="fraction-pas-actions flex flex-wrap gap-2">
          <Button ref={back} size="sm" variant="secondary" icon={<ArrowLeft />} disabled={!picked}
            onClick={e => walk(-1, e.detail === 0)}>Reculer<span className="sr-only"> d’un pas</span></Button>
          <Button ref={forward} size="sm" variant="secondary" icon={<ArrowRight />} disabled={picked === count}
            onClick={e => walk(1, e.detail === 0)}>Avancer<span className="sr-only"> d’un pas</span></Button>
        </div>
        {right ? (
          <Hint tone="good">
            {f.n === 0 ? `Oui ! ${f.n}/${f.d} est au départ.` : `Oui ! ${f.n}/${f.d} est à ${f.n} pas de 0.`}
          </Hint>
        ) : draft.revealed ? (
          <Hint tone="info">Le losange jaune indique {f.n}/{f.d}. {f.n === 0 ? 'Touche le départ.' : `Compte ${f.n} pas depuis 0.`}</Hint>
        ) : counting && picked !== null ? (
          <Hint tone="info">{picked} pas depuis 0. {picked < f.n
            ? `Avance encore de ${f.n - picked} pas.` : `Recule de ${picked - f.n} pas.`}</Hint>
        ) : wrong ? (
          <Hint tone="hint">{picked! > f.n ? 'Trop loin' : 'Trop près de 0'}. Tu as fait {picked} pas. Il en faut {f.n}.</Hint>
        ) : null}
      </div>

      <details className="child-options" ref={help}>
        <summary onClick={revealOnOpen}>Aide pour compter les pas</summary>
        <div className="space-y-3 pb-2">
          <p>Chaque pas vaut {readFraction({ n: 1, d: f.d })}. {f.n === 0
            ? 'Pour zéro pas, reste au départ.'
            : `Le nombre du haut te dit combien de pas faire. Ici, fais ${f.n} pas.`}</p>
          <Toggle
            checked={draft.showLabels}
            onChange={(on) => apply((l) => ({ ...l, showLabels: on }))}
            label="Afficher les fractions sous les graduations"
            description={count > 8 ? 'Les fractions apparaissent près de ton point.' : undefined}
          />
          {!draft.revealed && !right && (
            <TwoStepButton label="Voir où elle se place" confirmLabel="Oui, montre-moi"
              question="Tu veux voir où elle se place ?" icon={<Eye />} variant="secondary"
              onConfirm={() => {
                apply(l => ({ ...l, revealed: true }));
              }} />
          )}
        </div>
      </details>

      <UndoBar
        hideInactive
        onUndo={undo}
        canUndo={canUndo}
        onRestart={() => {
          forget();
          setDraft(EMPTY_FRACTION_LINE);
        }}
        hasWork={picked !== null || draft.revealed || draft.showLabels || max !== EMPTY_FRACTION_LINE.max || f.n !== EMPTY_FRACTION_LINE.f.n || f.d !== EMPTY_FRACTION_LINE.f.d}
        restartQuestion="Revenir à la droite du départ ?"
      />
    </div>
  );
}
