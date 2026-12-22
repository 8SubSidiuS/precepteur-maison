'use client';

/**
 * Vues 2D scientifiques autonomes des éclipses solaires et lunaires (zéro dépendance WebGPU).
 *
 * Consomme strictement la même révision confirmée `WorldSnapshot` (et ses observables
 * `SolarEclipseObservables`, `LunarEclipseObservables`, `ShadowConeGeometry3D` et
 * `ExperimentBranchState`) que le moteur WebGPU :
 * 1. `SolarEclipseSkyFromSite2D` : vue « Depuis le site » au rapport angulaire exact `b / a`
 *    et à l'angle de position relatif réel, couronne solaire en totalité (León `107,5 s`),
 *    anneau solaire lorsque `b < a` (éclipse annulaire en variante), coupe d'horizon C0 exacte
 *    (« Soleil sous l'horizon »), et affichages séparés Obscuration surfacique (%) / Magnitude /
 *    Irradiance directe (W/m²).
 * 2. `LunarEclipseSkyFromSite2D` : passage de la Lune dans la pénombre et l'ombre terrestre
 *    aux rapports angulaires exacts, teinte cuivrée illustrative en totalité (`14 mars 2025`),
 *    coupe d'horizon C0 exacte (« Lune sous l'horizon ») et grandeurs séparées.
 * 3. `ShadowConeDiagram2D` : coupe géométrique des cônes d'ombre et de pénombre (Soleil–Lune–Terre
 *    ou Soleil–Terre–Lune), décalage par rapport à la ligne des nœuds, antéombre en cas annulaire,
 *    et superposition **Variante vs Témoin** en mode Expérimenter.
 *
 * Règle Précepteur (K4, `sans-emoji.test.ts`) : aucun emoji système ; tracés SVG géométriques uniquement.
 */

import { PaintedBody, SkyWash, SpaceWash } from './SkyPainting';
import { LunarEclipseDisc } from './LunarEclipseDisc';
import { LunarShadowSection } from './LunarShadowSection';
import { useId } from 'react';
import type {
  CosmosMode,
  EclipseKind,
  ExperimentBranchState,
  LunarEclipseObservables,
  LunarEclipsePhase,
  LunarPhaseObservables,
  ObserverSite,
  ShadowConeGeometry3D,
  SolarEclipseObservables,
  TopocentricCoordinates,
  Vec3,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import { dot3, norm3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import { cn } from '@/ui/cn';
import { computeSkyDiscGeometry, SKY_HORIZON_Y } from './LunarDiagram2D';
import {
  formatAngleDegFr,
  formatDurationSecFr,
  formatDiscPercentFr,
  formatEclipseMagnitudeFr,
  formatIrradianceFr,
  formatObscurationPercentFr,
} from './formatTime';

export function formatSolarEclipseKindFr(kind: EclipseKind): string {
  switch (kind) {
    case 'total':
      return 'Éclipse totale';
    case 'annular':
      return 'Éclipse annulaire';
    case 'partial':
      return 'Éclipse partielle';
    default:
      return 'Pas d’éclipse';
  }
}

export function formatLunarEclipsePhaseFr(phase: LunarEclipsePhase): string {
  switch (phase) {
    case 'total':
      return 'Éclipse totale de Lune';
    case 'partial':
      return 'Éclipse partielle de Lune';
    case 'penumbral':
      return 'Éclipse par la pénombre';
    default:
      return 'Pas d’éclipse de Lune';
  }
}

/**
 * Calcule le décalage relatif de la Lune devant le Soleil en pixels SVG,
 * à partir des observables exacts du moteur (`b/a` et `moonOffsetInSkyLocalRad`).
 */
export function computeSolarEclipseDiscLayout(
  solarEclipse: SolarEclipseObservables,
  sunRadiusPx: number
): {
  readonly sunRadiusPx: number;
  readonly moonRadiusPx: number;
  readonly ratioBOverA: number;
  readonly moonDxPx: number;
  readonly moonDyPx: number;
} {
  const a = Math.max(1e-7, solarEclipse.sunAngularRadiusRad);
  const b = Math.max(0, solarEclipse.moonAngularRadiusRad);
  const ratioBOverA = b / a;
  const moonRadiusPx = sunRadiusPx * ratioBOverA;

  if (solarEclipse.moonOffsetInSkyLocalRad) {
    const [dRightRad, dUpRad] = solarEclipse.moonOffsetInSkyLocalRad;
    return {
      sunRadiusPx,
      moonRadiusPx,
      ratioBOverA,
      moonDxPx: (dRightRad / a) * sunRadiusPx,
      moonDyPx: -(dUpRad / a) * sunRadiusPx,
    };
  }

  const sepRatio = solarEclipse.angularSeparationRad / a;
  return {
    sunRadiusPx,
    moonRadiusPx,
    ratioBOverA,
    moonDxPx: sepRatio * sunRadiusPx,
    moonDyPx: 0,
  };
}

/**
 * Vue 2D « Depuis le site » d'une éclipse solaire locale (12 août 2026 ou variante expérimentale).
 */
export function SolarEclipseSkyFromSite2D({
  solarEclipse,
  sunTopocentric,
  site,
  revision,
  mode = 'observer',
  branchId,
  subtitle,
  totalityDurationSec,
  young = false,
  compact = false,
  hideSpoilers = false,
  className,
}: {
  solarEclipse: SolarEclipseObservables;
  sunTopocentric: TopocentricCoordinates | null;
  site: ObserverSite;
  revision: number;
  mode?: CosmosMode;
  branchId?: string;
  subtitle?: string;
  totalityDurationSec?: number;
  young?: boolean;
  compact?: boolean;
  hideSpoilers?: boolean;
  className?: string;
}) {
  const instanceUid = useId().replace(/:/g, '');
  const clipId = `cosmos-solar-horizon-${site.id}-${instanceUid}`;
  const skyGradId = `cosmos-solar-sky-${site.id}-${instanceUid}`;
  const coronaGradId = `cosmos-solar-corona-${site.id}-${instanceUid}`;

  const horizonY = SKY_HORIZON_Y;
  const sunCenterX = 130;
  const sunR = compact ? 22 : 26;

  const altDeg = sunTopocentric?.altitudeDeg ?? 15;
  const azDeg = sunTopocentric?.azimuthDeg ?? 270;
  const angRadiusDeg = sunTopocentric?.angularRadiusDeg ?? (solarEclipse.sunAngularRadiusRad * 180) / Math.PI;
  const discStatus =
    solarEclipse.horizonVisibility ?? sunTopocentric?.discHorizonStatus ?? (altDeg < -angRadiusDeg ? 'below' : 'above');

  const geom = computeSkyDiscGeometry({
    altitudeDeg: altDeg,
    angularRadiusDeg: angRadiusDeg,
    discHorizonStatus: discStatus,
    horizonY,
    discRadiusPx: sunR,
  });

  const { isBelow, isCrossing, moonCenterY: sunCenterY, visibleDiscFraction } = geom;
  const layout = computeSolarEclipseDiscLayout(solarEclipse, sunR);

  const isTotal = solarEclipse.kind === 'total';
  const isAnnular = solarEclipse.kind === 'annular';
  const isPartial = solarEclipse.kind === 'partial';
  const isNone = solarEclipse.kind === 'none';

  // Assombrissement progressif du ciel en fonction de l'obscuration solaire
  const obscuration = Math.max(0, Math.min(1, solarEclipse.obscuration));
  const visible = hideSpoilers ? 75 : (1 - obscuration * obscuration) * 100;
  const skyTop = `color-mix(in srgb, #13315c ${visible}%, #040814)`;
  const skyBottom = `color-mix(in srgb, #2a5a91 ${visible}%, #101d38)`;
  const soleilId = `${skyGradId}-disque`;

  const showMoonDisc = !hideSpoilers && !isNone;
  const moonMask = soleilId + '-occultation';

  const altFormatted = formatAngleDegFr(altDeg, 1, true);
  const azFormatted = `${Math.round(((azDeg % 360) + 360) % 360)}°`;
  const kindLabel = formatSolarEclipseKindFr(solarEclipse.kind);
  const obscurationText = formatObscurationPercentFr(solarEclipse.obscuration);
  const magnitudeText = formatEclipseMagnitudeFr(solarEclipse.magnitude);
  const irradianceText = formatIrradianceFr(solarEclipse.directIrradianceWM2);

  return (
    <div
      data-testid="cosmos-2d-solar-eclipse-sky"
      data-site-id={site.id}
      data-revision={revision}
      data-mode={mode}
      data-branch-id={branchId}
      data-eclipse-kind={solarEclipse.kind}
      data-obscuration={solarEclipse.obscuration.toFixed(4)}
      data-magnitude={solarEclipse.magnitude.toFixed(4)}
      data-ratio-b-over-a={layout.ratioBOverA.toFixed(4)}
      data-horizon-status={isBelow ? 'below' : isCrossing ? 'crossing' : 'above'}
      className={cn(
        'flex flex-col overflow-hidden rounded-card border border-line/70 bg-[#081022] text-slate-100 shadow-soft',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 px-3 py-1.5 text-xs">
        <div className="min-w-0">
          <span className="font-semibold text-slate-100">{young ? 'Le Soleil vu de ' : 'Ce qu’on voit depuis la Terre · '}{site.nameFr}</span>
          {!young && subtitle ? <span className="ml-1.5 text-slate-300">· {subtitle}</span> : null}
        </div>
        {!young && <span className="text-slate-300">
          Hauteur {altFormatted} · Boussole {azFormatted}
        </span>}
      </div>

      <div className="relative">
        <svg
          role="img"
          aria-label={
            hideSpoilers
              ? `Vue du ciel depuis ${site.nameFr} masquée avant ta prédiction.`
              : isBelow
                ? `Ciel depuis ${site.nameFr} : Soleil sous l’horizon (hauteur ${altFormatted}). Au même instant : ${kindLabel}, part du Soleil cachée ${obscurationText}.`
                : `Ciel solaire depuis ${site.nameFr} : ${kindLabel}, part du Soleil cachée ${obscurationText}, largeur couverte ${magnitudeText}, lumière du Soleil, sans compter l’effet de l’air : ${irradianceText}.`
          }
          viewBox="0 0 260 180"
          className={cn('h-auto w-full', compact && 'max-h-[185px]')}
        >
          <defs>
            <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={skyTop} />
              <stop offset="100%" stopColor={skyBottom} />
            </linearGradient>
            <radialGradient id={soleilId}>
              <stop offset="0" stopColor="#fff7ce" />
              <stop offset="0.72" stopColor="#ffe79a" />
              <stop offset="0.94" stopColor="#ffd36b" />
              <stop offset="1" stopColor="#efb54c" />
            </radialGradient>
            <radialGradient id={coronaGradId} cx="50%" cy="50%" r="50%">
              <stop offset="32%" stopColor="#fff7e6" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#fde68a" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
            </radialGradient>
            {showMoonDisc && <mask id={moonMask} maskUnits="userSpaceOnUse" x={-100} y={-100} width={200} height={200}>
              <rect x={-100} y={-100} width={200} height={200} fill="white"/>
              <circle cx={layout.moonDxPx} cy={layout.moonDyPx} r={layout.moonRadiusPx} fill="black"
                data-testid="eclipse-moon-silhouette"/>
            </mask>}
            <clipPath id={clipId}>
              <rect x={0} y={0} width={260} height={horizonY} />
            </clipPath>
          </defs>

          {/* Ciel et sol */}
          <rect x={0} y={0} width={260} height={horizonY} fill={`url(#${skyGradId})`} />
          <rect x={0} y={horizonY} width={260} height={180 - horizonY} fill="#0c1522" />

          <g opacity=".55"><SkyWash width={260} height={horizonY} daylight={isBelow ? 0 : hideSpoilers ? .65 : visible / 100} /></g>
          {/* Étoiles visibles en totalité */}
          {isTotal && !isBelow && !hideSpoilers ? (
            <g fill="#e2e8f0" opacity={0.75} aria-hidden="true">
              <circle cx={38} cy={30} r={1.1} />
              <circle cx={72} cy={48} r={0.9} />
              <circle cx={210} cy={36} r={1.2} />
              <circle cx={192} cy={62} r={0.9} />
              <circle cx={52} cy={92} r={0.8} />
            </g>
          ) : null}

          <text x={8} y={16} fill="#e2e8f0" fontSize={11.5} fontWeight={500}>
            Haut du ciel ↑
          </text>
          {!hideSpoilers ? (
            <text x={252} y={16} textAnchor="end" fill={isTotal ? '#fde68a' : '#e2e8f0'} fontSize={11.5} fontWeight={600}>
              {isAnnular ? 'Anneau visible' : isTotal ? 'Tout caché' : isPartial ? 'En partie caché' : 'Soleil entier'}
            </text>
          ) : null}

          {!isBelow ? (
            <g
              data-testid="eclipse-sun-horizon-clip"
              clipPath={`url(#${clipId})`}
            >
              <g
                transform={`translate(${sunCenterX}, ${sunCenterY.toFixed(2)})`}
                mask={showMoonDisc ? `url(#${moonMask})` : undefined}
                data-testid="eclipse-sun-group"
              >
                {/* Couronne solaire en totalité */}
                {isTotal && !hideSpoilers ? (
                  <g data-testid="solar-corona-glow">
                    <circle cx={0} cy={0} r={sunR * 2.4} fill={`url(#${coronaGradId})`} />
                    <ellipse
                      cx={0}
                      cy={0}
                      rx={sunR * 2.3}
                      ry={sunR * 1.15}
                      fill={`url(#${coronaGradId})`}
                      transform="rotate(-14)"
                    />
                  </g>
                ) : (
                  <circle cx={0} cy={0} r={sunR * 1.35} fill={`url(#${coronaGradId})`} fillOpacity={0.3} />
                )}

                {/* Disque solaire */}
                <circle
                  cx={0}
                  cy={0}
                  r={sunR}
                  fill={`url(#${soleilId})`}
                  data-testid="eclipse-sun-disc"
                />

                <PaintedBody body="sun" r={sunR} />
              </g>
            </g>
          ) : (
            <g transform={`translate(${sunCenterX}, ${Math.min(164, Math.max(horizonY + 18, sunCenterY)).toFixed(1)})`} opacity={0.45}>
              <circle cx={0} cy={0} r={10} fill="none" stroke="#fde047" strokeWidth={1.2} strokeDasharray="3 3" />
            </g>
          )}

          {/* Ligne d'horizon */}
          <line x1={0} y1={horizonY} x2={260} y2={horizonY} stroke="#64748b" strokeWidth={1.6} />
          <text x={8} y={horizonY + 16} fill="#cbd5e1" fontSize={11.5} fontWeight={500}>
            Horizon ({site.nameFr})
          </text>
          {isCrossing ? (
            <text x={252} y={horizonY + 34} textAnchor="end" fill="#fde68a" fontSize={11.5} fontWeight={600}>
              Au-dessus : {formatDiscPercentFr(visibleDiscFraction)}
            </text>
          ) : null}

          {/* Encart géométrique conservé lisible quand le Soleil est sous l'horizon */}
          {isBelow && !hideSpoilers ? (
            <g transform="translate(216, 42)" data-testid="eclipse-below-horizon-inset">
              <rect x={-34} y={-24} width={68} height={56} rx={8} fill="#0b1326" fillOpacity={0.94} stroke="#334155" strokeWidth={1} />
              <circle cx={0} cy={-4} r={11} fill="#fde047" />
              {!isNone ? (
                <circle
                  cx={(layout.moonDxPx / sunR) * 11}
                  cy={-4 + (layout.moonDyPx / sunR) * 11}
                  r={11 * layout.ratioBOverA}
                  fill="#090f1d"
                />
              ) : null}
              <text x={0} y={24} textAnchor="middle" fill="#f8fafc" fontSize={11.5} fontWeight={600}>
                {obscurationText}
              </text>
            </g>
          ) : null}
        </svg>

        {isBelow ? (
          <div
            data-testid="eclipse-horizon-below-banner"
            className="absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-btn border border-amber-400/40 bg-[#0b1326]/95 px-3 py-2 text-center shadow-soft"
          >
            <p className="text-[0.88rem] font-semibold text-amber-200">Soleil sous l’horizon</p>
            <p className="mt-0.5 text-xs text-slate-300">
              Hauteur {altFormatted}. {hideSpoilers ? 'Depuis ta ville, la Terre cache le Soleil.' : <>Depuis ta ville, la Terre cache le Soleil. Part du Soleil cachée par la Lune à cet instant : {obscurationText}.</>}
            </p>
          </div>
        ) : null}
      </div>

      {/* Grandeurs physiques STRICTEMENT séparées (plan d'architecture §179) */}
      {!hideSpoilers ? (
        <div className="flex flex-col gap-1.5 border-t border-white/10 bg-[#0b1326] px-3 py-2 text-xs text-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-semibold text-amber-200" data-testid="eclipse-kind-label">
              {kindLabel}
              {young ? '' : isTotal && totalityDurationSec && totalityDurationSec > 0
                ? ` · totalité ${formatDurationSecFr(totalityDurationSec)}`
                : isPartial
                  ? ` · ${obscurationText}`
                  : isNone
                    ? ' · Soleil entier'
                    : ''}
            </span>
            <span>Part cachée : <strong className="text-white">{obscurationText}</strong></span>
          </div>
          {!isBelow && <p className="text-sm text-slate-200">{isTotal
            ? 'Depuis ici, la Lune cache tout le disque brillant du Soleil. La lueur autour est sa couronne.'
            : isAnnular ? 'La Lune passe devant le Soleil, mais paraît plus petite que lui : un anneau brillant reste visible.'
            : isPartial ? 'La Lune cache une partie du Soleil. Le bord sombre arrondi que tu vois est celui de la Lune.'
            : 'Depuis ici, la Lune ne touche pas le Soleil. Choisis un autre moment pour suivre son passage.'}</p>}
          <details className="text-sm"><summary className="tap inline-flex cursor-pointer items-center font-medium">Voir les mesures détaillées</summary>
            {young && <p className="mt-1">{subtitle} · Hauteur au-dessus de l’horizon {altFormatted} · Direction sur la boussole {azFormatted}.
              {isTotal && totalityDurationSec ? ` Le Soleil est resté tout caché pendant ${formatDurationSecFr(totalityDurationSec)}.` : ''}</p>}
            <p className="mt-1 text-slate-300">« Haut du ciel ↑ » désigne le point juste au-dessus de ta tête (appelé zénith). Sur la boussole, l’angle s’appelle l’azimut. Imagine le Soleil coupé en 100 parts égales : s’il en manque la moitié, la part cachée vaut 50 %. Les watts par mètre carré (W/m²) mesurent la puissance de lumière reçue sur un carré d’un mètre de côté, face au Soleil.</p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
              <div className="rounded bg-white/5 px-2.5 py-1.5" data-testid="eclipse-obscuration-readout">
                <span className="block text-xs text-slate-300">Part du Soleil cachée</span>
                <strong className="text-white">{obscurationText}</strong>
              </div>
              <div className="rounded bg-white/5 px-2.5 py-1.5" data-testid="eclipse-magnitude-readout">
                <span className="block text-xs text-slate-300">Largeur du Soleil couverte (magnitude)</span>
                <strong className="text-sky-200">{magnitudeText}</strong>
              </div>
              <div className="rounded bg-white/5 px-2.5 py-1.5" data-testid="eclipse-irradiance-readout">
                <span className="block text-xs text-slate-300">Lumière du Soleil, sans compter l’effet de l’air</span>
                <strong className="text-amber-200">{irradianceText}</strong>
              </div>
            </div>
            <span className="mt-1 block text-xs text-slate-400">
              {mode === 'experiment' ? 'Mesures de ton réglage' : 'Vrai ciel, d’après les positions calculées par la NASA (DE441)'}
            </span>
          </details>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Vue 2D « Depuis le site » d'une éclipse de Lune (14 mars 2025 : passage dans l'ombre terrestre).
 */
export function LunarEclipseSkyFromSite2D({
  lunarEclipse,
  lunar,
  site,
  revision,
  mode = 'observer',
  subtitle,
  compact = false,
  className,
}: {
  lunarEclipse: LunarEclipseObservables;
  lunar: LunarPhaseObservables;
  site: ObserverSite;
  revision: number;
  mode?: CosmosMode;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}) {
  const instanceUid = useId().replace(/:/g, '');
  const clipId = `cosmos-lunar-eclipse-horizon-${site.id}-${instanceUid}`;
  const skyGradId = `cosmos-lunar-eclipse-sky-${site.id}-${instanceUid}`;
  const horizonY = SKY_HORIZON_Y;
  const centerX = 130;
  const moonR = compact ? 15 : 17;

  const { topocentric } = lunar;
  const geom = computeSkyDiscGeometry({
    altitudeDeg: topocentric.altitudeDeg,
    angularRadiusDeg: topocentric.angularRadiusDeg,
    discHorizonStatus: topocentric.discHorizonStatus,
    horizonY,
    discRadiusPx: moonR,
  });
  const { isBelow, isCrossing, moonCenterY } = geom;

  const rMoonRad = Math.max(1e-7, lunarEclipse.moonAngularRadiusRad);
  const pxPerRad = moonR / rMoonRad;
  const umbraR = lunarEclipse.umbraAngularRadiusRad * pxPerRad;
  const penumbraR = lunarEclipse.penumbraAngularRadiusRad * pxPerRad;
  const offset = lunarEclipse.shadowCenterLocalOffsetRad;
  const shadowDx = offset?.isDefined ? offset.rightRad * pxPerRad : 0;
  const shadowDy = offset?.isDefined ? -offset.upRad * pxPerRad : 0;
  const showShadow = offset?.isDefined && lunarEclipse.phase !== 'none';
  const isTotal = lunarEclipse.phase === 'total';
  const isPartial = lunarEclipse.phase === 'partial';
  const phaseLabel = formatLunarEclipsePhaseFr(lunarEclipse.phase);
  const altFormatted = formatAngleDegFr(topocentric.altitudeDeg, 1, true);
  const azFormatted = `${Math.round(((topocentric.azimuthDeg % 360) + 360) % 360)}°`;

  return (
    <div
      data-testid="cosmos-2d-lunar-eclipse-sky"
      data-site-id={site.id}
      data-revision={revision}
      data-mode={mode}
      data-eclipse-phase={lunarEclipse.phase}
      data-umbral-obscuration={lunarEclipse.umbralObscuration.toFixed(4)}
      data-shadow-dx={offset?.isDefined ? shadowDx.toFixed(2) : undefined}
      data-shadow-dy={offset?.isDefined ? shadowDy.toFixed(2) : undefined}
      data-horizon-status={isBelow ? 'below' : isCrossing ? 'crossing' : 'above'}
      className={cn(
        'flex flex-col overflow-hidden rounded-card border border-line/70 bg-[#081022] text-slate-100 shadow-soft',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 px-3 py-1.5 text-xs">
        <div className="min-w-0">
          <span className="font-semibold text-slate-100">Ce qu’on voit depuis la Terre · {site.nameFr}</span>
          {subtitle ? <span className="ml-1.5 text-slate-300">· {subtitle}</span> : null}
        </div>
        <span className="text-slate-300">
          Hauteur {altFormatted} · Boussole {azFormatted}
        </span>
      </div>

      <div className="relative">
        <svg
          role="img"
          aria-label={
            isBelow
              ? `Éclipse de Lune depuis ${site.nameFr} : Lune sous l’horizon (hauteur ${altFormatted}). Au même instant : ${phaseLabel}, part de la Lune dans l’ombre ${formatObscurationPercentFr(lunarEclipse.umbralObscuration)}.`
              : `Éclipse de Lune depuis ${site.nameFr} : ${phaseLabel}, part de la Lune dans l’ombre ${formatObscurationPercentFr(lunarEclipse.umbralObscuration)}, largeur dans l’ombre ${formatEclipseMagnitudeFr(lunarEclipse.umbralMagnitude)}.`
          }
          viewBox="0 0 260 180"
          className={cn('h-auto w-full', compact && 'max-h-[185px]')}
        >
          <defs>
            <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#050a18" />
              <stop offset="100%" stopColor="#101d36" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={260} height={horizonY} />
            </clipPath>
          </defs>

          <rect x={0} y={0} width={260} height={horizonY} fill={`url(#${skyGradId})`} />
          <rect x={0} y={horizonY} width={260} height={180 - horizonY} fill="#0c1522" />

          <text x={8} y={16} fill="#cbd5e1" fontSize={11.5} fontWeight={500}>
            Haut du ciel ↑
          </text>
          {showShadow && !isBelow ? (
            <text x={252} y={horizonY + 34} textAnchor="end" fill="#e2e8f0" fontSize={11.5}>
              ┄ Pénombre · ┄ Ombre
            </text>
          ) : null}

          {!isBelow ? (
            <g clipPath={isCrossing ? `url(#${clipId})` : undefined}>
              <g transform={`translate(${centerX}, ${moonCenterY.toFixed(2)})`} data-testid="lunar-eclipse-scene-group">
                {/* Pénombre et ombre terrestre en arrière-plan (repère géométrique) */}
                {showShadow ? (
                  <>
                    <circle
                      cx={shadowDx}
                      cy={shadowDy}
                      r={penumbraR}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={0.8}
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={shadowDx}
                      cy={shadowDy}
                      r={umbraR}
                      fill="none"
                      strokeDasharray="3 3"
                      stroke="#f87171"
                      strokeOpacity={0.55}
                      strokeWidth={1}
                      data-testid="lunar-eclipse-umbra-circle"
                    />
                  </>
                ) : null}

                <LunarEclipseDisc moon={lunarEclipse} lunar={lunar} radius={moonR} />
              </g>
            </g>
          ) : null}

          <line x1={0} y1={horizonY} x2={260} y2={horizonY} stroke="#64748b" strokeWidth={1.6} />
          <text x={8} y={horizonY + 16} fill="#cbd5e1" fontSize={11.5} fontWeight={500}>
            Horizon ({site.nameFr})
          </text>

          {/* Encart si Lune sous l'horizon */}
          {isBelow ? (
            <g transform="translate(216, 42)" data-testid="lunar-eclipse-below-inset">
              <rect x={-34} y={-24} width={68} height={56} rx={8} fill="#0b1326" fillOpacity={0.94} stroke="#334155" strokeWidth={1} />
              <g transform="translate(0,-4)"><LunarEclipseDisc moon={lunarEclipse} lunar={lunar} radius={9}/></g>
              <text x={0} y={24} textAnchor="middle" fill="#f8fafc" fontSize={11.5} fontWeight={600}>
                {formatObscurationPercentFr(lunarEclipse.umbralObscuration)}
              </text>
            </g>
          ) : null}
        </svg>

        {isBelow ? (
          <div
            data-testid="eclipse-horizon-below-banner"
            className="absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-btn border border-amber-400/40 bg-[#0b1326]/95 px-3 py-2 text-center shadow-soft"
          >
            <p className="text-[0.88rem] font-semibold text-amber-200">Lune sous l’horizon</p>
            <p className="mt-0.5 text-xs text-slate-300">
              Hauteur {altFormatted}. Depuis ta ville, la Terre cache la Lune. Au même instant : {phaseLabel}
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-white/10 bg-[#0b1326] px-3 py-2 text-xs text-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="font-semibold text-rose-200" data-testid="lunar-eclipse-phase-label">
            {phaseLabel}
          </span>
          <span>Dans l’ombre : <strong className="text-white">{formatObscurationPercentFr(lunarEclipse.umbralObscuration)}</strong></span>
        </div>
        {!isBelow && <p className="text-sm text-slate-200">{isTotal
          ? 'Toute la Lune traverse l’ombre de la Terre. Un peu de lumière rouge traverse l’air de la Terre et colore la Lune.'
          : isPartial ? 'Le bord sombre arrondi que tu vois sur la Lune est celui de l’ombre de la Terre.'
          : lunarEclipse.phase === 'penumbral' ? 'La Lune passe dans la demi-ombre (pénombre) : la Terre cache une partie du Soleil et la Lune brille un peu moins.'
          : 'La Lune est en dehors de l’ombre de la Terre. Avance ou recule le temps jusqu’à son entrée dans l’ombre pour voir la différence.'}</p>}
        {(isPartial || isTotal) && <details className="text-sm text-slate-200">
          <summary className="tap inline-flex cursor-pointer items-center font-medium">Par où passe la lumière dans l’ombre de la Terre ?</summary>
          <LunarShadowSection moon={lunarEclipse} atmosphere />
        </details>}
        <details className="text-sm"><summary className="tap inline-flex cursor-pointer items-center font-medium">Voir les mesures détaillées</summary>
          <p className="mt-1 text-slate-300">« Haut du ciel ↑ » pointe juste au-dessus de ta tête (le zénith). Les pointillés montrent le bord de l’ombre centrale (rouge) et de la demi-ombre, appelée pénombre (gris). Quand toute la Lune entre dans l’ombre centrale, la part dans l’ombre vaut 100 %.</p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
            <div className="rounded bg-white/5 px-2.5 py-1.5" data-testid="lunar-eclipse-obscuration-readout">
              <span className="block text-xs text-slate-300">Part de la Lune dans l’ombre</span>
              <strong className="text-white">{formatObscurationPercentFr(lunarEclipse.umbralObscuration)}</strong>
            </div>
            <div className="rounded bg-white/5 px-2.5 py-1.5" data-testid="lunar-eclipse-magnitude-readout">
              <span className="block text-xs text-slate-300">Largeur dans l’ombre (magnitude)</span>
              <strong className="text-rose-200">{formatEclipseMagnitudeFr(lunarEclipse.umbralMagnitude)}</strong>
            </div>
            <div className="rounded bg-white/5 px-2.5 py-1.5" data-testid="lunar-eclipse-attenuation-readout">
              <span className="block text-xs text-slate-300">Lumière reçue par la Lune</span>
              <strong className="text-amber-200">{formatObscurationPercentFr(lunarEclipse.luminousAttenuation)}</strong>
            </div>
          </div>
          <span className="mt-1 block text-xs text-slate-400" data-shadow-model={lunarEclipse.shadowModelVersion}>
            L’air autour de la Terre élargit un peu son ombre. Le calcul en tient compte.
          </span>
          <span className="block text-xs text-slate-400">
            La couleur cuivrée du dessin donne une idée de la lumière rouge déviée par l’air de la Terre.
          </span>
        </details>
      </div>
    </div>
  );
}

function solarConeSection(
  shadow: ShadowConeGeometry3D | null | undefined,
  earthPosM: Vec3 | undefined,
  earthRadiusM: number | undefined,
  earthRadiusPx: number,
) {
  if (shadow?.kind !== 'solar-moon-on-earth' || !earthPosM || !earthRadiusM || earthRadiusM <= 0) {
    return { offsetY: 0, spot: null, isAnnular: false };
  }

  // La coupe passe par l'axe d'ombre et le centre de la Terre ; le haut de la coupe
  // pointe vers l'axe. Le repère ne dépend pas du site choisi pour la vue du ciel.
  const axis = shadow.axisUnitIcrf;
  const earthToMoon = sub3(shadow.occultorPosM, earthPosM);
  const transverse = sub3(earthToMoon, scale3(axis, dot3(earthToMoon, axis)));
  const offsetM = norm3(transverse);
  const offsetY = -Math.min(64, earthRadiusPx * offsetM / earthRadiusM);
  const hit = shadow.earthIntersectionSpot;
  const isAnnular = hit?.hitsEarth ? hit.isAnnularAtAxis : shadow.umbraRadiusAtTargetM < 0;
  if (!hit?.hitsEarth || isAnnular) return { offsetY, spot: null, isAnnular };

  const centerToSpot = sub3(hit.spotPosIcrfM, earthPosM);
  const pxPerM = earthRadiusPx / norm3(centerToSpot);
  return {
    offsetY,
    isAnnular,
    spot: {
      dx: dot3(centerToSpot, axis) * pxPerM,
      dy: -offsetM * pxPerM,
    },
  };
}

/**
 * Coupe géométrique 2D des cônes d'ombre et de pénombre (« Schéma des cônes d'ombre »).
 * Fonctionne sans WebGPU pour les éclipses solaires et lunaires, et affiche côte à côte / superposé
 * **Variante vs Témoin** dès qu'une branche Expérimenter est ouverte.
 */
export function ShadowConeDiagram2D({
  snapshot,
  sceneKind,
  hideSpoilers = false,
  compact = false,
  className,
}: {
  snapshot: WorldSnapshot;
  sceneKind: 'solar' | 'lunar';
  hideSpoilers?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const instanceUid = useId().replace(/:/g, '');
  const sunGlowId = `cosmos-cone-sun-${instanceUid}`;
  const earthClipId = `cosmos-cone-earth-disc-${instanceUid}`;

  const { meta, solarEclipse, lunarEclipse, shadowGeometry, experimentBranch } = snapshot;
  const isExperiment = meta.mode === 'experiment' && Boolean(experimentBranch);

  if (sceneKind === 'lunar') {
    const witness = experimentBranch?.witness.lunarEclipse;
    return <div data-testid="cosmos-2d-shadow-cones" data-eclipse-mode="lunar" data-revision={meta.revision}
      data-experiment-active={String(isExperiment)} className={cn('grid gap-2 rounded-card border border-line/70 p-3', className)}>
      <strong>{isExperiment ? 'Ton réglage' : 'La Lune dans l’ombre de la Terre'}</strong>
      {lunarEclipse && <LunarShadowSection moon={lunarEclipse} atmosphere />}
      {isExperiment && witness && <div><strong>Réglage de départ</strong><LunarShadowSection moon={witness} atmosphere /></div>}
      <p className="text-sm">Vue de côté. La bande la plus sombre est l’ombre centrale. Autour, dans la demi-ombre (pénombre), une partie du Soleil éclaire encore la Lune.</p>
    </div>;
  }

  const activeShadow: ShadowConeGeometry3D | null = shadowGeometry ?? null;
  const witnessBranch: ExperimentBranchState['witness'] | null = experimentBranch?.witness ?? null;
  const variantBranch: ExperimentBranchState['variant'] | null = experimentBranch?.variant ?? null;

  const inclinationDeltaDeg = experimentBranch?.activeParameters?.lunarOrbitalInclinationDeg ?? 0;
  const distanceM = experimentBranch?.activeParameters?.earthMoonDistanceM;
  const nominalDistanceM = 384_400_000;
  const distanceRatio =
    typeof distanceM === 'number' && Number.isFinite(distanceM) && distanceM > 0
      ? distanceM / nominalDistanceM
      : 1;

  // Géométrie de la coupe (viewBox 0 0 380 220)
  const sunX = 24;
  const axisY = 110;

  const earthX = 308;
  const earthR = 24;
  const activeEarth = snapshot.bodies.earth;
  const witnessEarth = witnessBranch?.bodies.earth;
  const solarSection = solarConeSection(activeShadow, activeEarth?.positionM, activeEarth?.radiusM, earthR);

  // Déplacement horizontal de la Lune si distance Terre-Lune modifiée en variante
  const baseMoonX = 186;
  const clampedDistShift = Math.max(-44, Math.min(48, (distanceRatio - 1) * 140));
  const variantMoonX = baseMoonX - clampedDistShift;
  const moonR = 9;
  const witnessOffsetY = solarConeSection(witnessBranch?.shadowGeometry, witnessEarth?.positionM, witnessEarth?.radiusM, earthR).offsetY;
  const variantOffsetY = solarSection.offsetY;
  const isAnnularUmbra = solarSection.isAnnular;
  const umbraReachX = isAnnularUmbra ? Math.min(earthX - earthR - 14, variantMoonX + 86) : earthX - earthR + 4;
  const umbraHalfHeightAtReach = isAnnularUmbra ? 0 : 3.5;
  const penumbraEndX = 358;
  const penumbraHalfHeight = 36;
  const occultorX = variantMoonX;
  const occultorY = axisY + variantOffsetY;
  const occultorR = moonR;

  const witnessSolarKind = witnessBranch?.solarEclipse?.kind ?? null;
  const variantSolarKind = variantBranch?.solarEclipse?.kind ?? solarEclipse?.kind ?? null;

  return (
    <div
      data-testid="cosmos-2d-shadow-cones"
      data-eclipse-mode={sceneKind}
      data-experiment-active={isExperiment ? 'true' : 'false'}
      data-revision={meta.revision}
      className={cn(
        'relative flex flex-col overflow-hidden rounded-card border border-line/70 bg-[#070d1a] text-slate-100 shadow-soft',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 text-xs">
        <span className="font-semibold tracking-wide text-slate-100">
          Vu de l’espace (de côté) · Cône d’ombre
        </span>
        <span className="rounded-chip bg-white/10 px-2.5 py-0.5 text-xs text-sky-200">
          {isExperiment
            ? 'Ton réglage et le réglage de départ'
            : '12 août 2026 · Ombre de la Lune'}
        </span>
      </div>

      <svg
        role="img"
        aria-label={
          isExperiment
            ? `Schéma du cône d’ombre : comparaison entre ton réglage (pente ${formatAngleDegFr(inclinationDeltaDeg, 1, true)}) et le réglage de départ.`
            : 'Schéma du cône d’ombre solaire : le Soleil éclaire la Lune qui projette son ombre et sa demi-ombre vers la Terre.'
        }
        viewBox="0 0 380 220"
        preserveAspectRatio="xMidYMid meet"
        className={cn('w-full', compact ? 'max-h-[230px]' : 'max-h-[290px]')}
      >
        <defs>
          <radialGradient id={sunGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff7d6" />
            <stop offset="50%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
          <clipPath id={earthClipId}>
            <circle cx={earthX} cy={axisY} r={earthR} />
          </clipPath>
        </defs>

        <rect x={0} y={0} width={380} height={220} fill="#070d1a" />
        <SpaceWash width={380} height={220} />
        {/* Axe Soleil-Terre (plan écliptique / ligne des nœuds) */}
        <line
          x1={sunX}
          y1={axisY}
          x2={368}
          y2={axisY}
          stroke="#475569"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
        <path d="M62 60h56m-7-5 7 5-7 5" fill="none" stroke="#ffdb86" strokeWidth="2"/>
        <text x="62" y="49" fill="#ffdb86" fontSize={12} fontWeight={600}>Lumière</text>

        {/* Soleil à gauche */}
        <circle cx={sunX} cy={axisY} r={44} fill={`url(#${sunGlowId})`} />
        <PaintedBody body="sun" x={sunX} y={axisY} r={22} />
        <text x={8} y={24} fill="#fde68a" fontSize={12.5} fontWeight={700}>
          1. Soleil
        </text>

        {/* En mode Expérimenter : tracé fantôme du réglage de départ (non modifié) */}
        {isExperiment ? (
          <g opacity={0.55} data-testid="shadow-cone-witness-overlay">
            <polygon
              points={`${baseMoonX},${axisY + witnessOffsetY - moonR} ${earthX - earthR + 4},${axisY + witnessOffsetY - 3} ${earthX - earthR + 4},${axisY + witnessOffsetY + 3} ${baseMoonX},${axisY + witnessOffsetY + moonR}`}
              fill="#38bdf8"
              fillOpacity={0.28}
              stroke="#38bdf8"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle
              cx={baseMoonX}
              cy={axisY + witnessOffsetY}
              r={moonR}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={1.5}
              strokeDasharray="2 2"
            />
            <text
              x={baseMoonX}
              y={axisY + witnessOffsetY + 24}
              textAnchor="middle"
              fill="#bae6fd"
              fontSize={11.5}
              fontWeight={600}
              stroke="#070d1a"
              strokeWidth={3}
              paintOrder="stroke"
            >
              Départ
            </text>
          </g>
        ) : null}

        {/* Cône de pénombre actif */}
        <polygon
          points={`${occultorX},${occultorY - occultorR} ${penumbraEndX},${occultorY - penumbraHalfHeight} ${penumbraEndX},${occultorY + penumbraHalfHeight} ${occultorX},${occultorY + occultorR}`}
          fill="#64748b"
          fillOpacity={0.22}
          stroke="#94a3b8"
          strokeOpacity={0.5}
          strokeWidth={1}
          strokeDasharray="4 3"
          data-testid="shadow-cone-penumbra"
        />

        {/* Cône d'ombre (umbra) actif */}
        <polygon
          points={`${occultorX},${occultorY - occultorR} ${umbraReachX},${occultorY - umbraHalfHeightAtReach} ${umbraReachX},${occultorY + umbraHalfHeightAtReach} ${occultorX},${occultorY + occultorR}`}
          fill="#020617"
          fillOpacity={0.88}
          stroke={isExperiment ? '#fbbf24' : '#cbd5e1'}
          strokeWidth={1.3}
          data-testid="shadow-cone-umbra"
        />

        {/* Antéombre si éclipse annulaire (cône d'ombre trop court pour atteindre la Terre) */}
        {isAnnularUmbra ? (
          <g data-testid="shadow-cone-antumbra">
            <polygon
              points={`${umbraReachX},${occultorY} ${earthX - earthR + 4},${occultorY - 12} ${earthX - earthR + 4},${occultorY + 12}`}
              fill="#f59e0b"
              fillOpacity={0.25}
              stroke="#fbbf24"
              strokeWidth={1.2}
              strokeDasharray="2 2"
            />
            <text
              x={Math.min(265, umbraReachX)}
              y={Math.max(24, occultorY - 18)}
              textAnchor="middle"
              fill="#fde68a"
              fontSize={11.5}
              fontWeight={600}
              stroke="#070d1a"
              strokeWidth={3}
              paintOrder="stroke"
            >
              Ombre trop courte → anneau
            </text>
          </g>
        ) : null}

        {/* Terre */}
        <g data-testid="shadow-cone-earth">
          <circle cx={earthX} cy={axisY} r={earthR} fill="#1d4ed8" stroke="#93c5fd" strokeWidth={1.3} />
          <PaintedBody body="earth" x={earthX} y={axisY} r={earthR} />
          <path
            d={`M ${earthX} ${axisY - earthR} A ${earthR} ${earthR} 0 0 1 ${earthX} ${axisY + earthR} Z`}
            fill="#0b1833"
            fillOpacity={0.65}
          />
          {/* Tache d'ombre sur la Terre si l'ombre touche réellement la Terre */}
          {!hideSpoilers && solarSection.spot ? (
            <>
              <circle
                cx={earthX + solarSection.spot.dx}
                cy={axisY + solarSection.spot.dy}
                r={4.5}
                fill="#020617"
                stroke="#fde047"
                strokeWidth={1.2}
                clipPath={`url(#${earthClipId})`}
                data-testid="shadow-cone-earth-spot"
              />
              <text
                x={earthX}
                y={axisY - earthR - 9}
                textAnchor="middle"
                fill="#fde68a"
                fontSize={11.5}
                fontWeight={600}
                stroke="#070d1a"
                strokeWidth={3}
                paintOrder="stroke"
              >
                Tache d’ombre
              </text>
            </>
          ) : null}
          <text
            x={earthX}
            y={axisY + earthR + 18}
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize={12.5}
            fontWeight={700}
            stroke="#070d1a"
            strokeWidth={3}
            paintOrder="stroke"
          >
            3. Terre
          </text>
        </g>

        {/* Lune active (occulteur en solaire) */}
        <g data-testid="shadow-cone-moon">
          <circle
            cx={variantMoonX}
            cy={axisY + variantOffsetY}
            r={moonR}
            fill="#cbd5e1"
            stroke={isExperiment ? '#fbbf24' : '#f8fafc'}
            strokeWidth={isExperiment ? 1.6 : 1.2}
          />
          <PaintedBody body="moon" x={variantMoonX} y={axisY + variantOffsetY} r={moonR} />
          <text
            x={variantMoonX}
            y={Math.max(18, axisY + variantOffsetY - 15)}
            textAnchor="middle"
            fill={isExperiment ? '#fde68a' : '#f8fafc'}
            fontSize={12}
            fontWeight={700}
            stroke="#070d1a"
            strokeWidth={3}
            paintOrder="stroke"
          >
            {isExperiment ? '2. Lune (ton réglage)' : '2. Lune'}
          </text>
        </g>

        {/* La légende reste hors des cônes lorsque la Lune se déplace. */}
        <text x={Math.min(242, occultorX + 48)} y={Math.max(36, occultorY - 22)} textAnchor="middle" fill="#e2e8f0" fontSize={11.5} stroke="#070d1a" strokeWidth="3" paintOrder="stroke">
          ┄ Demi-ombre
        </text>
        <text x={Math.min(242, occultorX + 48)} y={Math.min(194, occultorY + 29)} textAnchor="middle" fill="#f8fafc" fontSize={11.5} fontWeight={600} stroke="#070d1a" strokeWidth="3" paintOrder="stroke">
          ━ Cône d’ombre
        </text>

        <text x={10} y={213} fill="#94a3b8" fontSize={11.5}>
          Tailles agrandies pour bien voir
        </text>
      </svg>

      <div
        data-testid="shadow-cone-footer"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1326] px-3 py-1.5 text-xs text-slate-200"
      >
        {hideSpoilers ? (
          <span className="text-sky-200">
            Derrière la Lune, l’ombre foncée est étroite et la demi-ombre est large. À ton avis, où se trouvent León et Paris ?
          </span>
        ) : isExperiment ? (
          <>
            <span data-testid="shadow-cone-variant-summary">
              Ton réglage : <strong className="text-amber-200">{formatSolarEclipseKindFr(variantSolarKind ?? 'none')}</strong>
              {Math.abs(inclinationDeltaDeg) > 0.05
                ? ` (pente ${formatAngleDegFr(inclinationDeltaDeg, 1, true)})`
                : ''}
            </span>
            <span data-testid="shadow-cone-witness-summary">
              Réglage de départ : <strong className="text-sky-200">{formatSolarEclipseKindFr(witnessSolarKind ?? 'none')}</strong>
            </span>
          </>
        ) : (
          <>
            <span>
              À {meta.site.nameFr} :{' '}
              <strong className="text-amber-200">
                {formatSolarEclipseKindFr(solarEclipse?.kind ?? 'none')}
              </strong>
            </span>
            <span>
              Part du Soleil cachée :{' '}
              <strong className="text-white">
                {formatObscurationPercentFr(solarEclipse?.obscuration ?? 0)}
              </strong>
            </span>
          </>
        )}
      </div>
    </div>
  );
}
