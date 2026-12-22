'use client';

/**
 * Vues 2D scientifiques autonomes de la lunaison (zéro dépendance WebGPU).
 *
 * Deux vues strictement alimentées par le même `WorldSnapshot` confirmé :
 * 1. `LunarOrbitalDiagram2D` : schéma Soleil–Terre–Lune dans le plan écliptique avec
 *    hémisphère réellement éclairé vers le Soleil, ligne de visée Terre -> Lune,
 *    hauteur bornée pour rester au-dessus de la ligne de flottaison, et masquage optionnel
 *    des réponses (`hidePhaseSpoilers`) pendant la phase de prédiction.
 * 2. `LunarSkyFromSite2D` : vue du ciel depuis le site WGS84 avec coupe d'horizon
 *    mathématiquement exacte basée sur le rapport sans dimension `h = altitudeDeg / angularRadiusDeg` :
 *    - passage (`|h| < 1`) : `moonCenterY = HORIZON_Y - h * discR`, clippé sur `y <= HORIZON_Y`
 *      => fraction d'aire visible exacte (~91 % à Paris 23 mai 11 h 21 UTC, 50 % à 0°, 0 % à -1 r, 100 % à +1 r) ;
 *    - levée complète (`h >= 1`, ex. +7,2° le 31 mai) : disque entier strictement AU-DESSUS de `HORIZON_Y` ;
 *    - couchée (`h <= -1`) : libellé explicite « Lune sous l'horizon » + encart de phase aligné.
 *
 * Règle Précepteur (K4, `sans-emoji.test.ts`) : aucun emoji système dans ce module ;
 * toutes les figures sont des tracés SVG géométriques.
 */

import { MoonLight, PaintedBody, SpaceWash } from './SkyPainting';
import { formatDiscPercentFr, withMinusSign } from './formatTime';
import { EarthDiscMarker } from './EarthDisc';
import { lunarDiagramEarthView } from '@/engines/cosmos/renderer/earthView';
import { DEG_TO_RAD } from '@/engines/cosmos/physics/constants';
import { LunarSurface2D } from './LunarSurface2D';
import { useId } from 'react';
import type {
  LitDirectionProjection,
  LunarPhaseObservables,
  ObserverSite,
  ScaleStratum,
  WorldSnapshot,
} from '@/engines/cosmos/types';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';

/** Position Y de la ligne d'horizon dans le viewBox `0 0 260 180` de `LunarSkyFromSite2D`. */
export const SKY_HORIZON_Y = 134;

/** Scale the geocentric Earth–Moon distance against the 384 400 km diagram reference. */
export function lunarGeocentricDistanceRatio(moon: LunarPhaseObservables): number {
  return moon.earthOffsetFromMoonM ? Math.hypot(...moon.earthOffsetFromMoonM) / 384_400_000 : 1;
}

/**
 * Fraction analytique exacte de l'aire d'un disque circulaire située au-dessus d'un horizon plan
 * sans réfraction, en fonction de la hauteur du centre `altitudeDeg` et du rayon angulaire `angularRadiusDeg`.
 *
 * Soit `h = altitudeDeg / angularRadiusDeg` :
 * - `h <= -1` => 0
 * - `h >= +1` => 1
 * - `-1 < h < +1` => `0.5 + (h * sqrt(1 - h^2) + asin(h)) / pi`
 */
export function computeVisibleMoonDiscFraction(
  altitudeDeg: number,
  angularRadiusDeg: number
): number {
  const r = Math.max(1e-6, angularRadiusDeg);
  const h = altitudeDeg / r;
  if (h <= -1) return 0;
  if (h >= 1) return 1;
  return 0.5 + (h * Math.sqrt(Math.max(0, 1 - h * h)) + Math.asin(h)) / Math.PI;
}

export interface SkyDiscGeometry {
  readonly hRatio: number;
  readonly visibleDiscFraction: number;
  readonly moonCenterY: number;
  readonly isBelow: boolean;
  readonly isCrossing: boolean;
}

/**
 * Calcule la position SVG verticale du disque lunaire dans `LunarSkyFromSite2D` :
 * - au lever/coucher (`|hRatio| < 1`), le centre suit l'échelle exacte du disque (`horizonY - hRatio * discR`)
 *   afin que le clip SVG sur `y <= horizonY` coupe la fraction d'aire exacte ;
 * - dès que le bord inférieur est levé (`hRatio >= 1`), le disque entier est maintenu strictement
 *   au-dessus de `horizonY` via une courbe exponentielle continue C0 en `hRatio = 1`
 *   (de `horizonY - discR` vers le zénith, sans saut ni coupe par la ligne d'horizon).
 */
export function computeSkyDiscGeometry({
  altitudeDeg,
  angularRadiusDeg,
  discHorizonStatus,
  horizonY = SKY_HORIZON_Y,
  discRadiusPx,
}: {
  readonly altitudeDeg: number;
  readonly angularRadiusDeg: number;
  readonly discHorizonStatus: 'above' | 'crossing' | 'below';
  readonly horizonY?: number;
  readonly discRadiusPx: number;
}): SkyDiscGeometry {
  const safeRadius = Math.max(1e-6, angularRadiusDeg);
  const hRatio = altitudeDeg / safeRadius;
  const visibleDiscFraction = computeVisibleMoonDiscFraction(altitudeDeg, safeRadius);

  const isBelow = discHorizonStatus === 'below' || hRatio <= -1;
  const isCrossing = !isBelow && (discHorizonStatus === 'crossing' || hRatio < 1);

  if (isBelow) {
    const belowT = Math.max(0, Math.min(1, (-altitudeDeg - safeRadius) / 90));
    const moonCenterY = horizonY + 18 + belowT * 18;
    return { hRatio, visibleDiscFraction: 0, moonCenterY, isBelow: true, isCrossing: false };
  }

  if (isCrossing) {
    const clampedH = Math.max(-1, Math.min(1, hRatio));
    const moonCenterY = horizonY - clampedH * discRadiusPx;
    return {
      hRatio,
      visibleDiscFraction,
      moonCenterY,
      isBelow: false,
      isCrossing: true,
    };
  }

  // Entièrement au-dessus de l'horizon (`hRatio >= 1`) : transition strictement C0-continue au point
  // `hRatio = 1` (`moonCenterY = horizonY - discRadiusPx`, zéro saut de 8 px), puis montée douce vers le zénith.
  const maxRisenCenterY = horizonY - discRadiusPx;
  const minRisenCenterY = 30;
  const t = Math.max(
    0,
    Math.min(1, (altitudeDeg - safeRadius) / Math.max(1, 90 - safeRadius))
  );
  // Courbe concave normalisée : continue en t = 0 (s(0) = 0, s(1) = 1), donnant ~24 px au-dessus de l'horizon à +7,2°.
  const kCurve = 4.5;
  const s = (1 - Math.exp(-kCurve * t)) / (1 - Math.exp(-kCurve));
  const moonCenterY = maxRisenCenterY - s * (maxRisenCenterY - minRisenCenterY);
  return {
    hRatio,
    visibleDiscFraction: 1,
    moonCenterY,
    isBelow: false,
    isCrossing: false,
  };
}

/**
 * Construit le chemin SVG de la partie éclairée d'un disque lunaire centré en `(0, 0)` de rayon `r`,
 * pour une direction éclairée canonique pointant vers `+X` (droite).
 * La rotation vers la direction réelle du Soleil dans le plan caméra est appliquée autour du centre.
 */
export function buildIlluminatedDiscPath(fraction: number, radius: number): string {
  const k = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  if (k === 0) return '';
  if (k === 1) {
    // Disque complet : deux demi-cercles pour rester un chemin SVG fermé valide.
    return `M 0 ${-radius} A ${radius} ${radius} 0 1 1 0 ${radius} A ${radius} ${radius} 0 1 1 0 ${-radius} Z`;
  }
  const rx = Math.abs(1 - 2 * k) * radius;
  // Limbe éclairé sur +X : arc de (0, -r) à (0, +r) dans le sens horaire (sweep=1).
  // Terminateur de (0, +r) à (0, -r) :
  // - croissant (k < 0.5) : courbe vers +X (sens anti-horaire => sweep=0)
  // - gibbeuse  (k > 0.5) : courbe vers -X (sens horaire => sweep=1)
  const terminatorSweep = k > 0.5 ? 1 : 0;
  return `M 0 ${-radius} A ${radius} ${radius} 0 0 1 0 ${radius} A ${rx} ${radius} 0 0 ${terminatorSweep} 0 ${-radius} Z`;
}

/**
 * Angle de rotation SVG (en degrés, sens horaire depuis +X) orientant le limbe canonique `+X`
 * vers la direction projetée `(screenRight, screenUp)` du moteur physique.
 * En SVG, l'axe Y pointe vers le bas : `(dx, dy) = (screenRight, -screenUp)`.
 */
export function litDirectionToSvgRotationDeg(lit: LitDirectionProjection): number {
  if (!lit.isDirectionDefined) return 0;
  return (Math.atan2(-lit.screenUp, lit.screenRight) * 180) / Math.PI;
}

/**
 * Petite figurine géométrique de disque lunaire (utilisable dans les cartes de choix ou légendes).
 */
export function MoonPhaseGlyph({
  fraction,
  isWaxing = true,
  direction,
  size = 28,
  className,
}: {
  fraction: number;
  isWaxing?: boolean;
  direction?: LitDirectionProjection;
  size?: number;
  className?: string;
}) {
  const r = 10;
  const path = buildIlluminatedDiscPath(fraction, r);
  const rotation = direction ? litDirectionToSvgRotationDeg(direction) : isWaxing ? 0 : 180;
  return (
    <svg
      width={size}
      height={size}
      viewBox="-12 -12 24 24"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <circle cx={0} cy={0} r={r} fill="#141e30" stroke="#94a3b8" strokeWidth={0.9} />
      {path ? (
        <MoonLight d={path} rotation={rotation} r={r} />
      ) : null}
    </svg>
  );
}

export function projectLunarOrbit(
  observables: LunarPhaseObservables, sunAngle: number, earthX: number, earthY: number, meanRadiusPx: number
) {
  const [mx, my] = observables.moonDirectionEcliptic2D;
  const angle = Math.atan2(my, mx) - sunAngle;
  const latitude = (observables.lunarEclipticLatitudeDeg ?? 0) * DEG_TO_RAD;
  const projectedRadius = meanRadiusPx * lunarGeocentricDistanceRatio(observables) * Math.cos(latitude);
  return { x: earthX - projectedRadius * Math.cos(angle), y: earthY + projectedRadius * Math.sin(angle) };
}

/**
 * Vue 2D orbitale Soleil–Terre–Lune (plan écliptique).
 * Hauteur bornée (`max-h-[250px]` en mode compact) et masquage optionnel des réponses (`hidePhaseSpoilers`)
 * pendant la prédiction pour ne jamais dévoiler le nom de phase ni le pourcentage avant le choix.
 */
export function LunarOrbitalDiagram2D({
  snapshot,
  selectedScale,
  hidePhaseSpoilers = false,
  compact = false,
  className,
}: {
  snapshot: WorldSnapshot;
  selectedScale: ScaleStratum;
  /** Masque le nom de phase, l'élongation et le pourcentage éclairé (étape Prédire avant réponse). */
  hidePhaseSpoilers?: boolean;
  /** Borne la hauteur du schéma pour qu'il tienne au-dessus de la ligne de flottaison à 1512×764. */
  compact?: boolean;
  className?: string;
}) {
  const { lunar, meta, experimentBranch } = snapshot;
  const uid = useId();
  const young = useAgeUi().band === 'explorateur';
  const witness = meta.mode === 'experiment' ? experimentBranch?.witness.lunar : undefined;
  const [sx, sy] = (witness ?? lunar).sunDirectionEcliptic2D;

  // Même plan écliptique et même échelle pour le témoin et l’essai.
  const sunAngle = Math.atan2(sy, sx);
  const earthX = 215;
  const earthY = 120;
  const meanRadiusPx = 76;
  const projectMoon = (observables: LunarPhaseObservables) =>
    projectLunarOrbit(observables, sunAngle, earthX, earthY, meanRadiusPx);
  const { x: moonX, y: moonY } = projectMoon(lunar);
  const witnessMoon = witness && projectMoon(witness);

  const pct = formatDiscPercentFr(lunar.geocentricIlluminatedFraction);
  const elongDeg = Math.round(lunar.apparentEclipticElongationDeg);

  const scaleBadge =
    selectedScale === 'body'
      ? 'Vol rapproché · 10 km au-dessus de la Lune'
      : selectedScale === 'earth-moon'
        ? 'Système Terre–Lune'
        : selectedScale === 'solar-system'
          ? 'Système solaire · la Terre est à environ 150 millions de kilomètres du Soleil'
          : selectedScale === 'galaxy'
            ? 'Voie lactée · Soleil à 26 600 années-lumière du centre'
            : 'Groupe local (nos galaxies voisines) · Andromède à 2,54 millions d’années-lumière';

  const ariaLabel = hidePhaseSpoilers
    ? 'Schéma du Soleil, de la Terre et de la Lune, vu de dessus. Regarde où est la Lune par rapport aux rayons du Soleil pour prédire sa phase.'
    : `Schéma de la Terre et de la Lune, vu de dessus : ${lunar.calendarPhaseNameFr}, ${pct} du disque éclairé. La Lune a tourné de ${elongDeg} degrés depuis la nouvelle lune.`;

  return (
    <div
      data-testid="cosmos-2d-orbital"
      data-revision={meta.revision}
      data-scale={selectedScale}
      data-spoilers-hidden={hidePhaseSpoilers ? 'true' : 'false'}
      className={cn(
        'relative flex flex-col overflow-hidden rounded-card border border-line/70 bg-[#070d1a] text-slate-100 shadow-soft',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 text-[0.76rem]">
        <span className="font-semibold tracking-wide text-slate-100">
          Vu de l’espace (de dessus) · Terre et Lune
        </span>
        <span className="rounded-chip bg-white/10 px-2.5 py-0.5 text-[0.7rem] text-sky-200">
          Échelle choisie · {scaleBadge}
        </span>
      </div>

      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox="0 0 360 240"
        preserveAspectRatio="xMidYMid meet"
        className={cn('w-full', compact ? 'max-h-[240px]' : 'max-h-[300px]')}
      >
        <defs>
          <radialGradient id={uid + '-sun-glow'} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff7d6" />
            <stop offset="45%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>

          <clipPath id={uid + '-moon-clip'}>
            <circle cx={moonX} cy={moonY} r={11} />
          </clipPath>
        </defs>

        {/* Fond spatial */}
        <rect x={0} y={0} width={360} height={240} fill="#070d1a" />
        <SpaceWash width={360} height={240} />

        {/* Repères discrets d’échelle lorsque l’enfant explore les grandes échelles */}
        {selectedScale === 'galaxy' || selectedScale === 'local-group' ? (
          <g opacity={0.45} aria-hidden="true">
            <ellipse
              cx={earthX}
              cy={earthY}
              rx={120}
              ry={44}
              fill="none"
              stroke="#60a5fa"
              strokeDasharray="4 4"
            />
            {selectedScale === 'local-group' ? (
              <>
                <circle cx={304} cy={46} r={14} fill="none" stroke="#c084fc" strokeWidth={1.5} />
                <text
                  x={304}
                  y={76}
                  textAnchor="middle"
                  fill="#e9d5ff"
                  fontSize={11.5}
                  fontWeight={600}
                  paintOrder="stroke"
                  stroke="#070d1a"
                  strokeWidth={3}
                >
                  Andromède
                </text>
              </>
            ) : (
              <text
                x={earthX}
                y={184}
                textAnchor="middle"
                fill="#93c5fd"
                fontSize={11.5}
                fontWeight={600}
                paintOrder="stroke"
                stroke="#070d1a"
                strokeWidth={3}
              >
                Voie lactée · centre à 26 600 années-lumière
              </text>
            )}
          </g>
        ) : null}

        {/* Rayons solaires parallèles venant de la gauche (-X -> +X) */}
        <g stroke="#fde68a" strokeOpacity={0.35} strokeWidth={1.2} strokeDasharray="5 5">
          <line x1={38} y1={52} x2={342} y2={52} />
          <line x1={38} y1={120} x2={342} y2={120} />
          <line x1={38} y1={188} x2={342} y2={188} />
        </g>

        <g fill="none" stroke="#ffe49d" strokeWidth="2">
          {[52,120,188].map(y => <path key={y} d={`M59 ${y}h30m-6 -4 6 4-6 4`} />)}
        </g>
        {/* Soleil à gauche (hors échelle de distance) */}
        <circle cx={14} cy={120} r={42} fill={`url(#${uid}-sun-glow)`} />
        <PaintedBody body="sun" x={14} y={120} r={20} />
        <text
          x={14}
          y={24}
          fill="#fde68a"
          fontSize={12}
          fontWeight={700}
          paintOrder="stroke"
          stroke="#070d1a"
          strokeWidth={3}
        >
          Soleil (rayons)
        </text>

        {/* Repère de distance moyenne, distinct de la position projetée de la Lune. */}
        <circle
          cx={earthX}
          cy={earthY}
          r={meanRadiusPx}
          data-testid="orbital-mean-distance-ring"
          fill="none"
          stroke="#64748b"
          strokeWidth={1.2}
          strokeDasharray="3 4"
        />

        {/* Flèche indiquant le sens de révolution de la Lune (anti-horaire vu du nord) */}
        <path
          d={`M ${earthX + 52} ${earthY - 64} A 82 82 0 0 0 ${earthX + 14} ${earthY - 81}`}
          fill="none"
          stroke="#93c5fd"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <path
          d={`M ${earthX + 19} ${earthY - 85} L ${earthX + 13} ${earthY - 81} L ${earthX + 20} ${earthY - 77}`}
          fill="none"
          stroke="#93c5fd"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x={earthX + 56}
          y={earthY - 68}
          fill="#bae6fd"
          fontSize={11.5}
          fontWeight={600}
          paintOrder="stroke"
          stroke="#070d1a"
          strokeWidth={3}
        >
          Sens du tour
        </text>

        {/* Ligne de visée Terre -> Lune */}
        <line
          x1={earthX}
          y1={earthY}
          x2={moonX}
          y2={moonY}
          stroke="#59dcff"
          strokeWidth={3}
          strokeOpacity={0.95}
        />

        {/* Terre : moitié gauche éclairée par le Soleil, moitié droite dans la nuit */}
        <EarthDiscMarker x={earthX} y={earthY} radius={17} resolution={96} {...lunarDiagramEarthView(snapshot)} />
        <text
          x={earthX}
          y={moonY > earthY ? earthY - 25 : earthY + 33}
          textAnchor="middle"
          fill="#e2e8f0"
          fontSize={12}
          fontWeight={700}
          paintOrder="stroke"
          stroke="#070d1a"
          strokeWidth={3.5}
        >
          Terre (toi)
        </text>

        {witnessMoon && <circle cx={witnessMoon.x} cy={witnessMoon.y} r={14} fill="none"
          stroke="#facd83" strokeWidth={1.3} strokeDasharray="3 2" data-testid="orbital-witness-moon-marker" />}
        {/* Lune : toujours éclairée du côté du Soleil (-X) ! */}
        <g data-testid="orbital-moon-marker">
          <circle cx={moonX} cy={moonY} r={11} fill="#182234" stroke="#e2e8f0" strokeWidth={1.1} />
          <rect
            x={moonX - 11}
            y={moonY - 11}
            width={11}
            height={22}
            fill="#f4ecd8"
            clipPath={`url(#${uid}-moon-clip)`}
          />
          <g transform={`translate(${moonX} ${moonY})`}>
            <MoonLight d={buildIlluminatedDiscPath(.5,11)} rotation={180} r={11}/>
          </g>
          <text
            x={moonX}
            y={moonY < 32 ? moonY + 24 : moonY - 16}
            textAnchor="middle"
            fill="#f8fafc"
            fontSize={12}
            fontWeight={700}
            paintOrder="stroke"
            stroke="#070d1a"
            strokeWidth={3.5}
          >
            Lune
          </text>
        </g>

        <text
          x={352}
          y={232}
          textAnchor="end"
          fill="#cbd5e1"
          fontSize={11.5}
          paintOrder="stroke"
          stroke="#070d1a"
          strokeWidth={3}
        >
          Cercle pointillé · distance moyenne Terre–Lune
        </text>
      </svg>

      <p className="px-3 text-xs text-slate-300">Trait bleu = ton regard depuis la Terre.{witnessMoon && ' Cercle doré = réglage de départ.'} Tailles et distance au Soleil simplifiées.</p>
      <div
        data-testid="orbital-footer"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1326] px-3 py-1.5 text-[0.76rem] text-slate-200"
      >
        {hidePhaseSpoilers ? (
          <span className="text-sky-200">
            Suis le trait bleu depuis la Terre : quelle part du côté éclairé par le Soleil vois-tu ?
          </span>
        ) : (
          <>
            <span>
              Phase de la Lune · <strong className="text-white">{lunar.calendarPhaseNameFr}</strong>
            </span>
            <span>
              {!young && <>Chemin parcouru depuis la nouvelle lune · <strong className="text-sky-200">{elongDeg}° sur 360°</strong> · </>}
              {young ? 'Partie claire de la Lune' : 'Disque éclairé'} :{' '}
              <strong className="text-amber-200">{pct}</strong>
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Vue 2D du ciel depuis le site d'observation WGS84 (avec horizon, hauteur et orientation réelle du limbe).
 * Utilise le rapport angulaire exact `h = altitudeDeg / angularRadiusDeg` au lever/coucher
 * et garde le disque entier strictement au-dessus de la ligne d'horizon dès qu'il est levé (`h >= 1`).
 */
export function LunarSkyFromSite2D({
  lunar,
  site,
  revision,
  subtitle,
  young = false,
  compact = false,
  className,
}: {
  lunar: LunarPhaseObservables;
  site: ObserverSite;
  revision: number;
  /** Sous-titre optionnel (ex. date affichée sur les vignettes de comparaison étape 3). */
  subtitle?: string;
  young?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const { topocentric, litDirectionLocal, illuminatedFraction, calendarPhaseNameFr } = lunar;
  const pct = formatDiscPercentFr(illuminatedFraction, 1);
  const altDeg = topocentric.altitudeDeg;
  const altFormatted = withMinusSign(`${altDeg >= 0 ? '+' : ''}${altDeg.toFixed(1).replace('.', ',')}°`);
  const azFormatted = `${Math.round(topocentric.azimuthDeg)}°`;

  const horizonY = SKY_HORIZON_Y;
  const moonCenterX = 130;
  const discR = compact ? 22 : 24;

  const geom = computeSkyDiscGeometry({
    altitudeDeg: topocentric.altitudeDeg,
    angularRadiusDeg: topocentric.angularRadiusDeg,
    discHorizonStatus: topocentric.discHorizonStatus,
    horizonY,
    discRadiusPx: discR,
  });

  const { isBelow, isCrossing, moonCenterY, visibleDiscFraction } = geom;
  const horizonText = lunar.horizonLabelFr ?? (isBelow ? 'Lune sous l’horizon' : null);

  const litPath = buildIlluminatedDiscPath(illuminatedFraction, discR);
  const rotationDeg = litDirectionToSvgRotationDeg(litDirectionLocal);

  // Direction vers le Soleil en coordonnées SVG autour du disque (trait jaune pédagogique).
  const arrowLen = discR + 15;
  const arrowX = litDirectionLocal.screenRight * arrowLen;
  const arrowY = -litDirectionLocal.screenUp * arrowLen;

  const insetR = 14;
  const insetPath = buildIlluminatedDiscPath(illuminatedFraction, insetR);

  // Identifiant unique par instance montée (évite toute collision SVG à l’étape 3 entre vignette et PiP).
  const instanceUid = useId().replace(/:/g, '');
  const clipId = `cosmos-above-horizon-clip-${site.id}-${instanceUid}`;
  const skyGradId = `cosmos-sky-bg-${site.id}-${instanceUid}`;

  return (
    <div
      data-testid="cosmos-2d-sky"
      data-site-id={site.id}
      data-revision={revision}
      data-horizon-status={isBelow ? 'below' : isCrossing ? 'crossing' : 'above'}
      data-visible-disc-fraction={visibleDiscFraction.toFixed(4)}
      data-moon-center-y={moonCenterY.toFixed(2)}
      data-horizon-y={horizonY}
      data-disc-radius={discR}
      className={cn(
        'flex flex-col overflow-hidden rounded-card border border-line/70 bg-[#081022] text-slate-100 shadow-soft',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 px-3 py-1.5 text-[0.75rem]">
        <div className="min-w-0">
          <span className="font-semibold text-slate-100">Ce qu’on voit depuis la Terre · {site.nameFr}</span>
          {subtitle ? <span className="ml-1.5 text-slate-300">· {subtitle}</span> : null}
        </div>
        {!young && <span className="text-slate-300">
          Hauteur {altFormatted} · Boussole {azFormatted}
        </span>}
      </div>

      <div className="relative">
        <svg
          role="img"
          aria-label={
            horizonText
              ? `Ciel depuis ${site.nameFr} : ${horizonText}. Hauteur ${altFormatted}. Phase : ${calendarPhaseNameFr}, ${pct} du disque éclairé.`
              : isCrossing
                ? `Ciel depuis ${site.nameFr} : l’horizon coupe la Lune (${formatDiscPercentFr(visibleDiscFraction)} du disque visible), hauteur ${altFormatted}, phase : ${calendarPhaseNameFr}, ${pct} du disque éclairé.`
                : `Ciel depuis ${site.nameFr} : Lune levée à ${altFormatted} de hauteur, phase : ${calendarPhaseNameFr}, ${pct} du disque éclairé.`
          }
          viewBox="0 0 260 180"
          className={cn('h-auto w-full', compact && 'max-h-[185px]')}
        >
          <defs>
            <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#091228" />
              <stop offset="72%" stopColor="#122244" />
              <stop offset="100%" stopColor="#1b2d4f" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={260} height={horizonY} />
            </clipPath>
          </defs>

          {/* Ciel */}
          <rect x={0} y={0} width={260} height={horizonY} fill={`url(#${skyGradId})`} />
          {/* Sol sous l’horizon */}
          <rect x={0} y={horizonY} width={260} height={180 - horizonY} fill="#0c1522" />

          {/* Repères verticaux (haut du ciel) */}
          <text
            x={8}
            y={16}
            fill="#cbd5e1"
            fontSize={11.5}
            fontWeight={600}
            paintOrder="stroke"
            stroke="#091228"
            strokeWidth={3}
          >
            Haut du ciel ↑
          </text>
          {!isBelow && !isCrossing ? (
            <text
              x={252}
              y={16}
              textAnchor="end"
              fill="#cbd5e1"
              fontSize={11.5}
              paintOrder="stroke"
              stroke="#091228"
              strokeWidth={3}
            >
              Lune levée (agrandie)
            </text>
          ) : isCrossing ? (
            <text
              x={252}
              y={16}
              textAnchor="end"
              fill="#fde68a"
              fontSize={11.5}
              fontWeight={600}
              paintOrder="stroke"
              stroke="#091228"
              strokeWidth={3}
            >
              {formatDiscPercentFr(visibleDiscFraction)} au-dessus
            </text>
          ) : null}

          {/* Disque lunaire dans le ciel (clippé à l’horizon dans les coordonnées globales SVG) */}
          {!isBelow ? (
            <g
              data-testid="sky-moon-horizon-clip"
              clipPath={isCrossing ? `url(#${clipId})` : undefined}
            >
              <g
                transform={`translate(${moonCenterX}, ${moonCenterY.toFixed(2)})`}
                data-testid="sky-moon-disc"
                data-lit-rotation-deg={rotationDeg.toFixed(1)}
              >
                <circle cx={0} cy={0} r={discR} fill="#141e30" stroke="#94a3b8" strokeWidth={1} />
                {litPath ? (
                  <g transform={`rotate(${rotationDeg.toFixed(2)})`}>
                    <path d={litPath} fill="#f6eed9" />
                  </g>
                ) : null}
                <LunarSurface2D radius={discR} lunar={lunar} direction={litDirectionLocal} />
                {/* Direction du côté éclairé (masquée si projection indéfinie près de 0° / 180°) */}
                {litDirectionLocal.isDirectionDefined ? (
                  <g data-testid="sky-lit-direction-indicator">
                    <line
                      x1={litDirectionLocal.screenRight * (discR + 4)}
                      y1={-litDirectionLocal.screenUp * (discR + 4)}
                      x2={arrowX}
                      y2={arrowY}
                      stroke="#fbbf24"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                    />
                    <circle cx={arrowX} cy={arrowY} r={2.5} fill="#fbbf24" />
                  </g>
                ) : null}
              </g>
            </g>
          ) : (
            /* Repère discret sous l’horizon pour matérialiser la position géométrique sous le sol */
            <g
              transform={`translate(${moonCenterX}, ${Math.min(164, Math.max(horizonY + 18, moonCenterY)).toFixed(1)})`}
              opacity={0.45}
            >
              <circle
                cx={0}
                cy={0}
                r={10}
                fill="none"
                stroke="#94a3b8"
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
            </g>
          )}

          {/* Ligne d’horizon */}
          <line
            x1={0}
            y1={horizonY}
            x2={260}
            y2={horizonY}
            stroke="#64748b"
            strokeWidth={1.6}
          />
          <text
            x={8}
            y={horizonY + 16}
            fill="#cbd5e1"
            fontSize={11.5}
            fontWeight={600}
            paintOrder="stroke"
            stroke="#0c1522"
            strokeWidth={2.5}
          >
            Horizon ({site.nameFr})
          </text>

          {/* Encart de schéma de phase conservé lisible même lorsque la Lune est sous l’horizon */}
          {isBelow ? (
            <g transform="translate(220, 44)" data-testid="below-horizon-phase-inset">
              <rect
                x={-32}
                y={-24}
                width={64}
                height={58}
                rx={8}
                fill="#0b1326"
                fillOpacity={0.94}
                stroke="#334155"
                strokeWidth={1}
              />
              <circle cx={0} cy={-2} r={insetR} fill="#141e30" stroke="#94a3b8" strokeWidth={0.9} />
              {insetPath ? (
                <g
                  data-testid="below-horizon-lit-group"
                  transform={`translate(0, -2) rotate(${rotationDeg.toFixed(2)})`}
                >
                  <path d={insetPath} fill="#f6eed9" />
                </g>
              ) : null}
              <g transform="translate(0,-2)"><LunarSurface2D radius={insetR} lunar={lunar} direction={litDirectionLocal} /></g>
              <text x={0} y={27} textAnchor="middle" fill="#e2e8f0" fontSize={11.5} fontWeight={600}>
                {pct}
              </text>
            </g>
          ) : null}
        </svg>

        {horizonText ? (
          <div
            data-testid="horizon-below-banner"
            className="absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-btn border border-amber-400/40 bg-[#0b1326]/95 px-3 py-2 text-center shadow-soft"
          >
            <p className="text-[0.9rem] font-semibold text-amber-200">{horizonText}</p>
            <p className="mt-0.5 text-[0.74rem] text-slate-300">
              Phase au même instant : {calendarPhaseNameFr} ({pct})
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b1326] px-3 py-1.5 text-[0.74rem] text-slate-200">
        <span>
          <strong>{calendarPhaseNameFr}</strong> · Éclairé :{' '}
          <strong className="text-amber-200">{pct}</strong>
        </span>
        {young ? <details className="text-sm">
          <summary className="cursor-pointer">Mesurer sa place dans le ciel</summary>
          <p>Pars de l’horizon et monte vers la Lune. Sa hauteur est de {altFormatted}. Sur la boussole, tu regardes vers {azFormatted}.</p>
        </details> : <span>
          {litDirectionLocal.isDirectionDefined && litDirectionLocal.positionAngleDeg !== null
            ? `Direction du bord clair : ${Math.round(litDirectionLocal.positionAngleDeg)}° depuis la verticale`
            : 'Les astres sont alignés. Le dessin ne donne pas de direction au bord clair.'}
        </span>}
      </div>
    </div>
  );
}

/**
 * Vue 2D combinée (schéma orbital + ciel depuis le site) prête immédiatement avant le GPU
 * et utilisée en mode 2D autonome ou en repli WebGPU.
 */
export function LunarDiagram2D({
  snapshot,
  selectedScale,
  showSkyPanel = true,
  hidePhaseSpoilers = false,
  compact = false,
  className,
}: {
  snapshot: WorldSnapshot;
  selectedScale: ScaleStratum;
  showSkyPanel?: boolean;
  hidePhaseSpoilers?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      data-testid="lunar-diagram-2d"
      className={cn(
        'grid grid-cols-1 gap-3',
        showSkyPanel && 'lg:grid-cols-5',
        className
      )}
    >
      <LunarOrbitalDiagram2D
        snapshot={snapshot}
        selectedScale={selectedScale}
        hidePhaseSpoilers={hidePhaseSpoilers}
        compact={compact}
        className={showSkyPanel ? 'lg:col-span-3' : undefined}
      />
      {showSkyPanel ? (
        <LunarSkyFromSite2D
          lunar={snapshot.lunar}
          site={snapshot.meta.site}
          revision={snapshot.meta.revision}
          compact={compact}
          className="lg:col-span-2"
        />
      ) : null}
    </div>
  );
}
