'use client';

/**
 * Panneau d'ateliers pédagogiques guidés (Jalon 1 : Phases de la Lune · Jalon 2 : Éclipses solaires et lunaires).
 *
 * Découpé en deux cartes coordonnées (`GuidedLabPromptCard` et `GuidedLabInteractiveCard`)
 * afin que :
 * - sur téléphone (390 × 844), l'enfant lise dans l'ordre exact :
 *   **Consigne (Question) → Schéma → Choix de réponse** ;
 * - sur grand écran (1 512 × 764), la question + les choix (à gauche) et le schéma
 *   (à droite) soient tous visibles au-dessus de la ligne de flottaison sans défilement.
 *
 * Ateliers pris en charge :
 * - **Atelier 1 · Phases de la Lune** : prédiction 23 mai → manipulation 16 mai–15 juin → comparaison
 *   2 dates (Paris 23 mai / León 8 juin) + question dédiée « même instant entre deux villes ».
 * - **Atelier 2 · Éclipses solaires et lunaires** :
 *   - Étape 1 : Prédire & comparer León et Paris aux maxima locaux le 12 août 2026
 *     (zéro spoiler avant le premier choix, puis révélation côte à côte).
 *   - Étape 2 : Expérimenter une variante (inclinaison orbitale / distance Terre–Lune) face au Témoin,
 *     puis revenir à « Observer (référence) » au même instant exact.
 *   - Étape 3 : Rejouer l'éclipse totale de Lune du 14 mars 2025 (`06:26 → 07:31 TU`) et répondre
 *     à la question de synthèse sur la ligne des nœuds (3 / 4 / 5 choix selon l'âge).
 */

import type { CosmosPersistenceStatus } from '@/stores/useCosmosStore';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Circle,
  Compass,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  CosmosSceneId,
  EclipseContactEvent,
  GuidedLabChoice,
  GuidedLabScenario,
  GuidedLabStep,
  LunarCalendarPhaseKey,
  LunarPhaseObservables,
  ObserverSite,
  SolarEclipseObservables,
  TopocentricCoordinates,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import {
  formatLunationDurationFr,
  getSameInstantChoicesForAge,
  PREDICTION_EVENING_OBSERVATION,
  SAME_INSTANT_COMPARISON_QUESTION,
} from '@/engines/cosmos/labs/scenarios';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { SolarSafety } from './SolarSafety';
import { Button, Card, Chip, ReadAloudButton } from '@/ui/kit';
import type { SavedCosmosBranch } from './branchStorage';
import { GuidedSkyPair, MoonPortrait } from './GuidedSky';
import { MoonPhaseGlyph } from './LunarDiagram2D';
import { formatLunarEclipsePhaseFr } from './EclipseDiagram2D';
import { landmarks } from './observationLandmarks';
import { useSceneObservation } from './useSceneObservation';
import { QuestionPainting } from './QuestionPainting';
import { PhysicsSandboxPanel } from './PhysicsSandboxPanel';
import {
  formatAngleDegFr,
  formatAccessibleDateTimeFr,
  formatObscurationPercentFr,
  formatPhasePercentFr,
  formatSiteDateClockFr,
  formatUtcDateFr,
} from './formatTime';
import { atCity } from './solar/solarControls';
import { getTimeSliderTicks } from './timeSlider';

export interface PrincipalPhaseShortcut {
  readonly id: string;
  readonly phaseKey: LunarCalendarPhaseKey;
  readonly label: string;
  readonly utcIso: string;
}

export interface ComparisonVignetteData {
  readonly subtitle: string;
  readonly utcIso?: string;
  readonly site: ObserverSite;
  readonly lunar: LunarPhaseObservables;
}

export interface SolarEclipseVignetteData {
  readonly subtitle: string;
  readonly utcIso?: string;
  readonly site: ObserverSite;
  readonly solarEclipse: SolarEclipseObservables;
  readonly sunTopocentric: TopocentricCoordinates | null;
  readonly totalityDurationSec?: number;
  readonly maxObscuration?: number;
}

const PHASE_KEY_FRACTION: Record<LunarCalendarPhaseKey, { fraction: number; waxing: boolean }> = {
  'new-moon': { fraction: 0.01, waxing: true },
  'waxing-crescent': { fraction: 0.22, waxing: true },
  'first-quarter': { fraction: 0.5, waxing: true },
  'waxing-gibbous': { fraction: 0.78, waxing: true },
  'full-moon': { fraction: 0.99, waxing: true },
  'waning-gibbous': { fraction: 0.78, waxing: false },
  'last-quarter': { fraction: 0.5, waxing: false },
  'waning-crescent': { fraction: 0.22, waxing: false },
};

const STEP_KIND_LABELS: Record<GuidedLabStep['kind'], string> = {
  predict: '1. Devine',
  manipulate: '2. Essaie',
  compare: '3. Compare',
};

const ECLIPSE_STEP_KIND_LABELS: Record<GuidedLabStep['kind'], string> = {
  predict: '1. Les villes',
  manipulate: '2. Essai',
  compare: '3. Lune rouge',
};

function isEclipseLab(scenario: GuidedLabScenario): boolean {
  return scenario.id === 'lab-2-eclipses';
}

function getLabNumber(scenario: GuidedLabScenario): number {
  return isEclipseLab(scenario) ? 2 : 1;
}

function getShortLabLabel(scenario: GuidedLabScenario): string {
  return isEclipseLab(scenario)
    ? 'Atelier 2 · Éclipses'
    : 'Atelier 1 · Phases de la Lune';
}

/**
 * Carte 1 (en tête sur mobile ET en haut à gauche sur desktop) :
 * Sélecteur d'atelier (Atelier 1 / Atelier 2), onglets d'étape, et consigne unique (+ bouton Lis-moi).
 */
export function GuidedLabPromptCard({
  snapshot,
  scenario,
  availableScenarios = [scenario],
  panelMode,
  activeStepIndex,
  completedSteps,
  comparisonSameInstant,
  onSetPanelMode,
  onSelectLab,
  onGoToStep,
  className,
}: {
  snapshot: WorldSnapshot;
  scenario: GuidedLabScenario;
  availableScenarios?: readonly GuidedLabScenario[];
  panelMode: 'guided' | 'free';
  activeStepIndex: number;
  completedSteps: Readonly<Record<string, boolean>>;
  comparisonSameInstant: boolean;
  onSetPanelMode: (mode: 'guided' | 'free') => void;
  onSelectLab?: (labId: string, openGuided?: boolean) => void;
  onGoToStep: (index: number) => void;
  className?: string;
}) {
  const { band } = useAgeUi();
  const safeIndex = Math.min(Math.max(0, activeStepIndex), Math.max(0, scenario.steps.length - 1));
  const step = scenario.steps[safeIndex];
  const eclipseLab = isEclipseLab(scenario);
  const stepLabels = eclipseLab ? ECLIPSE_STEP_KIND_LABELS : STEP_KIND_LABELS;

  if (panelMode === 'free') {
    return (
      <Card
        tone="raised"
        className={cn('flex flex-col gap-2.5 p-3.5', className)}
        data-testid="guided-lab-prompt"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="size-5 text-accent" aria-hidden="true" />
            <h2 className="text-[1.05rem] font-semibold text-ink">Exploration libre</h2>
          </div>
          <Button size="sm" variant="soft" onClick={() => onSetPanelMode('guided')}>
            Ouvrir l’atelier guidé
          </Button>
        </div>
        <p className="reading text-[0.88rem] text-ink-soft">
          Ici, les dates vont du {formatUtcDateFr(snapshot.validWindow.startUtcIso)} au{' '}
          {formatUtcDateFr(snapshot.validWindow.endUtcIso)}. Les commandes te laissent choisir la scène, la ville
          et l’échelle, de la Lune vue de près aux galaxies.
        </p>
        {availableScenarios.length > 1 && onSelectLab ? (
          <div
            className="flex flex-wrap items-center gap-1.5 border-t border-line/50 pt-2"
            role="group"
            aria-label="Choisir un atelier guidé"
          >
            <span className="text-[0.76rem] font-medium text-ink-soft">Ateliers :</span>
            {availableScenarios.map((lab) => (
              <button
                key={lab.id}
                type="button"
                onClick={() => {
                  onSelectLab(lab.id, true);
                }}
                data-testid={`free-open-lab-${lab.id}`}
                className="tap rounded-chip border border-line bg-surface px-2.5 py-1 text-[0.76rem] font-medium text-ink hover:border-accent"
              >
                {getShortLabLabel(lab)}
              </button>
            ))}
          </div>
        ) : null}
      </Card>
    );
  }

  if (!step) return null;

  const isSameInstantMode = !eclipseLab && step.kind === 'compare' && comparisonSameInstant;
  const activeTitle = isSameInstantMode
    ? SAME_INSTANT_COMPARISON_QUESTION.title[band]
    : step.title[band];
  const activeInstruction = isSameInstantMode
    ? SAME_INSTANT_COMPARISON_QUESTION.instruction[band]
    : step.instruction[band];

  return (
    <Card
      tone="raised"
      as="section"
      aria-label={`Consigne : ${activeTitle}`}
      data-testid="guided-lab-prompt"
      data-lab-id={scenario.id}
      data-step-id={step.id}
      data-step-kind={step.kind}
      data-comparison-mode={
        !eclipseLab && step.kind === 'compare'
          ? isSameInstantMode
            ? 'same-instant'
            : 'two-dates'
          : undefined
      }
      className={cn('flex flex-col gap-1.5 p-3', className)}
    >
      {/* En-tête compact : rail des 3 étapes en haut + menu discret de changement d’atelier / mode libre */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-line/50 pb-1.5">
        <nav aria-label="Étapes de l’atelier" className="flex flex-wrap items-center gap-1">
          {scenario.steps.map((s, idx) => {
            const active = idx === safeIndex;
            const done = Boolean(completedSteps[s.id]);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onGoToStep(idx)}
                aria-current={active ? 'step' : undefined}
                data-testid={`lab-step-tab-${s.kind}`}
                className={cn(
                  'tap inline-flex items-center gap-1 rounded-chip border px-2.5 py-1 text-[0.75rem] font-semibold transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-ink'
                    : done
                      ? 'border-kelp/40 bg-kelp-soft/60 text-ink'
                      : 'border-line bg-surface text-ink-soft hover:text-ink'
                )}
              >
                {done ? <CheckCircle2 className="size-3.5 text-kelp" aria-hidden="true" /> : null}
                <span>{stepLabels[s.kind]}</span>
              </button>
            );
          })}
        </nav>

        <details className="text-xs">
          <summary className="tap inline-flex min-h-11 cursor-pointer items-center gap-1 px-1.5 font-medium text-ink-soft underline decoration-dotted underline-offset-4 hover:text-ink">
            Autres ateliers
          </summary>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-btn border border-line/60 bg-surface p-2">
            {availableScenarios.length > 1 && onSelectLab ? (
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Choisir un atelier guidé"
                data-testid="lab-selector"
              >
                {availableScenarios.map((lab) => {
                  const active = lab.id === scenario.id;
                  return (
                    <button
                      key={lab.id}
                      type="button"
                      onClick={() => onSelectLab(lab.id)}
                      aria-pressed={active}
                      data-testid={`lab-selector-${lab.id}`}
                      className={cn(
                        'tap rounded-chip border px-2.5 py-1 text-[0.76rem] font-semibold transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-ink'
                          : 'border-line bg-surface text-ink-soft hover:text-ink'
                      )}
                    >
                      {getShortLabLabel(lab)}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onSetPanelMode('free')}
              data-testid="lab-free-mode-btn"
              className="px-2.5 text-[0.8rem]"
            >
              Exploration libre
            </Button>
          </div>
        </details>
      </div>

      <div className="sky-lunar-prompt min-w-0 pt-0.5">
        <QuestionPainting subject={eclipseLab
          ? (step.kind === 'compare' ? 'eclipse-lunaire-2025-03-14' : 'eclipse-solaire-2026-08-12')
          : 'lunation-2026-05'} />
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-ink-faint">
          Atelier {getLabNumber(scenario)} · {scenario.title[band]}
        </p>
        <h1 id="consigne-atelier-lunaire" tabIndex={-1} className="cosmos-anchor text-[1.04rem] font-semibold leading-snug text-ink sm:text-[1.12rem]">{activeTitle}</h1>
      </div>

      {/* Consigne unique de l'étape active (toujours AVANT le schéma sur téléphone) */}
      <div className="flex flex-col items-start gap-2 rounded-btn bg-bg/70 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="reading min-w-0 text-[0.92rem] text-ink sm:flex-1" data-testid="lab-step-instruction">
          {activeInstruction}
        </p>
        <ReadAloudButton text={activeInstruction} about="la consigne de l’étape" />
      </div>
      {eclipseLab && step.kind !== 'compare' ? <SolarSafety scene="eclipse" /> : null}

      <nav aria-label="Dans cette étape" className="flex flex-wrap items-center gap-x-3 gap-y-0 text-[0.78rem] text-ink-soft">
        <a className="tap inline-flex min-h-11 items-center font-semibold underline decoration-dotted underline-offset-4 hover:text-ink" href="#schema-atelier-lunaire">Voir le schéma</a>
        <a className="tap inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4 hover:text-ink" href="#activite-atelier-lunaire">
          {{ predict: 'Choisir ma réponse', manipulate: 'Manipuler', compare: 'Comparer' }[step.kind]}
        </a>
      </nav>
    </Card>
  );
}

/**
 * Carte 2 (après le schéma sur mobile ; directement sous la consigne à gauche sur desktop) :
 * Contrôles de manipulation (étape 2), vignettes côte à côte, bac à sable (Atelier 2 étape 2),
 * rejeu éclipse lunaire (Atelier 2 étape 3), choix de réponse, retour explicatif et synthèse.
 */
export function GuidedLabInteractiveCard({
  scenario,
  snapshot,
  activeSceneId = 'lunation-2026-05',
  principalPhases,
  comparisonVignettes,
  eclipseComparisonVignettes,
  eclipseContacts = [],
  comparisonSameInstant,
  sameInstantChoiceId,
  variantTested = false,
  returnedToObserver = false,
  canUndoManipulation = false,
  savedBranches = [],
  branchNotice = null,
  panelMode,
  activeStepIndex,
  selectedChoiceByStep,
  completedSteps,
  sliderTouched,
  persistenceStatus = 'idle',
  comparisonExplanation,
  onSetPanelMode,
  onGoToStep,
  onSelectChoice,
  onSelectSameInstantChoice,
  onSliderDateUtc,
  onJumpUtc,
  onJumpToContact,
  onOpenExperimentBranch,
  onSetInclinationDeg,
  onSetEarthMoonDistanceM,
  onStepExperimentForward,
  onRewindExperiment,
  onResetToObserver,
  onSaveBranch,
  onLoadSavedBranch,
  onChangeComparisonExplanation,
  onToggleComparisonSameInstant,
  onResetLab,
  className,
}: {
  scenario: GuidedLabScenario;
  snapshot: WorldSnapshot;
  activeSceneId?: CosmosSceneId;
  principalPhases: readonly PrincipalPhaseShortcut[];
  comparisonVignettes?: {
    readonly left: ComparisonVignetteData;
    readonly right: ComparisonVignetteData;
  } | null;
  eclipseComparisonVignettes?: {
    readonly leon: SolarEclipseVignetteData;
    readonly paris: SolarEclipseVignetteData;
  } | null;
  eclipseContacts?: readonly EclipseContactEvent[];
  comparisonSameInstant: boolean;
  sameInstantChoiceId: string | null;
  variantTested?: boolean;
  returnedToObserver?: boolean;
  canUndoManipulation?: boolean;
  savedBranches?: readonly SavedCosmosBranch[];
  branchNotice?: string | null;
  panelMode: 'guided' | 'free';
  activeStepIndex: number;
  selectedChoiceByStep: Readonly<Record<string, string>>;
  completedSteps: Readonly<Record<string, boolean>>;
  sliderTouched: boolean;
  persistenceStatus?: CosmosPersistenceStatus;
  comparisonExplanation: string;
  onSetPanelMode: (mode: 'guided' | 'free') => void;
  onGoToStep: (index: number) => void;
  onSelectChoice: (step: GuidedLabStep, choice: GuidedLabChoice) => void;
  onSelectSameInstantChoice: (choice: GuidedLabChoice) => void;
  onSliderDateUtc: (utcIso: string) => void;
  onJumpUtc: (utcIso: string, label: string) => void;
  onJumpToContact?: (contact: EclipseContactEvent) => void;
  onOpenExperimentBranch?: () => void;
  onSetInclinationDeg?: (deg: number) => void;
  onSetEarthMoonDistanceM?: (distanceM: number) => void;
  onStepExperimentForward?: () => void;
  onRewindExperiment?: () => void;
  onResetToObserver?: () => void;
  onSaveBranch?: () => void;
  onLoadSavedBranch?: (branch: SavedCosmosBranch) => void;
  onChangeComparisonExplanation: (text: string) => void;
  onToggleComparisonSameInstant: (sameInstant: boolean) => void;
  onResetLab: () => void;
  className?: string;
}) {
  const { band, maxChoices } = useAgeUi();

  const safeIndex = Math.min(Math.max(0, activeStepIndex), Math.max(0, scenario.steps.length - 1));
  const step = scenario.steps[safeIndex];
  const young = band === 'explorateur';
  const eclipseLab = isEclipseLab(scenario);
  const observer = useSceneObservation(
    [snapshot.meta.instantUtcIso, snapshot.meta.mode, snapshot.experimentBranch?.activeParameters.lunarOrbitalInclinationDeg,
      snapshot.experimentBranch?.activeParameters.earthMoonDistanceM, comparisonSameInstant].join(),
    eclipseLab ? (step?.kind === 'compare' ? landmarks.lunarEclipse : landmarks.eclipsePair)
      : step?.kind === 'compare' ? landmarks.moonPair : landmarks.moon,
  );
  if (!step || panelMode === 'free') return null;
  const isLastStep = safeIndex >= scenario.steps.length - 1;
  const isSameInstantMode = !eclipseLab && step.kind === 'compare' && comparisonSameInstant;

  // Choix du quiz principal de l'étape (strictement bornés à 3/4/5)
  const rawChoices = step.choicesByAge?.[band] ?? [];
  const visibleChoices = rawChoices.slice(0, maxChoices);
  const selectedChoiceId = selectedChoiceByStep[step.id];
  const selectedChoice = visibleChoices.find((c) => c.id === selectedChoiceId) ?? null;

  // Choix de la question dédiée « même instant entre deux villes » (Atelier 1 étape 3)
  const sameInstantChoices = getSameInstantChoicesForAge(band);
  const selectedSameInstantChoice =
    sameInstantChoices.find((c) => c.id === sameInstantChoiceId) ?? null;

  // Badge de fin reflète strictement la validité actuelle de toutes les étapes
  const firstUnfinished = scenario.steps.findIndex(s => !completedSteps[s.id]);
  const allCompleted = firstUnfinished === -1;
  const stepDone = eclipseLab
    ? step.kind === 'manipulate'
      ? Boolean(completedSteps[step.id]) || (variantTested && returnedToObserver)
      : completedSteps[step.id] === true
    : step.kind === 'manipulate'
      ? Boolean(completedSteps[step.id]) || sliderTouched
      : completedSteps[step.id] === true;

  // Curseur de l'étape Manipuler (Atelier 1) ou Rejeu lunaire (Atelier 2 étape 3)
  const sliderStartMs = step.sliderRange
    ? Date.parse(step.sliderRange.startUtcIso)
    : Date.parse(scenario.lunationWindow.startUtcIso);
  const sliderEndMs = step.sliderRange
    ? Date.parse(step.sliderRange.endUtcIso)
    : Date.parse(scenario.lunationWindow.endUtcIso);
  const currentMs = Date.parse(snapshot.meta.instantUtcIso);
  const stepMs = (step.sliderRange?.stepHours ?? 6) * 3_600_000;
  const { lastTick, currentTick, instantAt } = getTimeSliderTicks(
    sliderStartMs,
    sliderEndMs,
    Math.max(60_000, stepMs),
    currentMs
  );
  const accessibleDateText = formatAccessibleDateTimeFr(
    snapshot.meta.instantUtcIso,
    snapshot.meta.site.timeZone
  );
  const localTime = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', {
    timeZone: snapshot.meta.site.timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const localReplayDate = eclipseLab && step.kind === 'compare' ? new Date(currentMs).toLocaleDateString('fr-FR', {
    timeZone: snapshot.meta.site.timeZone, day: 'numeric', month: 'long', year: 'numeric',
  }) + ' à ' + localTime(snapshot.meta.instantUtcIso) : '';
  const totalityStart = eclipseContacts.find(contact => contact.code === 'U2');
  const totalityEnd = eclipseContacts.find(contact => contact.code === 'U3');
  const synodicMeanFr = String(scenario.lunationWindow.synodicDays).replace('.', ',');
  const siderealMeanFr = String(scenario.lunationWindow.siderealDays).replace('.', ',');
  const exactDurationFr =
    scenario.lunationWindow.exactDurationFr ||
    formatLunationDurationFr(scenario.lunationWindow.startUtcIso, scenario.lunationWindow.endUtcIso);

  return (
    <Card
      tone="raised"
      as="section"
      id="activite-atelier-lunaire"
      tabIndex={-1}
      aria-label={`Réponses et manipulation : ${scenario.title[band]}`}
      data-testid="guided-lab-panel"
      data-lab-id={scenario.id}
      data-step-id={step.id}
      data-step-kind={step.kind}
      data-age-band={band}
      data-comparison-mode={
        !eclipseLab && step.kind === 'compare'
          ? isSameInstantMode
            ? 'same-instant'
            : 'two-dates'
          : undefined
      }
      className={cn('cosmos-anchor flex flex-col gap-3 p-3.5', className)}
    >
      {/* ATELIER 1 · Étape 2 : Curseur synodique + 4 phases principales DE441 */}
      {!eclipseLab && step.kind === 'manipulate' ? (
        <div {...observer.controls} className="flex flex-col gap-2.5 rounded-btn border border-line/60 bg-surface p-3">
          {observer.cap}
          <figure className="guided-closeup">
            <MoonPortrait lunar={snapshot.lunar} />
            <figcaption>
              <time dateTime={snapshot.meta.instantUtcIso}>{formatSiteDateClockFr(snapshot.meta.instantUtcIso, snapshot.meta.site.timeZone)}, {atCity(snapshot.meta.site.nameFr)}</time>
              <strong>{snapshot.lunar.calendarPhaseNameFr}</strong>
              <span>{formatPhasePercentFr(snapshot.lunar.illuminatedFraction)} du disque éclairé</span>
              {young && (
                <span>
                  {snapshot.lunar.illuminatedFraction < 0.1
                    ? 'Le disque paraît presque tout sombre. Essaie la pleine lune.'
                    : snapshot.lunar.illuminatedFraction > 0.9
                      ? 'Repère les taches grises. Puis essaie le dernier quartier.'
                      : 'Suis le bord entre la lumière et la nuit.'}
                </span>
              )}
              {snapshot.lunar.topocentric.discHorizonStatus === 'below' && <span>La Lune est sous ton horizon : la Terre te la cache.</span>}
            </figcaption>
          </figure>
          <label className="flex flex-col gap-1 text-[0.82rem] text-ink-soft">
            <span>Avance ou recule de quelques jours.</span>
            <input
              type="range"
              aria-label={band === 'explorateur' ? 'Avancer ou reculer de quelques jours' : 'Date de la Lune, du 16 mai au 15 juin'}
              aria-valuetext={accessibleDateText}
              data-testid="lab-synodic-slider"
              min={0}
              max={lastTick}
              step={1}
              value={currentTick}
              onChange={(e) => {
                const instantMs = instantAt(Number(e.target.value));
                onSliderDateUtc(new Date(instantMs).toISOString());
              }}
              className="min-h-11 w-full cursor-pointer accent-[var(--c-accent)]"
            />
          </label>

          {/* Quatre événements de phase exacts calculés par le moteur DE441 */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Les quatre phases principales">
            {principalPhases.map((phase) => (
              <Button
                key={phase.id}
                size="sm"
                variant="secondary"
                data-testid={`phase-shortcut-${phase.phaseKey}`}
                onClick={() => onJumpUtc(phase.utcIso, phase.label)}
              >
                <MoonPhaseGlyph fraction={PHASE_KEY_FRACTION[phase.phaseKey].fraction}
                  isWaxing={PHASE_KEY_FRACTION[phase.phaseKey].waxing} size={30} />
                {phase.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[0.76rem] text-ink-faint">
            {!young && <details data-testid="lunation-duration-note">
              <summary className="tap cursor-pointer">Combien de temps dure un cycle ?</summary>
              La Lune retrouve la même forme après {exactDurationFr} ce mois-ci. En moyenne, c’est {synodicMeanFr} jours.
              Pour revenir devant les mêmes étoiles, elle met {siderealMeanFr} jours.
            </details>}
            <button
              type="button"
              onClick={() =>
                onJumpUtc(
                  PREDICTION_EVENING_OBSERVATION.utcIso,
                  PREDICTION_EVENING_OBSERVATION.labelFr
                )
              }
              data-testid="phase-shortcut-paris-evening"
              className="min-h-11 px-2 underline decoration-dotted underline-offset-2 hover:text-ink"
            >
              {PREDICTION_EVENING_OBSERVATION.labelFr}, 21 h à Paris
            </button>
          </div>
        </div>
      ) : null}

      {/* ATELIER 2 · Étape 1 : Révélation côte à côte León et Paris aux maxima locaux APRÈS le 1er choix */}
      {eclipseLab && step.kind === 'predict' && selectedChoice && eclipseComparisonVignettes ? (
        <div
          className="flex flex-col gap-2"
          id="ciels-eclipse-guide" tabIndex={-1}
          data-testid="eclipse-leon-paris-reveal"
        >
          <p>Compare les deux villes au plus fort de l’éclipse. Chaque horloge donne l’heure locale.</p>
          <GuidedSkyPair views={[eclipseComparisonVignettes.leon, eclipseComparisonVignettes.paris]}
            prompt="Dans quelle ville vois-tu encore un croissant de Soleil ?" young={young} />
        </div>
      ) : null}

      {/* ATELIER 2 · Étape 2 : Expérimenter une variante (inclinaison / distance) + checklist retour Observer */}
      {eclipseLab &&
      step.kind === 'manipulate' &&
      onOpenExperimentBranch &&
      onSetInclinationDeg &&
      onSetEarthMoonDistanceM &&
      onResetToObserver ? (
        <div {...observer.controls} className="flex flex-col gap-2.5" data-testid="lab2-experiment-step">
          {observer.cap}
          <div className="flex flex-col gap-1.5 rounded-btn border border-line/60 bg-bg/70 p-2.5 text-[0.8rem]">
            <span className="font-semibold text-ink">Ton essai à León</span>
            <ul className="flex flex-col gap-1">
              <li
                className="flex items-center gap-2 text-ink-soft"
                data-testid="lab2-check-variant"
                data-done={variantTested ? 'true' : 'false'}
              >
                {variantTested ? (
                  <CheckCircle2 className="size-4 shrink-0 text-kelp" aria-hidden="true" />
                ) : (
                  <Circle className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
                )}
                <span>
                  {band === 'explorateur'
                    ? '1. Essaie la pente +5°.'
                    : '1. Change la pente ou la distance. Compare les deux ciels.'}
                </span>
              </li>
              <li
                className="flex items-center gap-2 text-ink-soft"
                data-testid="lab2-check-observer"
                data-done={returnedToObserver ? 'true' : 'false'}
              >
                {returnedToObserver ? (
                  <CheckCircle2 className="size-4 shrink-0 text-kelp" aria-hidden="true" />
                ) : (
                  <Circle className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
                )}
                <span>
                  {band === 'explorateur'
                    ? '2. Retrouve le vrai ciel de León.'
                    : '2. Reviens au vrai ciel.'}
                </span>
              </li>
            </ul>
          </div>

          <PhysicsSandboxPanel
            snapshot={snapshot}
            sceneId={activeSceneId}
            savedBranches={savedBranches}
            branchNotice={branchNotice}
            canUndoManipulation={canUndoManipulation}
            compact
            onOpenBranch={onOpenExperimentBranch}
            onSetInclinationDeg={onSetInclinationDeg}
            onSetEarthMoonDistanceM={onSetEarthMoonDistanceM}
            onStepForward={onStepExperimentForward}
            onRewindStep={onRewindExperiment}
            onResetToObserver={onResetToObserver}
            onSaveBranch={onSaveBranch}
            onLoadSavedBranch={onLoadSavedBranch}
          />
        </div>
      ) : null}

      {/* ATELIER 2 · Étape 3 : Rejeu de l'éclipse totale de Lune du 14 mars 2025 (06:26 → 07:31 TU) */}
      {eclipseLab && step.kind === 'compare' ? (
        <div
          className="flex flex-col gap-2.5 rounded-btn border border-line/60 bg-surface p-3"
          {...observer.controls}
          id="ombre-guide" tabIndex={-1}
          data-testid="lab2-lunar-eclipse-replay"
        >
          {observer.cap}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[0.82rem]">
            <span className="font-medium text-ink">
              {snapshot.meta.site.nameFr} · <strong><time dateTime={snapshot.meta.instantUtcIso}>{localReplayDate}</time></strong>
            </span>
            {totalityStart && totalityEnd && <Chip tone="wax" wrap>Toute la Lune dans l’ombre : de {localTime(totalityStart.utcIso)} à {localTime(totalityEnd.utcIso)}, heure locale</Chip>}
          </div>

          {snapshot.lunarEclipse && <figure className="guided-closeup">
            <MoonPortrait lunar={snapshot.lunar} eclipse={snapshot.lunarEclipse} />
            <figcaption>
              <strong>{formatLunarEclipsePhaseFr(snapshot.lunarEclipse.phase)}</strong>
              <span>{formatObscurationPercentFr(snapshot.lunarEclipse.umbralObscuration)} du disque dans l’ombre centrale</span>
              {snapshot.lunar.topocentric.discHorizonStatus === 'below' && <span>La Lune est sous ton horizon : la Terre te la cache.</span>}
            </figcaption>
          </figure>}
          {step.sliderRange ? (
            <label className="flex flex-col gap-1 text-[0.8rem] text-ink-soft">
              <span>Suis le bord de l’ombre sur la Lune.</span>
              <input
                type="range"
                aria-label="Heure de l’éclipse de Lune du 14 mars 2025"
                aria-valuetext={localReplayDate + ' à ' + snapshot.meta.site.nameFr}
                data-testid="lab-eclipse-slider"
                min={0}
                max={lastTick}
                step={1}
                value={currentTick}
                onChange={(e) => {
                  const instantMs = instantAt(Number(e.target.value));
                  onSliderDateUtc(new Date(instantMs).toISOString());
                }}
                className="min-h-11 w-full cursor-pointer accent-[var(--c-accent)]"
              />
            </label>
          ) : null}

          {eclipseContacts.length > 0 && onJumpToContact ? (
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label="Moments de l’éclipse de Lune"
            >
              {eclipseContacts.filter(contact => !young || ['U1', 'MAX', 'U4'].includes(contact.code)).map((contact) => (
                <Button
                  key={`${contact.code}-${contact.utcIso}`}
                  size="sm"
                  variant="secondary"
                  data-testid={`lab-eclipse-contact-${contact.code}`}
                  onClick={() => onJumpToContact(contact)}
                >
                  {band === 'explorateur' ? ({ U1: 'La Lune entre dans l’ombre', MAX: 'Toute la Lune est dans l’ombre', U4: 'La Lune sort de l’ombre' } as Record<string, string>)[contact.code] : <>
                    <span>{contact.labelFr}</span>
                    <time dateTime={contact.utcIso}>{localTime(contact.utcIso)}</time>
                  </>}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ATELIER 1 · Étape 3 : Comparaison côte à côte (deux dates OU même instant entre deux villes) */}
      {!eclipseLab && step.kind === 'compare' && comparisonVignettes ? (
        <div {...observer.controls} className="flex flex-col gap-2.5" data-testid="comparison-section">
          {observer.cap}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[0.8rem] font-medium text-ink-soft">
              {isSameInstantMode
                ? 'Même instant, deux villes'
                : 'Deux dates à 16 jours d’écart'}
            </span>
            <Button
              size="sm"
              variant="soft"
              icon={<ArrowLeftRight aria-hidden="true" />}
              onClick={() => onToggleComparisonSameInstant(!isSameInstantMode)}
              data-testid="comparison-same-instant-toggle"
            >
              {isSameInstantMode
                ? 'Revenir aux deux dates'
                : 'Comparer Paris et León au même instant'}
            </Button>
          </div>

          <div
            id="deux-vues-lune" tabIndex={-1}
            data-testid="comparison-vignettes"
          >
            <GuidedSkyPair views={[comparisonVignettes.left, comparisonVignettes.right]}
              prompt={isSameInstantMode ? 'Au même instant, compare la partie éclairée de chaque Lune.' : 'De quel côté vois-tu la lumière à chaque date ?'}
              young={young} />
          </div>

          {isSameInstantMode && selectedSameInstantChoice ? (
            <p
              data-testid="comparison-same-instant-note"
              className="rounded-btn bg-cap-soft/60 px-3 py-1.5 text-[0.8rem] text-ink"
            >
              {selectedSameInstantChoice.isCorrect ? SAME_INSTANT_COMPARISON_QUESTION.caption[band]
                : 'Regarde encore les deux Lunes : d’abord leur partie claire, puis leur place dans le ciel.'}
              {band !== 'explorateur' &&
                [comparisonVignettes.left, comparisonVignettes.right].map(({ site, lunar }) => (
                  <span key={site.id} className="mt-1 block">
                    {site.nameFr} · hauteur {formatAngleDegFr(lunar.topocentric.altitudeDeg)},
                    direction sur la boussole {Math.round(lunar.topocentric.azimuthDeg) % 360}°,
                    {lunar.litDirectionLocal.positionAngleDeg !== null && (
                      <>
                        {' '}
                        côté éclairé à {Math.round(lunar.litDirectionLocal.positionAngleDeg) % 360}° depuis la
                        verticale,
                      </>
                    )}{' '}
                    disque éclairé à {formatPhasePercentFr(lunar.illuminatedFraction)}.
                  </span>
                ))}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Question dédiée « même instant entre deux villes » (strictement séparée du quiz 16 jours) */}
      {isSameInstantMode ? (
        <div className="flex flex-col gap-2.5" data-testid="same-instant-quiz-block">
          <div
            role="group"
            aria-label="Choix de réponse sur l’effet du lieu au même instant"
            data-testid="same-instant-choices"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {sameInstantChoices.map((choice) => {
              const isSelected = sameInstantChoiceId === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => onSelectSameInstantChoice(choice)}
                  aria-pressed={isSelected}
                  data-testid={`same-instant-choice-${choice.id}`}
                  className={cn(
                    'tap flex items-center gap-2.5 rounded-btn border-2 px-3 py-2 text-left text-[0.86rem] font-medium transition-colors',
                    isSelected
                      ? choice.isCorrect
                        ? 'border-kelp bg-kelp-soft text-ink'
                        : 'border-wax bg-wax-soft text-ink'
                      : 'border-line bg-surface text-ink hover:border-accent'
                  )}
                >
                  <span className="min-w-0 flex-1 break-words">{choice.label[band]}</span>
                </button>
              );
            })}
          </div>

          {selectedSameInstantChoice ? (
            <div
              role="status"
              data-testid="same-instant-feedback"
              className={cn(
                'rounded-btn border px-3 py-2 text-[0.86rem]',
                selectedSameInstantChoice.isCorrect
                  ? 'border-kelp/40 bg-kelp-soft/70 text-ink'
                  : 'border-wax/50 bg-wax-soft/70 text-ink'
              )}
            >
              <p className="font-medium">{selectedSameInstantChoice.feedback[band]}</p>
              {!selectedSameInstantChoice.isCorrect && <p><a className="tap underline" href="#deux-vues-lune">Revoir les deux Lunes</a>. Tu peux choisir une autre réponse.</p>}
            </div>
          ) : null}

          {selectedSameInstantChoice?.isCorrect ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-btn bg-accent-soft/60 px-3 py-2">
              <p className="reading min-w-0 basis-full text-[0.84rem] text-ink">
                {SAME_INSTANT_COMPARISON_QUESTION.explanationTakeaway[band]}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onToggleComparisonSameInstant(false)}
              >
                Continuer avec les deux dates
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Choix du quiz principal (strictement bornés 3 / 4 / 5 selon l'âge) */}
      {!isSameInstantMode && visibleChoices.length > 0 ? (
        <div
          role="group"
          aria-label="Choix de réponse"
          data-testid="lab-choices"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {visibleChoices.map((choice) => {
            const isSelected = selectedChoiceId === choice.id;
            const glyphSpec = choice.phaseKey ? PHASE_KEY_FRACTION[choice.phaseKey] : null;
            return (
              <button
                key={choice.id}
                type="button"
                onClick={() => onSelectChoice(step, choice)}
                aria-pressed={isSelected}
                data-testid={`lab-choice-${choice.id}`}
                className={cn(
                  'tap flex items-center gap-2.5 rounded-btn border-2 px-3 py-2 text-left text-[0.88rem] font-medium transition-colors',
                  isSelected
                    ? choice.isCorrect
                      ? 'border-kelp bg-kelp-soft text-ink'
                      : 'border-wax bg-wax-soft text-ink'
                    : 'border-line bg-surface text-ink hover:border-accent'
                )}
              >
                {glyphSpec ? (
                  <MoonPhaseGlyph
                    fraction={glyphSpec.fraction}
                    isWaxing={glyphSpec.waxing}
                    size={28}
                  />
                ) : null}
                <span className="min-w-0 flex-1 break-words">{choice.label[band]}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Zone d'explication libre à l'étape Comparer */}
      {step.kind === 'compare' && !isSameInstantMode ? (
        <details className="guided-note">
          <summary className="tap cursor-pointer text-sm text-ink-soft">Écrire mon idée (facultatif)</summary>
          <label className="flex flex-col gap-1 text-[0.82rem] text-ink-soft">
          <span>
            {step.comparisonPrompt
              ? step.comparisonPrompt[band]
              : 'Avec tes mots, qu’est-ce qui a changé ou qu’est-ce qui reste pareil ?'}
          </span>
          <input
            type="text"
            value={comparisonExplanation}
            onChange={(e) => onChangeComparisonExplanation(e.target.value)}
            placeholder="Écris ce que tu remarques."
            data-testid="lab-comparison-input"
            className="tap rounded-btn border border-line bg-surface px-3 py-2 text-[0.88rem] text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
          />
          </label>
        </details>
      ) : null}

      {/* Retour immédiat après un choix du quiz principal */}
      {!isSameInstantMode && selectedChoice ? (
        <div
          role="status"
          data-testid="lab-choice-feedback"
          className={cn(
            'rounded-btn border px-3 py-2 text-[0.88rem]',
            selectedChoice.isCorrect
              ? 'border-kelp/40 bg-kelp-soft/70 text-ink'
              : 'border-wax/50 bg-wax-soft/70 text-ink'
          )}
        >
          {!eclipseLab && step.kind === 'predict' && (
            <figure className="guided-closeup guided-reveal">
              <MoonPortrait lunar={snapshot.lunar} />
              <figcaption>Depuis Paris le 23 mai au soir<strong>{snapshot.lunar.calendarPhaseNameFr}</strong></figcaption>
            </figure>
          )}
          <p className="font-medium">{selectedChoice.feedback[band]}</p>
          {!selectedChoice.isCorrect && <p>
            {eclipseLab
              ? <a className="tap underline" href={step.kind === 'predict' ? '#ciels-eclipse-guide' : '#ombre-guide'}>{step.kind === 'predict' ? 'Revoir les deux ciels' : 'Revoir le passage dans l’ombre'}</a>
              : step.kind === 'compare' && <a className="tap underline" href="#deux-vues-lune">Revoir les deux Lunes</a>}
            {(eclipseLab || step.kind === 'compare') && '. '}Tu peux choisir une autre réponse.
          </p>}
        </div>
      ) : null}

      {/* Synthèse et action suivante (strictement affichée si l'étape courante est validée) */}
      {!isSameInstantMode && stepDone ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-btn bg-accent-soft/60 px-3 py-2">
          <p className="reading min-w-0 basis-full text-[0.85rem] text-ink">
            {step.explanationTakeaway[band]}
          </p>
          {!isLastStep ? (
            <Button
              variant="primary"
              size="sm"
              iconRight={<ArrowRight aria-hidden="true" />}
              onClick={() => onGoToStep(safeIndex + 1)}
              data-testid="lab-next-step"
            >
              Étape suivante
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {allCompleted && persistenceStatus === 'saving' ? (
                <span role="status" className="text-sm text-ink-soft">Enregistrement de ta progression…</span>
              ) : null}
              {allCompleted && (persistenceStatus === 'saved' || persistenceStatus === 'idle') ? (
                <span data-testid="lab-completed-badge">
                  <Chip tone="kelp" icon={<Sparkles aria-hidden="true" />}>
                    {eclipseLab ? 'Atelier Éclipses terminé' : 'Atelier Phases de la Lune terminé'}
                  </Chip>
                </span>
              ) : null}
              {allCompleted ? <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw aria-hidden="true" />}
                onClick={onResetLab}
                data-testid="lab-reset-button"
              >
                Recommencer
              </Button> : <Button variant="secondary" size="sm" onClick={() => onGoToStep(firstUnfinished)}>
                Reprendre l’étape {firstUnfinished + 1} pour finir l’atelier
              </Button>}
              <Button variant="primary" size="sm" onClick={() => onSetPanelMode('free')}>
                Explorer librement
              </Button>
            </div>
          )}
        </div>
      ) : null}
      <a href="#consigne-atelier-lunaire" className="tap inline-flex items-center self-start rounded-btn text-sm text-ink-soft underline underline-offset-4">
        Relire la consigne
      </a>
    </Card>
  );
}

/**
 * Composant combiné conservé pour compatibilité directe.
 */
export function GuidedLabPanel(
  props: Parameters<typeof GuidedLabPromptCard>[0] & Parameters<typeof GuidedLabInteractiveCard>[0]
) {
  return (
    <div className={cn('flex flex-col gap-3', props.className)}>
      <GuidedLabPromptCard {...props} className={undefined} />
      <GuidedLabInteractiveCard {...props} className={undefined} />
    </div>
  );
}
