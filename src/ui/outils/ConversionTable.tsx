'use client';

/**
 * Le tableau de conversion de l'enfant. Elle tape SON nombre et choisit l'unité de départ : le chiffre des unités se pose
 * dans la colonne, la virgule se range juste après lui. Elle choisit l'unité d'arrivée : la virgule glisse. Les zéros qui
 * manquent apparaissent en pointillé et c'est elle qui les pose. Puis le résultat est lu : « 375 cm = 3,75 m ».
 * Mode « Je vérifie ma réponse » : elle tape sa réponse, l'outil dit si c'est juste et, sinon, où regarder.
 */

import { ArrowRight, Check, CheckCheck, ChevronDown, FilePlus2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  checkConversionAnswer,
  planConversion,
  readingLine,
  type ConversionPlan,
} from '@/engines/numbers/conversion';
import { SYSTEM_IDS, UNIT_SYSTEMS, baseUnit, findUnit, visibleUnits, type SystemId, type UnitDef } from '@/engines/numbers/units';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { GRADES, resolveGrade } from '@/ui/grade';
import { Hint } from '@/ui/dojo/games/parts';
import { useCalmMotion } from '@/ui/hooks';
import { Button, Segmented, Toggle } from '@/ui/kit';
import { CopyResultButton } from './shared';
import { TableGrid } from './conversions/TableGrid';
import { conversionStepText, STEP_TITLES } from './conversions/guide';
import { NumberField, StepGuide, UndoBar } from './nombres/parts';
import { useUndo } from './nombres/useUndo';
import { useToolDraft } from './useToolDraft';

/** Le tableau permet aussi de toucher la colonne d’arrivée. La liste donne accès aux colonnes hors écran. */
function UnitMenu({ units, value, onPick, destination = false }: {
  units: UnitDef[];
  value: string | null;
  onPick: (unit: string) => void;
  destination?: boolean;
}) {
  const name = units.find(unit => unit.symbol === value)?.name;
  return (
    <label className="min-w-0 space-y-1">
      <span className="block text-[0.85rem] font-medium text-ink-soft">{destination ? 'Convertir en' : 'Unité de départ'}</span>
      <select value={value ?? ''} data-destination={destination || undefined}
        onChange={event => onPick(event.target.value)}
        className="tap w-full min-w-0 rounded-btn border-2 border-line bg-raised px-2 text-lg font-semibold text-ink focus:border-accent">
        {destination && <option value="" disabled>Choisir</option>}
        {units.map(unit => (
          <option value={unit.symbol} key={unit.symbol} aria-label={`${unit.symbol} · ${unit.name}`}>{unit.symbol}</option>
        ))}
      </select>
      <span aria-hidden="true" className="block min-h-[1.4em] text-sm text-ink-soft">{name}</span>
    </label>
  );
}

export interface TableDraft {
  system: SystemId;
  value: string;
  from: string;
  to: string | null;
  /** Rangs des zéros que l'enfant a posés. */
  zeros: number[];
  withOptional: boolean;
  mode: 'guide' | 'verifier';
  answer: string;
  checked: boolean;
}

export const EMPTY_TABLE: TableDraft = {
  system: 'longueur',
  value: '',
  from: 'cm',
  to: null,
  zeros: [],
  withOptional: false,
  mode: 'guide',
  answer: '',
  checked: false,
};

export function isTableDraft(v: unknown): v is TableDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Partial<TableDraft>;
  return (
    typeof d.system === 'string' &&
    (SYSTEM_IDS as string[]).includes(d.system) &&
    typeof d.value === 'string' &&
    typeof d.from === 'string' &&
    (d.to === null || typeof d.to === 'string') &&
    Array.isArray(d.zeros) &&
    typeof d.withOptional === 'boolean' &&
    (d.mode === 'guide' || d.mode === 'verifier') &&
    typeof d.answer === 'string' &&
    typeof d.checked === 'boolean'
  );
}

/** Un nombre venu d'ailleurs (le problème) : il remplace le contenu du tableau. */
export interface TableSeed {
  nonce: number;
  value: string;
  system: SystemId;
  unit: string;
}

const EXAMPLES: Array<{ value: string; from: string; system: SystemId; hint: string }> = [
  { value: '375', from: 'cm', system: 'longueur', hint: '375 cm' },
  { value: '4,2', from: 'km', system: 'longueur', hint: '4,2 km' },
  { value: '750', from: 'mL', system: 'contenance', hint: '750 mL' },
];

const SYSTEM_BENCHMARKS: Record<SystemId, string> = {
  longueur: 'Un grand pas mesure environ 1 m. Un kilomètre vaut 1 000 m.',
  masse: 'Un trombone pèse environ 1 g. Un kilogramme vaut 1 000 g.',
  contenance: 'Une bouteille de 1 L contient 100 cL, soit 1 000 mL.',
  aire: 'Un carré de 1 m de côté a une aire de 1 m². Un hectare (ha) vaut 1 hm², soit 10 000 m².',
  volume: 'Un cube de 1 dm de côté contient 1 L : 1 dm³ = 1 L. De même, 1 cm³ = 1 mL.',
};

function currentStep(plan: ConversionPlan, zeros: number[]): 1 | 2 | 3 | 4 {
  if (!plan.ok) return 1;
  if (!plan.to) return 2;
  if (plan.zeros.some((z) => !zeros.includes(z))) return 3;
  return 4;
}

export function successKey(plan: ConversionPlan): string {
  return `${plan.system.id}|${plan.typed}|${plan.from.symbol}|${plan.to?.symbol ?? ''}`;
}

export function ConversionTable({
  seed,
  onSeedUsed,
  onSuccess,
  onKeep,
}: {
  seed: TableSeed | null;
  /** Le nombre venu d'ailleurs est posé dans le tableau : il n'a plus à être rapporté quand on revient sur cet onglet. */
  onSeedUsed?: () => void;
  /** Une conversion menée jusqu'au bout (ou une réponse juste). Appelée une fois par conversion. */
  onSuccess: (key: string) => void;
  /** Garder le résultat comme donnée du problème en cours (seulement quand le nombre vient du problème). */
  onKeep?: (numberText: string, unit: string, source: { numberText: string; unit: string }) => void;
}) {
  const { maxChoices } = useAgeUi();
  const gradeLevel = usePrecepteurStore((s) => s.gradeLevel);
  const age = useProfileStore((s) => s.age);
  const calm = useCalmMotion();
  const [draft, setDraft] = useToolDraft<TableDraft>('conversions/tableau', EMPTY_TABLE, isTableDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<TableDraft>(setDraft);

  const plan = useMemo(
    () => planConversion({ system: draft.system, value: draft.value, from: draft.from, to: draft.to, withOptional: draft.withOptional }),
    [draft.system, draft.value, draft.from, draft.to, draft.withOptional]
  );
  const system = UNIT_SYSTEMS[draft.system];
  const withOptional = draft.withOptional || Boolean(plan.columns.some((c) => c.unit?.optional));
  const units = visibleUnits(system, withOptional);
  const step = currentStep(plan, draft.zeros);
  const reading = step === 4 ? readingLine(plan) : '';
  const verdict = useMemo(
    () => (draft.mode === 'verifier' && draft.checked && plan.ok && plan.to ? checkConversionAnswer(plan, draft.answer) : null),
    [draft.mode, draft.checked, draft.answer, plan]
  );

  // Un nombre qui vient du problème remplace le contenu du tableau.
  const lastSeed = useRef<number | null>(null);
  useEffect(() => {
    if (!seed || lastSeed.current === seed.nonce) return;
    lastSeed.current = seed.nonce;
    apply({ ...EMPTY_TABLE, system: seed.system, value: seed.value, from: seed.unit, mode: 'guide' });
    onSeedUsed?.();
  }, [seed, apply, onSeedUsed]);

  // Une conversion est réussie quand l'enfant l'a menée jusqu'à la lecture du résultat, ou quand sa réponse est juste.
  const key = plan.ok && plan.to ? successKey(plan) : '';
  const reached = plan.ok && !plan.isZero && plan.to !== null && plan.from.symbol !== plan.to.symbol;
  const success = reached && ((draft.mode === 'guide' && step === 4) || verdict?.status === 'juste');
  useEffect(() => {
    if (success && key) onSuccess(key);
  }, [success, key, onSuccess]);

  // Les volumes s'étudient à partir de la 6e. Avant, ils n'ajoutent pas un choix de plus.
  const grade = resolveGrade(gradeLevel, age);
  const withVolumes = grade !== null && GRADES.indexOf(grade) >= GRADES.indexOf('6e');
  const systemOptions = SYSTEM_IDS.filter((id, i) => (id === 'volume' ? withVolumes : i < Math.max(3, maxChoices))).map((id) => ({ value: id, label: UNIT_SYSTEMS[id].label }));
  if (!systemOptions.some((o) => o.value === draft.system)) {
    systemOptions.push({ value: draft.system, label: UNIT_SYSTEMS[draft.system].label });
  }

  // Un zéro posé devient une case ordinaire : le bouton qui avait le focus disparaît. Le focus passe au zéro suivant, puis à la
  // phrase du résultat quand il n'y en a plus (elle est lue ; Tab mène ensuite à « Copier » et « Une autre conversion »).
  const root = useRef<HTMLDivElement>(null);
  const readingRef = useRef<HTMLParagraphElement>(null);
  const modeToggleRef = useRef<HTMLButtonElement>(null);
  const refocusAfterZero = useRef(false);
  const refocusGuide = useRef(false);
  useEffect(() => {
    if (refocusGuide.current) {
      refocusGuide.current = false;
      (root.current?.querySelector<HTMLElement>('[data-zero-pending]') ?? readingRef.current ?? modeToggleRef.current)?.focus();
      return;
    }
    if (!refocusAfterZero.current) return;
    refocusAfterZero.current = false;
    (root.current?.querySelector<HTMLElement>('[data-zero-pending]') ?? readingRef.current)?.focus();
  });

  const hasWork = draft.value !== '' || draft.answer !== '';
  const resetZeros = { zeros: [] as number[], checked: false };

  const changeSystem = (id: SystemId) =>
    apply({ ...draft, ...resetZeros, system: id, from: baseUnit(UNIT_SYSTEMS[id]).symbol, to: null, withOptional: false });
  const changeValue = (value: string) => apply({ ...draft, ...resetZeros, value }, { coalesce: 'valeur' });
  const changeFrom = (from: string) => apply({ ...draft, ...resetZeros, from });
  const focusAfter = useRef<{ selector: string; keyboard: boolean } | null>(null);
  const changeTo = (to: string) => {
    if (draft.mode === 'guide' && to !== draft.to) {
      focusAfter.current = { selector: '.conversion-lecture', keyboard: false };
    }
    apply({ ...draft, ...resetZeros, to });
  };
  const placeZero = (pos: number) => {
    refocusAfterZero.current = true;
    apply({ ...draft, zeros: draft.zeros.includes(pos) ? draft.zeros : [...draft.zeros, pos] });
  };
  const placeAllZeros = () => {
    refocusAfterZero.current = true;
    apply({ ...draft, zeros: [...plan.zeros] });
  };
  const restart = () => {
    forget();
    setDraft(EMPTY_TABLE);
  };
  // « Une autre conversion » et les exemples disparaissent ou changent l'écran quand on les active : au clavier (ou avec un lecteur
  // d'écran : le clic part alors avec `detail` à 0), le focus va où la suite se joue (le champ du nombre, ou le choix de l'unité
  // d'arrivée pour un exemple, dont le nombre est déjà écrit). Il y va une fois l'écran redessiné : un exemple d'un autre système
  // (750 mL après des longueurs) change la liste des unités, et le bouton visé n'existait plus. Au doigt, on ne rouvre pas le clavier
  // de l'écran.
  useEffect(() => {
    const next = focusAfter.current;
    if (!next) return;
    focusAfter.current = null;
    const field = root.current?.querySelector<HTMLElement>(next.selector);
    if (!field) return;
    if (next.keyboard) field.focus({ preventScroll: true });
    // Les exemples sont en bas. Au toucher aussi, remonter jusqu’au champ sans ouvrir le clavier.
    const rect = field.getBoundingClientRect();
    if (rect.top < 80 || rect.bottom > window.innerHeight - 80) {
      field.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  });
  const focusIn = (selector: string) => (event: MouseEvent<HTMLElement>) => {
    focusAfter.current = { selector, keyboard: event.detail === 0 };
  };
  const newConversion = () => apply({ ...EMPTY_TABLE, system: draft.system, from: draft.from, withOptional: draft.withOptional, mode: draft.mode });

  const startFromExample = (ex: (typeof EXAMPLES)[number]) =>
    apply({ ...EMPTY_TABLE, system: ex.system, value: ex.value, from: ex.from, mode: draft.mode });

  const [optionalOpen, setOptionalOpen] = useState(false);
  const showOptional = optionalOpen || withOptional;

  return (
    <div ref={root} className="space-y-4" onKeyDown={onKeyDown}>
      <div className="conversion-atelier">
        <div className="conversion-choix min-w-0 space-y-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented<SystemId> label="Ce que tu mesures" value={draft.system} onChange={changeSystem} options={systemOptions} />
            </div>
            {draft.system === 'aire' ? (
              <p className="text-sm text-ink-soft">Pour les aires, chaque colonne contient deux chiffres.</p>
            ) : draft.system === 'volume' ? (
              <p className="text-sm text-ink-soft">Pour les volumes, chaque colonne contient trois chiffres. Pour passer aux litres : 1 dm³ = 1 L.</p>
            ) : null}
          </div>

          <div className="conversion-mesure grid min-w-0 items-start gap-2">
            <label className="min-w-0 space-y-1">
              <span className="block text-[0.85rem] font-medium text-ink-soft">Mon nombre</span>
              <NumberField value={draft.value} onValueChange={changeValue} label="Mon nombre à convertir" className="w-full min-w-0" />
            </label>
            <UnitMenu units={units} value={draft.from} onPick={changeFrom} />
            <UnitMenu units={units} value={draft.to} onPick={changeTo} destination />
          </div>
        </div>
        {draft.mode === 'guide' ? (
          <>
            <TableGrid plan={plan} benchmark={SYSTEM_BENCHMARKS[draft.system]} step={step} validatedZeros={draft.zeros} calm={calm} onPickTo={changeTo} onPlaceZero={placeZero} />
            <div className="conversion-suivi min-w-0 space-y-3">
              <StepGuide
                step={step}
                total={4}
                title={STEP_TITLES[step - 1]}
                text={conversionStepText(step, plan)}
                tone={step === 4 ? 'good' : plan.problem?.kind === 'hors-tableau' ? 'hint' : 'info'}
              />
              {step === 4 ? (
                <p ref={readingRef} tabIndex={-1} className="conversion-lecture font-display text-[1.6rem] text-ink outline-none" aria-live="polite" data-testid="lecture">
                  {reading}
                </p>
              ) : (
                <p className="conversion-lecture conversion-rappel text-ink-soft" aria-hidden="true">
                  {step === 1 ? 'Écris le nombre à convertir.' : step === 2 ? 'Choisis ton unité d’arrivée.' : 'Touche les zéros en pointillé.'}
                </p>
              )}
              {step === 3 ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" size="lg" icon={<FilePlus2 />} onClick={placeAllZeros}>
                    Je complète avec des zéros
                  </Button>
                  <span className="text-[0.9rem] text-ink-soft">
                    {plan.zeros.length - draft.zeros.length > 1 ? `${plan.zeros.length - draft.zeros.length} zéros à poser` : 'Encore 1 zéro à poser'}
                  </span>
                </div>
              ) : null}
              {step === 4 ? (
                <div className="space-y-3">
                  {plan.isZero ? <Hint tone="info">Zéro reste zéro dans toutes les unités. Essaie avec un autre nombre.</Hint> : null}
                  <div className="flex flex-wrap items-center gap-3">
                    <CopyResultButton text={reading} showText={false} label="Copier pour mon cahier" />
                    {onKeep && plan.to && plan.result ? (
                      <Button variant="soft" icon={<Check />} onClick={() => onKeep(plan.result?.value ?? '', plan.to?.symbol ?? '', { numberText: plan.typed, unit: plan.from.symbol })}>
                        Garder {plan.result.value} {plan.to.symbol} pour mon problème
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      onClick={(event) => {
                        newConversion();
                        focusIn('input[aria-label="Mon nombre à convertir"]')(event);
                      }}
                    >
                      Une autre conversion
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className="space-y-4">
            {!plan.ok || !plan.to ? (
              <Hint tone="info">Écris ton nombre et choisis les deux unités pour vérifier ta réponse.</Hint>
            ) : (
              <>
                <div className="rounded-card border-2 border-accent/40 bg-accent-soft/60 p-4">
                  <p className="mb-3 font-display text-[1.2rem] text-ink">
                    {plan.typed} {plan.from.symbol} = ?
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="min-w-0 max-w-full space-y-1">
                      <span className="block text-[0.85rem] font-medium text-ink-soft">Ma réponse, en {plan.to.symbol}</span>
                      <NumberField
                        value={draft.answer}
                        onValueChange={(answer) => apply({ ...draft, answer, checked: false }, { coalesce: 'reponse' })}
                        label={`Ma réponse en ${plan.to.symbol}`}
                        placeholder="?"
                        className="w-40 max-w-full"
                        onEnter={() => apply({ ...draft, checked: true })}
                      />
                    </label>
                    <Button variant="primary" size="lg" onClick={() => apply({ ...draft, checked: true })}>
                      Vérifier ma réponse
                    </Button>
                  </div>
                </div>
                {verdict?.status === 'juste' ? (
                  <>
                    <Hint tone="good">Ta réponse est juste : {readingLine(plan)}.</Hint>
                    <CopyResultButton text={readingLine(plan)} label="Copier pour mon cahier" />
                  </>
                ) : verdict?.status === 'pas-encore' ? (
                  <div className="space-y-2">
                    <Hint tone="hint">Pas encore. {verdict.hint}</Hint>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="soft"
                        onClick={() => {
                          refocusGuide.current = true;
                          apply({ ...draft, mode: 'guide', checked: false });
                        }}
                      >
                        Je regarde dans le tableau
                      </Button>
                    </div>
                  </div>
                ) : verdict?.status === 'vide' ? (
                  <Hint tone="info">{verdict.hint}</Hint>
                ) : (
                  <Hint tone="info">Écris ta réponse, puis clique sur « Vérifier ma réponse ».</Hint>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Options secondaires et exemples : placés sous le tableau visuel pour garder l’action principale immédiate. */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line/60 bg-bg-deep/25 px-3 py-2">
        <Button
          ref={modeToggleRef}
          variant="ghost"
          size="sm"
          icon={draft.mode === 'guide' ? <CheckCheck /> : <ArrowRight />}
          aria-pressed={draft.mode === 'verifier'}
          onClick={() => apply({ ...draft, mode: draft.mode === 'guide' ? 'verifier' : 'guide', checked: false })}
        >
          {draft.mode === 'guide' ? 'J’ai déjà ma réponse : je la vérifie' : 'Revenir au tableau pas à pas'}
        </Button>

        {!hasWork ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[0.82rem] text-ink-soft">Pour essayer :</span>
            {EXAMPLES.slice(0, Math.max(2, maxChoices - 1)).map((ex) => (
              <Button
                key={ex.hint}
                variant="secondary"
                size="sm"
                onClick={(event) => {
                  startFromExample(ex);
                  focusIn('select[data-destination]')(event);
                }}
              >
                {ex.hint}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {system.units.some((u) => u.optional) ? (
        <details open={showOptional} className="rounded-card border border-line/70 bg-surface px-4 py-1">
          <summary
            onClick={(event) => {
              event.preventDefault();
              setOptionalOpen(!showOptional);
            }}
            className="tap flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-[0.9rem] font-medium text-ink [&::-webkit-details-marker]:hidden"
          >
            <span>Grandes masses (tonne et quintal)</span>
            <ChevronDown className={`size-4 shrink-0 text-ink-soft transition-transform ${showOptional ? 'rotate-180' : ''}`} aria-hidden="true" />
          </summary>
          <div className="border-t border-line/60 pb-2.5 pt-2.5">
            <Toggle
              checked={withOptional}
              onChange={(on) =>
                apply({
                  ...draft,
                  ...resetZeros,
                  withOptional: on,
                  // Sans la tonne ni le quintal, une unité de départ ou d'arrivée qui en était une redevient libre.
                  from: !on && findUnit(system, draft.from)?.optional ? baseUnit(system).symbol : draft.from,
                  to: !on && draft.to && findUnit(system, draft.to)?.optional ? null : draft.to,
                })
              }
              label="Avec la tonne et le quintal"
              description={withOptional && !draft.withOptional ? 'Ces colonnes servent à ta conversion.' : 'Deux colonnes de plus pour les grandes masses.'}
            />
          </div>
        </details>
      ) : null}

      <UndoBar onUndo={undo} canUndo={canUndo} onRestart={restart} hasWork={hasWork} restartQuestion="Tout effacer ?" />
    </div>
  );
}
