'use client';

/**
 * Les commandes autour de la feuille : la barre d'instruments, les réglages de l'instrument actif,
 * annuler / rétablir / tout effacer, et le programme de construction à recopier dans le cahier.
 * Peu de choix à la fois : au plus `maxChoices` réglages visibles, le reste derrière « Voir aussi ».
 */

import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, DraftingCompass, Eraser, FlipHorizontal2, Redo2, Ruler, Trash2, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { checkPointName, pointById, programForNotebook, type Figure } from '@/engines/geometry';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, Segmented } from '@/ui/kit';
import { AzertyInput, CopyResultButton } from '../shared';
import type { Instrument, ProtractorMode, RuleMode, SquareMode, CompassShape, Step } from './instruments';
import { INSTRUMENTS, stepsRailFor } from './instruments';
import type { Paper } from './layout';
import { ZOOMS } from './draft';

/* ------------------------------------------------------------------ */
/* Bandeau de guidage pas-à-pas                                        */
/* ------------------------------------------------------------------ */

export function InstrumentStepRail({ step }: { step: Step }) {
  const rail = stepsRailFor(step);
  if (!rail) return null;
  return (
    <details className="w-full text-[0.88rem]">
      <summary className="cursor-pointer py-1 font-medium">Voir toutes les étapes</summary>
      <ol
        aria-label="Pas à pas de l’instrument"
        className="flex flex-wrap items-center gap-1 text-[0.78rem]"
      >
        {rail.steps.map((label, index) => {
          const done = index < rail.activeIndex || (step.i === 'compass' && step.shape === 'arc' && index === 1 && step.radius !== null);
          const active = index === rail.activeIndex;
          return (
            <li key={label} className="inline-flex items-center gap-1">
              {index > 0 ? (
                <span aria-hidden="true" className="font-semibold text-ink-faint">
                  →
                </span>
              ) : null}
              <span
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'inline-flex items-center gap-1 rounded-chip border px-2 py-0.5 transition-colors',
                  done
                    ? 'border-kelp/45 bg-kelp-soft text-ink'
                    : active
                      ? 'border-accent bg-accent font-semibold text-on-accent shadow-soft'
                      : 'border-line bg-surface text-ink-soft'
                )}
              >
                {done ? <Check className="size-3.5 shrink-0 text-kelp" strokeWidth={3} aria-hidden="true" /> : null}
                <span>{label}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Barre d'instruments                                                 */
/* ------------------------------------------------------------------ */

/** Le champ où l'on tape l'écartement du compas : c'est là que va le focus quand « Changer l'écartement » disparaît. */
export const COMPASS_RADIUS_ID = 'compas-ecartement';

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const ICONS: Record<Instrument, ReactNode> = {
  point: icon(<path d="M6 6l12 12M18 6L6 18" strokeWidth="2.6" />),
  rule: <Ruler />,
  square: icon(
    <>
      <path d="M4 20V4l16 16z" />
      <path d="M8 16V11l5 5z" />
    </>
  ),
  compass: <DraftingCompass />,
  protractor: icon(
    <>
      <path d="M3 18a9 9 0 0 1 18 0z" />
      <path d="M12 18V15M6.6 13.4l1.6 1.2M17.4 13.4l-1.6 1.2" />
    </>
  ),
  coding: icon(
    <>
      <path d="M3 8h18M3 16h18" />
      <path d="M12 5v6M12 13v6" />
    </>
  ),
  eraser: <Eraser />,
};

export const INSTRUMENT_NAMES: Record<Instrument, string> = {
  point: 'Point',
  rule: 'Règle',
  square: 'Équerre',
  compass: 'Compas',
  protractor: 'Rapporteur',
  coding: 'Codage',
  eraser: 'Gomme',
};

export function InstrumentBar({ value, onChange }: { value: Instrument; onChange: (i: Instrument) => void }) {
  const play = useUiSound();
  return (
    <div role="toolbar" aria-label="Instruments" className="grid grid-cols-2 gap-1.5 @[15rem]/feuille:grid-cols-3 @[19rem]/feuille:grid-cols-4 @[44rem]/feuille:grid-cols-7">
      {INSTRUMENTS.map((i) => {
        const active = i === value;
        return (
          <button
            key={i}
            type="button"
            aria-pressed={active}
            onClick={() => {
              play('pick');
              onChange(i);
            }}
            className={cn(
              'tap flex min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-btn border-2 px-1.5 py-1 text-[0.76rem] font-semibold leading-tight transition-colors [overflow-wrap:anywhere] @[60rem]/feuille:flex-row @[60rem]/feuille:gap-1.5 @[60rem]/feuille:text-[0.84rem]',
              '[&>svg]:size-5 [&>svg]:shrink-0',
              i === 'protractor' && 'col-span-2 @[44rem]/feuille:col-span-1',
              active ? 'border-accent bg-accent-soft text-ink shadow-soft' : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink'
            )}
          >
            {ICONS[i]}
            <span>{INSTRUMENT_NAMES[i]}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Choix d'un réglage : au plus `maxChoices`, le reste derrière « Voir aussi » */
/* ------------------------------------------------------------------ */

export function ModeChoices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  const { maxChoices } = useAgeUi();
  const [open, setOpen] = useState(false);
  const overflow = options.length > maxChoices;
  let shown = options;
  if (overflow && !open) {
    shown = options.slice(0, maxChoices);
    const current = options.find((o) => o.value === value);
    if (current && !shown.includes(current)) shown = [...shown.slice(0, maxChoices - 1), current];
  }
  const remaining = options.filter(option => !shown.includes(option));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented<T> label={label} value={value} options={shown} onChange={onChange} />
      {overflow ? (
        <Button variant="ghost" size="sm" icon={open ? <ChevronUp /> : <ChevronDown />} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Moins de choix' : `Voir aussi « ${remaining.map(option => option.label).join(' » et « ')} »`}
        </Button>
      ) : null}
    </div>
  );
}

export const RULE_OPTIONS: Array<{ value: RuleMode; label: string }> = [
  { value: 'segment', label: 'Segment [AB]' },
  { value: 'line', label: 'Droite (AB)' },
  { value: 'ray', label: 'Demi-droite [AB)' },
  { value: 'length', label: 'Longueur donnée' },
  { value: 'measure', label: 'Mesurer' },
];
export const SQUARE_OPTIONS: Array<{ value: SquareMode; label: string }> = [
  { value: 'perp', label: 'Perpendiculaire' },
  { value: 'parallel', label: 'Parallèle' },
];
export const COMPASS_OPTIONS: Array<{ value: CompassShape; label: string }> = [
  { value: 'arc', label: 'Arc de cercle' },
  { value: 'circle', label: 'Cercle complet' },
];
export const PROTRACTOR_OPTIONS: Array<{ value: ProtractorMode; label: string }> = [
  { value: 'measure', label: 'Mesurer un angle' },
  { value: 'build', label: 'Construire un angle' },
];

/* ------------------------------------------------------------------ */
/* Renommer un point                                                   */
/* ------------------------------------------------------------------ */

function RenameForm({ fig, pointId, locked, onRename }: { fig: Figure; pointId: string; locked: boolean; onRename: (name: string) => string | null }) {
  const point = pointById(fig, pointId);
  const [text, setText] = useState(point?.name ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  if (!point) return null;
  const submit = () => {
    const checked = checkPointName(fig, pointId, text);
    if (!checked.ok) return setProblem(checked.reason);
    if (checked.name === point.name) return setProblem(null);
    setProblem(onRename(checked.name));
  };
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
        Nom du point
        {/* Un nom peut contenir une apostrophe (A') : pas de saisie « chiffres sans Maj » ici. */}
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          maxLength={3}
          disabled={locked}
          aria-label="Nom du point"
          className="tap w-20 rounded-btn border-2 border-line bg-raised px-3 text-center text-lg font-semibold text-ink outline-none focus:border-accent disabled:opacity-60"
        />
      </label>
      <Button type="submit" variant="secondary" disabled={locked}>
        Renommer
      </Button>
      {locked ? <span className="text-[0.9rem] text-ink-soft">Ce point fait partie de l’énoncé.</span> : null}
      {problem ? <span className="text-[0.9rem] text-hint">{problem}</span> : null}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Les réglages de l'instrument actif                                  */
/* ------------------------------------------------------------------ */

export interface OptionsProps {
  step: Step;
  fig: Figure;
  selectedPoint: string | null;
  selectedLocked: boolean;
  typed: string;
  onTyped: (v: string) => void;
  onSubmitTyped: () => void;
  onRule: (m: RuleMode) => void;
  onSquareMode: (m: SquareMode) => void;
  onCompass: (m: CompassShape) => void;
  onProtractor: (m: ProtractorMode) => void;
  onSlide: (delta: number) => void;
  onFlipSquare: () => void;
  onTraceSquare: () => void;
  onForgetRadius: () => void;
  onFlipProtractor: () => void;
  onPlaceBuilt: () => void;
  onRename: (name: string) => string | null;
  /** La valeur lue en visant (rapporteur, mode mesurer). */
  reading: string | null;
}

export function OptionsPanel(p: OptionsProps) {
  const { step } = p;
  const row = 'flex flex-wrap items-center gap-2.5';
  switch (step.i) {
    case 'point':
      return p.selectedPoint ? (
        <RenameForm key={p.selectedPoint} fig={p.fig} pointId={p.selectedPoint} locked={p.selectedLocked} onRename={p.onRename} />
      ) : null;

    case 'rule':
      return (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ModeChoices<RuleMode> label="Que veux-tu faire avec la règle ?" value={step.mode} options={RULE_OPTIONS} onChange={p.onRule} />
            {step.mode === 'length' && step.aim ? (
              <div className={row}>
                <label className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
                  Longueur
                  <AzertyInput
                    value={p.typed}
                    onValueChange={p.onTyped}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        // Entrée tenue : une seule validation (l'angle construit se pose à la seconde Entrée, qu'elle doit presser exprès).
                        if (!e.repeat) p.onSubmitTyped();
                      }
                    }}
                    inputMode="decimal"
                    aria-label="Longueur en centimètres"
                    placeholder="5,2"
                    className="tap w-24 text-center text-lg"
                  />
                  <span className="text-ink-soft">cm</span>
                </label>
                <Button variant="primary" size="sm" onClick={p.onSubmitTyped}>
                  Tracer le segment
                </Button>
              </div>
            ) : null}
          </div>
          <p className="text-[0.82rem] leading-snug text-ink-soft">
            {step.mode === 'segment'
              ? 'Le segment [AB] va de A à B et s’arrête à ces deux points.'
              : step.mode === 'line'
                ? 'La droite (AB) passe par A et B et continue des deux côtés.'
                : step.mode === 'ray'
                  ? 'La demi-droite [AB) part de A, passe par B et continue après B.'
                  : step.mode === 'length'
                    ? 'Tu pourras écrire la longueur une fois la direction choisie.'
                    : 'La règle indique la distance entre deux points en centimètres.'}
          </p>
        </div>
      );

    case 'square':
      return (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ModeChoices<SquareMode> label="Que veux-tu tracer avec l’équerre ?" value={step.mode} options={SQUARE_OPTIONS} onChange={p.onSquareMode} />
            {step.line ? (
              <div className={row}>
                <Button variant="secondary" size="sm" icon={<ChevronLeft />} aria-label="Reculer l’équerre de 5 millimètres" onClick={() => p.onSlide(-0.5)}>
                  Reculer
                </Button>
                <Button variant="secondary" size="sm" iconRight={<ChevronRight />} aria-label="Avancer l’équerre de 5 millimètres" onClick={() => p.onSlide(0.5)}>
                  Avancer
                </Button>
                <Button variant="secondary" size="sm" icon={<FlipHorizontal2 />} onClick={p.onFlipSquare}>
                  Retourner l’équerre
                </Button>
                <Button variant="primary" size="sm" onClick={p.onTraceSquare}>
                  {step.mode === 'parallel' ? 'Tracer la parallèle' : 'Tracer la perpendiculaire'}
                </Button>
              </div>
            ) : null}
          </div>
          <p className="text-[0.82rem] leading-snug text-ink-soft">
            {step.mode === 'parallel'
              ? 'Deux droites parallèles gardent toujours le même écart.'
              : 'Deux droites perpendiculaires se coupent à angle droit (90°).'}{' '}
            {step.line ? 'Au clavier, une flèche déplace l’équerre de 5 mm. Avec Maj, elle la déplace de 1 mm.' : null}
          </p>
        </div>
      );

    case 'compass':
      return (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ModeChoices<CompassShape> label="Que veux-tu tracer avec le compas ?" value={step.shape} options={COMPASS_OPTIONS} onChange={p.onCompass} />
            <div className={row}>
              <label className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
                Écartement
                <AzertyInput
                  value={p.typed}
                  onValueChange={p.onTyped}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!e.repeat) p.onSubmitTyped();
                    }
                  }}
                  inputMode="decimal"
                  aria-label="Écartement du compas en centimètres"
                  id={COMPASS_RADIUS_ID}
                  className="tap w-20 text-center text-lg"
                />
                <span className="text-ink-soft">cm</span>
              </label>
              <Button variant="secondary" size="sm" onClick={p.onSubmitTyped}>
                Régler
              </Button>
              {step.radius !== null ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(event) => {
                    p.onForgetRadius();
                    // Le bouton disparaît avec l'écartement oublié : la suite est d'en taper un autre, le focus va dans le champ
                    // (au clavier seulement : au doigt, le clavier de l'écran ne s'ouvre pas sans qu'elle l'ait demandé).
                    if (event.detail === 0) document.getElementById(COMPASS_RADIUS_ID)?.focus();
                  }}
                >
                  Changer l’écartement
                </Button>
              ) : null}
            </div>
          </div>
          <p className="text-[0.82rem] leading-snug text-ink-soft">
            {step.shape === 'circle'
              ? 'L’écartement du compas donne le rayon du cercle.'
              : 'Un arc est une partie du cercle. L’écartement du compas donne son rayon.'}
          </p>
        </div>
      );

    case 'protractor':
      return (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ModeChoices<ProtractorMode> label="Que veux-tu faire avec le rapporteur ?" value={step.mode} options={PROTRACTOR_OPTIONS} onChange={p.onProtractor} />
            {step.mode === 'build' && step.base ? (
              <div className={row}>
                <label className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
                  Angle
                  <AzertyInput
                    value={p.typed}
                    onValueChange={p.onTyped}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        // Entrée tenue : une seule validation (l'angle construit se pose à la seconde Entrée, qu'elle doit presser exprès).
                        if (!e.repeat) p.onSubmitTyped();
                      }
                    }}
                    inputMode="numeric"
                    aria-label="Angle en degrés"
                    placeholder="50"
                    className="tap w-20 text-center text-lg"
                  />
                  <span className="text-ink-soft">degrés</span>
                </label>
                <Button variant="secondary" size="sm" onClick={p.onSubmitTyped}>
                  Régler
                </Button>
                <Button variant="primary" size="sm" disabled={step.deg === null} onClick={p.onPlaceBuilt}>
                  Poser le point
                </Button>
                <Button variant="ghost" size="sm" icon={<FlipHorizontal2 />} onClick={p.onFlipProtractor}>
                  Retourner le rapporteur
                </Button>
              </div>
            ) : null}
          </div>
          {step.mode === 'measure' ? (
            <div className="grid text-[0.92rem] leading-snug">
              {/* L’aide garde sa place quand la graduation apparaît, même en bas de page. */}
              <p className={cn('col-start-1 row-start-1 text-ink-soft', p.reading && 'invisible')} aria-hidden={!!p.reading}>
                {!step.center ? 'Le sommet est le point où les deux côtés de l’angle se rejoignent.'
                  : step.base ? 'Lis la graduation qui commence à 0° sur le premier côté.' : 'Le premier côté sert de départ à la mesure.'}
              </p>
              <p className="col-start-1 row-start-1 font-semibold tabular-nums text-ink" aria-live="polite">
                {p.reading}
              </p>
            </div>
          ) : (
            <p className="text-[0.82rem] leading-snug text-ink-soft">
              {step.base ? 'Si l’angle part du mauvais côté, retourne le rapporteur.' : 'Les deux côtés de l’angle partent du sommet.'}
            </p>
          )}
        </div>
      );

    case 'coding':
      return (
        <p className="text-[0.88rem] text-ink-soft">Une même marque sur deux segments indique qu’ils ont la même longueur.</p>
      );

    case 'eraser':
      return (
        <p className="text-[0.88rem] text-ink-soft">Pour remettre ce que tu viens d’effacer, choisis « Annuler ».</p>
      );
  }
}

/* ------------------------------------------------------------------ */
/* Annuler, rétablir, tout effacer ; papier et zoom                     */
/* ------------------------------------------------------------------ */

export function ActionsBar({
  canUndo,
  canRedo,
  canClear,
  canRestore,
  onUndo,
  onRedo,
  onClear,
  onRestore,
  clearRef,
  restoreRef,
}: {
  canUndo: boolean;
  canRedo: boolean;
  canClear: boolean;
  canRestore: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onRestore: () => void;
  clearRef?: React.Ref<HTMLButtonElement>;
  restoreRef?: React.Ref<HTMLButtonElement>;
}) {
  const apple = useAppleKeyboard();
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Annuler et rétablir">
      <Button variant="secondary" size="sm" icon={<Undo2 />} hint={apple ? '⌘ + Z' : 'Ctrl + Z'} disabled={!canUndo} onClick={onUndo}>
        Annuler
      </Button>
      <Button variant="secondary" size="sm" icon={<Redo2 />} hint={apple ? '⌘ + Maj + Z' : 'Ctrl + Y'} disabled={!canRedo} onClick={onRedo}>
        Rétablir
      </Button>
      {canRestore ? (
        <Button ref={restoreRef} variant="soft" size="sm" onClick={onRestore}>
          Remettre ma feuille
        </Button>
      ) : (
        <Button ref={clearRef} variant="ghost" size="sm" icon={<Trash2 />} disabled={!canClear} onClick={onClear}>
          Tout effacer
        </Button>
      )}
    </div>
  );
}

export function ConfirmClear({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <Card tone="wax" className="flex flex-wrap items-center gap-3 p-4" role="group" aria-label="Effacer toute la feuille ?">
      <p className="min-w-0 flex-1 basis-56 font-medium text-ink">Effacer toute la feuille ? Tu pourras la remettre juste après.</p>
      <Button variant="primary" onClick={onYes}>
        Oui, tout effacer
      </Button>
      <Button variant="secondary" onClick={onNo} autoFocus>
        Non, je garde
      </Button>
    </Card>
  );
}

const PAPER_LABELS: Record<Paper, string> = {
  quadrille: 'Quadrillé',
  blanc: 'Blanc',
  pointe: 'Pointé',
};

export function PaperZoom({ paper, zoom, onPaper, onZoom }: { paper: Paper; zoom: number; onPaper: (p: Paper) => void; onZoom: (z: number) => void }) {
  const [open, setOpen] = useState(false);
  const zoomLabel = zoom === 1 ? 'Tout voir' : `Zoom ×${String(zoom).replace('.', ',')}`;
  return (
    <details open={open} className="rounded-card border border-line/70 bg-surface px-4 py-1">
      <summary
        onClick={(event) => {
          event.preventDefault();
          setOpen((prev) => !prev);
        }}
        className="tap flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-medium text-ink [&::-webkit-details-marker]:hidden"
      >
        <span>Papier et zoom</span>
        <span className="inline-flex items-center gap-2 text-[0.82rem] text-ink-soft">
          <span>{PAPER_LABELS[paper]} · {zoomLabel}</span>
          <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </span>
      </summary>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line/60 pb-2.5 pt-3">
        <Segmented<Paper>
          label="Papier"
          value={paper}
          onChange={onPaper}
          options={[
            { value: 'quadrille', label: 'Quadrillé' },
            { value: 'blanc', label: 'Blanc' },
            { value: 'pointe', label: 'Pointé' },
          ]}
        />
        <Segmented<number>
          label="Zoom"
          value={zoom}
          onChange={onZoom}
          options={ZOOMS.map((z) => ({ value: z, label: z === 1 ? 'Tout voir' : `Zoom ×${String(z).replace('.', ',')}` }))}
        />
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Le programme de construction                                        */
/* ------------------------------------------------------------------ */

export function ProgramPanel({ lines }: { lines: readonly string[] }) {
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const isOpen = manualOpen ?? lines.length > 0;
  return (
    <Card tone="plain" className="px-4 py-1" as="section" aria-label="Programme de construction">
      <details open={isOpen}>
        <summary
          onClick={(event) => {
            event.preventDefault();
            setManualOpen(!isOpen);
          }}
          className="tap flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-1 [&::-webkit-details-marker]:hidden"
        >
          <h2 className="text-[1rem] text-ink">Mon programme de construction</h2>
          <span className="inline-flex items-center gap-1.5 text-[0.82rem] text-ink-soft">
            <span>{lines.length === 0 ? 'Vide' : `${lines.length} étape${lines.length > 1 ? 's' : ''}`}</span>
            <ChevronDown className={cn('size-4 shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
          </span>
        </summary>
        <div className="space-y-2.5 border-t border-line/60 pb-2.5 pt-2.5">
          {lines.length === 0 ? (
            <p className="text-[0.9rem] text-ink-soft">Ton programme s’écrira ici, phrase après phrase, à mesure que tu traces.</p>
          ) : (
            <>
              <ol className="reading list-decimal space-y-1 pl-6 text-ink marker:text-ink-faint">
                {lines.map((line, i) => (
                  <li key={`${i}-${line}`}>{line}</li>
                ))}
              </ol>
              {/* Le texte copié est déjà lisible juste au-dessus : on n'affiche pas le programme une deuxième fois. */}
              <CopyResultButton text={programForNotebook(lines)} label="Copier pour mon cahier" showText={false} />
            </>
          )}
        </div>
      </details>
    </Card>
  );
}

