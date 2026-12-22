'use client';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Crosshair, Earth, Map, Maximize2, Minus, Plus, Rotate3D, RotateCcw, X } from 'lucide-react';
import { framePlaces, maxZoom, radius, unproject, type GeoPoint, type Size, type View } from '@/engines/lesson-visual/activities/globe';
import type { MapSymbol, StudyMap } from '@/engines/lesson-visual/activities/schema';
import { symbolNames } from '@/engines/lesson-visual/activities/map-reading';
import { useStudyPosition } from '@/ui/lecons/StudyPosition';
import { FlatMap } from './FlatMap';
import { layout } from './labels';
import { useNavigation } from './useNavigation';
import countries from '@/engines/lesson-visual/activities/countries.json';

type Painter = typeof import('./paint');
type Exercise = {
  solved: number[]; selected: string;
  place: (i: number, label?: string) => void;
  controls: ReactNode;
};
type Props = { positionKey?: string; map: StudyMap; flat: ReactNode; exercise?: Exercise; free?: boolean; title?: string; reading?: string };
const number = (n: number) => Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const position = (p: GeoPoint) => number(p.lat) + '° ' + (p.lat < 0 ? 'S' : 'N') + ' · ' + number(p.lon) + '° ' + (p.lon < 0 ? 'O' : 'E');
const options = [...countries].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
function SymbolMark({ symbol }: { symbol?: MapSymbol }) {
  return <span aria-hidden="true" className={'geo-symbol geo-' + (symbol ?? 'point')} />;
}

function Scale({ view, size }: { view: View; size: Size }) {
  const km = 6371 / radius(view, size);
  const unit = 10 ** Math.floor(Math.log10(85 * km));
  const distance = [5, 2, 1].map(n => unit * n).find(n => n / km <= 85)!;
  return <span className="geo-scale" title="Échelle approximative, au centre de la vue">
    {number(distance)} km<span style={{ width: distance / km }} /></span>;
}

export function GeographicMap({ map, flat, exercise, free, title, reading, positionKey }: Props) {
  const [painter, setPainter] = useState<Painter>();
  const [failed, setFailed] = useState(false);
  const [details, setDetails] = useState(false);
  const [plan, setPlan] = useStudyPosition(positionKey && positionKey + '/plan', false);
  const [canExpand, setCanExpand] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [names, setNames] = useState(Boolean(free));
  const [country, setCountry] = useState('');
  const chosen = country ? options.find(p => p.atlasName === country) : undefined;
  const [size, setSize] = useState<Size>({ width: 480, height: 340 });
  const home = useMemo(() => framePlaces(map.places), [map.places]);
  const { stage, view, moving, fly, handlers, zoom } = useNavigation(home, size, positionKey);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const help = useId();
  const globe = !!painter && !plan && !failed;

  useEffect(() => {
    setCanExpand(typeof dialog.current?.showModal === 'function');
    let active = true;
    if (typeof CanvasRenderingContext2D === 'undefined' || typeof ResizeObserver === 'undefined') { setFailed(true); return; }
    import('./paint').then(engine => {
      if (!active) return;
      setPainter(engine);
      engine.loadDetails().then(() => { if (active) setDetails(true); });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element || !globe) return;
    function measure() {
      if (!element?.clientWidth || !element.clientHeight) return;
      setSize({ width: element.clientWidth, height: element.clientHeight });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [stage, globe, expanded]);

  useLayoutEffect(() => {
    if (!globe) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) { setFailed(true); return; }
    try { painter.paintGlobe(ctx, view, size, map, moving, country); }
    catch { setFailed(true); }
  }, [globe, painter, details, view, size, map, moving, country, expanded]);

  const { pins, captions } = layout(map, view, size, exercise?.solved, names && !exercise, chosen);
  function show(target: View) {
    const rect = stage.current?.getBoundingClientRect();
    if (rect && (rect.top < 0 || rect.bottom > window.innerHeight)) {
      stage.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
    fly(target);
  }
  function visit(i: number) {
    const { lon, lat } = map.places[i];
    show({ lon, lat, zoom: Math.min(maxZoom, Math.max(4, home.zoom * 2, view.zoom)) });
  }
  function restore() { setCountry(''); show(home); }
  const checks = useMemo(() => details && painter && !exercise ? painter.checkMap(map) : [], [map, details, painter, exercise]);
  const someHidden = pins.some(p => !p.shown);
  const world = <div className="geo-world">
    <div ref={stage} className="geo-stage" tabIndex={0} role="group" aria-label="Globe terrestre interactif" aria-describedby={help} {...handlers}
      onClick={e => {
        if (!free || !painter || !details || (e.target as Element).closest('button')) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        const point = unproject({ x: e.clientX - bounds.left, y: e.clientY - bounds.top }, view, size);
        setCountry(point ? painter.countryAt(point) ?? '' : '');
      }}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="geo-north" aria-hidden="true">N<svg width="20" height="24" viewBox="0 0 20 24">
        <path d="M10 1 19 22 10 17 1 22Z" fill="#fffdf3" stroke="#092c47" strokeWidth="1.5" />
        <path d="M10 4 17 20 10 16Z" fill="#cd4b24" /></svg>
      </div>
      <Scale view={view} size={size} />
      {captions.map(p => <span key={p.label + p.x} className={'geo-caption' + (p.water ? ' geo-sea' : '')}
        aria-hidden="true" style={{ left: p.x, top: p.y }}>{p.label}</span>)}
      <svg className="geo-leaders" aria-hidden="true" width="100%" height="100%">
        {pins.map(({ i, shown, point, box }) => shown && <g key={i}>
          <line x1={point.x} y1={point.y} x2={box.x} y2={box.y} stroke="#fffdf6" strokeWidth={4} />
          <line x1={point.x} y1={point.y} x2={box.x} y2={box.y} stroke="#102d43" strokeWidth={1.8} />
        </g>)}
      </svg>
      {pins.map(({ shown, point, i, box, text, known }) => {
        if (!shown) return null;
        const place = map.places[i];
        const attempt = !known && exercise?.selected;
        return <button key={i} type="button" className="geo-pin min-h-11 min-w-11" style={{ left: box.x, top: box.y, width: box.width }}
            aria-label={known ? 'Centrer sur ' + text : attempt ? 'Placer « ' + attempt + ' » sur le repère ' + text : 'Repère ' + text}
            onClick={() => attempt ? exercise.place(i) : visit(i)}
            onDragOver={e => { if (!known) e.preventDefault(); }}
            onDrop={e => { e.preventDefault(); if (!known) exercise?.place(i, e.dataTransfer.getData('text/plain')); }}>
            <span className="geo-anchor" style={{ left: 'calc(50% + ' + (point.x - box.x) + 'px)', top: 'calc(50% + ' + (point.y - box.y) + 'px)' }}>
              <SymbolMark symbol={place.symbol} />
            </span>
            <span className={known ? 'geo-name' : 'geo-index'}>{text}</span>
          </button>;
      })}
    </div>
    <div className="geo-bar">
      <div className="geo-row">
        <button type="button" title="Dézoomer" aria-label="Dézoomer" aria-disabled={view.zoom <= 1} onClick={() => zoom(1 / 1.65)}><Minus /></button>
        <button type="button" title="Zoomer" aria-label="Zoomer" aria-disabled={view.zoom >= maxZoom} onClick={() => zoom(1.65)}><Plus /></button>
      </div>
      <button type="button" onClick={() => fly({ ...view, zoom: 1 })}><Earth />Terre<span className="geo-long"> entière</span></button>
      <button type="button" title="Revenir à la vue de départ" onClick={restore}><RotateCcw />{free ? 'Départ' : 'Repères'}</button>
    </div>
  </div>;

  const content = <div className="geo-content" data-view={globe ? 'globe' : 'flat'}>
    <div className="geo-top">
      {!failed && painter && <div role="group" aria-label="Vue" className="geo-row">
        <button type="button" aria-pressed={!plan} onClick={() => setPlan(false)}><Earth />Globe</button>
        <button type="button" aria-pressed={plan} onClick={() => setPlan(true)}><Map />Carte</button>
      </div>}
      {expanded ? <button type="button" onClick={() => dialog.current?.close()}><X />Fermer</button> :
        canExpand && <button type="button" ref={expand} onClick={() => {
          dialog.current?.showModal();
          setExpanded(true);
          requestAnimationFrame(() => dialog.current?.querySelector('button')?.focus());
        }} aria-label="Agrandir la carte" title="Agrandir la carte"><Maximize2 /><span>Agrandir</span></button>}
    </div>
    {globe ? <>
      {world}
      <div className="geo-extras">
        {expanded && exercise?.controls}
        {expanded && title && <p className="font-semibold">{title}</p>}
        {free && <>
          <label className="geo-select">Pays ou territoire
            <select value={country} onChange={e => {
              const next = options.find(p => p.atlasName === e.target.value);
              if (!next) return restore();
              setCountry(next.atlasName);
              show(next);
            }}>
              <option value="">Choisir un lieu</option>
              {options.map(p => <option key={p.atlasName} value={p.atlasName}>{p.label}</option>)}
            </select>
          </label>
          <div className="geo-places" aria-live="polite">
            {chosen ? <button type="button" onClick={() => show(chosen)}><Crosshair />Voir de près · {chosen.label}</button> :
              <p className="text-sm">Touche un pays pour découvrir son nom.</p>}
          </div>
        </>}
        {pins.length > 0 && <div className="geo-places" role="group" aria-label="Rejoindre un repère">
          {pins.map(({ i, shown, text, known }) => <button key={i} type="button" onClick={() => visit(i)}
            title={known ? position(map.places[i]) : undefined}>
            {known ? <SymbolMark symbol={map.places[i].symbol} /> : <Crosshair />}
            {known ? text : 'Voir le ' + text}<span className="geo-hidden" data-shown={shown}>
              <Rotate3D aria-hidden="true" />{!shown && <span className="sr-only"> (hors de la vue)</span>}
            </span>
          </button>)}
        </div>}
        {someHidden && <p className="text-sm text-ink-soft">Touche {exercise ? 'un numéro' : 'un nom'} pour voir un lieu caché.</p>}
        {checks.map(check => <div key={check.pin} className="geo-check text-sm">
          <p>Sur ce globe, le point « {check.label} » n’est pas dans le territoire attendu : {check.territory}.</p>
          <button type="button" className="tap font-semibold underline" onClick={() => show({ ...check.reference, zoom: 2 })}>
            Voir le territoire · {check.territory}
          </button>
        </div>)}
        {map.legend && <div className="geo-legend">{Object.entries(map.legend).map(([key, meaning]) =>
          <span key={key}><SymbolMark symbol={key as MapSymbol} /><span className="sr-only">{symbolNames[key as MapSymbol]} · </span>{meaning}</span>)}</div>}
        {expanded && map.regions?.map((r, i) => <p key={'region' + i}>
          <strong>{String.fromCharCode(65 + i)} · {r.label}</strong> · {r.meaning}</p>)}
        {expanded && map.flows?.map((f, i) => <p key={'flow' + i}>
          <strong>{i + 1} · {f.from} vers {f.to}</strong> · {f.meaning}</p>)}
        <div className="geo-help">
          <p id={help}>Fais glisser la Terre pour la tourner. Zoome avec + ou deux doigts.
            <span className="sr-only"> Au clavier, utilise les flèches, plus et moins. La touche Début retrouve la vue de départ.</span>
          </p>
          {!exercise && <label><input type="checkbox" checked={names} onChange={e => setNames(e.target.checked)} /> {map.base === 'mediterranean' ? 'Continents et océans' : 'Continents et pays'}</label>}
        </div>
        {free && <p className="text-sm text-ink-soft">Au centre de la vue · {position(view)}</p>}
      </div>
    </> : <>
      {reading && <p className="reading text-sm text-ink-soft">{reading}</p>}
      <div onFocusCapture={() => setPlan(true)}><FlatMap positionKey={positionKey}>{flat}</FlatMap></div>
      {expanded && exercise?.controls}
    </>}
  </div>;
  return <div className="geography">
    {!expanded && content}
    <dialog ref={dialog} role="dialog" aria-modal={expanded || undefined} aria-label={title ?? 'Globe terrestre'}
      onClose={() => {
        setExpanded(false);
        requestAnimationFrame(() => expand.current?.focus({ preventScroll: true }));
      }}>
      {expanded && content}
    </dialog>
  </div>;
}
