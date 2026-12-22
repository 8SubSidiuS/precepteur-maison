'use client';

import { useId } from 'react';
import type { LunarEclipseObservables, LunarPhaseObservables } from '@/engines/cosmos/types';
import { PictureCompare } from './DiscoveryCompare';
import {
  computeSolarEclipseDiscLayout,
  formatLunarEclipsePhaseFr,
  formatSolarEclipseKindFr,
} from './EclipseDiagram2D';
import type { ComparisonVignetteData, SolarEclipseVignetteData } from './GuidedLabPanel';
import { buildIlluminatedDiscPath, litDirectionToSvgRotationDeg, projectLunarOrbit } from './LunarDiagram2D';
import { LunarEclipseDisc } from './LunarEclipseDisc';
import { LunarSurface2D } from './LunarSurface2D';
import { DiagramSun, MoonLight, PaintedBody, SpaceWash } from './SkyPainting';
import { formatAngleDegFr, formatDurationSecFr, formatObscurationPercentFr, formatPhasePercentFr } from './formatTime';

type View = ComparisonVignetteData | SolarEclipseVignetteData;

function localStamp(view: View) {
  if (!view.utcIso) return view.subtitle;
  return new Date(view.utcIso).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: view.site.timeZone,
  });
}

/** A close-up of the phase, including when it is below the local horizon. */
export function MoonPortrait({
  lunar,
  eclipse,
  enlarged = false,
}: {
  lunar: LunarPhaseObservables;
  eclipse?: LunarEclipseObservables | null;
  enlarged?: boolean;
}) {
  const radius = 52;
  const direction = lunar.litDirectionLocal;
  const phase = eclipse ? formatLunarEclipsePhaseFr(eclipse.phase) : lunar.calendarPhaseNameFr;
  const hint = eclipse
    ? formatObscurationPercentFr(eclipse.umbralObscuration) + ' dans l’ombre de la Terre'
    : formatPhasePercentFr(lunar.illuminatedFraction) + ' du disque éclairé';
  return (
    <svg
      className="guided-disc"
      viewBox="0 0 170 130"
      role="img"
      aria-label={phase + '. ' + hint}
      data-angle={litDirectionToSvgRotationDeg(direction).toFixed(2)}
      data-fraction={lunar.illuminatedFraction}
    >
      <SpaceWash width={170} height={130} />
      <g transform="translate(85 65)">
        <circle r={radius} stroke="#899fba" strokeOpacity=".36" strokeWidth=".8" fill="#121c2c" />
        {eclipse ? (
          <LunarEclipseDisc moon={eclipse} lunar={lunar} radius={radius} />
        ) : (
          <>
            <MoonLight
              d={buildIlluminatedDiscPath(lunar.illuminatedFraction, radius)}
              rotation={litDirectionToSvgRotationDeg(direction)}
              r={radius}
            />
            <LunarSurface2D
              lunar={lunar}
              direction={direction}
              radius={radius}
              resolution={enlarged ? 392 : 196}
              instantPreviewResolution={72}
            />
          </>
        )}
      </g>
    </svg>
  );
}

/** Filtered view. The Sun and the foreground silhouette always use the local
 * angular radii and separation. Only the coronal texture is illustrative. */
function SolarPortrait({ view }: { view: SolarEclipseVignetteData }) {
  const mask = useId();
  const eclipse = view.solarEclipse;
  const r = 43;
  const moon = computeSolarEclipseDiscLayout(eclipse, r);
  const total = eclipse.kind === 'total';
  return (
    <svg
      className="guided-disc"
      viewBox="-85 -65 170 130"
      role="img"
      aria-label={
        formatSolarEclipseKindFr(eclipse.kind) +
        '. ' +
        formatObscurationPercentFr(eclipse.obscuration) +
        ' du disque caché.'
      }
    >
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="-85" y="-65" width="170" height="130">
          <rect x="-85" y="-65" width="170" height="130" fill="white" />
          <circle cx={moon.moonDxPx} cy={moon.moonDyPx} r={moon.moonRadiusPx} fill="black" />
        </mask>
      </defs>
      <rect x="-85" y="-65" width="170" height="130" fill="#030609" />
      <g mask={eclipse.kind === 'none' ? undefined : `url(#${mask})`}>
        {total && (
          <g fill="none" stroke="#fff1d4">
            <circle r={r*1.12} opacity=".82" strokeWidth={r*.18}/>
            <circle r={r*1.32} opacity=".25" strokeWidth={r*.26}/>
            <circle r={r*1.7} opacity=".1" strokeWidth={r*.5}/>
          </g>
        )}
        <PaintedBody body="sun" r={r} />
        <circle r={r} fill="#fff3ca" opacity=".52" />
      </g>
    </svg>
  );
}

function portrait(view: View, enlarged: boolean) {
  return 'lunar' in view ? (
    <MoonPortrait lunar={view.lunar} enlarged={enlarged} />
  ) : (
    <SolarPortrait view={view} />
  );
}

function caption(view: View) {
  if ('lunar' in view) {
    return view.lunar.topocentric.discHorizonStatus === 'below'
      ? 'Sous l’horizon'
      : formatPhasePercentFr(view.lunar.illuminatedFraction) + ' éclairés';
  }
  return formatSolarEclipseKindFr(view.solarEclipse.kind);
}

// Two local verticals on one degree scale, from the horizon to the zenith.
function SkyHeights({ views }: { views: [ComparisonVignetteData, ComparisonVignetteData] }) {
  const gradient = useId();
  return (
    <figure className="guided-heights" data-testid="guided-local-heights">
      <figcaption>Hauteur de la Lune au-dessus de l’horizon</figcaption>
      <svg viewBox="0 0 320 106" role="img" aria-label={views.map(({ site, lunar }) =>
        site.nameFr + ' ' + formatAngleDegFr(lunar.topocentric.altitudeDeg)
      ).join(', ')}>
        <defs>
          <linearGradient id={gradient} x2="0" y2="1">
            <stop stopColor="#102036" />
            <stop offset=".78" stopColor="#32577a" />
            <stop offset="1" stopColor="#9b7464" />
          </linearGradient>
        </defs>
        <rect width="320" height="82" fill={`url(#${gradient})`} />
        <path d="M0 82H320" stroke="#ffe1ab" />
        {views.map(({ site, lunar }, i) => {
          const altitude = lunar.topocentric.altitudeDeg;
          const y = 82 - (Math.max(0, altitude) / 90) * 72;
          return (
            <g key={site.id} transform={`translate(${80 + i * 160} 0)`} data-altitude={altitude}>
              {altitude >= 0 && (
                <>
                  <path d={`M0 82V${y}`} stroke="#fff4dd" strokeDasharray="2 3" />
                  <circle cy={y} r="5" fill="#ffe1ab" />
                </>
              )}
              <text y="99" textAnchor="middle" fill="#fff" fontSize="13">
                {site.nameFr} · {formatAngleDegFr(altitude)}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function GuidedSkyPair({
  views,
  prompt,
  young,
}: {
  views: [View, View];
  prompt: string;
  young: boolean;
}) {
  const labels = views.map((v) => v.site.nameFr + ' · ' + localStamp(v)) as [string, string];
  return (
    <div className="guided-sky-pair">
      <div className="guided-sky-frames">
        {views.map((view, i) => {
          const id =
            'lunar' in view
              ? i
                ? 'comparison-vignette-right'
                : 'comparison-vignette-left'
              : 'eclipse-comparison-' + view.site.id;
          return (
            <figure key={view.site.id} data-testid={id}>
              <figcaption>
                <strong>{view.site.nameFr}</strong>
                <time dateTime={view.utcIso}>{localStamp(view)}</time>
              </figcaption>
              {portrait(view, false)}
              <div className="guided-sky-reading">
                {caption(view)}
                {'solarEclipse' in view && !young && (
                  <span>
                    {view.solarEclipse.kind === 'total' &&
                    view.totalityDurationSec != null &&
                    view.totalityDurationSec > 0
                      ? formatDurationSecFr(view.totalityDurationSec) + ' de totalité'
                      : formatObscurationPercentFr(view.maxObscuration ?? view.solarEclipse.obscuration) +
                        ' cachés'}
                  </span>
                )}
              </div>
            </figure>
          );
        })}
      </div>
      {'lunar' in views[0] && 'lunar' in views[1] && views[0].utcIso && views[0].utcIso === views[1].utcIso && (
        <SkyHeights views={[views[0], views[1]]} />
      )}
      <PictureCompare
        prompt={prompt}
        labels={labels}
        action="Agrandir les deux vues"
        renderView={(i) => (
          <div className="guided-zoom-frame">
            {portrait(views[i], true)}
            <p>{caption(views[i])}</p>
          </div>
        )}
      />
      {!young && (
        <details className="guided-sky-measures">
          <summary>Les mesures</summary>
          {views.map((view) => {
            const position = 'lunar' in view ? view.lunar.topocentric : view.sunTopocentric;
            return (
              <p key={view.site.id}>
                <strong>{view.site.nameFr}</strong> · {view.subtitle}
                {position && (
                  <>
                    {' '}
                    · Hauteur {formatAngleDegFr(position.altitudeDeg)} · Boussole{' '}
                    {Math.round(position.azimuthDeg) % 360}°
                  </>
                )}
              </p>
            );
          })}
        </details>
      )}
    </div>
  );
}

/** One reference frame per observation, each aligned with sunlight from the left. */
export function GuidedMoonOrbit({
  left,
  right,
  same,
}: {
  left: ComparisonVignetteData;
  right: ComparisonVignetteData;
  same: boolean;
}) {
  const title = same ? 'Deux villes, une seule Lune' : 'La même Lune, à deux dates';
  const views = same ? [left] : [left, right];
  const earthX = 189,
    earthY = 104,
    distance = 72;
  return (
    <figure className="guided-orbit" data-testid="guided-moon-orbit">
      <figcaption>{title}</figcaption>
      <svg
        viewBox="0 0 345 208"
        role="img"
        aria-label={
          same
            ? 'Paris et León sont sur la même Terre, face à la même Lune.'
            : 'Vue de dessus. Aux deux dates, la Lune est de part et d’autre de la Terre. Le Soleil éclaire sa moitié gauche sur le dessin.'
        }
      >
        <SpaceWash width={345} height={208} />
        <circle cx={earthX} cy={earthY} r={distance} stroke="#90a5bc" strokeDasharray="3 4" fill="none" />
        <DiagramSun x={40} y={earthY} r={22} />
        <text x="40" y="144" textAnchor="middle" fill="#ffe2a8">
          Soleil
        </text>
        {[-1, 0, 1].map((n) => (
          <path
            key={n}
            d={`M75 ${earthY + n * 66}h56m-7 -4 7 4-7 4`}
            stroke="#ffdf94"
            strokeWidth="2"
            fill="none"
          />
        ))}
        {views.map(({ lunar, site, utcIso, subtitle }, i) => {
          const [sx, sy] = lunar.sunDirectionEcliptic2D;
          const { x, y } = projectLunarOrbit(lunar, Math.atan2(sy, sx), earthX, earthY, distance);
          const label = same
            ? 'Lune'
            : utcIso
              ? new Date(utcIso).toLocaleDateString('fr-FR', {
                  day: 'numeric',
                  month: 'long',
                  timeZone: site.timeZone,
                })
              : subtitle;
          return (
            <g key={site.id} data-orbit-day={utcIso}>
              <line
                x1={earthX}
                y1={earthY}
                x2={x}
                y2={y}
                stroke={i ? '#99eae4' : '#ffdf9a'}
                strokeWidth="2.2"
                strokeDasharray="4 3"
              />
              <g transform={`translate(${x} ${y})`}>
                <circle r="15" fill="#142137" stroke={i ? '#99eae4' : '#ffdf9a'} strokeWidth="1.5" />
                <MoonLight d={buildIlluminatedDiscPath(0.5, 15)} rotation={180} r={15} />
                <text x="24" y="5" fill={i ? '#99eae4' : '#ffdf9a'}>
                  {label}
                </text>
              </g>
            </g>
          );
        })}
        <PaintedBody x={earthX} y={earthY} r={24} body="earth" />
        <path d={`M${earthX} ${earthY - 24}a24 24 0 0 1 0 48Z`} fill="#030610" opacity=".64" />
        <text x="222" y="109" fill="#fff">
          Terre
        </text>
      </svg>
      <p>
        {same
          ? 'Les deux villes regardent la Lune au même instant.'
          : 'Le Soleil est à gauche sur les deux vues. Pour chaque date, suis le trait depuis la Terre.'}{' '}
        Les tailles et les distances sont simplifiées.
      </p>
    </figure>
  );
}
