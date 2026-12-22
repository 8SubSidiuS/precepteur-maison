'use client';

import { LocalDatePending } from '../LocalDatePending';
import { useSearchParams } from 'next/navigation';
import { isPlanetId } from '@/engines/cosmos/labs/planets';
import { resolveObservatoireOrigin } from '../entryOrigin';
import { modelHref } from '../modelTopics';
import { usePlanetariumToday } from '../usePlanetariumToday';
import { useEffect, useId, useMemo, useState } from 'react';
import { GpuPlanetDiscs, type PlanetDisc } from './GpuPlanetDiscs';
import type { Vec3 } from '@/engines/cosmos/types';
import { scale3 } from '@/engines/cosmos/physics/ephemeris';
import {
  dateAtPlanetariumDay, getPlanetariumSource, getPlanetariumState, planetariumBodies, planetariumBodyIds,
  planetariumDayAtDate, planetariumDays, planetariumEnd, planetariumStart, projectPlanetariumPosition,
  type PlanetariumBody,
} from '@/engines/cosmos/labs/planetarium';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { formatSolarNumber, inSolarRange, SolarPreset, SolarSlider } from './solarControls';

const scales = {
  inner: { label: 'Planètes rocheuses et Cérès', edgeUa: 3.2, tickUa: 1 },
  planets: { label: 'Les huit planètes', edgeUa: 32, tickUa: 10 },
  all: { label: 'Avec les planètes naines', edgeUa: 103, tickUa: 25 },
} as const;
type Scale = keyof typeof scales;
const scaleIds = Object.keys(scales) as Scale[];

interface PlanetariumDraft {
  readonly automaticDay?: boolean;
  readonly version: 1;
  readonly day: number;
  readonly body: PlanetariumBody;
  readonly scale: Scale;
  readonly azimuth: number;
  readonly tilt: number;
}

const initialDraft: PlanetariumDraft = {
  version: 1, day: 193, automaticDay: true, body: 'earth', scale: 'planets', azimuth: 0, tilt: 0,
};

function isDraft(value: unknown): value is PlanetariumDraft {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PlanetariumDraft>;
  return item.version === 1 && inSolarRange(item.day, 0, planetariumDays) && Number.isInteger(item.day)
    && planetariumBodyIds.includes(item.body as PlanetariumBody) && scaleIds.includes(item.scale as Scale)
    && inSolarRange(item.azimuth, -180, 180) && inSolarRange(item.tilt, 0, 85);
}

function appearsAtScale(id: PlanetariumBody, scale: Scale) {
  if (scale === 'all') return true;
  const { group } = planetariumBodies[id];
  if (scale === 'planets') return group !== 'dwarf' || id === 'ceres';
  return group === 'inner' || group === 'origin' || id === 'ceres';
}

function scaleFor(body: PlanetariumBody, scale: Scale): Scale {
  if (appearsAtScale(body, scale)) return scale;
  return appearsAtScale(body, 'planets') ? 'planets' : 'all';
}

const WIDTH = 480;
const HEIGHT = 400;
const PLOT_RADIUS = 178;
const MID_X = WIDTH / 2;
const MID_Y = HEIGHT / 2;
const MARKER_RADIUS = 5;

const trajectories = new Map<PlanetariumBody, readonly Vec3[]>();
function trajectory(id: PlanetariumBody) {
  const cached = trajectories.get(id);
  if (cached) return cached;
  const sample = Array.from({ length: planetariumDays + 1 }, (_, day) => getPlanetariumState(id, day, 'UTC').positionUa);
  trajectories.set(id, sample);
  return sample;
}

function encodedPoints(points: readonly Vec3[], project: (point: Vec3) => Vec3) {
  return points.map((point) => {
    const [x, y] = project(point);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

function PlanetariumPlot({ draft, onSelect, previousDay }: {
  readonly draft: PlanetariumDraft;
  readonly previousDay?: number;
  readonly onSelect: (id: PlanetariumBody) => void;
}) {
  const chartTitle = useId();
  const clipId = useId();
  const gridDescription = useId();
  const scale = scales[draft.scale];
  const pixelsPerUa = PLOT_RADIUS / scale.edgeUa;
  const visible = useMemo(() => planetariumBodyIds.filter((id) => appearsAtScale(id, draft.scale)), [draft.scale]);
  const project = useMemo(() => (point: Vec3): Vec3 => {
    const [x, y, depth] = projectPlanetariumPosition(point, draft.azimuth, draft.tilt);
    return [MID_X + x * pixelsPerUa, MID_Y - y * pixelsPerUa, depth];
  }, [draft.azimuth, draft.tilt, pixelsPerUa]);
  const plotData = useMemo(() => ({
    paths: new Map(visible.filter((id) => id !== 'sun').map((id) => [id, encodedPoints(trajectory(id), project)])),
    circles: Array.from({ length: Math.floor(scale.edgeUa / scale.tickUa) }, (_, index) => {
      const radius = (index + 1) * scale.tickUa;
      const ring: Vec3[] = Array.from({ length: 73 }, (_, sample) => {
        const angle = sample * Math.PI / 36;
        return [radius * Math.cos(angle), radius * Math.sin(angle), 0];
      });
      return { radius, points: encodedPoints(ring, project) };
    }),
    axes: (['X', 'Y'] as const).map((axis) => {
      const endpoint: Vec3 = axis === 'X' ? [scale.edgeUa, 0, 0] : [0, scale.edgeUa, 0];
      return { axis, positive: project(endpoint), negative: project(scale3(endpoint, -1)) };
    }),
  }), [visible, project, scale]);
  const [gpuReady, setGpuReady] = useState(false);
  const markers = useMemo(() => visible.map((id) => {
    const position = getPlanetariumState(id, draft.day, 'UTC').positionUa;
    return { id, point: project(position), direction: projectPlanetariumPosition(position, draft.azimuth, draft.tilt) };
  }).sort((a, b) => a.point[2] - b.point[2]), [visible, draft.day, draft.azimuth, draft.tilt, project]);
  const discs = useMemo(() => markers.map(({ id, point, direction }): PlanetDisc => {
    const norm = Math.hypot(...direction);
    return { center: [point[0], point[1]], radius: id === 'sun' ? 7 : MARKER_RADIUS,
      color: planetariumBodies[id].color, emissive: id === 'sun',
      sunlight: norm > 0 ? [-direction[0] / norm, -direction[1] / norm, -direction[2] / norm] : [0, 0, 1] };
  }), [markers]);
  const previous = previousDay === undefined ? null : project(getPlanetariumState(draft.body, previousDay, 'UTC').positionUa);
  const selected = markers.find(({ id }) => id === draft.body);
  return (
    <div data-renderer={gpuReady ? 'webgpu' : 'svg'} data-testid="planetarium-chart" className="relative overflow-hidden rounded-2xl">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block w-full rounded-2xl bg-[#080f21]" role="group"
      aria-labelledby={chartTitle} aria-describedby={gridDescription}>
      <title id={chartTitle}>Positions des astres autour du Soleil</title>
      <desc id={gridDescription}>Le Soleil est au centre. Les points indiquent où se trouvent les astres à la date choisie. Les cercles du quadrillage sont espacés de {scale.tickUa} UA. Chaque astre visible peut être sélectionné.</desc>
      <defs>
        <clipPath id={clipId}><rect x="20" y="13" width={WIDTH - 40} height={HEIGHT - 26} rx="8" /></clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {plotData.circles.map(({ points, radius }) => (
          <polyline key={radius} points={points} stroke="#314269" strokeDasharray="3 4" fill="none" />
        ))}
        {plotData.axes.map(({ axis, positive: [x, y], negative: [nx, ny] }) => (
          <g key={axis} aria-hidden="true">
            <line x1={nx} x2={x} y1={ny} y2={y} stroke="#415378" />
            <text x={Math.min(WIDTH - 42, Math.max(25, x + 4))} y={Math.min(HEIGHT - 20, Math.max(30, y - 4))}
              fill="#aabbd5" fontSize="12">+{axis}</text>
          </g>
        ))}
        {[...plotData.paths].map(([id, points]) => (
          <polyline key={id} points={points} fill="none" stroke={planetariumBodies[id].color}
            strokeWidth={id === draft.body ? 2 : 1.25} opacity={id === draft.body ? 0.85 : 0.35} />
        ))}
        {selected && selected.id !== 'sun' && <line x1={MID_X} y1={MID_Y} x2={selected.point[0]} y2={selected.point[1]}
          stroke="#ffdf99" strokeDasharray="6 4" strokeWidth="2" pointerEvents="none" />}
        {markers.map(({ id, point: [x, y] }) => (
          <g key={id} transform={`translate(${x}, ${y})`} role="button" aria-label={`Sélectionner ${planetariumBodies[id].name}`}
            aria-pressed={id === draft.body} tabIndex={0} className="group cursor-pointer outline-none"
            onClick={() => onSelect(id)}
            onKeyDown={(event) => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault();
                onSelect(id);
              }
            }}>
            <circle r="22" fill="transparent" />
            <circle r="11" fill="none" stroke="#f8fafc"
              className={id === draft.body ? undefined : 'opacity-0 group-focus-visible:opacity-100 group-hover:opacity-100'} />
            <circle opacity={gpuReady ? 0 : 1} r={id === 'sun' ? 7 : MARKER_RADIUS} fill={planetariumBodies[id].color} stroke="#080f21" strokeWidth="1.25" />
          </g>
        ))}
        {previous && <circle cx={previous[0]} cy={previous[1]} r="14" fill="none" stroke="#ffcf8a" strokeWidth="3" strokeDasharray="3 3"><title>Place au début de la comparaison</title></circle>}
        {selected && (
          <text x={selected.point[0] + (selected.point[0] > MID_X ? -16 : 16)}
            y={selected.point[1] > 32 ? selected.point[1] - 14 : selected.point[1] + 23}
            textAnchor={selected.point[0] > MID_X ? 'end' : 'start'}
            className="pointer-events-none" fill="#f8fafc" stroke="#080f21" paintOrder="stroke" strokeWidth="4"
            fontSize="14" fontWeight="600" aria-hidden="true">{planetariumBodies[draft.body].name}</text>
        )}
      </g>
      <g aria-hidden="true" fill="#cbd5e1" stroke="#cbd5e1" strokeWidth="1">
        <path d={`M28,383 v-6 m0,3 h${scale.tickUa * pixelsPerUa} m0,-3 v6`} fill="none" />
        <text x={38 + scale.tickUa * pixelsPerUa} y="384" stroke="none" fontSize="12">{scale.tickUa} UA (1 UA = distance Terre–Soleil)</text>
      </g>
    </svg>
      <GpuPlanetDiscs discs={discs} width={WIDTH} height={HEIGHT} onReady={setGpuReady} />
    </div>
  );
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
/** « la Terre », « le Soleil », mais « Mars » : le nom d’un astre au milieu d’une phrase. */
const inSentence = (body: PlanetariumBody) =>
  body === 'earth' ? 'la Terre' : body === 'sun' ? 'le Soleil' : planetariumBodies[body].name;
const fieldStyle = 'min-h-11 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-slate-100 [color-scheme:dark]';

export function Planetarium({ selectedPlanet, onSelectPlanet }: {
  readonly selectedPlanet?: string;
  readonly onSelectPlanet?: (id: string) => void;
} = {}) {
  const origin = resolveObservatoireOrigin(useSearchParams()?.get('depuis')).origin;
  const currentDateId = useId();
  const [departure, setDeparture] = useState<{ day: number; body: PlanetariumBody } | null>(null);
  const today = usePlanetariumToday();
  const [saved, setDraft] = useToolDraft('cosmos/solaire/v1/planetarium', initialDraft, isDraft);
  const automatic = saved.automaticDay ?? (saved.day === initialDraft.day);
  useEffect(() => {
    const body = planetariumBodyIds.find((id) => id === selectedPlanet);
    if (body) setDraft((current) => ({ ...current, body, scale: scaleFor(body, current.scale) }));
  }, [selectedPlanet, setDraft]);
  if (automatic && !today) return <LocalDatePending />;
  const draft = { ...saved, day: automatic && today ? today.day : saved.day };
  const state = getPlanetariumState(draft.body, draft.day, 'UTC');
  const source = getPlanetariumSource(draft.body);
  const dateIso = dateAtPlanetariumDay(draft.day);
  const dateLabel = dateFmt.format(new Date(`${dateIso}T00:00:00Z`));
  // Près de la fin des données, le bouton recule : la consigne cite toujours le bouton affiché.
  const jumpDays = draft.day + 30 <= planetariumDays ? 30 : -30;
  const jumpLabel = jumpDays > 0 ? 'Avancer de 30 jours' : 'Reculer de 30 jours';

  function update(patch: Partial<PlanetariumDraft>) {
    setDraft((current) => ({ ...current, ...patch, ...(patch.day !== undefined ? { automaticDay: false } : {}) }));
  }

  function select(body: PlanetariumBody) {
    update({ body, scale: scaleFor(body, draft.scale) });
    onSelectPlanet?.(body);
  }

  function changeScale(scale: Scale) {
    const body = appearsAtScale(draft.body, scale) ? draft.body : 'earth';
    update({ scale, body });
    if (body !== draft.body) onSelectPlanet?.(body);
  }

  return (
    <section aria-label="Planétarium" className="grid min-w-0 gap-3 rounded-2xl bg-slate-900 p-3 text-slate-100 sm:p-4">
      <div className="grid gap-1">
        <h2 id="carte-planetes" tabIndex={-1} className="cosmos-anchor text-xl font-semibold">Où sont les planètes ?</h2>
        <p className="text-sm text-slate-300">Choisis une planète, puis appuie sur « {jumpLabel} ». Le cercle en pointillés marque sa place de départ. Le nom de la planète montre où elle est arrivée.</p>
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(15rem,1fr)]">
        <div className="grid content-start gap-2">
          <PlanetariumPlot draft={draft} onSelect={select} previousDay={departure?.body === draft.body ? departure.day : undefined} />
          {(isPlanetId(draft.body)||draft.body==='sun') && <a className="inline-flex min-h-11 w-fit items-center rounded-lg border border-amber-200/60 px-3 py-2 text-sm text-amber-100" href={modelHref(origin,'vol-planetaire')+(draft.body==='sun'?'&astre=':'&planete=')+draft.body+'&date='+(automatic ? 'auto' : dateIso)}>Explorer {inSentence(draft.body)} en vol libre →</a>}
          {draft.body !== 'sun' && <div className="grid justify-items-start gap-2">
            <SolarPreset onClick={() => {
              setDeparture({ day: draft.day, body: draft.body });
              update({ day: draft.day + jumpDays, scale: scaleFor(draft.body, 'inner') });
            }}>{jumpLabel}</SolarPreset>
            {departure?.body === draft.body && <p role="status" className="text-sm">Le cercle garde la place du {dateFmt.format(new Date(dateAtPlanetariumDay(departure.day) + 'T00:00:00Z'))}.
              {' '}Le {dateLabel}, {inSentence(draft.body)} est au point qui porte son nom. Cet astre avance grâce à son élan. L’attraction du Soleil courbe son chemin.</p>}
          </div>}
          <p className="text-xs text-slate-300">Les traits montrent le chemin des astres pendant un an. Leurs points sont grossis pour que tu les retrouves. Pour lire les distances, prends la Terre comme repère : 1 UA correspond à sa distance moyenne au Soleil.</p>
        </div>
        <div className="grid content-start gap-3">
          <div className="grid gap-1">
            <label className="text-sm font-medium" htmlFor={currentDateId}>Date de la carte</label>
            <input id={currentDateId} type="date" min={planetariumStart} max={planetariumEnd} value={dateIso} className={fieldStyle}
              onChange={(event) => {
                const day = planetariumDayAtDate(event.currentTarget.value);
                if (day !== null) update({ day });
              }} />
            <input aria-label="Parcourir les dates" aria-valuetext={dateLabel} type="range" min={0}
              max={planetariumDays} value={draft.day} className="min-h-11 w-full cursor-pointer accent-cyan-400"
              onChange={(event) => update({ day: event.currentTarget.valueAsNumber })} />
            <p className="text-sm" aria-live="polite">{dateLabel}</p>
            {automatic && today?.notice && <p className="text-sm">{today.notice}</p>}
            {!automatic && <button type="button" className="min-h-11 w-fit px-2 text-left underline" onClick={() => update({ automaticDay: true })}>Revenir à aujourd’hui</button>}
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Échelle de la carte">
            {scaleIds.map((scale) => (
              <SolarPreset key={scale} pressed={draft.scale === scale}
                onClick={() => changeScale(scale)}>
                {scales[scale].label}
              </SolarPreset>
            ))}
          </div>
          <p className="text-xs text-slate-300">Une planète naine est ronde et tourne autour du Soleil, mais elle partage son chemin avec d’autres astres. Cérès et Pluton sont des planètes naines.</p>
          <div className="grid gap-2">
            <SolarSlider label="Tourner la carte" hint="Fais pivoter la carte comme une feuille sur la table. La date reste la même." value={draft.azimuth} min={-180} max={180} unit="°" onChange={(azimuth) => update({ azimuth })} />
            <SolarSlider label="Inclinaison de la vue" hint="Regarde les chemins de côté. Ils paraissent plus plats. Reviens à la vue de dessus pour retrouver leur forme." value={draft.tilt} min={0} max={85} unit="°" onChange={(tilt) => update({ tilt })} />
            {(draft.tilt !== 0 || draft.azimuth !== 0) && <div><SolarPreset onClick={() => update({ tilt: 0, azimuth: 0 })}>Revenir à la vue de dessus</SolarPreset></div>}
          </div>
          <label className="grid gap-1 text-sm font-medium">
            Astre sélectionné
            <select value={draft.body} className={fieldStyle} onChange={(event) => select(event.currentTarget.value as PlanetariumBody)}>
              {planetariumBodyIds.map((id) => <option key={id} value={id}>{planetariumBodies[id].name}</option>)}
            </select>
          </label>
          <dl className="grid grid-cols-2 gap-2 rounded-xl border border-slate-600 bg-slate-950 p-3 text-sm" aria-live="polite">
            <div><dt className="text-slate-300">Distance au Soleil</dt><dd className="font-semibold tabular-nums">{formatSolarNumber(state.distanceUa, 2)} UA</dd></div>
            <div><dt className="text-slate-300">Vitesse par rapport au Soleil</dt><dd className="font-semibold tabular-nums">{formatSolarNumber(state.speedKmPerS, 1)} km/s</dd></div>
          </dl>
        </div>
      </div>
      <details className="rounded-xl border border-slate-600 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Comment lire la carte ?</summary>
        <p>Le Soleil est au centre de la carte. Une unité astronomique (UA) correspond à la distance moyenne entre la Terre et le Soleil.</p>
        <details><summary>Que veulent dire +X, +Y et +Z ?</summary><p className="mt-2">La Terre tourne autour du Soleil sur une surface plate imaginaire. +X et +Y sont deux directions de cette surface. +X va vers le point du ciel où l’on voit le Soleil à l’équinoxe de mars. +Z monte tout droit au-dessus, du côté du nord. Les astronomes appellent ce repère « écliptique J2000 », car il est réglé sur l’année 2000. Une UA vaut environ 150 millions de kilomètres.</p>
        <p className="mt-2">Les places et les vitesses viennent d’Horizons, un service de la NASA qui calcule la position des astres. Il donne une position tous les un à cinq jours, selon l’astre. Notre calcul complète entre deux positions. La carte montre les astres à minuit, heure mondiale (UTC), à la date choisie.</p>
        <p className="mt-2">Astre choisi dans Horizons : {source.target}. Calcul utilisé : {source.kernel}. <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer" className="underline decoration-cyan-400 underline-offset-2">Voir le site d’Horizons (NASA)</a></p></details>
      </details>
    </section>
  );
}
