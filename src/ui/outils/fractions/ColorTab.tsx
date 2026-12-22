'use client';

/**
 * Colorier une fraction : elle choisit en combien de parts couper (le dénominateur), puis clique les parts à colorier.
 * La fraction s'écrit toute seule (numérateur = parts coloriées) et se lit en toutes lettres : « trois quarts ».
 * Option : plusieurs touts pour une fraction plus grande que 1.
 */

import { Eraser } from 'lucide-react';
import { useMemo, useRef } from 'react';
import {
  fractionAsDecimal,
  isSimplified,
  readFraction,
  readFractionLong,
  simplifyFraction,
  wholeAndRest,
} from '@/engines/numbers/fractions';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Segmented, Toggle } from '@/ui/kit';
import { CopyResultButton } from '../shared';
import { StepGuide, UndoBar } from '../nombres/parts';
import { useUndo } from '../nombres/useUndo';
import { FractionSettings } from './Settings';
import { revealOnOpen } from '../reveal';
import { useToolDraft } from '../useToolDraft';
import { BandParts, DiskParts, Frac, Stepper } from './parts';

export interface ColorDraft {
  shape: 'bande' | 'disque';
  d: number;
  wholes: number;
  colored: number[];
  /** Elle a choisi elle-même le nombre de parts (ou la forme). */
  chosen: boolean;
}

export const EMPTY_COLOR: ColorDraft = { shape: 'bande', d: 4, wholes: 1, colored: [], chosen: false };

export function isColorDraft(v: unknown): v is ColorDraft {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Partial<ColorDraft>;
  return (
    (c.shape === 'bande' || c.shape === 'disque') &&
    Number.isInteger(c.d) &&
    (c.d as number) >= 2 &&
    (c.d as number) <= 12 &&
    Number.isInteger(c.wholes) &&
    (c.wholes as number) >= 1 &&
    (c.wholes as number) <= 4 &&
    Array.isArray(c.colored) &&
    // Des parts qui existent : de 0 à d × touts − 1, une seule fois chacune (la fraction compte les parts coloriées).
    c.colored.every((i, rank) => Number.isInteger(i) && i >= 0 && i < (c.d as number) * (c.wholes as number) && c.colored!.indexOf(i) === rank) &&
    typeof c.chosen === 'boolean'
  );
}

export function ColorTab() {
  const [draft, setDraft] = useToolDraft<ColorDraft>('fractions/colorier', EMPTY_COLOR, isColorDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<ColorDraft>(setDraft);
  const drawing = useRef<HTMLDivElement>(null);
  const colored = useMemo(() => new Set(draft.colored), [draft.colored]);
  const n = draft.colored.length;
  const { d, wholes } = draft;
  const fraction = { n, d };
  const simple = n > 0 ? simplifyFraction(fraction) : null;

  const toggle = (index: number) =>
    apply((c) => ({ ...c, chosen: true, colored: c.colored.includes(index) ? c.colored.filter((i) => i !== index) : [...c.colored, index].sort((a, b) => a - b) }));
  const setD = (next: number) => apply((c) => ({ ...c, d: next, colored: [], chosen: true }));
  const setWholes = (next: number) =>
    apply((c) => ({ ...c, wholes: next, colored: c.colored.filter((i) => i < c.d * next) }));

  const shape = draft.shape === 'bande' ? 'bande' : 'disque';
  const unit = draft.shape === 'bande' ? 'Chaque bande' : 'Chaque disque';
  const step = n > 0 ? 3 : draft.chosen ? 2 : 1;
  const titles = ['Choisis en combien de parts couper', 'Choisis les parts à colorier', 'Lis ta fraction'] as const;
  const texts = [
    `Garde ${d} parts ou change le nombre avec − et +. Puis touche une part pour la colorier.`,
    `Touche les parts que tu veux colorier. Chaque part coloriée compte pour 1 en haut de la fraction.`,
    wholes > 1
      ? `${unit} a ${d} parts. Tu as colorié ${n} part${n > 1 ? 's' : ''} en tout.`
      : `Tu as colorié ${n} part${n > 1 ? 's' : ''} sur ${d}.`,
  ] as const;

  const reading = n > 0 ? readFractionLong(fraction) : '';
  const decimal = n > 0 ? fractionAsDecimal(fraction) : null;
  const copy = n > 0 ? `${n}/${d} : ${reading}` : '';

  return (
    <div className="fraction-activite" onKeyDown={onKeyDown}>
      <div className="fractions-papier">
        <div className="min-w-0 space-y-3">
          <div className="space-y-1">
            <span className="block text-[0.85rem] font-medium text-ink-soft">Nombre de parts égales</span>
            <Stepper label="Nombre de parts" value={d} min={2} max={12} unit="parts" onChange={setD} decLabel="Une part de moins" incLabel="Une part de plus" />
          </div>
          <div ref={drawing} tabIndex={-1} data-fraction-task="" className="rounded-card border border-line/70 bg-surface p-3 sm:p-4">
            {draft.shape === 'bande' ? (
              <BandParts d={d} wholes={wholes} colored={colored} onToggle={toggle} />
            ) : (
              <DiskParts d={d} wholes={wholes} colored={colored} onToggle={toggle} />
            )}
          </div>

          <div aria-live="polite" className="empty:hidden">
            {(n > 0 || draft.chosen) && (
              <div className="fraction-lecture flex flex-wrap items-center gap-3 rounded-card bg-bg-deep/40 p-3">
                <Frac n={n} d={d} size="lg" />
                <p className="font-display text-[1.3rem] text-ink" data-testid="lecture-fraction">
                  {n === 0 ? 'Aucune part coloriée' : readFraction(fraction)}
                </p>
              </div>
            )}
          </div>
          {n > 0 && (
            <details className="child-options">
              <summary onClick={revealOnOpen}>Comprendre cette fraction</summary>
              <div className="space-y-3 pb-2">
                <p>En haut, {n} indique le nombre de parts coloriées. En bas, {d} indique le nombre de parts par {shape}.</p>
                {n >= d && <p>Tu peux lire : {reading}.</p>}
                {n > d && n % d !== 0 && (
                  <p>C’est {wholeAndRest(fraction).whole} + <Frac n={wholeAndRest(fraction).rest.n} d={d} size="md" /></p>
                )}
                {decimal && <p>En nombre décimal, cela donne {decimal}.</p>}
                {simple && !isSimplified(fraction) && (
                  <Hint tone="info">
                    On peut simplifier {n}/{d} en divisant le haut et le bas par {simple.factor}. On obtient {simple.n}/{simple.d}.
                  </Hint>
                )}
                <CopyResultButton text={copy} label="Copier pour mon cahier" showText={false} />
              </div>
            </details>
          )}
          <FractionSettings returnTo={drawing} label="Changer de forme ou en ajouter" back="Revenir au coloriage">
            <Segmented<ColorDraft['shape']>
              label="La forme"
              value={draft.shape}
              onChange={(shape) => apply((c) => ({ ...c, shape, chosen: true }))}
              options={[
                { value: 'bande', label: 'Une bande' },
                { value: 'disque', label: 'Un disque' },
              ]}
            />
            <Toggle
              checked={wholes > 1}
              onChange={(on) => setWholes(on ? 2 : 1)}
              label="Une fraction plus grande que 1"
              description={draft.shape === 'bande' ? 'Ajoute une bande pour colorier plus de parts.' : 'Ajoute un disque pour colorier plus de parts.'}
            />
            {wholes > 1 ? (
              <Stepper
                label={`Nombre de ${shape}s`}
                value={wholes}
                min={2}
                max={4}
                unit={`${shape}s`}
                onChange={setWholes}
                decLabel={draft.shape === 'bande' ? 'Une bande de moins' : 'Un disque de moins'}
                incLabel={draft.shape === 'bande' ? 'Une bande de plus' : 'Un disque de plus'}
              />
            ) : null}
          </FractionSettings>
        </div>
        <StepGuide step={step} total={3} title={titles[step - 1]} text={texts[step - 1]} tone={step === 3 ? 'good' : 'info'} />
      </div>

      {n > 0 && (
        <Button variant="ghost" icon={<Eraser />} onClick={() => apply((c) => ({ ...c, colored: [] }))}>
          Enlever les couleurs
        </Button>
      )}

      <UndoBar
        hideInactive
        onUndo={undo}
        canUndo={canUndo}
        onRestart={() => {
          forget();
          setDraft(EMPTY_COLOR);
        }}
        hasWork={n > 0 || draft.chosen}
      />
    </div>
  );
}
