'use client';

/**
 * Panneau « Expérimenter une variante » (Jalon 2 — bac à sable physique Verlet + témoin apparié).
 *
 * Principes du plan d'architecture (§92, §107, §151) :
 * - Ouvre une branche nommée à partir de l'instant courant (copie exacte de l'état géométrique).
 * - Permet de modifier l'inclinaison orbitale lunaire (autour de la ligne des nœuds du scénario)
 *   et la distance Terre–Lune (p. ex. faire évoluer l’obscuration locale ou
 *   dégager le Soleil hors de l'ombre).
 * - Affiche côte à côte **Variante vs Témoin** (même état initial, même solveur Verlet, même pas,
 *   paramètres d'origine) et signale l'approximation de géométrie instantanée (temps de lumière).
 * - Permet de revenir en arrière (`Arrière`), d'enregistrer une variante sur cet appareil (IndexedDB),
 *   et de revenir en un clic à **« Observer (référence) »** au même instant exact.
 *
 * Règle Précepteur (K4, `sans-emoji.test.ts`) : aucun emoji système ; icônes Lucide uniquement.
 */

import {
  BookmarkPlus,
  FlaskConical,
  History,
  Play,
  RotateCcw,
  StepBack,
} from 'lucide-react';
import type {
  CosmosSceneId,
  ExperimentBranchSideSnapshot,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import type { SavedCosmosBranch } from './branchStorage';
import { cn } from '@/ui/cn';
import { buildIlluminatedDiscPath, litDirectionToSvgRotationDeg } from './LunarDiagram2D';
import { Button, Card, Chip } from '@/ui/kit';
import {
  formatLunarEclipsePhaseFr,
  formatSolarEclipseKindFr,
} from './EclipseDiagram2D';
import {
  formatAngleDegFr,
  formatBranchNameFr,
  formatDistanceKmFr,
  formatEclipseMagnitudeFr,
  formatIrradianceFr,
  formatObscurationPercentFr,
  formatUtcDateTimeWithSecFr,
} from './formatTime';

const MIN_DISTANCE_KM = 356_000;
const MAX_DISTANCE_KM = 430_000;
const NOMINAL_DISTANCE_M = 384_400_000;

function SideObservablesCard({
  title,
  badgeTone,
  side,
  sceneId,
  testId,
  referenceMoonRadiusDeg,
}: {
  title: string;
  badgeTone: 'wax' | 'sea';
  side: ExperimentBranchSideSnapshot;
  sceneId: CosmosSceneId;
  testId: string;
  referenceMoonRadiusDeg: number;
}) {
  const isLunation = sceneId === 'lunation-2026-05';
  const isLunar = sceneId === 'eclipse-lunaire-2025-03-14';
  const solar = side.solarEclipse;
  const lunar = side.lunarEclipse;
  const coverage = isLunar ? lunar?.umbralObscuration : solar?.obscuration;
  // Both branch cards use the same angular magnification and the same 0–100% scale.
  const pixelsPerDegree = 135;
  const moonRadius = side.lunar.topocentric.angularRadiusDeg * pixelsPerDegree;

  return (
    <div
      data-testid={testId}
      className="flex flex-col gap-1.5 rounded-btn border border-line/60 bg-surface p-2.5 text-[0.78rem]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Chip tone={badgeTone} wrap>{title}</Chip>
        <strong className="text-ink" data-testid={`${testId}-kind`}>
          {isLunation ? side.lunar.calendarPhaseNameFr : isLunar
            ? formatLunarEclipsePhaseFr(lunar?.phase ?? 'none')
            : formatSolarEclipseKindFr(solar?.kind ?? 'none')}
        </strong>
      </div>

      {isLunation ? (
        <figure className="text-sm">
          <svg className="block h-24 w-full rounded-btn bg-slate-950" viewBox="-65 -49 130 98" role="img" aria-label={`Lune vue depuis la Terre, ${formatObscurationPercentFr(side.lunar.illuminatedFraction)} du disque éclairé`}>
            <circle r={moonRadius} fill="#273346" stroke="#939fb1" strokeWidth="1" />
            <path d={buildIlluminatedDiscPath(side.lunar.illuminatedFraction, moonRadius)} fill="#f4e6c8"
              transform={`rotate(${litDirectionToSvgRotationDeg(side.lunar.litDirectionLocal)})`} />
            <circle r={referenceMoonRadiusDeg * pixelsPerDegree} fill="none" stroke="#ffcd82" strokeWidth="1" strokeDasharray="2 3" />
          </svg>
          <figcaption>Vu de la Terre, le côté clair occupe {formatObscurationPercentFr(side.lunar.illuminatedFraction)} du disque.</figcaption>
        </figure>
      ) : coverage !== undefined && (
        <figure className="text-sm">
          <figcaption>{isLunar ? 'Part de la Lune dans l’ombre de la Terre' : 'Part du Soleil cachée par la Lune'} <strong data-testid={`${testId}-obscuration`}>{formatObscurationPercentFr(coverage)}</strong></figcaption>
          <div className="my-1 h-3 overflow-hidden rounded-full border border-line bg-bg" aria-hidden="true">
            <div className="h-full bg-accent" style={{ width: `${coverage * 100}%` }} />
          </div>
          <div className="flex justify-between text-xs text-ink-soft"><span>Rien</span><span>Tout le disque</span></div>
        </figure>
      )}
      {!isLunation && coverage !== undefined && <details className="text-sm text-ink-soft">
        <summary className="cursor-pointer">Lire les mesures</summary>
        {isLunar && lunar ? <p>{lunar.umbralMagnitude <= 0 ? 'L’ombre centrale ne touche pas encore la Lune.' : <>Largeur de Lune dans l’ombre (magnitude) : {formatEclipseMagnitudeFr(lunar.umbralMagnitude)}. À 1,00, toute la Lune est dedans.</>}</p>
          : solar && <><p>{solar.magnitude === 0 ? 'Depuis cette ville, la Lune ne touche pas le Soleil.' : <>Largeur du Soleil couverte (magnitude) : {formatEclipseMagnitudeFr(solar.magnitude)}. À 1,00, le Soleil est couvert d’un bord à l’autre.</>}</p>
            <p>Lumière du Soleil, sans compter l’effet de l’air : {formatIrradianceFr(solar.directIrradianceWM2)}.</p></>}
      </details>}
    </div>
  );
}

export function PhysicsSandboxPanel({
  snapshot,
  sceneId,
  savedBranches = [],
  branchNotice = null,
  canUndoManipulation = false,
  compact = false,
  onOpenBranch,
  onSetInclinationDeg,
  onSetEarthMoonDistanceM,
  onStepForward,
  onRewindStep,
  onResetToObserver,
  onSaveBranch,
  onLoadSavedBranch,
  className,
}: {
  snapshot: WorldSnapshot;
  sceneId: CosmosSceneId;
  savedBranches?: readonly SavedCosmosBranch[];
  branchNotice?: string | null;
  canUndoManipulation?: boolean;
  compact?: boolean;
  onOpenBranch: () => void;
  onSetInclinationDeg: (deg: number) => void;
  onSetEarthMoonDistanceM: (distanceM: number) => void;
  onStepForward?: () => void;
  onRewindStep?: () => void;
  onResetToObserver: () => void;
  onSaveBranch?: () => void;
  onLoadSavedBranch?: (branch: SavedCosmosBranch) => void;
  className?: string;
}) {
  const { meta, experimentBranch } = snapshot;
  const isExperiment = meta.mode === 'experiment' && Boolean(experimentBranch);

  const phaseExperiment = sceneId === 'lunation-2026-05';
  const solarExperiment = sceneId === 'eclipse-solaire-2026-08-12';
  const comparisonHint = phaseExperiment
    ? 'Essaie « 362 000 km (proche) » ou « 415 000 km (plus loin) » : le cercle pointillé garde la taille de départ. La Lune grandit ou rétrécit, mais sa phase reste presque la même !'
    : solarExperiment
    ? 'Appuie sur « +5° » : l’ombre de la Lune passe à côté ! Compare « Ton réglage » au « Réglage de départ ».'
    : 'Appuie sur « +5° » : la Lune passe au-dessus de l’ombre de la Terre ! Compare « Ton réglage » au « Réglage de départ ».';
  const inclinationDeg =
    experimentBranch?.activeParameters?.lunarOrbitalInclinationDeg ?? 0;

  // Distance Terre-Lune actuelle de la variante (en m)
  const earthBody = experimentBranch?.variant.bodies.earth ?? snapshot.bodies.earth;
  const moonBody = experimentBranch?.variant.bodies.moon ?? snapshot.bodies.moon;
  const computedDistanceM =
    earthBody && moonBody
      ? Math.hypot(
          moonBody.positionM[0] - earthBody.positionM[0],
          moonBody.positionM[1] - earthBody.positionM[1],
          moonBody.positionM[2] - earthBody.positionM[2]
        )
      : NOMINAL_DISTANCE_M;
  const currentDistanceM =
    experimentBranch?.activeParameters?.earthMoonDistanceM ?? computedDistanceM;
  const currentDistanceKm = Math.round(currentDistanceM / 1000);
  const clampedDistanceKm = Math.max(
    MIN_DISTANCE_KM,
    Math.min(MAX_DISTANCE_KM, currentDistanceKm)
  );

  const canRewind = Boolean(
    experimentBranch &&
      (experimentBranch.currentTick > experimentBranch.earliestAvailableTick || canUndoManipulation)
  );

  const lightTimeNote =
    meta.lightTimeApproximationNote ??
    'Dans ton réglage, les astres sont dessinés là où ils sont à cet instant, sans attendre que leur lumière nous parvienne.';

  return (
    <Card
      tone="raised"
      as="section"
      aria-label="Changer le trajet de la Lune"
      data-testid="physics-sandbox-panel"
      data-experiment-active={isExperiment ? 'true' : 'false'}
      data-branch-id={meta.branchId}
      className={cn('flex flex-col gap-2.5 p-3.5', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-[0.95rem] font-semibold text-ink">
            <FlaskConical className="size-4 shrink-0 text-accent" aria-hidden="true" />
            Changer le trajet de la Lune
          </h2>
          {isExperiment ? (
            <span data-testid="sandbox-branch-badge" className="min-w-0 max-w-full">
              <Chip tone="wax" wrap className="break-all">Ton réglage · nº {/\d+$/.exec(meta.branchId)?.[0] ?? '1'}</Chip>
            </span>
          ) : (
            <Chip tone="sea" wrap>Vrai ciel</Chip>
          )}
        </div>

        {isExperiment ? (
          <Button
            size="sm"
            variant="primary"
            icon={<RotateCcw aria-hidden="true" />}
            onClick={onResetToObserver}
            data-testid="sandbox-return-observer-btn"
          >
            Revenir au vrai ciel
          </Button>
        ) : (
          <Button
            size="sm"
            variant="primary"
            icon={<FlaskConical aria-hidden="true" />}
            onClick={onOpenBranch}
            data-testid="sandbox-open-branch-btn"
          >
            Créer mon réglage
          </Button>
        )}
      </div>

      {!isExperiment ? (
        <p className="reading text-[0.84rem] text-ink-soft">
          Vrai ciel du <strong>{formatUtcDateTimeWithSecFr(meta.instantUtcIso)}</strong>.{' '}
          {phaseExperiment
            ? 'Appuie sur « Créer mon réglage » pour approcher ou éloigner la Lune. Tu pourras toujours revenir au vrai ciel.'
            : 'Appuie sur « Créer mon réglage » pour pencher le trajet de la Lune ou l’éloigner. Tu pourras toujours revenir au vrai ciel.'}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm"><strong>Ton réglage</strong> suit tes essais. Le <strong>Réglage de départ</strong> garde le vrai ciel intact. {comparisonHint}</p>
          <details className="text-sm">
            <summary className="cursor-pointer">Comment est calculé mon réglage ?</summary>
            {/* Mention explicite de l’approximation du temps de lumière (§151) */}
            <p
              data-testid="sandbox-light-time-note"
              className="rounded-btn border border-line/60 bg-bg/70 px-2.5 py-1.5 text-[0.74rem] text-ink-soft"
            >
              {lightTimeNote} Dans le vrai ciel, la lumière de la Lune met un peu plus d’une seconde à arriver jusqu’à nous !
            </p>
            {meta.earthRotationApproximationNote && (
              <p role="status" className="text-[0.82rem] text-ink-soft">{meta.earthRotationApproximationNote}</p>
            )}
          </details>
          {/* Curseur 1 : Inclinaison orbitale lunaire autour de la ligne des nœuds */}
          <div className="flex flex-col gap-1.5 rounded-btn border border-line/60 bg-surface p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[0.82rem]">
              <label
                htmlFor="sandbox-inclination-slider"
                className="font-medium text-ink"
              >
                Pencher le trajet de la Lune
              </label>
              <strong className="text-accent" data-testid="sandbox-inclination-value">
                {formatAngleDegFr(inclinationDeg, 1, true)}
              </strong>
            </div>
            <input
              id="sandbox-inclination-slider"
              type="range"
              aria-label="Pencher le trajet de la Lune en degrés"
              aria-valuetext={`${formatAngleDegFr(inclinationDeg, 1, true)} par rapport au trajet de départ`}
              data-testid="sandbox-inclination-slider"
              min={-15}
              max={15}
              step={0.5}
              value={inclinationDeg}
              onChange={(e) => onSetInclinationDeg(Number(e.target.value))}
              className="min-h-11 w-full cursor-pointer accent-[var(--c-accent)]"
            />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pentes à essayer">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSetInclinationDeg(0)}
                data-testid="sandbox-inclination-preset-0"
              >
                0° (départ)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSetInclinationDeg(5)}
                data-testid="sandbox-inclination-preset-5"
              >
                +5°
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSetInclinationDeg(-5)}
                data-testid="sandbox-inclination-preset-neg5"
              >
                −5°
              </Button>
            </div>
          </div>

          <p className="text-sm text-ink-soft">À 0°, le trajet de la Lune est celui du départ. Les boutons « +5° » et « −5° » le penchent dans deux sens opposés.</p>
          {/* Curseur 2 : Distance Terre–Lune */}
          <div className="flex flex-col gap-1.5 rounded-btn border border-line/60 bg-surface p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[0.82rem]">
              <label
                htmlFor="sandbox-distance-slider"
                className="font-medium text-ink"
              >
                Distance Terre–Lune
              </label>
              <strong className="text-accent" data-testid="sandbox-distance-value">
                {formatDistanceKmFr(currentDistanceM)}
              </strong>
            </div>
            <input
              id="sandbox-distance-slider"
              type="range"
              aria-label="Distance Terre-Lune en kilomètres"
              aria-valuetext={formatDistanceKmFr(currentDistanceM)}
              data-testid="sandbox-distance-slider"
              min={MIN_DISTANCE_KM}
              max={MAX_DISTANCE_KM}
              step={1000}
              value={clampedDistanceKm}
              onChange={(e) => onSetEarthMoonDistanceM(Number(e.target.value) * 1000)}
              className="min-h-11 w-full cursor-pointer accent-[var(--c-accent)]"
            />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Distances Terre–Lune à essayer">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSetEarthMoonDistanceM(362_000_000)}
                data-testid="sandbox-distance-preset-perigee"
              >
                362 000 km (proche)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSetEarthMoonDistanceM(415_000_000)}
                data-testid="sandbox-distance-preset-annular"
              >
                415 000 km (plus loin)
              </Button>
            </div>
          </div>

          {!phaseExperiment && <p className="text-sm text-ink-soft">{solarExperiment ? 'Remets la pente à 0°, puis essaie « 415 000 km (plus loin) ». Vue de la Terre, la Lune paraît plus petite. Elle ne cache plus tout le Soleil !' : 'Remets la pente à 0°, puis change la distance. Plus on s’éloigne de la Terre, plus son ombre est étroite. Regarde quelle part de la Lune y entre.'}</p>}
          {/* Comparaison en direct Ton réglage vs Réglage de départ */}
          {experimentBranch ? (
            <div
              data-testid="sandbox-variant-vs-witness"
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              <SideObservablesCard
                title="Ton réglage"
                badgeTone="wax"
                side={experimentBranch.variant}
                sceneId={sceneId}
                referenceMoonRadiusDeg={experimentBranch.witness.lunar.topocentric.angularRadiusDeg}
                testId="sandbox-variant-card"
              />
              <SideObservablesCard
                title="Réglage de départ"
                badgeTone="sea"
                side={experimentBranch.witness}
                sceneId={sceneId}
                referenceMoonRadiusDeg={experimentBranch.witness.lunar.topocentric.angularRadiusDeg}
                testId="sandbox-witness-card"
              />
            </div>
          ) : null}

          {/* Actions de branche : Arrière, Pas suivant, Enregistrer, Revenir à Observer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/50 pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {onRewindStep ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<StepBack aria-hidden="true" />}
                  onClick={onRewindStep}
                  disabled={!canRewind}
                  data-testid="sandbox-rewind-btn"
                >
                  Revenir en arrière
                </Button>
              ) : null}
              {onStepForward ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Play aria-hidden="true" />}
                  onClick={onStepForward}
                  data-testid="sandbox-step-forward-btn"
                >
                  Avancer d’une minute
                </Button>
              ) : null}
              {onSaveBranch ? (
                <Button
                  size="sm"
                  variant="soft"
                  icon={<BookmarkPlus aria-hidden="true" />}
                  onClick={onSaveBranch}
                  data-testid="sandbox-save-branch-btn"
                >
                  Enregistrer sur cet appareil
                </Button>
              ) : null}
            </div>

            {experimentBranch ? (
              <span className="text-[0.72rem] text-ink-faint">
                Temps écoulé depuis le départ : {Math.round(experimentBranch.elapsedSec / 60)} min
              </span>
            ) : null}
          </div>
        </div>
      )}

      {branchNotice ? (
        <p
          role="status"
          data-testid="sandbox-branch-notice"
          className="rounded-btn bg-accent-soft/60 px-2.5 py-1.5 text-[0.78rem] text-ink"
        >
          {branchNotice}
        </p>
      ) : null}

      {/* Branches sauvegardées sur cet appareil */}
      {!compact && savedBranches.length > 0 && onLoadSavedBranch ? (
        <div
          data-testid="sandbox-saved-branches"
          className="flex flex-col gap-1.5 border-t border-line/50 pt-2"
        >
          <span className="inline-flex items-center gap-1.5 text-[0.76rem] font-medium text-ink-soft">
            <History className="size-3.5" aria-hidden="true" />
            Tes réglages enregistrés sur cet appareil :
          </span>
          <div className="flex flex-wrap gap-1.5">
            {savedBranches.slice(0, 4).map((branch) => (
              <button
                key={branch.key}
                type="button"
                onClick={() => onLoadSavedBranch(branch)}
                data-testid={`saved-branch-${branch.branchId}`}
                className="tap rounded-chip border border-line bg-surface px-2.5 py-1 text-[0.74rem] font-medium text-ink hover:border-accent"
              >
                {branch.labelFr ?? formatBranchNameFr(branch.branchId)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
