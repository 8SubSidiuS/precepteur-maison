'use client';

/**
 * Vue synchronisée « Depuis la Terre » (PiP).
 *
 * Consomme strictement la même révision `WorldSnapshot` que la vue principale (2D ou WebGPU).
 * Affiche le mode (`Observer` / `Expérimenter`), la révision, le site WGS84, l'instant UTC + local,
 * le zoom optique identifié en WebGPU (`1,2°` disque agrandi par défaut / `3,5°` champ large),
 * et la vue du ciel adaptée à la scène active :
 * - Lunaison (`lunation-2026-05`) : phase lunaire + horizon exact (« Lune sous l'horizon »).
 * - Éclipse solaire (`eclipse-solaire-2026-08-12`) : Soleil + silhouette lunaire (b/a), couronne/anneau,
 *   obscuration / magnitude / irradiance séparées, horizon exact (« Soleil sous l'horizon »).
 * - Éclipse de Lune (`eclipse-lunaire-2025-03-14`) : ombre terrestre + teinte cuivrée illustrative,
 *   obscuration / magnitude ombrales, horizon exact (« Lune sous l'horizon »).
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Eye, EyeOff, Maximize, Minimize, ZoomIn, ZoomOut } from 'lucide-react';
import type { CosmosSceneId, WorldSnapshot } from '@/engines/cosmos/types';
import { PIP_FOV_WIDE_DEG, PIP_FOV_ZOOMED_DEG } from '@/stores/useCosmosStore';
import { cn } from '@/ui/cn';
import { Chip, IconButton } from '@/ui/kit';
import {
  formatLunarEclipsePhaseFr,
  formatSolarEclipseKindFr,
  LunarEclipseSkyFromSite2D,
  SolarEclipseSkyFromSite2D,
} from './EclipseDiagram2D';
import { computeVisibleMoonDiscFraction, LunarSkyFromSite2D } from './LunarDiagram2D';
import {
  formatAngleDegFr,
  formatEclipseMagnitudeFr,
  formatIrradianceFr,
  formatObscurationPercentFr,
  formatPhasePercentFr,
  formatSiteLocalDateTimeFr,
  formatUtcDateTimeFr,
  formatUtcDateTimeWithSecFr,
} from './formatTime';

export function EarthViewPip({
  snapshot,
  sceneId = 'lunation-2026-05',
  totalityDurationSec,
  rendererMode,
  pipCanvasRef,
  pipFovDeg = PIP_FOV_ZOOMED_DEG,
  onChangePipFovDeg,
  visible,
  onToggleVisible,
  className,
}: {
  snapshot: WorldSnapshot;
  sceneId?: CosmosSceneId;
  totalityDurationSec?: number;
  rendererMode: '2d' | 'webgpu';
  pipCanvasRef?: RefObject<HTMLCanvasElement | null>;
  pipFovDeg?: number;
  onChangePipFovDeg?: (fovDeg: number) => void;
  visible: boolean;
  onToggleVisible: () => void;
  className?: string;
}) {
  const { meta, lunar, sunTopocentric, solarEclipse, lunarEclipse } = snapshot;
  const isSolarScene = sceneId === 'eclipse-solaire-2026-08-12' && Boolean(solarEclipse);
  const isLunarEclipseScene = sceneId === 'eclipse-lunaire-2025-03-14' && Boolean(lunarEclipse);

  const activeTopocentric = isSolarScene && sunTopocentric ? sunTopocentric : lunar.topocentric;
  const isBelow = isSolarScene
    ? solarEclipse?.horizonVisibility === 'below' ||
      (sunTopocentric ? !sunTopocentric.isAboveHorizon : false)
    : lunar.topocentric.discHorizonStatus === 'below' || !lunar.topocentric.isAboveHorizon;
  const isCrossing =
    !isBelow && activeTopocentric.discHorizonStatus === 'crossing';
  const horizonText = isSolarScene
    ? isBelow
      ? 'Soleil sous l’horizon'
      : null
    : lunar.horizonLabelFr ?? (isBelow ? 'Lune sous l’horizon' : null);

  const visibleDiscFraction = computeVisibleMoonDiscFraction(
    activeTopocentric.altitudeDeg,
    activeTopocentric.angularRadiusDeg
  );
  const isZoomed = pipFovDeg <= 2.0;

  const skyPanel = useRef<HTMLElement>(null);
  const [enlarged, setEnlarged] = useState(false);
  useEffect(() => {
    const syncFullscreen = () => setEnlarged(!!skyPanel.current && document.fullscreenElement === skyPanel.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  async function toggleSize() {
    if (document.fullscreenElement === skyPanel.current && document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (enlarged) {
      setEnlarged(false);
    } else if (document.fullscreenEnabled && skyPanel.current?.requestFullscreen) {
      try {
        await skyPanel.current.requestFullscreen();
      } catch {
        setEnlarged(true);
      }
    } else {
      setEnlarged(true);
    }
  }

  if (!visible) {
    return (
      <div className={cn('flex justify-end', className)}>
        <button
          type="button"
          onClick={onToggleVisible}
          className="tap inline-flex items-center gap-2 rounded-btn border border-line bg-raised px-3.5 py-2 text-[0.85rem] font-medium text-ink shadow-soft hover:border-accent"
        >
          <Eye className="size-4" aria-hidden="true" />
          Afficher la vue depuis {meta.site.nameFr}
        </button>
      </div>
    );
  }

  return (
    <section
      ref={skyPanel}
      aria-label={`Le ciel vu depuis ${meta.site.nameFr}`}
      data-testid="earth-view-pip"
      data-revision={meta.revision}
      data-mode={meta.mode}
      data-scene-id={sceneId}
      data-pip-fov-deg={pipFovDeg.toFixed(1)}
      className={cn(
        'observatory-sky flex flex-col gap-2 rounded-card border border-line/70 bg-raised p-3 shadow-soft',
        enlarged && rendererMode === 'webgpu' && 'observatory-sky-enlarged',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[0.95rem] font-semibold text-ink">
            {isSolarScene
              ? `Le Soleil depuis ${meta.site.nameFr}`
              : isLunarEclipseScene
                ? `La Lune depuis ${meta.site.nameFr}`
                : `Ciel depuis ${meta.site.nameFr}`}
          </h2>
          <p className="text-[0.75rem] text-ink-soft">
            {isSolarScene || isLunarEclipseScene
              ? formatUtcDateTimeWithSecFr(meta.instantUtcIso)
              : formatUtcDateTimeFr(meta.instantUtcIso)}{' '}
            · {formatSiteLocalDateTimeFr(meta.instantUtcIso, meta.site.timeZone)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {rendererMode === 'webgpu' && onChangePipFovDeg ? (
            <div className="flex items-center gap-1" role="group" aria-label="Zoom du ciel">
              <button
                type="button"
                onClick={() => onChangePipFovDeg(PIP_FOV_ZOOMED_DEG)}
                aria-pressed={isZoomed}
                data-testid="pip-zoom-zoomed"
                className={cn(
                  'tap inline-flex items-center gap-1 rounded-chip border px-2.5 py-1 text-[0.74rem] font-medium transition-colors',
                  isZoomed
                    ? 'border-accent bg-accent-soft text-ink'
                    : 'border-line bg-surface text-ink-soft hover:text-ink'
                )}
              >
                <ZoomIn className="size-3.5" aria-hidden="true" />
                De près
              </button>
              <button
                type="button"
                onClick={() => onChangePipFovDeg(PIP_FOV_WIDE_DEG)}
                aria-pressed={!isZoomed}
                data-testid="pip-zoom-wide"
                className={cn(
                  'tap inline-flex items-center gap-1 rounded-chip border px-2.5 py-1 text-[0.74rem] font-medium transition-colors',
                  !isZoomed
                    ? 'border-accent bg-accent-soft text-ink'
                    : 'border-line bg-surface text-ink-soft hover:text-ink'
                )}
              >
                <ZoomOut className="size-3.5" aria-hidden="true" />
                Plus large
              </button>
            </div>
          ) : null}
          {rendererMode === 'webgpu' && (
            <button type="button" className="tap inline-flex items-center gap-1 rounded-chip border border-line bg-surface px-2.5 py-1 text-[0.74rem] font-medium text-ink"
              aria-pressed={enlarged} onClick={toggleSize}>
              {enlarged ? <Minimize className="size-3.5" aria-hidden="true" /> : <Maximize className="size-3.5" aria-hidden="true" />}
              {enlarged ? 'Réduire le ciel' : 'Agrandir le ciel'}
            </button>
          )}
          <Chip tone={meta.mode === 'observer' ? 'sea' : 'wax'}>
            {meta.mode === 'observer' ? 'Vrai ciel' : 'Ton réglage'}
          </Chip>
          <IconButton
            label="Masquer cette vue du ciel"
            icon={<EyeOff />}
            onClick={() => { setEnlarged(false); onToggleVisible(); }}
          />
        </div>
      </div>

      {rendererMode === 'webgpu' && pipCanvasRef ? (
        <div className="observatory-eyepiece relative overflow-hidden rounded-btn border border-line/60 bg-[#081022]">
          <canvas
            ref={pipCanvasRef}
            width={360}
            height={220}
            data-testid="cosmos-webgpu-pip-canvas"
            data-fov-deg={pipFovDeg.toFixed(1)}
            data-visible-disc-fraction={visibleDiscFraction.toFixed(4)}
            aria-label={
              isSolarScene && solarEclipse
                ? `Le Soleil vu depuis ${meta.site.nameFr} : ${formatSolarEclipseKindFr(solarEclipse.kind)}, part cachée ${formatObscurationPercentFr(solarEclipse.obscuration)}`
                : isLunarEclipseScene && lunarEclipse
                  ? `La Lune vue depuis ${meta.site.nameFr} : ${formatLunarEclipsePhaseFr(lunarEclipse.phase)}, part dans l’ombre ${formatObscurationPercentFr(lunarEclipse.umbralObscuration)}`
                  : `La Lune vue depuis ${meta.site.nameFr} : ${lunar.calendarPhaseNameFr}, ${formatPhasePercentFr(lunar.illuminatedFraction)} du disque éclairé`
            }
            className="block h-[190px] w-full object-cover"
          />
          {horizonText ? (
            <div
              data-testid="pip-horizon-below-banner"
              className="absolute inset-x-2 top-1/2 -translate-y-1/2 rounded-btn border border-amber-400/50 bg-[#0b1326]/95 px-3 py-2 text-center"
            >
              <p className="text-[0.88rem] font-semibold text-amber-200">{horizonText}</p>
              <p className="text-[0.74rem] text-slate-300">
                Hauteur {formatAngleDegFr(activeTopocentric.altitudeDeg)} ·{' '}
                {isSolarScene && solarEclipse
                  ? formatSolarEclipseKindFr(solarEclipse.kind)
                  : isLunarEclipseScene && lunarEclipse
                    ? formatLunarEclipsePhaseFr(lunarEclipse.phase)
                    : lunar.calendarPhaseNameFr}
              </p>
            </div>
          ) : null}

          {isSolarScene && solarEclipse ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1326] px-3 py-1.5 text-[0.74rem] text-slate-200">
              <span>
                <strong>{formatSolarEclipseKindFr(solarEclipse.kind)}</strong> · Part du Soleil cachée{' '}
                {formatObscurationPercentFr(solarEclipse.obscuration)}
              </span>
              <details>
                <summary className="cursor-pointer">Les mesures</summary>
                <p>Largeur du Soleil couverte (magnitude) : {formatEclipseMagnitudeFr(solarEclipse.magnitude)}.</p>
                <p>Lumière du Soleil, sans compter l’effet de l’air : {formatIrradianceFr(solarEclipse.directIrradianceWM2)}.</p>
              </details>
            </div>
          ) : isLunarEclipseScene && lunarEclipse ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1326] px-3 py-1.5 text-[0.74rem] text-slate-200">
              <span>
                <strong>{formatLunarEclipsePhaseFr(lunarEclipse.phase)}</strong> · Part dans l’ombre{' '}
                {formatObscurationPercentFr(lunarEclipse.umbralObscuration)}
              </span>
              <details>
                <summary className="cursor-pointer">Les mesures</summary>
                <p>Largeur de Lune dans l’ombre (magnitude) : {formatEclipseMagnitudeFr(lunarEclipse.umbralMagnitude)}.</p>
                <p>
                  Hauteur de la Lune dans le ciel : {activeTopocentric.altitudeDeg >= 0 ? '+' : ''}
                  {formatAngleDegFr(activeTopocentric.altitudeDeg)}.
                </p>
              </details>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1326] px-3 py-1.5 text-[0.74rem] text-slate-200">
              <span>
                <strong>{lunar.calendarPhaseNameFr}</strong> ·{' '}
                {isZoomed ? 'Vue de près (1,2° de ciel)' : 'Vue large (3,5° de ciel)'}
              </span>
              <span>
                Éclairé {formatPhasePercentFr(lunar.illuminatedFraction)} · Hauteur{' '}
                {lunar.topocentric.altitudeDeg >= 0 ? '+' : ''}
                {formatAngleDegFr(lunar.topocentric.altitudeDeg)}
                {isCrossing ? ` · ${Math.round(visibleDiscFraction * 100)} % au-dessus de l’horizon` : ''}
              </span>
            </div>
          )}
        </div>
      ) : isSolarScene && solarEclipse ? (
        <SolarEclipseSkyFromSite2D
          solarEclipse={solarEclipse}
          sunTopocentric={sunTopocentric ?? null}
          site={meta.site}
          revision={meta.revision}
          mode={meta.mode}
          branchId={meta.branchId}
          totalityDurationSec={totalityDurationSec}
          compact
        />
      ) : isLunarEclipseScene && lunarEclipse ? (
        <LunarEclipseSkyFromSite2D
          lunarEclipse={lunarEclipse}
          lunar={lunar}
          site={meta.site}
          revision={meta.revision}
          mode={meta.mode}
          compact
        />
      ) : (
        <LunarSkyFromSite2D
          lunar={lunar}
          site={meta.site}
          revision={meta.revision}
          compact
        />
      )}

      {(meta.earthRotationApproximationNote || meta.lightTimeApproximationNote) && <details className="text-xs text-ink-soft">
        <summary>Comment est calculée cette vue ?</summary>
        {meta.earthRotationApproximationNote && (
          <p className="text-[0.72rem] text-ink-soft">{meta.earthRotationApproximationNote}</p>
        )}
        {meta.lightTimeApproximationNote ? (
          <p className="text-[0.72rem] text-ink-faint">{meta.lightTimeApproximationNote}</p>
        ) : null}
      </details>}
    </section>
  );
}
