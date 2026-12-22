'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Orbit, X } from 'lucide-react';
import {
  features,
  projectedMotion,
  readTvashtar,
  tvashtarFrame,
  type TvashtarVisit,
} from '@/engines/cosmos/renderer/tvashtar';
import { solarLensPixels } from '@/engines/cosmos/renderer/solarDetail';
import { Raster } from './FlightRasterCanvas';

function save(visit: TvashtarVisit) {
  const url = new URL(location.href);
  const fields = {
    'vue-tvashtar': visit.view,
    'temps-tvashtar': visit.seconds,
    'zoom-tvashtar': visit.zoom,
    'exposition-tvashtar': visit.gain,
    'cap-tvashtar': visit.bearing,
    'angle-tvashtar': visit.elevation,
    'poussiere-tvashtar': Number(visit.dust),
  };
  for (const [key, value] of Object.entries(fields)) url.searchParams.set(key, String(value));
  if (visit.feature >= 0) url.searchParams.set('filament-tvashtar', String(visit.feature + 1));
  else url.searchParams.delete('filament-tvashtar');
  history.replaceState(null, '', url);
}
const views = { limbe: 'Depuis New Horizons', globe: 'Io entière', survol: 'Autour du volcan' } as const;
function time(seconds: number) {
  return new Date(Date.UTC(2007, 2, 1, 23, 50, 31) + seconds * 1000).toISOString().slice(11, 19);
}
export function TvashtarEncounter({ onExit }: { onExit: () => void }) {
  const [visit, setVisit] = useState(() =>
    readTvashtar(new URLSearchParams(typeof window === 'undefined' ? '' : location.search)),
  );
  const [playing, setPlaying] = useState(false),
    [dragging, setDragging] = useState(false);
  const [viewport, setViewport] = useState({ w: 720, h: 440, dpr: 1 });
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; bearing: number; elevation: number } | null>(
    null,
  );
  function change(next: TvashtarVisit) {
    setPlaying(false);
    setVisit(next);
    save(next);
  }
  useLayoutEffect(() => {
    const d = dialog.current!,
      f = field.current!,
      opener = document.activeElement;
    d.showModal();
    const resize = () =>
      setViewport({
        w: Math.max(1, f.clientWidth),
        h: Math.max(1, f.clientHeight),
        dpr: window.devicePixelRatio,
      });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(f);
    return () => {
      observer.disconnect();
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (visit.seconds === 480) {
      setPlaying(false);
      return;
    }
    let timer = 0;
    function advance() {
      const c = field.current?.querySelector('canvas');
      if (c?.dataset.frame && c.dataset.frame === c.dataset.requested) {
        const next = { ...visit, seconds: Math.min(480, visit.seconds + 4) };
        setVisit(next);
        save(next);
      } else timer = window.setTimeout(advance, 45);
    }
    timer = window.setTimeout(advance, 70);
    return () => clearTimeout(timer);
  }, [playing, visit]);
  const moving = playing || dragging;
  const size = solarLensPixels(viewport.w, viewport.h, viewport.dpr, moving, 340000);
  const request = tvashtarFrame(visit, viewport.w / viewport.h, size);
  const signature = [
    'tvashtar',
    visit.view,
    visit.seconds,
    visit.bearing,
    visit.elevation,
    visit.zoom,
    visit.dust,
    visit.feature,
    visit.gain,
    viewport.w,
    viewport.h,
    size,
    moving,
  ].join('/');
  const track = visit.feature >= 0 ? projectedMotion(visit.feature, visit.seconds) : undefined;
  function release() {
    drag.current = null;
    setDragging(false);
  }
  return (
    <dialog
      ref={dialog}
      className="free-pilot fixed-framing halley-flight uranus-encounter"
      aria-labelledby="tvashtar-title"
      onCancel={(e) => {
        e.preventDefault();
        onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="tvashtar-title">
          <Orbit size={18} /> Tvashtar sur Io
        </h2>
        <span>1ᵉʳ mars 2007</span>
        <button type="button" aria-label="Quitter le survol" onClick={onExit}>
          <X size={18} />
        </button>
      </header>
      <div
        className="pilot-field"
        ref={field}
        data-orbitable={visit.view === 'survol' || undefined}
        role="img"
        aria-label={views[visit.view] + ' · éruption de Tvashtar'}
        onPointerDown={(e) => {
          if (visit.view !== 'survol' || e.button !== 0 || drag.current) return;
          setPlaying(false);
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            bearing: visit.bearing,
            elevation: visit.elevation,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          change({
            ...visit,
            bearing: ((Math.round(d.bearing + (e.clientX - d.x) * 0.45) % 360) + 360) % 360,
            elevation: Math.max(0, Math.min(85, Math.round(d.elevation + (e.clientY - d.y) * 0.25))),
          });
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <div className="uranian-surface" data-world="io">
          <Raster request={{ ...request, moving }} signature={signature} />
        </div>
        <div className="halley-earth-readout">
          <strong>Io</strong>
          <span>{views[visit.view]}</span>
        </div>
        {track && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%,-50%)',
              border: '1px solid rgba(230,244,255,.68)',
              width: 16,
              height: 16,
              borderRadius: '50%',
              pointerEvents: 'none',
            }}
          />
        )}
        <span className="halley-distance">{time(visit.seconds)} UTC</span>
      </div>
      <section
        className="exo-instruments galactic-crossing halley-instruments"
        aria-label="Éruption de Tvashtar"
      >
        <div className="exo-rail" role="group" aria-label="Point de vue">
          {(Object.keys(views) as TvashtarVisit['view'][]).map((view) => (
            <button
              type="button"
              key={view}
              aria-pressed={visit.view === view}
              onClick={() =>
                change({ ...visit, view, feature: view === 'globe' ? -1 : visit.feature, zoom: 1 })
              }
            >
              {views[view]}
            </button>
          ))}
        </div>
        <div className="exo-rail">
          <button
            type="button"
            aria-pressed={playing}
            onClick={() => {
              if (!playing && visit.seconds === 480) change({ ...visit, seconds: 0 });
              setPlaying(!playing);
            }}
          >
            {playing
              ? 'Mettre en pause'
              : visit.seconds === 480
                ? 'Rejouer les huit minutes'
                : 'Animer les huit minutes'}
          </button>
          <label>
            Temps écoulé{' '}
            <input
              type="range"
              min="0"
              max="480"
              step="1"
              value={visit.seconds}
              onChange={(e) => change({ ...visit, seconds: e.currentTarget.valueAsNumber })}
            />
            <output>
              {Math.floor(visit.seconds / 60)} min {visit.seconds % 60} s
            </output>
          </label>
        </div>
        <div className="exo-rail">
          <label>
            Point visé{' '}
            <select
              value={visit.feature}
              onChange={(e) => {
                const feature = Number(e.currentTarget.value);
                change({
                  ...visit,
                  feature,
                  view: feature >= 0 && visit.view === 'globe' ? 'limbe' : visit.view,
                  zoom: 1,
                });
              }}
            >
              <option value="-1">Ensemble du panache</option>
              {features.map((name, i) => (
                <option value={i} key={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {track && (
            <output>
              Vu de la sonde, ce filament a avancé de {Math.round(track.km)} km. Sa vitesse :{' '}
              {Math.round(track.metresPerSecond / 10) * 10} mètres par seconde.
            </output>
          )}
        </div>
        <div className="exo-rail">
          <label>
            Luminosité de l’image{' '}
            <select
              value={visit.gain}
              onChange={(e) => change({ ...visit, gain: Number(e.currentTarget.value) })}
            >
              {[1, 2, 3, 4].map((v) => (
                <option value={v} key={v}>
                  ×{v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Grossissement{' '}
            <input
              type="range"
              min="1"
              max="4"
              step="1"
              value={visit.zoom}
              onChange={(e) => change({ ...visit, zoom: e.currentTarget.valueAsNumber })}
            />
            <output>×{visit.zoom}</output>
          </label>
          <label>
            <input
              type="checkbox"
              checked={visit.dust}
              onChange={(e) => change({ ...visit, dust: e.currentTarget.checked })}
            />{' '}
            Afficher le panache
          </label>
        </div>
        {visit.view === 'survol' && (
          <div className="exo-rail">
            <label>
              Tourner autour du volcan{' '}
              <input
                type="range"
                min="0"
                max="359"
                value={visit.bearing}
                onChange={(e) => change({ ...visit, bearing: e.currentTarget.valueAsNumber })}
              />
              <output>{visit.bearing}°</output>
            </label>
            <label>
              Hauteur de la caméra{' '}
              <input
                type="range"
                min="0"
                max="85"
                value={visit.elevation}
                onChange={(e) => change({ ...visit, elevation: e.currentTarget.valueAsNumber })}
              />
              <output>{visit.elevation}°</output>
            </label>
          </div>
        )}
        <details>
          <summary>Comment connaît-on la forme du panache ?</summary>
          <p>
            Tvashtar est un volcan d’Io, une lune de Jupiter. En 2007, son éruption a lancé un immense nuage de
            gaz et de poussière, appelé panache. Il monte à environ 330 km et s’étend sur près de 1 100 km. La
            sonde New Horizons l’a photographié cinq fois, à deux minutes d’intervalle. Vu de la sonde, le bord
            d’Io cache le volcan. Choisis « Autour du volcan » pour voir le nuage de tous les côtés.
          </p>
          <p>
            La position des trois filaments vient des photos. L’ordinateur calcule leur profondeur, la forme du
            nuage et sa couleur. Le Soleil éclaire le panache par-derrière. Jupiter éclaire un peu le côté
            d’Io où il fait nuit. L’heure affichée est en UTC, l’heure commune à toute la planète.
          </p>
          <p>
            <a
              href="https://science.nasa.gov/photojournal/tvashtar-in-motion/"
              target="_blank"
              rel="noreferrer"
            >
              Les cinq photos de New Horizons
            </a>{' '}
            ·{' '}
            <a href="https://doi.org/10.1126/science.1147621" target="_blank" rel="noreferrer">
              Mesures de Spencer et ses collègues
            </a>{' '}
            ·{' '}
            <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">
              Positions de la sonde, du Soleil et de Jupiter
            </a>
          </p>
        </details>
      </section>
    </dialog>
  );
}
