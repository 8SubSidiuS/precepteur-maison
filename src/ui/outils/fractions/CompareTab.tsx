'use client';

/**
 * Comparer deux fractions sur deux bandes alignées : la couleur de chaque bande s'arrête quelque part, un trait en pointillé
 * descend de chaque bout. Elle dit d'abord ce qu'elle pense (« 3/4 > 2/3 ») ; l'outil vérifie, et ne montre la réponse
 * qu'en deux gestes.
 */

import { Eye } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { commonDenominator, describeComparison, type Fraction } from '@/engines/numbers/fractions';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Card } from '@/ui/kit';
import { revealOnOpen, revealPanel } from '../reveal';
import { useToolInHomework } from '../place';
import { FractionSettings } from './Settings';
import { TwoStepButton, UndoBar } from '../nombres/parts';
import { useUndo } from '../nombres/useUndo';
import { useToolDraft } from '../useToolDraft';
import { FractionBand, Frac, Stepper } from './parts';

type Symbol = '<' | '=' | '>';

export interface CompareDraft {
  a: Fraction;
  b: Fraction;
  guess: Symbol | null;
  revealed: boolean;
}

export const EMPTY_COMPARE: CompareDraft = { a: { n: 3, d: 4 }, b: { n: 2, d: 3 }, guess: null, revealed: false };

/**
 * Une fraction que les boutons peuvent fabriquer : en haut de 0 à deux fois le bas (voir `FractionPicker`). Une borne manquait : « 1000000/2 »
 * faisait dessiner 500 000 touts par les bandes, et l'onglet ne répondait plus (à chaque ouverture, le brouillon étant gardé).
 */
const isFraction = (v: unknown): v is Fraction =>
  typeof v === 'object' &&
  v !== null &&
  Number.isInteger((v as Fraction).n) &&
  Number.isInteger((v as Fraction).d) &&
  (v as Fraction).d >= 2 &&
  (v as Fraction).d <= 12 &&
  (v as Fraction).n >= 0 &&
  (v as Fraction).n <= (v as Fraction).d * 2;

export function isCompareDraft(v: unknown): v is CompareDraft {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Partial<CompareDraft>;
  return isFraction(c.a) && isFraction(c.b) && (c.guess === null || c.guess === '<' || c.guess === '=' || c.guess === '>') && typeof c.revealed === 'boolean';
}

/** Même écriture (3/4 et 6/8 valent autant mais ne s'écrivent pas pareil : réécrire l'une en l'autre est un travail à garder). */
const sameFraction = (x: Fraction, y: Fraction) => x.n === y.n && x.d === y.d;

function FractionPicker({ name, value, onChange }: { name: string; value: Fraction; onChange: (next: Fraction) => void }) {
  return (
    <Card tone="plain" className="space-y-3 p-4">
      <div className="flex items-center gap-4">
        <span className="font-display text-[1.4rem] text-ink" aria-hidden="true">
          {name}
        </span>
        <Frac n={value.n} d={value.d} size="lg" />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <div className="space-y-1">
          <span className="block text-[0.82rem] font-medium text-ink-soft">En haut · parts coloriées</span>
          <Stepper
            label={`Numérateur de la fraction ${name}`}
            value={value.n}
            min={0}
            max={value.d * 2}
            onChange={(n) => onChange({ ...value, n })}
            decLabel={`Une part coloriée de moins pour ${name}`}
            incLabel={`Une part coloriée de plus pour ${name}`}
          />
        </div>
        <div className="space-y-1">
          <span className="block text-[0.82rem] font-medium text-ink-soft">En bas · parts par unité</span>
          <Stepper
            label={`Dénominateur de la fraction ${name}`}
            value={value.d}
            min={2}
            max={12}
            onChange={(d) => onChange({ n: Math.min(value.n, d * 2), d })}
            decLabel={`Une part de moins pour ${name}`}
            incLabel={`Une part de plus pour ${name}`}
          />
        </div>
      </div>
    </Card>
  );
}

const text = (f: Fraction) => `${f.n}/${f.d}`;
const signs = { '<': 'plus petit', '=': 'égal', '>': 'plus grand' };

function Bands({ a, b, total }: { a: Fraction; b: Fraction; total: number }) {
  const endA = a.n / (a.d * total);
  const endB = b.n / (b.d * total);
  return (
    <div className="fraction-comparaison">
      {([a, b] as const).map((f, index) => {
        const name = index === 0 ? 'A' : 'B';
        return (
          <div className="fraction-ligne" key={name}>
            <div className="fraction-repere"><span>{name}</span><Frac {...f} size="md" /></div>
            <FractionBand {...f} total={total} tone={index === 0 ? 'accent' : 'lilac'}
              label={`Bande ${name} : ${f.n} part${f.n > 1 ? 's' : ''} en couleur, ${f.d} parts par unité`} />
          </div>
        );
      })}
      {/* Un trait commun quand les bandes arrivent exactement au même endroit. */}
      <div aria-hidden="true" className="fraction-fins">
        <span style={{ left: `${endA * 100}%` }} />
        {endA !== endB && <span style={{ left: `${endB * 100}%` }} />}
      </div>
    </div>
  );
}

export function CompareTab() {
  const [draft, setDraft] = useToolDraft<CompareDraft>('fractions/comparer', EMPTY_COMPARE, isCompareDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<CompareDraft>(setDraft);
  const inHomework = useToolInHomework();
  const { a, b } = draft;
  const comparison = useMemo(() => describeComparison(a, b), [a, b]);
  const total = Math.max(1, Math.ceil(Math.max(a.n / a.d, b.n / b.d)));
  const truth: Symbol = comparison.symbol;
  const right = draft.guess !== null && draft.guess === truth;
  const wrong = draft.guess !== null && draft.guess !== truth;
  const solved = right || draft.revealed;
  const common = commonDenominator(a, b);
  const question = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const wasSolved = useRef(solved);
  useLayoutEffect(() => {
    if (wasSolved.current === solved) return;
    wasSolved.current = solved;
    // Changer un nombre efface aussi le résultat. Garder la main sur ce réglage.
    if (!solved && document.activeElement?.closest('.fraction-reglages')) return;
    const panel = solved ? result.current : question.current;
    if (panel) revealPanel(panel, solved ? panel : panel.querySelector('button'));
  }, [solved]);

  const change = (patch: Partial<CompareDraft>) => apply((c) => ({ ...c, guess: null, revealed: false, ...patch }));
  const hint = a.d === b.d
    ? 'Compte les parts coloriées.'
    : 'Regarde où finit chaque couleur.';
  const answer = inHomework ? null : (
    <TwoStepButton label="Voir la réponse" confirmLabel="Oui, montre-moi" question="Tu veux voir la réponse ?"
      icon={<Eye />} onConfirm={() => apply(c => ({ ...c, revealed: true }))} />
  );

  return (
    <div className="fraction-activite" onKeyDown={onKeyDown}>
      <FractionSettings label="Changer les fractions" back="Comparer les bandes">
        <div className="grid gap-3 md:grid-cols-2">
          <FractionPicker name="A" value={a} onChange={(next) => change({ a: next })} />
          <FractionPicker name="B" value={b} onChange={(next) => change({ b: next })} />
        </div>
      </FractionSettings>

      <Bands a={a} b={b} total={total} />
      {total > 1 && <p className="text-sm text-ink-soft">Le trait épais sépare les deux unités.</p>}

      {solved ? (
        <div className="space-y-2" ref={result} data-fraction-task="" tabIndex={-1} role="group" aria-label="Résultat de la comparaison">
          <Hint tone={right ? 'good' : 'info'}>
            <strong>{text(a)} {truth} {text(b)}</strong><br />
            {right ? 'Oui ! ' : ''}{comparison.sentence}
          </Hint>
          <details className="child-options">
            <summary onClick={revealOnOpen}>Voir le calcul</summary>
            <p>{comparison.method}</p>
            {a.d !== b.d && a.n !== b.n && common.d * total <= 60 && (
              <div className="mt-3">
                <Bands a={common.a} b={common.b} total={total} />
              </div>
            )}
          </details>
          <Button variant="soft" onClick={() => change({})}>Refaire la question</Button>
        </div>
      ) : (
        <div ref={question} className="space-y-2" tabIndex={-1}>
          <div className="fraction-enonce" id="comparer-pense">
            <span>Quel signe ?</span>
            <strong className="whitespace-nowrap">{text(a)} <span className="text-accent">…</span> {text(b)}</strong>
          </div>
          <div role="group" aria-labelledby="comparer-pense" data-fraction-task="" className="fraction-signes">
            {(['<', '=', '>'] as const).map(symbol => (
              <Button key={symbol} variant={draft.guess === symbol ? 'soft' : 'secondary'}
                aria-pressed={draft.guess === symbol} aria-label={`${text(a)} ${signs[symbol]} ${symbol === '=' ? 'à' : 'que'} ${text(b)}`}
                onClick={() => apply(c => ({ ...c, guess: symbol }))}>
                <span className="block font-display text-[1.4rem]">{symbol}</span>
                <span className="block text-[0.85rem] font-medium">{signs[symbol]}</span>
              </Button>
            ))}
          </div>
          {wrong ? (
            <>
              <Hint tone="hint">Pas encore. {hint}</Hint>
              {answer}
            </>
          ) : (
            <details className="child-options">
              <summary onClick={revealOnOpen}>Un indice</summary>
              <p>{hint}</p>
              {answer}
            </details>
          )}
        </div>
      )}

      <UndoBar
        hideInactive
        onUndo={undo}
        canUndo={canUndo}
        onRestart={() => {
          forget();
          setDraft(EMPTY_COMPARE);
        }}
        hasWork={!sameFraction(a, EMPTY_COMPARE.a) || !sameFraction(b, EMPTY_COMPARE.b) || draft.guess !== null || draft.revealed}
        restartLabel="Recommencer"
        restartQuestion="Revenir aux fractions du départ ?"
      />
    </div>
  );
}
