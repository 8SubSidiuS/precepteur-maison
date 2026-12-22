'use client';

/**
 * HUD minimaliste de l'Observatoire cosmique.
 *
 * Principes :
 * - En mode guidé, s'ouvre en barre fine repliée (~52 px) afin que la question, le schéma
 *   et les choix soient visibles dès l'ouverture (1 512 × 764) sans défilement.
 * - Un bouton « Commandes » déplie le tiroir complet : sélecteur de scène (Lunaison mai–juin 2026,
 *   Éclipse solaire 12 août 2026, Éclipse de Lune 14 mars 2025), horloge, curseur de date avec
 *   `aria-valuetext` vocalisable, raccourcis de contacts (`C1..C4` / `U1..U4`), lieu (Paris, León,
 *   Sydney), échelles et calque des cônes d'ombre.
 * - Pendant une prédiction guidée (`controlsLocked`), fige la date et le lieu de la question
 *   et propose un accès direct à l'Exploration libre.
 * - En mouvement réduit (`useCalmMotion()`), propose explicitement l'avancement par étapes.
 */

import { CityPicker } from './CityPicker';
import type { CosmosPersistenceStatus } from '@/stores/useCosmosStore';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  EyeOff,
  Layers,
  Lock,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useState } from 'react';
import type {
  CosmosSceneId,
  EclipseContactEvent,
  ObserverSite,
  RendererBackendStatus,
  ScaleStratum,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useCalmMotion } from '@/ui/hooks';
import { Button, Chip } from '@/ui/kit';
import {
  formatAccessibleDateTimeFr,
  formatSiteLocalDateTimeFr,
  formatSiteClockFr,
  formatUtcDateTimeFr,
  formatUtcDateTimeWithSecFr,
} from './formatTime';
import { atCity } from './solar/solarControls';
import { getTimeSliderTicks } from './timeSlider';

const SCALE_LABELS: Record<ScaleStratum, { short: string; full: string }> = {
  body: { short: 'Lune · 10 km', full: 'Surface lunaire (10 km)' },
  'earth-moon': { short: 'Terre–Lune', full: 'Système Terre–Lune' },
  'solar-system': { short: 'Système solaire', full: 'Système solaire' },
  galaxy: { short: 'Voie lactée', full: 'Voie lactée' },
  'local-group': { short: 'Andromède', full: 'Groupe local (nos galaxies voisines)' },
};

const SCENE_OPTIONS: readonly { readonly id: CosmosSceneId; readonly label: string }[] = [
  { id: 'lunation-2026-05', label: 'Phases de la Lune (mai–juin 2026)' },
  { id: 'eclipse-solaire-2026-08-12', label: 'Éclipse de Soleil (12 août 2026)' },
  { id: 'eclipse-lunaire-2025-03-14', label: 'Éclipse de Lune (14 mars 2025)' },
];

const LUNATION_SPEED_OPTIONS: readonly { readonly secPerRealSec: number; readonly label: string }[] = [
  { secPerRealSec: 21_600, label: '6 h' },
  { secPerRealSec: 86_400, label: '1 jour' },
  { secPerRealSec: 259_200, label: '3 jours' },
];

const ECLIPSE_SPEED_OPTIONS: readonly { readonly secPerRealSec: number; readonly label: string }[] = [
  { secPerRealSec: 60, label: '1 min' },
  { secPerRealSec: 120, label: '2 min' },
  { secPerRealSec: 600, label: '10 min' },
];

export function CosmosHud({
  snapshot,
  sites,
  activeSceneId = 'lunation-2026-05',
  eclipseContacts = [],
  showShadowCones = true,
  selectedScale,
  isPlaying,
  pausedByBackground,
  timeSpeedSecPerRealSec,
  renderer,
  windowBoundaryNotice,
  expanded,
  controlsLocked = false,
  freeExploration = false,
  hideSpoilers = false,
  persistenceStatus = 'idle',
  onToggleExpanded,
  onOpenFreeExploration,
  onSelectScene,
  onJumpToContact,
  onToggleShadowCones,
  onResetToObserver,
  onSelectScale,
  onSelectSite,
  onTogglePlaying,
  onStepHours,
  onStepSeconds,
  onScrubTdbSec,
  onChangeSpeed,
  onToggleRendererMode,
  onRetryGpu,
  onHideHud,
  className,
}: {
  snapshot: WorldSnapshot;
  sites: readonly ObserverSite[];
  activeSceneId?: CosmosSceneId;
  eclipseContacts?: readonly EclipseContactEvent[];
  showShadowCones?: boolean;
  selectedScale: ScaleStratum;
  isPlaying: boolean;
  pausedByBackground: boolean;
  timeSpeedSecPerRealSec: number;
  renderer: RendererBackendStatus;
  windowBoundaryNotice: string | null;
  expanded: boolean;
  /** Vrai pendant l'étape Prédire en mode guidé : fige date/ville pour cohérence avec le quiz. */
  controlsLocked?: boolean;
  freeExploration?: boolean;
  /** Vrai avant le 1er choix d'une prédiction guidée : masque les contacts C2/C3 pour éviter tout spoiler. */
  hideSpoilers?: boolean;
  persistenceStatus?: CosmosPersistenceStatus;
  onToggleExpanded: () => void;
  onOpenFreeExploration?: () => void;
  onSelectScene?: (sceneId: CosmosSceneId) => void;
  onJumpToContact?: (contact: EclipseContactEvent) => void;
  onToggleShadowCones?: () => void;
  onResetToObserver?: () => void;
  onSelectScale: (scale: ScaleStratum) => void;
  onSelectSite: (site: ObserverSite) => void;
  onTogglePlaying: () => void;
  onStepHours: (hours: number) => void;
  onStepSeconds?: (seconds: number) => void;
  onScrubTdbSec: (tdbSec: number) => void;
  onChangeSpeed: (secPerRealSec: number) => void;
  onToggleRendererMode: (mode: '2d' | 'webgpu') => void;
  onRetryGpu: () => void;
  onHideHud: () => void;
  className?: string;
}) {
  const calmMotion = useCalmMotion();
  const { maxChoices } = useAgeUi();
  const [moreOpen, setMoreOpen] = useState(false);

  const { meta, validWindow, availableScales } = snapshot;
  const isEclipseScene = activeSceneId !== 'lunation-2026-05';
  const isExperimentMode = meta.mode === 'experiment';
  const sliderStepSec = isEclipseScene ? 60 : 3600;
  const { lastTick, currentTick, instantAt } = getTimeSliderTicks(
    validWindow.startTdbSec,
    validWindow.endTdbSec,
    sliderStepSec,
    meta.instantTdbSec
  );
  const visibleScales = availableScales.slice(0, Math.max(3, maxChoices));
  const extraScales = availableScales.slice(visibleScales.length);
  const accessibleDateText = formatAccessibleDateTimeFr(meta.instantUtcIso, meta.site.timeZone);
  const speedOptions = isEclipseScene ? ECLIPSE_SPEED_OPTIONS : LUNATION_SPEED_OPTIONS;
  const timeLocked = controlsLocked || (isExperimentMode && !freeExploration);
  const playbackLocked = controlsLocked || isExperimentMode;

  const stepBySec = (sec: number) => {
    if (onStepSeconds) {
      onStepSeconds(sec);
    } else {
      onStepHours(sec / 3600);
    }
  };

  return (
    <section
      aria-label="Commandes de l’Observatoire cosmique"
      data-testid="cosmos-hud"
      data-expanded={expanded ? 'true' : 'false'}
      data-controls-locked={controlsLocked ? 'true' : 'false'}
      data-scene-id={activeSceneId}
      data-persistence={persistenceStatus}
      className={cn(
        'flex flex-col gap-2.5 rounded-card border border-line/70 bg-raised px-3 py-2 shadow-soft',
        className
      )}
    >
      {/* Barre fine unique (ultra-compacte sur téléphone 390 px et desktop 1 512 px) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          <span data-testid="hud-mode-badge">
            <Chip tone={meta.mode === 'observer' ? 'sea' : 'wax'}>
              {meta.mode === 'observer' ? 'Vrai ciel' : 'Ton réglage'}
            </Chip>
          </span>
          <Chip tone="plain" icon={<MapPin aria-hidden="true" />}>
            {meta.site.nameFr}
          </Chip>
          <span
            className="text-[0.76rem] font-semibold text-ink sm:text-[0.82rem]"
            data-testid="hud-utc-time"
          >
            {isEclipseScene
              ? formatUtcDateTimeWithSecFr(meta.instantUtcIso)
              : formatUtcDateTimeFr(meta.instantUtcIso)}
          </span>
          {isPlaying && pausedByBackground ? (
            <Chip tone="wax" wrap>En pause : reviens au dessin du ciel pour continuer</Chip>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          {isExperimentMode && onResetToObserver ? (
            <Button
              size="sm"
              variant="soft"
              icon={<RotateCcw aria-hidden="true" />}
              onClick={onResetToObserver}
              data-testid="hud-return-observer-btn"
              className="px-2.5 text-[0.78rem]"
            >
              Revenir au vrai ciel
            </Button>
          ) : null}

          {renderer.gpuReady ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onToggleRendererMode(renderer.mode === 'webgpu' ? '2d' : 'webgpu')}
              data-testid="hud-toggle-renderer"
              className="px-2.5 text-[0.78rem]"
            >
              {renderer.mode === 'webgpu' ? 'Passer en vue 2D' : 'Activer la vue 3D'}
            </Button>
          ) : null}

          <Button
            size="sm"
            variant="ghost"
            icon={expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            data-testid="hud-expand-button"
            className="px-2.5 text-[0.78rem]"
          >
            {expanded ? 'Replier' : 'Commandes'}
          </Button>

          <Button
            size="sm"
            variant="ghost"
            icon={<EyeOff aria-hidden="true" />}
            onClick={onHideHud}
            data-testid="hud-hide-button"
            className="px-2.5 text-[0.78rem]"
          >
            Masquer
          </Button>
        </div>
      </div>

      {/* Bandeau d'erreur GPU ou perte de périphérique toujours visible */}
      {renderer.gpuError || renderer.deviceLost ? (
        <div
          role="status"
          data-testid="gpu-fallback-notice"
          className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-wax/50 bg-wax-soft/70 px-3 py-1.5 text-[0.8rem] text-ink"
        >
          <div>
            <p>
              {renderer.deviceLost
                ? 'La vue 3D s’est arrêtée. Le dessin en 2D prend le relais. Ton étape et la date sont gardées.'
                : 'La vue 3D ne marche pas ici pour le moment. Le dessin en 2D montre le même ciel.'}
            </p>
            {renderer.gpuError && (
              <details className="text-[0.74rem] text-ink-soft">
                <summary className="cursor-pointer">Détail technique</summary>
                {renderer.gpuError}
              </details>
            )}
          </div>
          <Button size="sm" variant="secondary" icon={<RefreshCw aria-hidden="true" />} onClick={onRetryGpu} data-testid="gpu-retry-button">
            Réessayer la 3D
          </Button>
        </div>
      ) : null}

      {windowBoundaryNotice ? (
        <p
          role="status"
          data-testid="hud-boundary-notice"
          className="rounded-btn bg-buoy-soft/70 px-3 py-1.5 text-[0.8rem] text-ink"
        >
          {windowBoundaryNotice}
        </p>
      ) : null}

      {/* Tiroir dépliable : sélecteur de scène, contacts, horloge, lieu et échelles */}
      {expanded ? (
        <div className="flex flex-col gap-2.5 border-t border-line/50 pt-2.5" data-testid="hud-expanded-controls">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-btn bg-bg/70 px-3 py-1.5 text-[0.82rem]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-ink-soft" data-testid="hud-local-time">
                {meta.site.nameFr} : {formatSiteLocalDateTimeFr(meta.instantUtcIso, meta.site.timeZone)}.
                L’heure UTC, en haut, est la même partout sur Terre.
              </span>
              {persistenceStatus === 'saving' ? (
                <span className="text-[0.74rem] text-ink-faint">Enregistrement…</span>
              ) : null}
              {persistenceStatus === 'saved' ? (
                <span className="text-[0.74rem] text-ink-faint" data-testid="hud-persistence-saved">
                  Enregistré sur cet appareil
                </span>
              ) : null}
            </div>
            {calmMotion ? <span className="text-[0.76rem] text-ink-faint">Mouvement réduit : le temps avance par étapes.</span> : null}
          </div>

          {/* Sélecteur de scène (accessible directement en Exploration libre et hors verrouillage) */}
          {onSelectScene ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Scène astronomique">
              <span className="text-[0.78rem] font-medium text-ink-soft">Scène :</span>
              {SCENE_OPTIONS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  disabled={controlsLocked}
                  onClick={() => onSelectScene(sc.id)}
                  aria-pressed={activeSceneId === sc.id}
                  data-testid={`scene-btn-${sc.id}`}
                  className={cn(
                    'tap rounded-chip border px-3 py-1 text-[0.78rem] font-medium transition-colors disabled:opacity-45',
                    activeSceneId === sc.id
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line bg-surface text-ink-soft hover:text-ink'
                  )}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          ) : null}

          {controlsLocked ? (
            <div
              role="status"
              data-testid="hud-locked-notice"
              className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-accent/30 bg-accent-soft/40 px-3 py-2 text-[0.82rem] text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-4 shrink-0 text-accent" aria-hidden="true" />
                Réponds d’abord à la question. La date et la ville restent bloquées jusqu’à l’étape suivante.
              </span>
              {onOpenFreeExploration ? (
                <Button size="sm" variant="secondary" onClick={onOpenFreeExploration}>
                  Ouvrir l’exploration libre
                </Button>
              ) : null}
            </div>
          ) : null}

          {/* Raccourcis de contacts d'éclipse (C1..C4 / U1..U4) — masqués avant prédiction */}
          {isEclipseScene && !hideSpoilers && eclipseContacts.length > 0 && onJumpToContact ? (
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Moments de l’éclipse"
              data-testid="hud-eclipse-contacts"
            >
              <span className="text-[0.78rem] font-medium text-ink-soft">{isExperimentMode ? 'Moments de la vraie éclipse' : 'Moments de l’éclipse'}</span>
              {eclipseContacts.map((contact) => (
                <button
                  key={`${contact.code}-${contact.utcIso}`}
                  type="button"
                  disabled={timeLocked}
                  onClick={() => onJumpToContact(contact)}
                  data-testid={`contact-btn-${contact.code}`}
                  className="tap rounded-chip border border-line bg-surface px-2.5 py-1 text-[0.75rem] font-medium text-ink transition-colors hover:border-accent disabled:opacity-45"
                >
                  <strong>{contact.labelFr}</strong>
                  <small className="block">{formatSiteClockFr(contact.utcIso, meta.site.timeZone)} {atCity(meta.site.nameFr)}</small>
                </button>
              ))}
            </div>
          ) : null}

          {/* Commandes de temps */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {isEclipseScene ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<ChevronLeft aria-hidden="true" />}
                    onClick={() => stepBySec(-600)}
                    disabled={timeLocked}
                    aria-label="Reculer de 10 minutes"
                  >
                    −10 min
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => stepBySec(-60)}
                    disabled={timeLocked}
                    aria-label="Reculer de 1 minute"
                  >
                    −1 min
                  </Button>
                  <Button
                    size="sm"
                    variant={isPlaying ? 'primary' : 'soft'}
                    icon={isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                    onClick={onTogglePlaying}
                    disabled={playbackLocked}
                    aria-pressed={isPlaying}
                    data-testid="hud-play-pause"
                  >
                    {isPlaying ? 'Pause' : calmMotion ? 'Avancer par étapes' : 'Lancer le temps'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => stepBySec(60)}
                    disabled={timeLocked}
                    aria-label="Avancer de 1 minute"
                  >
                    +1 min
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    iconRight={<ChevronRight aria-hidden="true" />}
                    onClick={() => stepBySec(600)}
                    disabled={timeLocked}
                    aria-label="Avancer de 10 minutes"
                  >
                    +10 min
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<ChevronLeft aria-hidden="true" />}
                    onClick={() => onStepHours(-24)}
                    disabled={timeLocked}
                    aria-label="Reculer de 1 jour"
                  >
                    −1 jour
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onStepHours(-6)}
                    disabled={timeLocked}
                    aria-label="Reculer de 6 heures"
                  >
                    −6 h
                  </Button>
                  <Button
                    size="sm"
                    variant={isPlaying ? 'primary' : 'soft'}
                    icon={isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                    onClick={onTogglePlaying}
                    disabled={playbackLocked}
                    aria-pressed={isPlaying}
                    data-testid="hud-play-pause"
                  >
                    {isPlaying ? 'Pause' : calmMotion ? 'Avancer par étapes' : 'Lancer le temps'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onStepHours(6)}
                    disabled={timeLocked}
                    aria-label="Avancer de 6 heures"
                  >
                    +6 h
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    iconRight={<ChevronRight aria-hidden="true" />}
                    onClick={() => onStepHours(24)}
                    disabled={timeLocked}
                    aria-label="Avancer de 1 jour"
                  >
                    +1 jour
                  </Button>
                </>
              )}

              {!calmMotion ? (
                <div className="ml-auto flex flex-wrap items-center gap-1" role="group" aria-label="Temps qui passe à chaque seconde">
                  <span className="text-[0.76rem] font-medium text-ink-soft">À chaque seconde :</span>
                  {speedOptions.map((opt) => (
                    <button
                      key={opt.secPerRealSec}
                      type="button"
                      disabled={playbackLocked}
                      onClick={() => onChangeSpeed(opt.secPerRealSec)}
                      aria-pressed={timeSpeedSecPerRealSec === opt.secPerRealSec}
                      className={cn(
                        'tap rounded-chip border px-2.5 py-1 text-[0.76rem] font-medium transition-colors disabled:opacity-45',
                        timeSpeedSecPerRealSec === opt.secPerRealSec
                          ? 'border-accent bg-accent-soft text-ink'
                          : 'border-line bg-surface text-ink-soft hover:text-ink'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <label className="flex flex-col gap-1 text-[0.8rem] text-ink-soft">
              <span>Date d’observation</span>
              <input
                type="range"
                aria-label="Date d’observation"
                aria-valuetext={accessibleDateText}
                data-testid="hud-time-slider"
                disabled={timeLocked}
                min={0}
                max={lastTick}
                step={1}
                value={currentTick}
                onChange={(e) => onScrubTdbSec(instantAt(Number(e.target.value)))}
                className="min-h-11 w-full cursor-pointer accent-[var(--c-accent)] disabled:cursor-not-allowed disabled:opacity-45"
              />
            </label>
          </div>

          {/* Site d'observation, calque des cônes d'ombre & sélecteur d'échelle */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/50 pt-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lieu d’observation">
              <span className="inline-flex items-center gap-1 text-[0.78rem] font-medium text-ink-soft">
                <MapPin className="size-3.5" aria-hidden="true" />
                Depuis la ville de
              </span>
              {sites.map((site) => (
                <button
                  key={site.id}
                  type="button"
                  disabled={controlsLocked}
                  onClick={() => onSelectSite(site)}
                  aria-pressed={meta.site.id === site.id}
                  data-testid={`site-btn-${site.id}`}
                  className={cn(
                    'tap rounded-chip border px-3 py-1 text-[0.8rem] font-medium transition-colors disabled:opacity-45',
                    meta.site.id === site.id
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line bg-surface text-ink-soft hover:text-ink'
                  )}
                >
                  {site.nameFr}
                </button>
              ))}
              <CityPicker label="Choisir une ville" site={meta.site} disabled={controlsLocked} onSelect={onSelectSite} />
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Échelle de la vue">
              {isEclipseScene && onToggleShadowCones ? (
                <button
                  type="button"
                  onClick={onToggleShadowCones}
                  aria-pressed={showShadowCones}
                  data-testid="hud-toggle-shadow-cones"
                  className={cn(
                    'tap inline-flex items-center gap-1 rounded-chip border px-2.5 py-1 text-[0.78rem] font-medium transition-colors',
                    showShadowCones
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line bg-surface text-ink-soft hover:text-ink'
                  )}
                >
                  <Layers className="size-3.5" aria-hidden="true" />
                  Cônes d’ombre
                </button>
              ) : null}

              <span className="inline-flex items-center gap-1 text-[0.78rem] font-medium text-ink-soft">
                <Compass className="size-3.5" aria-hidden="true" />
                Échelle de la vue
              </span>
              {visibleScales.map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => onSelectScale(scale)}
                  aria-pressed={selectedScale === scale}
                  data-testid={`scale-btn-${scale}`}
                  className={cn(
                    'tap rounded-chip border px-3 py-1 text-[0.78rem] font-medium transition-colors',
                    selectedScale === scale
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line bg-surface text-ink-soft hover:text-ink'
                  )}
                >
                  {SCALE_LABELS[scale].short}
                </button>
              ))}
              {extraScales.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-expanded={moreOpen}
                  className="tap inline-flex items-center gap-1 rounded-chip border border-line bg-surface px-2.5 py-1 text-[0.78rem] font-medium text-ink-soft hover:text-ink"
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  {moreOpen ? 'Moins d’échelles' : 'Autres échelles'}
                </button>
              ) : null}
            </div>
          </div>

          <p className="text-sm text-ink-soft">{isEclipseScene
            ? 'Les moments de l’éclipse te placent au début, au milieu ou à la fin du passage. Change de ville au même instant pour voir le ciel depuis un autre endroit. « Cônes d’ombre » dessine le chemin de l’ombre dans l’espace.'
            : 'Déplace la date pour regarder la Lune un autre jour. Choisis une autre ville pour regarder le ciel au même instant depuis un autre endroit.'} L’échelle change la portion d’espace que tu vois.</p>
          {moreOpen && extraScales.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded-btn bg-bg/60 p-2">
              {extraScales.map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => onSelectScale(scale)}
                  aria-pressed={selectedScale === scale}
                  data-testid={`scale-btn-${scale}`}
                  className={cn(
                    'tap rounded-chip border px-3 py-1 text-[0.78rem] font-medium transition-colors',
                    selectedScale === scale
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line bg-surface text-ink-soft hover:text-ink'
                  )}
                >
                  {SCALE_LABELS[scale].full}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
