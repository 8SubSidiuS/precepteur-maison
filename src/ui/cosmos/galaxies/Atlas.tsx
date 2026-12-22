'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { computeRteOffset } from '@/engines/cosmos/physics/frames';
import { MOON_MEAN_RADIUS_M } from '@/engines/cosmos/physics/constants';
import type { HierarchicalPosition, Vec3 } from '@/engines/cosmos/types';
import {
  atlasBodies, atlasCamera, atlasGalaxies, atlasMoon, atlasProject, atlasReferencePosition, atlasReferences, atlasRelative,
  atlasSources, atlasStops, atlasZoomMax, clamp, createAtlasHierarchy, describeAtlasDistance, galaxyOrigin,
  type AtlasGalaxyId, type AtlasReference, type AtlasStart,
} from '@/engines/cosmos/galaxies/atlas';
import { andromedaDiskReference, type AtlasQuality } from '@/engines/cosmos/galaxies/atlas-populations';
import { ExploreEarthLink } from '../ExploreEarthLink';
import { SkyMapGestures } from '../SkyMapGestures';
import { AtlasSurface } from './AtlasSurface';
import { atlasStarCatalogueSource } from '@/engines/cosmos/galaxies/atlas-stars';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ReadingPace, useReadingPace } from '../SkyPlayback';

type Target = 'moon' | 'earth' | 'sun' | AtlasGalaxyId;
interface AtlasView {
  zoom: number;
  azimuth: number;
  elevation: number;
  reference: AtlasReference;
  target: Target;
  quality: AtlasQuality;
  dust: boolean;
  trace: boolean;
}

export interface GalaxyAtlasProps {
  startAt?: AtlasStart;
  initialDistanceM?: number;
  solarPositionsM?: Readonly<Record<string, Vec3>>;
  force2D?: boolean;
  flightHref?: string;
}

const storageKey = 'cosmos/galaxies/v1/atlas/libre';
const initial: AtlasView = { zoom: 0, azimuth: 0, elevation: 0, reference: 'moon', target: 'moon', quality: 'standard', dust: true, trace: true };

const targetNames = {
  ...Object.fromEntries(atlasBodies.map(({ id, name }) => [id, name])),
  ...Object.fromEntries(atlasGalaxies.map(({ id, name }) => [id, name])),
  // La Lune et le Soleil sont dans la Voie lactée : on mesure jusqu’à son centre.
  'milky-way': 'Centre de la Voie lactée',
} as Record<Target, string>;
const markerNames: Partial<Record<Target, string>> = {
  'milky-way': 'Voie lactée', lmc: 'Grand Nuage', smc: 'Petit Nuage', sagittarius: 'Naine du Sagittaire', m31: 'M31 · Andromède', m33: 'M33 · Triangle',
};

/** Le nom avec son article, pour une phrase : « la Lune », « le Soleil ». Andromède et Segue 1 n'en prennent pas. */
const inSentence = (id: Target) => ({
  moon: 'la Lune', earth: 'la Terre', sun: 'le Soleil', 'milky-way': 'le centre de la Voie lactée', m33: 'la galaxie du Triangle (M33)',
  lmc: 'le Grand Nuage de Magellan', smc: 'le Petit Nuage de Magellan', sagittarius: 'la naine du Sagittaire',
} as Partial<Record<Target, string>>)[id] ?? targetNames[id];

type Marker = { id: Target; p: { x: number; y: number } };
function layoutMarkers(markers: readonly Marker[], width: number, height: number) {
  const boxes: Array<Marker & { name: string; left: number; top: number; width: number }> = [];
  for (const marker of markers) {
    const { id, p: { x, y } } = marker;
    const name = markerNames[id] ?? targetNames[id];
    const labelWidth = Math.ceil(name.length * 7.2 + 18);
    const labelHeight = 32;
    const options: Array<[number, number]> = [
      [x + 10, y - 16], [x - labelWidth - 10, y - 16],
      [x + 10, y - 48], [x - labelWidth - 10, y - 48],
      [x + 10, y + 14], [x - labelWidth - 10, y + 14],
      [x + 14, y - 80], [x - labelWidth - 14, y - 80],
      [x + 14, y + 46], [x - labelWidth - 14, y + 46],
    ];
    const place = options.find(([left, top]) =>
      left >= 6 && left + labelWidth <= width - 6 && top >= 8 && top + labelHeight <= height - 16
      && !boxes.some((box) => left < box.left + box.width + 4 && left + labelWidth + 4 > box.left
        && top < box.top + labelHeight + 4 && top + labelHeight + 4 > box.top)
      && !markers.some(({ p }) => p.x >= left - 2 && p.x <= left + labelWidth + 2
        && p.y >= top - 2 && p.y <= top + labelHeight + 2));
    if (place) boxes.push({ ...marker, name, left: place[0], top: place[1], width: labelWidth });
  }
  return boxes;
}

const targetPosition = (target: Target): HierarchicalPosition => target === 'moon' || target === 'earth' || target === 'sun'
  ? { frame: 'body', anchorId: target, localPosM: [0, 0, 0] } : galaxyOrigin(target);

function isAtlasView(value: unknown): value is AtlasView {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<AtlasView>;
  return typeof data.zoom === 'number' && data.zoom >= 0 && data.zoom <= atlasZoomMax
    && typeof data.azimuth === 'number' && Math.abs(data.azimuth) <= 1.25
    && typeof data.elevation === 'number' && Math.abs(data.elevation) <= 0.95
    && typeof data.reference === 'string' && Object.hasOwn(atlasReferences, data.reference)
    && typeof data.target === 'string' && Object.hasOwn(targetNames, data.target)
    && (data.quality === 'standard' || data.quality === 'detailed')
    && typeof data.dust === 'boolean' && typeof data.trace === 'boolean';
}

function setupAtlas(startAt?: AtlasStart, initialDistanceM?: number): AtlasView {
  if (initialDistanceM && Number.isFinite(initialDistanceM)) {
    const zoom = clamp(Math.log10(Math.max(initialDistanceM, 10_000) / 10_000), 0, atlasZoomMax);
    return { ...initial, zoom, reference: zoom >= 6.7 ? 'sun' : 'moon', target: zoom >= 6.7 ? 'earth' : 'moon' };
  }
  if (startAt === 'milky-way') return { ...initial, zoom: atlasStops[3].zoom, reference: 'sun', target: 'milky-way' };
  if (startAt === 'local-group') return { ...initial, zoom: atlasZoomMax, reference: 'milky-way', target: 'm31' };
  return initial;
}

const initialDraft = setupAtlas('milky-way');
type CameraView = Pick<AtlasView, 'zoom' | 'azimuth' | 'elevation'>;

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300';
const button = `min-h-11 rounded-lg border border-slate-600/70 bg-slate-900/80 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 ${focus}`;
const label = 'text-xs font-semibold uppercase tracking-[0.14em] text-slate-400';
const input = `min-h-11 min-w-0 w-full rounded-lg border border-slate-600/70 bg-[#151e32] px-2.5 text-sm text-slate-100 ${focus}`;

export function GalaxyAtlas(props: GalaxyAtlasProps) {
  const profile = useFamilyStore((state) => state.activeProfileId);
  return <AtlasSession key={`${profile}:${props.startAt ?? 'standalone'}:${props.initialDistanceM ?? ''}`} {...props} />;
}

function AtlasSession({ startAt, initialDistanceM, solarPositionsM, force2D, flightHref }: GalaxyAtlasProps) {
  const [draft, setDraft] = useToolDraft(storageKey, initialDraft, isAtlasView);
  const [excursion, setExcursion] = useState(() => setupAtlas(startAt, initialDistanceM));
  const [destination, setDestination] = useState<(typeof atlasStops)[number] | null>(null);
  const [preview, setPreview] = useState<CameraView>();
  const currentPreview = useRef<CameraView | undefined>(undefined);
  const [size, setSize] = useState({ width: 900, height: 460 });
  const scene = useRef<HTMLDivElement>(null);
  const animation = useRef<number>(0);
  const standalone = startAt === undefined && initialDistanceM === undefined;
  const base = standalone ? draft : excursion;
  const view = preview ? { ...base, ...preview } : base;
  const setView = standalone ? setDraft : setExcursion;
  const playing = preview !== undefined;
  const reading = useReadingPace();
  const speed = useRef(1);
  useEffect(() => { speed.current = reading.pace === 'slow' ? 0.5 : 1; }, [reading.pace]);
  const hierarchy = useMemo(() => createAtlasHierarchy(solarPositionsM), [solarPositionsM]);
  const camera = useMemo(() => atlasCamera(view.zoom, hierarchy, view.azimuth, view.elevation), [view.zoom, hierarchy, view.azimuth, view.elevation]);
  const referencePosition = atlasReferencePosition(view.reference, hierarchy);
  const target = targetPosition(view.target);
  const separation = computeRteOffset(referencePosition, target, hierarchy).distanceM;
  const cameraToMoon = computeRteOffset(camera.eye, atlasMoon, hierarchy).distanceM - MOON_MEAN_RADIUS_M;
  const viewScale = describeAtlasDistance(camera.scaleM);
  const sector = atlasStops.reduce<(typeof atlasStops)[number]>((closest, item) => Math.abs(item.zoom - view.zoom) < Math.abs(closest.zoom - view.zoom) ? item : closest, atlasStops[0]);

  const cancelTravel = useCallback((save = true, keepDestination = false) => {
    if (!keepDestination) setDestination(null);
    cancelAnimationFrame(animation.current);
    animation.current = 0;
    const current = currentPreview.current;
    if (!current) return;
    if (save) setView((state) => ({ ...state, ...current }));
    currentPreview.current = undefined;
    setPreview(undefined);
  }, [setView]);
  useEffect(() => () => cancelAnimationFrame(animation.current), []);
  useEffect(() => {
    const viewport = scene.current;
    if (!viewport) return;
    const resize = () => {
      const { width, height } = viewport.getBoundingClientRect();
      if (width >= 1 && height >= 1) {
        const factor = Math.min(1, 1100 / width);
        setSize({ width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) });
      }
    };
    resize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : undefined;
    observer?.observe(viewport);
    return () => observer?.disconnect();
  }, []);
  const zoomCamera = useCallback((logRatio: number) => {
    cancelTravel();
    setView(state => ({ ...state, zoom: clamp(state.zoom + 3 * logRatio, 0, atlasZoomMax) }));
  }, [cancelTravel, setView]);
  useEffect(() => { if (reading.calm) cancelTravel(true, true); }, [reading.calm, cancelTravel]);
  useEffect(() => {
    if (!playing) return;
    const pause = () => { if (document.hidden) cancelTravel(true, true); };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, [playing, cancelTravel]);

  function setZoom(zoom: number) {
    cancelTravel();
    setView((state) => ({ ...state, zoom: clamp(zoom, 0, atlasZoomMax) }));
  }

  function moveCamera(dx: number, dy: number) {
    cancelTravel();
    setView((state) => ({
      ...state, azimuth: clamp(state.azimuth - dx * 0.007, -1.25, 1.25), elevation: clamp(state.elevation + dy * 0.007, -0.95, 0.95),
    }));
  }

  function visit(stop: (typeof atlasStops)[number]) {
    cancelTravel(false);
    if (stop.id === 'moon') {
      setView((state) => ({ ...state, ...setupAtlas('moon'), quality: state.quality, dust: state.dust, trace: state.trace }));
      return;
    }
    const measurement: Pick<AtlasView, 'reference' | 'target'> = stop.id === 'earth' ? { reference: 'moon', target: 'earth' }
      : stop.id === 'sun' ? { reference: 'sun', target: 'earth' }
      : stop.id === 'milky-way' ? { reference: 'sun', target: 'milky-way' }
      : { reference: 'milky-way', target: 'm31' };
    setView((state) => ({ ...state, ...measurement, zoom: stop.zoom, azimuth: 0, elevation: 0 }));
  }

  const endStop = destination ?? (view.zoom < atlasZoomMax / 2 ? atlasStops[4] : atlasStops[0]);
  const nextStop = endStop.zoom > view.zoom
    ? atlasStops.find(stop => stop.zoom > view.zoom) ?? endStop
    : [...atlasStops].reverse().find(stop => stop.zoom < view.zoom) ?? endStop;

  function play() {
    if (playing) { cancelTravel(true, true); return; }
    const stop = endStop;
    if (reading.calm) {
      visit(nextStop);
      if (nextStop !== stop) setDestination(stop);
      return;
    }
    setDestination(stop);
    const outward = stop.zoom > view.zoom;
    const stops = outward ? atlasStops : [...atlasStops].reverse();
    const readingMs = 2400;
    let from = view.zoom, until = 0;
    const legs = stops.filter(item => outward ? item.zoom > view.zoom : item.zoom < view.zoom).map(item => {
      const travelMs = Math.max(1000, 9400 * Math.abs(item.zoom - from) / atlasZoomMax);
      const leg = { from, to: item.zoom, start: until, travelMs };
      until += travelMs + (item === stop ? 0 : readingMs);
      from = item.zoom;
      return leg;
    });
    let last = performance.now(), elapsed = 0;
    currentPreview.current = { zoom: view.zoom, azimuth: view.azimuth, elevation: view.elevation };
    setPreview(currentPreview.current);
    function frame(now: number) {
      elapsed += Math.max(0, now - last) * speed.current;
      last = now;
      if (elapsed >= until) { visit(stop); return; }
      const leg = legs.find(item => elapsed < item.start + item.travelMs + readingMs)!;
      const t = clamp((elapsed - leg.start) / leg.travelMs);
      const progress = t * t * (3 - 2 * t);
      const zoom = leg.from + (leg.to - leg.from) * progress;
      const rotation = legs[0] === leg ? 1 - progress : 0;
      if (zoom !== currentPreview.current?.zoom) {
        currentPreview.current = { zoom, azimuth: view.azimuth * rotation, elevation: view.elevation * rotation };
        setPreview(currentPreview.current);
      }
      animation.current = requestAnimationFrame(frame);
    }
    animation.current = requestAnimationFrame(frame);
  }

  function onKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    switch (event.key) {
      case '+': case '=': setZoom(view.zoom - 0.35); break;
      case '-': setZoom(view.zoom + 0.35); break;
      case 'ArrowLeft': moveCamera(-13, 0); break;
      case 'ArrowRight': moveCamera(13, 0); break;
      case 'ArrowUp': moveCamera(0, 13); break;
      case 'ArrowDown': moveCamera(0, -13); break;
      case 'Home': visit(atlasStops[0]); break;
      case 'End': visit(atlasStops[4]); break;
      default: return;
    }
    event.preventDefault();
  }

  const toScreen = (position: HierarchicalPosition) => atlasProject(atlasRelative(camera, position, hierarchy), size.width, size.height);
  const start = toScreen(referencePosition);
  const end = toScreen(target);
  const showLine = view.trace && start && end && separation > 0
    && [start, end].every(({ x, y }) => x >= 0 && x <= size.width && y >= 0 && y <= size.height)
    && Math.hypot(start.x - end.x, start.y - end.y) > 10;
  const galaxiesVisible = view.zoom >= 16.2;
  const markerIds: readonly Target[] = galaxiesVisible ? atlasGalaxies.map(({ id }) => id)
    : ['moon', 'earth', 'sun'];
  const markers = markerIds.flatMap((id) => {
    const p = toScreen(targetPosition(id));
    return p && p.x >= size.width * 0.055 && p.x <= size.width * 0.94 && p.y >= size.height * 0.08 && p.y <= size.height * 0.90
      ? [{ id, p }] : [];
  });

  markers.sort((a, b) => Number(b.id === view.target) - Number(a.id === view.target));
  const labels = layoutMarkers(markers, size.width, size.height);

  return (
    <section aria-labelledby="galaxy-atlas-title" className="space-y-4 rounded-2xl border border-slate-700/80 bg-[#0a1120] p-3 text-slate-100 sm:p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="galaxy-atlas-title" tabIndex={-1} className="cosmos-anchor text-2xl font-semibold tracking-tight sm:text-3xl">Atlas des galaxies</h2>
          <p className="mt-1 text-sm text-slate-300">Les boutons des étapes vont du sol de la Lune jusqu’aux galaxies voisines. Choisis « {atlasStops[0].name} » pour t’approcher, ou « {atlasStops[4].name} » pour reculer et voir ensemble la Voie lactée et sa grande voisine, Andromède. Le Groupe local, c’est notre famille de galaxies.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} onClick={play}>{reading.calm ? 'Étape suivante · ' + nextStop.name : playing ? 'Mettre le voyage en pause' : destination ? 'Reprendre le voyage' : view.zoom < atlasZoomMax / 2 ? 'Lancer le voyage' : 'Voyage retour'}</button>
          <ReadingPace {...reading} /></div>
      </header>

      <div className="overflow-hidden rounded-xl border border-slate-700 bg-[#080e1c]">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
          <div><strong className="text-white">{sector.name}</strong>
            <p className="text-sm text-slate-300">{({
              moon:'Tout près du sol, les cratères remplissent la vue. Éloigne-toi pour voir la Lune entière.',
              earth:'Repère la Terre et la Lune. Les étiquettes suivent leur position quand tu tournes la carte.',
              sun:'À cette échelle, la Terre et la Lune semblent presque au même endroit autour du Soleil.',
              'milky-way':'Les traînées lumineuses dessinent les bras de notre galaxie. Le Soleil habite dans son disque.',
              'local-group':'Tu as assez reculé pour voir Andromède et la Voie lactée ensemble. Notre galaxie paraît petite car tu regardes de plus loin. Touche le nom de sa voisine pour mesurer la distance.',
            })[sector.id]}</p></div>
          <span className="text-xs tabular-nums text-cyan-200">{view.zoom < 0.0001 ? 'Altitude · 10 km' : `Échelle · ${viewScale}`}</span>
        </div>
        {view.target==='earth' && <ExploreEarthLink />}
        <div className="flex flex-wrap items-center gap-2" aria-label="Étapes du voyage">
          {atlasStops.map((item) => <button type="button" key={item.id} onClick={() => visit(item)}
            aria-pressed={Math.abs(view.zoom - item.zoom) < 0.015} className={`${button} aria-pressed:border-cyan-300 aria-pressed:bg-cyan-300/10 aria-pressed:text-cyan-100`}>{item.name}</button>)}
        </div>
        <SkyMapGestures onRotate={moveCamera} onZoom={zoomCamera} onStart={cancelTravel} onRecenter={() => visit(sector)}>
          <div
            ref={scene} role="group" aria-label="Carte spatiale interactive" aria-describedby="galaxy-atlas-help" tabIndex={0}
            className={`relative h-[clamp(310px,50vh,570px)] select-none overflow-hidden border-t border-slate-700 ${focus}`}
            onKeyDown={onKeys}
          >
            <AtlasSurface camera={camera} hierarchy={hierarchy} width={size.width} height={size.height} quality={view.quality} dust={view.dust} force2D={force2D} />
            {(showLine || markers.length > 0) && <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <svg className="h-full w-full" viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="none">
                {showLine && <>
                  <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#a5f3fc" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
                  <circle cx={start.x} cy={start.y} r="6.5" fill="#0b192a" stroke="#a5f3fc" strokeWidth="2"/>
                  <path d={`M${end.x} ${end.y-7}l7 7-7 7-7-7Z`} fill="#a5f3fc" stroke="#0b192a" strokeWidth="1.5" />
                </>}
                {labels.map(({ id, p, left, top, width }) => <line key={id} x1={p.x} y1={p.y}
                  x2={clamp(p.x, left, left + width)} y2={top + 16} stroke="#93c5fd99" vectorEffect="non-scaling-stroke" />)}
                {markers.map(({ id, p }) => <circle key={id} cx={p.x} cy={p.y} r={id === view.target ? '4.2' : '2.7'}
                  fill="none" stroke={id === view.target ? '#a5f3fc' : '#c7d2fe'} vectorEffect="non-scaling-stroke" />)}
              </svg>
            </div>}
            {labels.map(({ id, name, left, top }) => <button key={id} type="button" aria-label={`Mesurer vers ${inSentence(id)}`}
              aria-pressed={view.target === id} onClick={() => setView((state) => ({ ...state, target: id }))}
              className={`absolute z-10 inline-flex min-h-11 items-center whitespace-nowrap rounded-md border border-slate-600/80 bg-[#0a1425]/92 px-2.5 py-1 text-left text-xs font-medium text-white hover:border-cyan-300 aria-pressed:border-cyan-300 ${focus}`}
              style={{ left: `${left / size.width * 100}%`, top: `${top / size.height * 100}%` }}
            >{name}</button>)}

          </div>
        </SkyMapGestures>
      </div>
      {flightHref && view.target!=='moon' && <a className={button+' w-fit'} href={flightHref+'&astre='+view.target}>Rejoindre {view.target==='milky-way' ? 'la Voie lactée' : inSentence(view.target)} en vol libre →</a>}
      <p id="galaxy-atlas-help" className="text-xs leading-relaxed text-slate-400">Au doigt : appuie sur « Manipuler la carte », puis glisse pour tourner et écarte deux doigts pour zoomer. Au clavier : les flèches pour tourner, + et − pour zoomer.</p>

      <div className="space-y-2 rounded-xl border border-slate-700/80 bg-[#10192b] p-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="galaxy-atlas-zoom" className={label}>Échelle du voyage</label>
          <span className="text-sm tabular-nums text-cyan-200">{viewScale}</span>
        </div>
        <input id="galaxy-atlas-zoom" type="range" min={0} max={atlasZoomMax} step="any" value={view.zoom} aria-valuetext={viewScale}
          onChange={(event) => setZoom(Number(event.target.value))}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) return;
            const step = event.key.startsWith('Page') ? 1 : 0.25;
            const down = ['ArrowLeft', 'ArrowDown', 'PageDown'].includes(event.key);
            setZoom(event.key === 'Home' ? 0 : event.key === 'End' ? atlasZoomMax : view.zoom + (down ? -step : step));
            event.preventDefault();
          }}
          className={`block min-h-11 w-full cursor-pointer accent-cyan-300 ${focus}`} />

      </div>

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-3 rounded-xl border border-slate-700/80 bg-[#10192b] p-3">
          <h3 className="text-base font-semibold">Mesurer dans l’espace</h3>
          <p className="text-sm text-slate-300">Choisis le départ et l’arrivée de ta mesure. Quand les deux sont visibles et séparés sur la carte, le pointillé part du cercle et rejoint le losange. Une année-lumière est la distance que la lumière parcourt en un an.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block space-y-1"><span className={label}>Départ</span>
              <select value={view.reference} className={input} onChange={(event) => setView((state) => ({ ...state, reference: event.target.value as AtlasReference }))}>
                {Object.entries(atlasReferences).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="block space-y-1"><span className={label}>Arrivée</span>
              <select value={view.target} className={input} onChange={(event) => setView((state) => ({ ...state, target: event.target.value as Target }))}>
                {Object.entries(targetNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><span className="mr-2 text-sm text-slate-300">Distance entre les centres</span><output className="font-semibold tabular-nums text-cyan-200">{describeAtlasDistance(separation)}</output></div>
            <label className="flex items-center gap-2 text-sm text-slate-200"><input className="accent-cyan-300" type="checkbox" checked={view.trace}
              onChange={(event) => setView((state) => ({ ...state, trace: event.target.checked }))} />Tracer la mesure</label>
          </div>
          {view.zoom < 2.7 && <p className="text-xs text-slate-400">Hauteur au-dessus de la surface moyenne de la Lune <strong className="tabular-nums text-slate-200">{describeAtlasDistance(cameraToMoon)}</strong></p>}
        </div>
        <div className="space-y-2 rounded-xl border border-slate-700/80 bg-[#10192b] p-3">
          <h3 className="text-base font-semibold">Lumière des galaxies</h3>
          <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
            <span>Détail du dessin</span>
            <select value={view.quality} className={`${input} max-w-40`} onChange={(event) => setView((state) => ({ ...state, quality: event.target.value as AtlasQuality }))}>
              <option value="standard">Standard</option><option value="detailed">Détaillé (×2)</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-200"><input className="accent-cyan-300" type="checkbox" checked={view.dust}
            onChange={(event) => setView((state) => ({ ...state, dust: event.target.checked }))} />Afficher la poussière</label>
          <p className="text-sm text-slate-300">Sans bouger la carte, affiche puis cache la poussière : tu repéreras des traînées sombres devant les étoiles.</p>
          <p className="text-xs leading-relaxed text-slate-400">Repère le centre doré et les bras bleus. Le rose indique des nuages de gaz. Le dessin utilise ces couleurs pour t’aider à distinguer les parties d’une galaxie.</p>
        </div>
      </div>
      <details className="rounded-lg border border-slate-700/80 bg-[#10192b] p-3 text-sm text-slate-300">
        <summary className={`cursor-pointer font-semibold text-slate-100 ${focus}`}>Repères, lumière et sources</summary>
        <div className="mt-3 space-y-2 leading-relaxed">
          <p>Le curseur « Échelle du voyage » recule très vite : un petit déplacement suffit pour voir dix fois plus large. Pour voir le trait de mesure, tourne la carte jusqu’à voir les deux objets à la fois, assez loin l’un de l’autre sur l’écran.</p>
          <p>Le départ « Entre la Voie lactée et Andromède » est le point à mi-chemin entre les centres des deux galaxies. Les directions et les distances ont été mesurées depuis le Soleil. Les formes des galaxies, leurs étoiles et le relief de la Lune sont dessinés par l’ordinateur : ce ne sont pas des photos. Quand tu quittes le Soleil, les étoiles proches changent de place dans ton ciel. Leur déplacement et leur éclat dépendent de leur distance, estimée grâce aux mesures du satellite Hipparcos. Les étoiles dont la distance est trop incertaine gardent leur direction de départ. Entre environ 1 et 33 années-lumière, ces vraies étoiles laissent peu à peu la place à celles que l’ordinateur dessine.</p>
          {(!solarPositionsM?.moon || !solarPositionsM.earth) && <p>Le Soleil, la Terre et la Lune sont placés de façon simplifiée. Ce n’est pas leur position d’aujourd’hui.</p>}
          <p>Les couleurs au cœur des galaxies sont choisies pour le dessin, elles ne viennent pas d’une mesure. Au centre de la Voie lactée, le trou noir Sagittarius A* est environ 4,3 millions de fois plus massif que le Soleil. Celui d’Andromède l’est environ 140 millions de fois. Cette carte ne calcule pas leur attraction.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Ciel stellaire visible <a className="text-cyan-200 underline" href={atlasStarCatalogueSource}>Hipparcos, ESA · VizieR I/239</a></li>
            <li>Directions J2000 et distances des satellites <a className="text-cyan-200 underline" href={atlasSources.directions}>McConnachie 2012, tableaux 1 et 2</a></li>
            <li>Distances des deux Nuages de Magellan par étoiles binaires à éclipses · <a className="text-cyan-200 underline" href={atlasSources.lmc}>Grand Nuage</a> et <a className="text-cyan-200 underline" href={atlasSources.smc}>Petit Nuage</a></li>
            <li>Distance et population de Segue 1 <a className="text-cyan-200 underline" href={atlasSources.segue1}>Simon et al. 2011</a></li>
            <li>Structure de la Voie lactée <a className="text-cyan-200 underline" href={atlasSources.milkyWay}>NASA</a>, direction du cœur <a className="text-cyan-200 underline" href={atlasSources.sagittariusA}>ICRF3</a></li>
            <li>Distances d’Andromède et du Triangle <a className="text-cyan-200 underline" href={atlasSources.andromeda}>McConnachie et al. 2005</a>, <a className="text-cyan-200 underline" href={atlasSources.triangulum}>NASA/Hubble</a></li>
            <li>Inclinaison d’Andromède <a className="text-cyan-200 underline" href={andromedaDiskReference}>Chemin et al.</a>, bord nord-ouest au premier plan <a className="text-cyan-200 underline" href="https://arxiv.org/abs/2407.05737">Iye et Yagi</a>, masses centrales <a className="text-cyan-200 underline" href={atlasSources.sagittariusMass}>ESO</a>, <a className="text-cyan-200 underline" href={atlasSources.andromedaMass}>NASA/Hubble</a></li>
            <li>Extinction interstellaire <a className="text-cyan-200 underline" href={atlasSources.extinction}>documentation Gaia DR3</a></li>
          </ul>
        </div>
      </details>
    </section>
  );
}
