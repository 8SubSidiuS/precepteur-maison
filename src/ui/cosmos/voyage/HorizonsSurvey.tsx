'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Orbit, X } from 'lucide-react';
import { loadSolarSlopes, type SolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import { plutoRadii, type PlutoBody } from '@/engines/cosmos/physics/plutoSystem';
import { horizonsCoverage, horizonsSites } from '@/engines/cosmos/renderer/newHorizons';
import {
  readHorizonsLight,
  nightTerrain,
  readHorizonsVisit,
  horizonsFrame,
  visitAddress,
  type HorizonsVisit,
} from '@/engines/cosmos/renderer/horizonsFlight';
import { flightNames, type FlightWorld } from '@/engines/cosmos/renderer/planetFlight';
import { surfaceNormal } from '@/engines/cosmos/renderer/surfaceRadar';
import { radiusAlong } from '@/engines/cosmos/renderer/radialShape';
import { solarLensPixels } from '@/engines/cosmos/renderer/solarDetail';
import { useSurfaceNavigation } from './useRadarNavigation';
import { Raster } from './FlightRasterCanvas';

const degrees = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export function HorizonsSurvey({
  body,
  world,
  day,
  onExit,
}: {
  body: PlutoBody;
  world: FlightWorld;
  day: number;
  onExit: () => void;
}) {
  const [v, setV] = useState(() => readHorizonsVisit(new URLSearchParams(location.search), body));
  const [terrain, setTerrain] = useState<SolarSlopes>(),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  const [viewport, setViewport] = useState({ w: 800, h: 450, dpr: 1 }),
    [moving, setMoving] = useState(false),
    [immersive, setImmersive] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null),
    expand = useRef<HTMLButtonElement>(null);
  const timer = useRef(0),
    addressAt = useRef(-Infinity),
    pending = useRef<HorizonsVisit | null>(null);
  const sites = Object.entries(horizonsSites[body]);
  const site = sites.find(([, s]) => s.lat === v.lat && s.lon === v.lon);
  function save() {
    if (!pending.current) return;
    const url = new URL(location.href);
    visitAddress(url.searchParams, body, pending.current);
    pending.current = null;
    history.replaceState(null, '', url);
    addressAt.current = performance.now();
  }
  useLayoutEffect(() => {
    const d = dialog.current!,
      el = field.current!,
      opener = document.activeElement;
    d.showModal();
    const resize = () =>
      setViewport({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight), dpr: devicePixelRatio });
    resize();
    const obs = new ResizeObserver(resize);
    obs.observe(el);
    window.addEventListener('pagehide', save);
    return () => {
      obs.disconnect();
      clearTimeout(timer.current);
      window.removeEventListener('pagehide', save);
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [body]);
  useEffect(() => {
    let open = true;
    const load = () => {
      setFailed(false);
      void loadSolarSlopes(body)
        .then((data) => {
          if (open) setTerrain(data);
        })
        .catch(() => {
          if (open) setFailed(true);
        });
    };
    load();
    window.addEventListener('online', load);
    return () => {
      open = false;
      window.removeEventListener('online', load);
    };
  }, [body, attempt]);
  function change(next: HorizonsVisit, motion = false) {
    clearTimeout(timer.current);
    pending.current = next;
    if (!motion || performance.now() - addressAt.current >= 450) save();
    setV(next);
    setMoving(motion);
    if (motion)
      timer.current = window.setTimeout(() => {
        save();
        setMoving(false);
      }, 180);
  }
  const coverage = terrain && horizonsCoverage(terrain, v.lat, v.lon);
  const altitude = terrain
    ? (radiusAlong(terrain.shape!, ...surfaceNormal(v.lat, v.lon), 1) - 1) * 1000 * plutoRadii[body]
    : 0;
  const size = solarLensPixels(viewport.w, viewport.h, viewport.dpr, moving, 260000, immersive);
  const { request, spanKm, elevation, companionElevation, sun, shine } = horizonsFrame(
    body,
    v,
    world,
    day,
    size,
    viewport.w / viewport.h,
    altitude,
  );
  const companion = body === 'pluto' ? 'Charon' : 'Pluton';
  const [sx, sy, sz] = sun,
    [px, py, pz] = shine.direction;
  const night = useMemo(
    () =>
      terrain && v.light === 'compagnon' && shine.flux > 0
        ? nightTerrain(terrain, body, [sx, sy, sz], [px, py, pz])
        : undefined,
    [terrain, body, v.light, shine.flux, sx, sy, sz, px, py, pz],
  );
  request.moving = moving;
  const gestures = useSurfaceNavigation(field, plutoRadii[body], 2000, v, spanKm, change);
  const signature = [
    body,
    v.lat,
    v.lon,
    v.height,
    v.tilt,
    v.bearing,
    v.light,
    day,
    size,
    viewport.w,
    viewport.h,
    moving,
  ].join('/');
  function toggleView(on: boolean) {
    setImmersive(on);
    requestAnimationFrame(() => (on ? field.current : expand.current)?.focus({ preventScroll: true }));
  }
  return (
    <dialog
      ref={dialog}
      className={'free-pilot fixed-framing halley-flight uranus-encounter' + (immersive ? ' clear-view' : '')}
      aria-labelledby="horizons-title"
      onCancel={(e) => {
        e.preventDefault();
        if (immersive) toggleView(false);
        else onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="horizons-title">
          <Orbit size={18} />
          Reliefs de {flightNames[body]}
        </h2>
        <span>Sonde New Horizons</span>
        <button
          ref={expand}
          type="button"
          aria-label="Masquer les instruments"
          onClick={() => toggleView(true)}
        >
          <Maximize2 size={18} />
        </button>
        <button type="button" aria-label="Quitter le survol" onClick={onExit}>
          <X size={18} />
        </button>
      </header>
      <div
        ref={field}
        className="pilot-field"
        tabIndex={0}
        data-orbitable="true"
        role="img"
        aria-label={'Terrain de ' + (site?.[1].label ?? flightNames[body])}
        style={{ touchAction: 'none' }}
        {...gestures}
      >
        {terrain && (
          <div
            className="uranian-surface"
            data-world={body}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          >
            <Raster request={request} signature={signature} surveyData={terrain} />
          </div>
        )}
        {!immersive && (
          <>
            <div className="halley-earth-readout">
              <strong>{site?.[1].label ?? flightNames[body]}</strong>
              <span>
                {degrees.format(Math.abs(v.lat))}° {v.lat < 0 ? 'S' : 'N'} · {degrees.format(Math.abs(v.lon))}
                ° {v.lon < 0 ? 'O' : 'E'}
              </span>
            </div>
            <span className="halley-distance">
              {v.height.toLocaleString('fr-FR')} km au-dessus du point visé
            </span>
          </>
        )}
      </div>
      {immersive && (
        <button type="button" className="pilot-instruments" onClick={() => toggleView(false)}>
          Afficher les instruments
        </button>
      )}
      <section
        className="exo-instruments galactic-crossing halley-instruments"
        aria-label="Instruments de survol"
      >
        {!terrain && (
          <p role="status">
            {failed ? (
              <>
                {'Le relief ne s’est pas chargé. '}
                <button onClick={() => retry((n) => n + 1)}>Réessayer le chargement</button>
              </>
            ) : (
              'Chargement du relief mesuré par New Horizons…'
            )}
          </p>
        )}
        <div className="exo-rail">
          <label>
            Destination{' '}
            <select
              value={site?.[0] ?? ''}
              onChange={(e) => {
                const found = sites.find(([k]) => k === e.target.value);
                if (found) change({ ...v, ...found[1] });
              }}
            >
              {!site && <option value="">Point exploré</option>}
              {sites.map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Éclairage{' '}
            <select
              value={v.light}
              onChange={(e) => change({ ...v, light: readHorizonsLight(e.target.value) })}
            >
              <option value="rasant">Soleil bas (simulé)</option>
              <option value="soleil">Soleil à la date du voyage</option>
              <option value="compagnon">Nuit éclairée par {companion} (pose longue)</option>
            </select>
          </label>
        </div>
        <div className="exo-rail">
          {(
            [
              ['height', 'Hauteur', 6, 2000, ' km'],
              ['bearing', 'Direction', 0, 359, '°'],
              ['tilt', 'Inclinaison', 0, 82, '°'],
            ] as const
          ).map(([key, label, min, max, suffix]) => (
            <label key={key}>
              {label} · {v[key]}
              {suffix}
              <input
                type="range"
                aria-label={label}
                min={min}
                max={max}
                value={v[key]}
                onChange={(e) => change({ ...v, [key]: Number(e.target.value) }, true)}
              />
            </label>
          ))}
        </div>
        {coverage && (
          <output>
            Au point visé :{' '}
            {coverage.stereo
              ? 'altitude d’environ ' + (Math.round(altitude / 100) * 100).toLocaleString('fr-FR') + ' m'
              : 'altitude inconnue'}
            , {coverage.visible ? 'sol photographié par la sonde' : 'sol non photographié'}
          </output>
        )}
        {v.light === 'compagnon' && (
          <p>
            Lumière multipliée par {degrees.format(request.incidentGain ?? 1)} pour voir dans la nuit. {companion}{' '}
            est à{' '}
            {degrees.format(Math.abs(companionElevation))}°{' '}
            {companionElevation >= 0 ? 'au-dessus de' : 'sous'} l’horizon.
            {night && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() =>
                    change({
                      ...v,
                      ...night,
                      ...(body === 'pluto' && { height: Math.min(v.height, 24) }),
                      tilt: body === 'pluto' ? 20 : 35,
                    })
                  }
                >
                  Survoler la nuit éclairée
                </button>
              </>
            )}
          </p>
        )}
        {v.light !== 'rasant' && (
          <p>
            Le Soleil est à {degrees.format(Math.abs(elevation))}° {elevation >= 0 ? 'au-dessus de' : 'sous'}{' '}
            l’horizon.
          </p>
        )}
        <details>
          <summary>Comment explorer le relief ?</summary>
          <p>
            Fais glisser le terrain ou utilise les flèches pour voler. Pince avec deux doigts ou tourne la
            molette pour changer de hauteur. Une direction de 0° vise le nord. « Soleil bas (simulé) » fait
            ressortir les pentes, même s’il fait nuit à cet endroit.
          </p>
          <p>
            La nuit, {companion} renvoie parfois un peu de lumière du Soleil vers le sol, comme notre Lune. La pose
            longue permet de la voir : c’est une photo qui reçoit la lumière plus longtemps.{' '}
            <a
              href={
                body === 'pluto'
                  ? 'https://arxiv.org/abs/2110.11976'
                  : 'https://science.nasa.gov/blogs/new-horizons/2016/06/03/processing-plutos-pictures/'
              }
              target="_blank"
              rel="noreferrer"
            >
              Observation par New Horizons
            </a>
          </p>
          <p>
            L’altitude 0 correspond à une boule parfaite de {degrees.format(plutoRadii[body])} km de rayon. Dans
            les cinq lieux proposés, il y a un point tous les 300 m environ. L’altitude est connue à 100 m près
            aux meilleurs endroits, et à 1 500 m près aux moins bons. Cela dépend des photos prises en 2015.
          </p>
          <a
            href="https://pds.nasa.gov/ds-view/pds/viewProfile.jsp?dsid=NH-P%2FPSA-LORRI%2FMVIC-5-GEOPHYS-V1.0"
            target="_blank"
            rel="noreferrer"
          >
            Mesures de New Horizons (caméras LORRI et MVIC)
          </a>
        </details>
      </section>
    </dialog>
  );
}
