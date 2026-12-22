'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  binaryFrames,
  binarySystems,
  julianYearAt,
  stellarPairs,
  type BinaryId,
} from '@/engines/cosmos/physics/binaryStars';
import { norm3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import { pilotDistance } from '@/engines/cosmos/renderer/freeFlight';
import { stellarNeighbours } from '@/engines/cosmos/physics/stellarNeighbours';
import { planetariumUtcMs } from '@/engines/cosmos/labs/planetarium';
import { flightCamera, type FlightWorld } from '@/engines/cosmos/renderer/planetFlight';
import {
  apparentBinary,
  binaryCamera,
  binaryPass,
  binaryViews,
  binaryWindow,
  type BinaryView,
} from '@/engines/cosmos/renderer/binaryView';
import { FlightSky } from './FlightSky';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const yearFormat = new Intl.NumberFormat('fr-FR', { useGrouping: false, maximumFractionDigits: 2 });
export function BinaryVoyage({
  id,
  day,
  base,
  onExit,
}: {
  id: BinaryId;
  day: number;
  base: FlightWorld;
  onExit: () => void;
}) {
  const system = binarySystems[id],
    frame = binaryFrames[id],
    present = julianYearAt(planetariumUtcMs(day));
  const span = binaryWindow(id, present);
  const [year, setYear] = useState(() => {
    const raw = new URL(location.href).searchParams.get('annee'),
      y = Number(raw);
    return raw && Number.isFinite(y) && y >= span.start && y <= span.end ? y : present;
  });
  const [view, setView] = useState<BinaryView>(() => {
    const v = new URL(location.href).searchParams.get('vue') as BinaryView;
    return binaryViews.includes(v) ? v : 'orbites';
  });
  const [play, setPlay] = useState(false),
    [tracks, setTracks] = useState(true);
  const [travel, setTravel] = useState(() =>
    Math.max(0, Math.min(1, Number(new URL(location.href).searchParams.get('vol')) || 0)),
  );
  const [cruising, setCruising] = useState(false),
    [deep, setDeep] = useState(false);
  const [look, setLook] = useState({ yaw: 0, pitch: 0, zoom: 1 });
  const [size, setSize] = useState({ w: 800, h: 430 }),
    [moving, setMoving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; distance: number } | null>(null);
  const draggedTag = useRef(false);
  const world = useMemo(() => ({ ...base, ...stellarPairs(year) }), [base, year]);
  const camera =
    view === 'vol'
      ? binaryPass(world, id, travel, look.yaw, look.pitch, look.zoom)
      : binaryCamera(world, id, view, look.yaw, look.pitch, look.zoom);
  const project = flightCamera(camera, size.w, size.h);
  const positions = [system.a, system.b].map((star) => project.body(world[star].position));
  const reading = apparentBinary(id, year),
    wide = view === 'orbites' || view === 'terre';
  useLayoutEffect(() => {
    dialog.current?.showModal();
    const el = field.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (play || cruising) return;
    const url = new URL(location.href);
    if (view === 'vol') url.searchParams.set('vol', String(Number(travel.toFixed(4))));
    else url.searchParams.delete('vol');
    url.searchParams.set('vue', view);
    url.searchParams.set('annee', String(Number(year.toFixed(5))));
    history.replaceState(null, '', url);
  }, [play, year, view, travel, cruising]);
  useEffect(() => {
    if (!play && !cruising) return;
    let last = performance.now(),
      handle = 0;
    function tick(now: number) {
      const dt = now - last;
      if (dt >= 60) {
        last = now;
        if (cruising) setTravel((t) => Math.min(1, t + Math.min(dt, 220) / 16000));
        else setYear((y) => Math.min(span.end, y + (system.period * Math.min(dt, 220)) / 26000));
      }
      handle = requestAnimationFrame(tick);
    }
    const pause = () => {
      setPlay(false);
      setCruising(false);
    };
    handle = requestAnimationFrame(tick);
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', pause);
    return () => {
      cancelAnimationFrame(handle);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', pause);
    };
  }, [play, cruising, span.end, system.period]);
  useEffect(() => {
    if (year >= span.end) setPlay(false);
  }, [year, span.end]);
  useEffect(() => {
    if (travel === 1) setCruising(false);
  }, [travel]);
  function switchView(v: BinaryView) {
    setCruising(false);
    setView(v);
    setLook({ yaw: 0, pitch: 0, zoom: 1 });
  }
  function turn(yaw: number, pitch: number) {
    setLook((l) => ({ ...l, yaw: l.yaw + yaw, pitch: Math.max(-1.45, Math.min(1.45, l.pitch + pitch)) }));
  }
  function zoom(factor: number) {
    setLook((l) => ({ ...l, zoom: Math.min(3, Math.max(0.4, l.zoom * factor)) }));
  }
  function seek(y: number) {
    setPlay(false);
    setYear(y);
  }
  const labels: Record<BinaryView, string> = {
    orbites: 'Vue des orbites',
    terre: 'Depuis la Terre',
    a: 'Près de ' + (id === 'centauri' ? 'l’étoile A' : 'Sirius A'),
    b: 'Près de ' + (id === 'centauri' ? 'l’étoile B' : 'Sirius B'),
    vol: 'Vol de A vers B',
  };
  const title = view === 'a' ? system.a : view === 'b' ? system.b : null;
  return (
    <dialog
      ref={dialog}
      className="mars-survey binary-voyage"
      aria-labelledby="binary-title"
      onCancel={onExit}
    >
      <header>
        <h2 id="binary-title">{system.name} · deux étoiles en orbite</h2>
        <button onClick={onExit} aria-label="Revenir au voyage">
          <X />
        </button>
      </header>
      <div
        ref={field}
        className="binary-field"
        tabIndex={0}
        role="group"
        aria-label="Tourner autour des deux étoiles"
        data-view={view}
        onKeyDown={(e) => {
          const offset: Record<string, [number, number]> = {
            ArrowLeft: [-0.12, 0],
            ArrowRight: [0.12, 0],
            ArrowUp: [0, 0.12],
            ArrowDown: [0, -0.12],
          };
          if (offset[e.key]) {
            e.preventDefault();
            turn(...offset[e.key]);
          }
        }}
        onPointerDown={(e) => {
          if (drag.current || e.button !== 0) return;
          draggedTag.current = false;
          drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
          (e.target instanceof HTMLButtonElement ? e.target : e.currentTarget).setPointerCapture(e.pointerId);
          setMoving(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.pointer !== e.pointerId) return;
          d.distance += Math.hypot(e.clientX - d.x, e.clientY - d.y);
          if (d.distance > 4) draggedTag.current = true;
          turn((d.x - e.clientX) * 0.006, (e.clientY - d.y) * 0.006);
          d.x = e.clientX;
          d.y = e.clientY;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setMoving(false);
        }}
      >
        <FlightSky
          pose={camera}
          world={world}
          day={day}
          target={title ?? system.a}
          depart={null}
          moving={moving || play || cruising}
          moons={[]}
          showMoonTracks={false}
          onMoon={() => {}}
          guides={false}
          longExposure={deep || view === 'terre'}
          inspectingDust={false}
          trackingFibre={false}
          markPulsar={false}
          fly={() => {}}
          ruler={null}
        />
        {wide && tracks && (
          <svg className="binary-tracks" aria-hidden="true" viewBox={`0 0 ${size.w} ${size.h}`}>
            {frame.tracks.map((path, index) => {
              let connected = false;
              const d = path
                .map((pos) => {
                  const p = project.body(pos);
                  if (!p) {
                    connected = false;
                    return '';
                  }
                  const pen = connected ? 'L' : 'M';
                  connected = true;
                  return pen + p.x.toFixed(2) + ' ' + p.y.toFixed(2);
                })
                .join('');
              return <path key={index} d={d} stroke={index ? '#f3b980' : '#98c5df'} />;
            })}
            {(() => {
              const c = project.body(frame.center);
              return c && <circle cx={c.x} cy={c.y} r="3" fill="#ddd" />;
            })()}
          </svg>
        )}
        {positions.map((p, index) =>
          p &&
          title !== (index ? system.b : system.a) &&
          p.x > 6 &&
          p.x < size.w - 12 &&
          p.y > 12 &&
          p.y < size.h - 18 ? (
            <button
              key={index}
              className="binary-tag"
              style={{ left: p.x, top: p.y }}
              aria-label={'Approcher ' + system.name + ' ' + (index ? 'B' : 'A')}
              onClick={(e) => {
                if (!draggedTag.current || e.detail === 0) switchView(index ? 'b' : 'a');
              }}
            >
              {index ? 'B' : 'A'}
            </button>
          ) : null,
        )}
        <div className="binary-overlay">
          {wide
            ? view === 'terre'
              ? 'Au télescope depuis la Terre'
              : 'Les deux étoiles tournent autour d’un même point'
            : view === 'vol'
              ? 'Vol de ' + system.name + ' A vers B'
              : stellarNeighbours[title!].name}
          <span>
            {wide
              ? number.format(reading.au) + ' UA entre les deux étoiles'
              : view === 'vol'
                ? pilotDistance(norm3(sub3(camera.eye, world[system.b].position))) + ' du centre de B'
                : 'Surface à environ ' +
                  number.format(Math.round((stellarNeighbours[title!].temperatureK - 273) / 100) * 100) +
                  ' °C'}
          </span>
        </div>
      </div>
      <div className="binary-actions">
        {binaryViews.map((v) => (
          <button key={v} aria-pressed={v === view} onClick={() => switchView(v)}>
            {labels[v]}
          </button>
        ))}
        <button aria-label="Rapprocher la caméra" onClick={() => zoom(0.8)}>
          ＋
        </button>
        <button aria-label="Éloigner la caméra" onClick={() => zoom(1.25)}>
          −
        </button>
        {view !== 'terre' && (
          <button aria-pressed={deep} onClick={() => setDeep((v) => !v)}>
            Pose longue
          </button>
        )}
        {wide && (
          <button aria-pressed={tracks} onClick={() => setTracks((t) => !t)}>
            Trajectoires
          </button>
        )}
      </div>
      {view === 'vol' && (
        <div className="binary-clock">
          <button
            aria-pressed={cruising}
            onClick={() => {
              setPlay(false);
              if (travel === 1) setTravel(0);
              setCruising(!cruising);
            }}
          >
            {cruising ? 'Mettre le vol en pause' : 'Lancer la traversée'}
          </button>
          <label>
            De A vers B <output>{Math.round(travel * 100)} % du vol</output>
            <input
              aria-label="Parcourir le vol entre les étoiles"
              type="range"
              min="0"
              max="1"
              step=".001"
              value={travel}
              onChange={(e) => {
                setCruising(false);
                setTravel(e.target.valueAsNumber);
              }}
            />
          </label>
        </div>
      )}
      <div className="binary-clock">
        <button
          aria-pressed={play}
          onClick={() => {
            setCruising(false);
            if (!play && year >= span.end) setYear(span.start);
            setPlay(!play);
          }}
        >
          {play ? 'Pause' : 'Animer l’orbite'}
        </button>
        <label>
          Année de l’orbite <output>{yearFormat.format(year)}</output>
          <input
            aria-label="Année de l’orbite"
            type="range"
            min={span.start}
            max={span.end}
            step="any"
            value={year}
            onChange={(e) => seek(e.target.valueAsNumber)}
          />
        </label>
        <button onClick={() => seek(span.closest)}>Au plus près</button>
        <button onClick={() => seek(span.start)}>Au plus loin</button>
      </div>
      <p className="binary-reading" data-separation={reading.au}>
        Un tour complet dure {number.format(system.period)} ans. Cette année-là, {number.format(reading.au)} UA
        séparent les deux étoiles. 1 UA est la distance moyenne entre la Terre et le Soleil, environ 150
        millions de km. Vu de la Terre, l’écart entre elles est de {number.format(reading.arcsec)} secondes
        d’arc. Il faut 3 600 secondes d’arc pour faire un degré.
      </p>
      <details>
        <summary>Comment cette vue est-elle calculée ?</summary>
        <p>
          Les deux étoiles tournent autour d’un même point, leur centre de masse. C’est le point d’équilibre
          entre les deux, plus près de l’étoile la plus lourde. Leur taille et la forme de leurs trajectoires
          viennent de mesures. Leur couleur est calculée à partir de leur température. Les taches de surface
          et la luminosité de l’image sont simulées. « Pose longue » montre les étoiles faibles, comme
          un appareil photo qui reste ouvert plus longtemps.{' '}
          <a href={system.source} target="_blank" rel="noreferrer">
            {id === 'sirius' ? 'Observations de Hubble · Bond et al.' : 'Astrométrie ALMA · Akeson et al.'}
          </a>
        </p>
      </details>
    </dialog>
  );
}
