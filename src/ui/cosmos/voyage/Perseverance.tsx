'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X, ArrowUp, ArrowDown, Minus, Plus } from 'lucide-react';
import { dot3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import {
  type RoverRoute,
  drivePose,
  jezeroSun,
  loadJezero,
  marsCoordinates,
  rollingRover,
  roverAxes,
  roverGround,
  roverShadow,
  surfaceCamera,
  surfaceLook,
  surveyElevation,
  type JezeroData,
  type RoverStop,
  type RoverView,
  type SurfaceLook,
} from '@/engines/cosmos/renderer/jezero';
import { driveRibbon, jezeroSurface, surfaceShadow } from '@/engines/cosmos/renderer/jezeroSurface';
import { jezeroGpu, type JezeroFrame } from '@/engines/cosmos/renderer/jezeroGpu';
import { jezeroSoftware } from '@/engines/cosmos/renderer/jezeroSoftware';

const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: d });
const modes: Record<RoverView, string> = {
  rover: 'Autour du rover',
  roues: 'Au ras des roues',
  mat: 'Depuis le mât',
  delta: 'Vers le delta',
  trajet: 'Carte du trajet',
};
function defaultLook(
  v: RoverView,
  s: RoverStop,
  route: RoverRoute,
  field?: HTMLDivElement | null,
): SurfaceLook {
  const l = surfaceLook(v, s);
  if (v === 'delta') {
    const target = route.stops.find((p) => p.rmc === '32_1394');
    if (!target) return l;
    const x = target.east - s.east,
      y = target.north - s.north,
      range = Math.hypot(x, y);
    if (range > 25)
      return {
        ...l,
        yaw: (Math.atan2(x, y) * 180) / Math.PI,
        pitch:
          (Math.atan2(target.altitude - s.altitude - 2.1 - (range * range) / (2 * 3396190), range) * 180) /
          Math.PI,
      };
    return l;
  }
  if (v !== 'trajet') return l;
  const es = route.stops.map((p) => p.east),
    ns = route.stops.map((p) => p.north);
  const lo = Math.min(...es),
    hi = Math.max(...es),
    bottom = Math.min(...ns),
    top = Math.max(...ns);
  const w = field?.clientWidth ?? Math.min(1180, window.innerWidth * 0.96),
    h = field?.clientHeight ?? window.innerHeight * (w < 580 ? 0.4 : 0.53);
  const focal = Math.min(0.94 * h, 0.98 * w);
  return {
    ...l,
    x: (lo + hi) / 2 - s.east,
    y: (bottom + top) / 2 - s.north,
    range: 750 + Math.max(((hi - lo) * focal) / w, ((top - bottom) * focal) / h) / 0.83,
    pitch: 78,
    yaw: 180,
  };
}
function Surface({ data }: { data: JezeroData }) {
  const { route, grids, mesh } = data;
  const [idx, index] = useState(() =>
    Math.max(
      0,
      route.stops.findIndex((s) => s.rmc === new URLSearchParams(window.location.search).get('rmc')),
    ),
  );
  const [mode, modeTo] = useState<RoverView>(() => {
    const v = new URLSearchParams(window.location.search).get('vue');
    return v && Object.hasOwn(modes, v) ? (v as RoverView) : 'rover';
  });
  const [look, lookTo] = useState(() => defaultLook(mode, route.stops[idx], route));
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get('site') !== 'perseverance') return;
    u.searchParams.set('rmc', route.stops[idx].rmc);
    u.searchParams.set('vue', mode);
    if (u.href !== window.location.href) window.history.replaceState(null, '', u);
  }, [idx, mode, route]);
  const [hour, timeTo] = useState(15.5),
    [track, trackTo] = useState(false),
    [progress, seek] = useState<number | null>(null),
    [playing, play] = useState(false);
  const [full, expand] = useState(false),
    [lost, noCanvas] = useState(false);
  const stop = route.stops[idx],
    drive = useMemo(
      () => route.drives.find((d) => d.to === stop.rmc) ?? route.drives.find((d) => d.from === stop.rmc),
      [stop, route],
    );
  const body = useMemo(
    () => (progress === null || !drive ? stop : drivePose(route, drive, progress)),
    [stop, route, drive, progress],
  );
  const axes = useMemo(() => roverAxes(body), [body]),
    coords = marsCoordinates(body.east, body.north);
  const sun = useMemo(() => jezeroSun(body.sol, hour, coords.lat), [hour, body.sol, coords.lat]);
  const travelled =
    progress !== null && drive
      ? drive.startMetres + progress * drive.length
      : (route.rollingDistance.get(stop.rmc) ?? 0);
  const model = useMemo(() => rollingRover(mesh, travelled), [mesh, travelled]);
  const shadow = useMemo(() => roverShadow(model, sun, axes), [model, sun, axes]);
  const ground = useMemo(() => roverGround(grids, body), [grids, body]),
    cam = useMemo(() => surfaceCamera(mode, look, axes, ground), [mode, look, axes, ground]);
  const cx = Math.round(look.x / 4) * 4,
    cy = Math.round(look.y / 4) * 4;
  const map = mode === 'trajet',
    mapWidth = map ? look.range * 0.0026 : 0;
  const terrain = useMemo(() => jezeroSurface(body, ground, cx, cy, map), [ground, body, cx, cy, map]);
  const terrainLight = useMemo(
    () => (map ? null : surfaceShadow(terrain, sun, [cx, cy, ground(cx, cy)])),
    [terrain, sun, cx, cy, ground, map],
  );
  const ribbon = useMemo(
    () => (mode === 'trajet' || track ? driveRibbon(route, body, ground, map, mapWidth) : null),
    [route, body, ground, mode, track, map, mapWidth],
  );
  const field = useRef<HTMLDivElement>(null),
    marker = useRef<HTMLSpanElement>(null);
  const draw = useRef<(() => void) | null>(null),
    frame = useRef<JezeroFrame>(null!);
  frame.current = {
    terrainLight,
    ground: terrain,
    rover: model,
    route: ribbon,
    shadow,
    axes,
    camera: cam,
    sun,
    east: body.east,
    north: body.north,
    map: mode === 'trajet',
  };
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    let canvas = document.createElement('canvas');
    el.prepend(canvas);
    let cpu = false;
    let engine: ReturnType<typeof jezeroGpu> | ReturnType<typeof jezeroSoftware> = null;
    const fallback = () => {
      engine?.dispose();
      canvas.remove();
      canvas = document.createElement('canvas');
      el.prepend(canvas);
      engine = jezeroSoftware(canvas);
      cpu = true;
    };
    try {
      engine = jezeroGpu(canvas);
    } catch {
      /* The software renderer uses the same measured surface. */
    }
    if (!engine) fallback();
    function paint() {
      if (!engine || !el) return;
      const w = el.clientWidth,
        h = el.clientHeight;
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        2,
        Math.sqrt((cpu ? 270000 : 1600000) / Math.max(1, w * h)),
      );
      const width = Math.max(1, Math.round(w * dpr)),
        height = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const fr = frame.current;
      engine.draw(fr);
      canvas.dataset.jezeroBackend = cpu ? 'software' : 'webgl2';
      canvas.dataset.frame = [...fr.camera.eye, ...fr.camera.forward].map((n) => n.toFixed(3)).join('/');
      canvas.dataset.triangles = String(fr.rover.indices.length / 3);
      if (marker.current && fr.map) {
        const c = fr.camera,
          d = sub3([0, 0, 1], c.eye),
          z = dot3(d, c.forward),
          f = Math.min(0.94 * h, 0.98 * w);
        marker.current.style.left = w / 2 + (f * dot3(d, c.right)) / z + 'px';
        marker.current.style.top = h / 2 - (f * dot3(d, c.up)) / z + 'px';
      }
    }
    const original = canvas;
    const contextLost = (e: Event) => {
      e.preventDefault();
      fallback();
      noCanvas(!engine);
      paint();
    };
    original.addEventListener('webglcontextlost', contextLost);
    noCanvas(!engine);
    draw.current = paint;
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    paint();
    return () => {
      ro.disconnect();
      original.removeEventListener('webglcontextlost', contextLost);
      engine?.dispose();
      canvas.remove();
      draw.current = null;
    };
  }, []);
  useLayoutEffect(() => draw.current?.(), [axes, sun, shadow, terrain, ribbon, cam, mode]);
  useEffect(() => {
    if (!playing || !drive) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now(),
        dt = Math.min(500, now - last);
      last = now;
      if (!document.hidden)
        seek((p) => Math.min(1, (p ?? 0) + dt / Math.max(5000, Math.min(25000, drive.length * 70))));
    }, 110);
    const hide = () => {
      if (document.hidden) play(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [playing, drive]);
  useEffect(() => {
    if (progress === 1 && drive) {
      play(false);
      index(route.stops.findIndex((s) => s.rmc === drive.to));
      seek(null);
    }
  }, [progress, drive, route]);
  function select(i: number) {
    const j = Math.max(0, Math.min(route.stops.length - 1, i));
    play(false);
    seek(null);
    index(j);
    lookTo(defaultLook(mode, route.stops[j], route, field.current));
  }
  function preset(v: RoverView) {
    modeTo(v);
    lookTo(defaultLook(v, body, route, field.current));
  }
  function turn(yaw: number, pitch: number) {
    lookTo((p) => ({
      ...p,
      yaw: (360 + p.yaw + yaw) % 360,
      pitch: Math.max(mode === 'mat' || mode === 'delta' ? -75 : 2, Math.min(86, p.pitch + pitch)),
    }));
  }
  function zoom(factor: number) {
    lookTo((p) => ({
      ...p,
      range: Math.max(
        mode === 'trajet' ? 150 : 2.35,
        Math.min(mode === 'trajet' ? 40000 : 2800, p.range * factor),
      ),
    }));
  }
  function move(distance: number) {
    const az = ((look.yaw + (mode === 'mat' || mode === 'delta' ? 0 : 180)) * Math.PI) / 180;
    lookTo((p) => {
      const x = p.x + Math.sin(az) * distance,
        y = p.y + Math.cos(az) * distance;
      return Number.isFinite(ground(x, y)) ? { ...p, x, y } : p;
    });
  }
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  function pickMap(px: number, py: number) {
    const el = field.current;
    if (!el || mode !== 'trajet') return;
    const w = el.clientWidth,
      h = el.clientHeight,
      f = Math.min(0.94 * h, 0.98 * w);
    let best = -1,
      limit = 18;
    route.stops.forEach((s, i) => {
      const x = s.east - body.east,
        y = s.north - body.north,
        d = sub3([x, y, ground(x, y)], cam.eye),
        z = dot3(d, cam.forward);
      if (z <= 0) return;
      const dist = Math.hypot(
        w * 0.5 + (f * dot3(d, cam.right)) / z - px,
        h * 0.5 - (f * dot3(d, cam.up)) / z - py,
      );
      if (dist < limit) {
        limit = dist;
        best = i;
      }
    });
    if (best >= 0) select(best);
  }
  const dem = surveyElevation(grids, body.east, body.north)!;
  const elevation = progress !== null && progress > 0 && progress < 1 ? dem.z : body.altitude;
  return (
    <>
      <div
        className={'jezero-field survey-field' + (full ? ' jezero-expanded' : '')}
        ref={field}
        tabIndex={0}
        aria-label="Terrain de Jezero en trois dimensions"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') turn(-8, 0);
          else if (e.key === 'ArrowRight') turn(8, 0);
          else if (e.key === 'ArrowUp') move(mode === 'trajet' ? 250 : 1);
          else if (e.key === 'ArrowDown') move(mode === 'trajet' ? -250 : -1);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if ((e.target as Element).closest('button')) return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const x = e.clientX - d.x,
            y = e.clientY - d.y;
          d.x = e.clientX;
          d.y = e.clientY;
          d.moved += Math.abs(x) + Math.abs(y);
          if (x || y) turn((mode === 'mat' || mode === 'delta' ? 1 : -1) * x * 0.3, y * 0.22);
        }}
        onPointerUp={(e) => {
          if (drag.current && drag.current.moved < 5) {
            const rect = e.currentTarget.getBoundingClientRect();
            pickMap(e.clientX - rect.left, e.clientY - rect.top);
          }
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        {mode === 'trajet' && (
          <span className="jezero-marker" ref={marker}>
            Perseverance
          </span>
        )}
        <button className="jezero-expand" type="button" aria-pressed={full} onClick={() => expand(!full)}>
          {full ? 'Réduire la vue' : 'Agrandir la vue'}
        </button>
        <div className="survey-readout">
          <span>
            Sol {body.sol} · {fmt(coords.lat, 4)}° N · {fmt(coords.lon, 4)}° E
          </span>
          <span>
            Altitude {fmt(elevation)} m · un point de relief tous les {fmt(dem.spacing, 1)} m
          </span>
        </div>
      </div>
      {lost && (
        <p role="status">
          Ce navigateur n’arrive pas à dessiner le relief. Tu peux encore choisir un arrêt de la mission ou rejouer un
          déplacement : le jour martien (« Sol »), la position et l’altitude sont écrits juste au-dessus, en bas du
          cadre. Pour voir le paysage, essaie avec un autre navigateur ou un autre appareil.
        </p>
      )}
      <div className="jezero-controls">
        <div className="jezero-actions" role="group" aria-label="Point de vue">
          {Object.entries(modes).map(([v, label]) => (
            <button type="button" key={v} aria-pressed={mode === v} onClick={() => preset(v as RoverView)}>
              {label}
            </button>
          ))}
          {mode !== 'mat' && mode !== 'delta' && (
            <>
              <button aria-label="Rapprocher la caméra" type="button" onClick={() => zoom(0.78)}>
                <Plus />
              </button>
              <button aria-label="Éloigner la caméra" type="button" onClick={() => zoom(1.28)}>
                <Minus />
              </button>
            </>
          )}
          <button
            aria-label="Avancer sur le terrain"
            type="button"
            onClick={() => move(mode === 'trajet' ? 250 : 1)}
          >
            <ArrowUp />
          </button>
          <button
            aria-label="Reculer sur le terrain"
            type="button"
            onClick={() => move(mode === 'trajet' ? -250 : -1)}
          >
            <ArrowDown />
          </button>
        </div>
        <div className="jezero-actions">
          <label>
            Étape de la mission (un sol est un jour martien){' '}
            <select value={idx} onChange={(e) => select(+e.target.value)}>
              {route.stops.map((s, i) => (
                <option key={s.rmc} value={i}>
                  Arrêt {i + 1} · sol {s.sol}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => select(0)}>
            Site d’atterrissage
          </button>
          <button type="button" onClick={() => select(route.stops.findLastIndex((p) => p.sol === 693))}>
            Dépôt des échantillons
          </button>
          <button type="button" onClick={() => select(route.stops.findIndex((p) => p.sol === 1354))}>
            Haut du bord du cratère
          </button>
          <button type="button" onClick={() => select(route.stops.length - 1)}>
            Dernière position connue
          </button>
        </div>
        <label className="jezero-slider">
          Parcourir les positions{' '}
          <input
            type="range"
            min={0}
            max={route.stops.length - 1}
            value={idx}
            aria-valuetext={'Arrêt ' + (idx + 1) + ' · sol ' + stop.sol}
            onChange={(e) => select(+e.target.value)}
          />
        </label>
        <div className="jezero-actions">
          <button
            type="button"
            disabled={!drive || drive.length < 0.5}
            aria-pressed={playing}
            onClick={() => {
              if (!playing && (progress === null || progress === 1)) seek(0);
              play(!playing);
            }}
          >
            {playing ? 'Mettre le trajet en pause' : 'Rejouer ce déplacement'}
          </button>
          {drive && drive.length >= 0.5 && (
            <label>
              Déplacement de {fmt(drive.length, 1)} m{' '}
              <input
                type="range"
                aria-label="Progression sur le trajet"
                min={0}
                max={100}
                value={progress === null ? (drive.to === stop.rmc ? 100 : 0) : Math.round(progress * 100)}
                onChange={(e) => {
                  play(false);
                  seek(+e.target.value / 100);
                }}
              />
            </label>
          )}
          <label>
            Heure sur place{' '}
            <input
              type="range"
              min={7}
              max={17}
              step={0.25}
              value={hour}
              onChange={(e) => timeTo(+e.target.value)}
            />
            <output>
              {Math.floor(hour)} h {String(Math.round((hour % 1) * 60)).padStart(2, '0')}
            </output>
          </label>
          {mode !== 'trajet' && (
            <label>
              <input type="checkbox" checked={track} onChange={(e) => trackTo(e.target.checked)} /> Trajet
              dessiné au sol
            </label>
          )}
        </div>
        <details>
          <summary>Qu’est-ce qui est mesuré, qu’est-ce qui est simulé ?</summary>
          <p>
            Perseverance est un rover, un robot à six roues qui explore Mars. Ici, il est tourné vers{' '}
            {fmt((body.yaw + 360) % 360, 1)}° (0° : nord). Il penche de {fmt(Math.abs(body.pitch), 1)}° dans sa longueur et
            de {fmt(Math.abs(body.roll), 1)}° sur le côté.
          </p>
          <p>
            Les {route.stops.length} arrêts et les {route.drives.length} déplacements viennent de la carte de la
            mission, publiée par la NASA. Elle va jusqu’au sol {route.stops.at(-1)!.sol}. Pendant un trajet
            rejoué, le temps passe plus vite et le rover suit sa trace. À l’arrêt, sa position et son
            inclinaison sont celles que la NASA a publiées.
          </p>
          <p>
            Les hauteurs viennent de photos prises depuis l’orbite de Mars, sous plusieurs angles, par les caméras
            CTX et HiRISE. Sous le rover, le terrain est ajusté à son inclinaison. Les pierres, les couleurs,
            la lumière à l’heure choisie et la position du mât, qui porte les caméras, sont simulées.
          </p>
          <p>
            <a href="https://science.nasa.gov/mission/mars-2020-perseverance/location-map/">Carte NASA/JPL</a>{' '}
            ·{' '}
            <a href="https://astrogeology.usgs.gov/search/map/mars-2020-jezero-crater-landing-site-products">
              Relief USGS
            </a>{' '}
            · <a href="https://science.nasa.gov/3d-resources/mars-2020-perseverance-rover/">Modèle 3D de la NASA</a>
          </p>
        </details>
      </div>
    </>
  );
}
export function Perseverance({ onExit }: { onExit: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, ready] = useState<JezeroData | null>(null),
    [attempt, retry] = useState(0),
    [error, fail] = useState(false);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let open = true;
    loadJezero().then(
      (d) => {
        if (open) ready(d);
      },
      () => {
        if (open) fail(true);
      },
    );
    return () => {
      open = false;
    };
  }, [attempt]);
  return (
    <dialog className="mars-survey jezero" ref={dialog} aria-labelledby="jezero-title" onCancel={onExit}>
      <header>
        <h2 id="jezero-title">Perseverance à Jezero</h2>
        <button type="button" aria-label="Revenir en orbite martienne" onClick={onExit}>
          <X />
        </button>
      </header>
      {data ? (
        <Surface data={data} />
      ) : error ? (
        <p role="alert">
          Une partie du terrain ou du rover ne s’est pas chargée.{' '}
          <button
            type="button"
            onClick={() => {
              fail(false);
              retry((n) => n + 1);
            }}
          >
            Recharger Jezero
          </button>
        </p>
      ) : (
        <p role="status">Chargement du terrain de Jezero et du rover…</p>
      )}
    </dialog>
  );
}
