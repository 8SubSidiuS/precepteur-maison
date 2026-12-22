'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Cloud, Globe2, LocateFixed, Minus, Plus, Sunset, Telescope } from 'lucide-react';
import {
  bankProgress,
  betweenEarthPoints,
  earthPointAt,
  earthRadiusKm,
  earthScreenPoint,
  journeyCamera,
  journeyFocus,
  limbInclination,
  zoomForSpan,
  type JourneyPosition,
} from '@/engines/cosmos/renderer/earthJourney';
import type { GlobePoint } from '@/engines/cosmos/renderer/earthDisc';
import { useCalmMotion } from '@/ui/hooks';
import { EarthDisc } from '../EarthDisc';
import { ofCity } from './solarControls';

interface Props {
  city: GlobePoint;
  cityName: string;
  bank: GlobePoint;
  bankDistance: number;
  position: JourneyPosition;
  onPosition: (pose: JourneyPosition) => void;
  sun: GlobePoint;
  bearing: number;
  shadows: boolean;
  moving: boolean;
  onAccelerationChange: (value: boolean) => void;
  sky: boolean;
  onSky: (value: boolean) => void;
  horizon: ReactNode;
  clock: ReactNode;
  onPause: () => void;
  onSunset?: () => void;
  observation: ReactNode;
}
const bound = (v: number) => Math.max(0, Math.min(1, v));
const coords = (p: GlobePoint) =>
  [p.latitude, p.longitude]
    .map(
      (n, i) =>
        Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) +
        '° ' +
        (i === 0 ? (n >= 0 ? 'N' : 'S') : n >= 0 ? 'E' : 'O'),
    )
    .join(' · ');

export function EarthExplorer({
  city,
  cityName,
  bank,
  bankDistance,
  position,
  onPosition,
  sun,
  bearing,
  shadows,
  moving,
  onAccelerationChange,
  sky,
  onSky,
  horizon,
  clock,
  onPause,
  onSunset,
  observation,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null),
    help = useId(),
    calm = useCalmMotion();
  const [width, setWidth] = useState(840);
  useEffect(() => {
    const el = viewport.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const aspect = width < 480 ? 1.16 : width < 700 ? 1.65 : 2.08;
  const focus = useMemo(() => journeyFocus(position, city, bank), [position, city, bank]);
  const camera = useMemo(
    () => journeyCamera(focus, position, bearing, aspect, shadows),
    [focus, position, bearing, aspect, shadows],
  );
  const cityMark = earthScreenPoint(city, camera);
  const aperture = Math.round(camera.framing.span * earthRadiusKm);
  const magnitude = 10 ** Math.floor(Math.log10(aperture * 0.17));
  const barKm = ([5, 2, 1].find((n) => n * magnitude <= aperture * 0.17) ?? 1) * magnitude;
  const current = useRef(position);
  current.current = position;
  const animation = useRef(0),
    settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [steering, setSteering] = useState(false);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const hasDragged = useRef(false),
    start = useRef({ x: 0, y: 0 });
  function stop() {
    cancelAnimationFrame(animation.current);
    clearTimeout(settle.current);
  }
  useEffect(() => {
    return () => {
      cancelAnimationFrame(animation.current);
      clearTimeout(settle.current);
    };
  }, []);
  useEffect(() => {
    stop();
    setSteering(false);
    fingers.current.clear();
  }, [cityName]);
  function apply(p: JourneyPosition) {
    current.current = p;
    onPosition(p);
  }
  function move(p: JourneyPosition) {
    onPause();
    stop();
    setSteering(true);
    apply(p);
    settle.current = setTimeout(() => setSteering(false), 160);
  }
  function fly(next: JourneyPosition) {
    onPause();
    stop();
    onSky(false);
    const from = current.current;
    if (calm || typeof CanvasRenderingContext2D === 'undefined') {
      apply(next);
      setSteering(false);
      return;
    }
    const begin = performance.now(),
      here = journeyFocus(from, city, bank),
      there = journeyFocus(next, city, bank);
    const travel = from.point !== next.point;
    const duration = 480 + 650 * Math.abs(next.zoom - from.zoom);
    setSteering(true);
    function tick(now: number) {
      const t = bound((now - begin) / duration),
        s = t * t * (3 - 2 * t);
      if (t === 1) {
        apply(next);
        setSteering(false);
        return;
      }
      apply({
        zoom: from.zoom + (next.zoom - from.zoom) * s,
        limb: from.limb + (next.limb - from.limb) * s,
        point: travel ? betweenEarthPoints(here, there, s) : from.point,
      });
      animation.current = requestAnimationFrame(tick);
    }
    animation.current = requestAnimationFrame(tick);
  }
  function zoom(z: number) {
    const p = current.current;
    move({ ...p, zoom: bound(z) });
  }
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    if (sky || !e.cancelable || !e.deltaY) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.current!.clientHeight : 1;
    zoom(current.current.zoom - e.deltaY * unit * (e.ctrlKey ? 0.003 : 0.00085));
  };
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const handler = (e: WheelEvent) => wheel.current(e);
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);
  function pan(dx: number, dy: number) {
    const p = current.current;
    const nextCamera = journeyCamera(journeyFocus(p, city, bank), p, bearing, aspect);
    const delta = earthPointAt(0.5 - dx, 0.5 - dy, nextCamera);
    if (delta) move({ ...p, point: delta });
  }
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if (sky || e.button !== 0 || fingers.current.size >= 2) return;
    stop();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!fingers.current.size) {
      hasDragged.current = false;
      start.current = { x: e.clientX, y: e.clientY };
    } else hasDragged.current = true;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const last = fingers.current.get(e.pointerId);
    if (!last) return;
    const x = e.clientX,
      y = e.clientY;
    if (!hasDragged.current && Math.hypot(x - start.current.x, y - start.current.y) < 4) return;
    hasDragged.current = true;
    fingers.current.set(e.pointerId, { x, y });
    if (fingers.current.size === 2) {
      for (const [id, other] of fingers.current)
        if (id !== e.pointerId) {
          const before = Math.hypot(other.x - last.x, other.y - last.y),
            after = Math.hypot(other.x - x, other.y - y);
          if (before > 3 && after > 3)
            zoom(current.current.zoom + Math.log(after / before) / Math.log((2.23 * aspect) / 0.041));
        }
    } else {
      const box = e.currentTarget.getBoundingClientRect();
      pan((x - last.x) / box.width, (y - last.y) / box.height);
    }
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.delete(e.pointerId)) return;
    if (e.type !== 'pointerup' || hasDragged.current) {
      if (!fingers.current.size) setSteering(false);
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    const point = earthPointAt(
      (e.clientX - box.left) / box.width,
      (e.clientY - box.top) / box.height,
      camera,
    );
    if (point) fly({ zoom: bound(current.current.zoom + 0.22), limb: 0, point });
    else setSteering(false);
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (sky) return;
    switch (e.key) {
      case '+':
      case '=':
        zoom(current.current.zoom + 0.1);
        break;
      case '-':
        zoom(current.current.zoom - 0.1);
        break;
      case 'Home':
        fly({ zoom: 0, limb: 0, point: null });
        break;
      case 'ArrowLeft':
        pan(0.08, 0);
        break;
      case 'ArrowRight':
        pan(-0.08, 0);
        break;
      case 'ArrowUp':
        pan(0, 0.08);
        break;
      case 'ArrowDown':
        pan(0, -0.08);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  const profilePose = { zoom: zoomForSpan(0.16 * aspect, aspect), limb: 1, point: null };
  const profile = limbInclination(position) > 0.5;
  const cloud = position.zoom >= 0.73 && !profile;
  const region = profile
    ? 'L’atmosphère'
    : position.zoom < 0.09
      ? 'La Terre entière'
      : cloud
        ? position.point
          ? 'Vue rapprochée'
          : 'Les nuages'
        : 'La région';
  const distance = Math.round(bankDistance * bankProgress(position));
  const description = position.point
    ? coords(focus)
    : distance > 15
      ? `${cloud ? 'Nuages à' : 'À'} ${distance} km ${ofCity(cityName)}`
      : cityName;
  return (
    <div className="earth-explorer">
      <div className="earth-view-title">
        <div>
          <strong>{sky ? 'Le ciel depuis ma ville' : region}</strong>
          <span>{sky ? cityName : description}</span>
        </div>
        {clock}
      </div>
      <div
        ref={viewport}
        className={'earth-viewport' + (sky ? ' earth-sky' : '')}
        style={{ aspectRatio: sky ? undefined : aspect }}
        tabIndex={sky ? -1 : 0}
        role="group"
        data-cap-drag=""
        aria-label="Caméra terrestre"
        aria-describedby={help}
        onKeyDown={keys}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <div
          className="earth-orbit"
          hidden={sky}
          role="img"
          aria-label={
            cloud
              ? `Relief et ombres du banc de nuages · ${description}`
              : `${region} vue depuis l’espace · ${description}`
          }
        >
          <EarthDisc
            {...camera}
            resolution={Math.min(1120, Math.max(640, Math.round(width * 1.25)))}
            sun={sun}
            moving={moving || steering}
            onAccelerationChange={onAccelerationChange}
          />
          {cityMark.visible &&
            cityMark.x > 0.04 &&
            cityMark.x < 0.96 &&
            cityMark.y > 0.06 &&
            cityMark.y < 0.94 &&
            position.zoom < 0.8 && (
              <span
                className="earth-city"
                style={{ left: 100 * cityMark.x + '%', top: 100 * cityMark.y + '%' }}
              >
                <i />
                {cityName}
              </span>
            )}
          <div className="earth-scale" style={{ width: (100 * barKm) / aperture + '%' }}>
            {barKm.toLocaleString('fr-FR')} km
          </div>
        </div>
        {sky && horizon}
      </div>
      <div className="earth-view-reading">
        {onSunset && <button type="button" className="sunset-space-action" onClick={() => { onSunset(); fly(profilePose); }}>
          Voir le coucher depuis l’espace
        </button>}
        {observation}
      </div>
      <div className="earth-zoombar">
        <button
          type="button"
          title="Éloigner la caméra"
          aria-label="Éloigner la caméra"
          disabled={sky || position.zoom <= 0}
          onClick={() => fly({ ...position, zoom: bound(position.zoom - 0.14) })}
        >
          <Minus size={19} />
        </button>
        <label>
          Zoom{' '}
          <input
            type="range"
            min={0}
            max={100}
            step={0.1}
            value={+(position.zoom * 100).toFixed(1)}
            disabled={sky}
            aria-label="Zoom sur la Terre"
            aria-valuetext={`${region}, champ de ${aperture} kilomètres`}
            onChange={(e) => zoom(e.target.valueAsNumber / 100)}
          />
        </label>
        <button
          type="button"
          title="Rapprocher la caméra"
          aria-label="Rapprocher la caméra"
          disabled={sky || position.zoom >= 1}
          onClick={() => fly({ ...position, zoom: bound(position.zoom + 0.14) })}
        >
          <Plus size={19} />
        </button>
        {position.point && !sky && (
          <button
            type="button"
            onClick={() => fly({ ...position, point: null })}
            title={`Recentrer près ${ofCity(cityName)}`}
            aria-label={`Recentrer près ${ofCity(cityName)}`}
          >
            <LocateFixed size={18} />
          </button>
        )}
      </div>
      <div className="earth-destinations" role="group" aria-label="Points de vue">
        <button
          type="button"
          aria-pressed={!sky && position.zoom === 0}
          onClick={() => fly({ ...position, zoom: 0, limb: 0 })}
        >
          <Globe2 />
          Terre entière
        </button>
        <button
          type="button"
          aria-pressed={!sky && cloud && !position.point}
          onClick={() => fly({ zoom: 1, limb: 0, point: null })}
        >
          <Cloud />
          Les nuages de près
        </button>
        <button
          type="button"
          aria-pressed={!sky && profile}
          onClick={() => fly(profilePose)}
        >
          <Sunset />
          L’atmosphère de profil
        </button>
        <button
          type="button"
          aria-pressed={sky}
          onClick={() => {
            stop();
            setSteering(false);
            onPause();
            onSky(true);
          }}
        >
          <Telescope />
          Le ciel depuis ma ville
        </button>
      </div>
      <p id={help} className="earth-help">
        {sky
          ? 'Retrouve le globe avec « Terre entière ».'
          : 'Touche un lieu pour t’en rapprocher. Glisse pour explorer. Pour zoomer, écarte deux doigts ou tourne la molette de la souris.'}
        <span className="sr-only"> Au clavier, utilise les flèches et les touches plus ou moins.</span>
      </p>
    </div>
  );
}
