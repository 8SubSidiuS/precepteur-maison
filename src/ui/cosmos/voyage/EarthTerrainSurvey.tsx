'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Globe2, X } from 'lucide-react';
import { loadRegion, regionAt, type EarthRegion } from '@/engines/cosmos/renderer/earthRegion';
import { EarthDisc } from '../EarthDisc';
import { BLUE_MARBLE_SOURCE } from '@/engines/cosmos/renderer/earthSurface';
import {
  earthTerrainCamera,
  panTerrain,
  readTerrainVisit,
  saveTerrainVisit,
  solarMinute,
  terrainStops,
  type TerrainStop,
  type TerrainVisit,
} from '@/engines/cosmos/renderer/earthTerrainFlight';
import {
  loadTopography,
  sampleTopography,
  type EarthTopography,
} from '@/engines/cosmos/renderer/earthTopography';
import { solarLensPixels } from '@/engines/cosmos/renderer/solarDetail';
import { solarAltitude, subsolarPoint } from '@/engines/cosmos/physics/daylight';

export function EarthTerrainSurvey({ onExit }: { onExit: () => void }) {
  const [visit, setVisit] = useState(() =>
    readTerrainVisit(new URLSearchParams(typeof window === 'undefined' ? '' : location.search)),
  );
  const [terrain, setTerrain] = useState<EarthTopography>(),
    [moving, setMoving] = useState(false);
  const [worldUnavailable, setWorldUnavailable] = useState(false);
  const [regionUnavailable, setRegionUnavailable] = useState<TerrainStop>();
  const [retry, setRetry] = useState(0);
  const [size, setSize] = useState({ w: 900, h: 450, dpr: 1 });
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; v: TerrainVisit; span: number } | null>(null);
  const settle = useRef(0);
  useLayoutEffect(() => {
    const d = dialog.current!,
      f = field.current!,
      opener = document.activeElement;
    d.showModal();
    const resize = () =>
      setSize({
        w: Math.max(1, f.clientWidth),
        h: Math.max(1, f.clientHeight),
        dpr: window.devicePixelRatio,
      });
    resize();
    const obs = new ResizeObserver(resize);
    obs.observe(f);
    return () => {
      clearTimeout(settle.current);
      obs.disconnect();
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    let alive = true;
    const load = () =>
      loadTopography(8192)
        .catch(() => loadTopography(4096))
        .then((map) => {
          if (alive) {
            setTerrain(map);
            setWorldUnavailable(false);
          }
        })
        .catch(() => {
          if (alive) setWorldUnavailable(true);
        });
    void load();
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener('online', load);
    };
  }, [retry]);
  function change(v: TerrainVisit, motion = false) {
    clearTimeout(settle.current);
    setMoving(motion);
    if (motion) settle.current = window.setTimeout(() => setMoving(false), 180);
    setVisit(v);
    saveTerrainVisit(v);
  }
  const regionId = regionAt(visit.latitude, visit.longitude),
    [local, setLocal] = useState<EarthRegion>();
  useEffect(() => {
    if (!regionId) return;
    let alive = true;
    const load = () =>
      loadRegion(regionId)
        .then((r) => {
          if (alive) {
            setLocal(r);
            setRegionUnavailable(undefined);
          }
        })
        .catch(() => {
          if (alive) setRegionUnavailable(regionId);
        });
    void load();
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener('online', load);
    };
  }, [regionId, retry]);
  const cell = new Float64Array(4);
  if (terrain)
    sampleTopography(
      { ...terrain, region: local?.id === regionId ? local : undefined },
      0.5 + visit.longitude / 360,
      0.5 - visit.latitude / 180,
      0,
      cell,
    );
  const aspect = size.w / size.h,
    camera = earthTerrainCamera(visit, aspect, cell[0]);
  const sun = subsolarPoint(Date.parse(visit.date + 'T00:00:00Z') + visit.minutes * 60000);
  const match = Object.entries(terrainStops).find(
    ([, s]) => s.latitude === visit.latitude && s.longitude === visit.longitude,
  );
  const resolution = solarLensPixels(size.w, size.h, size.dpr, moving, 260000) * Math.min(1, aspect);
  const coordinate = (n: number, lat: boolean) =>
    Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) +
    '° ' +
    (lat ? (n < 0 ? 'S' : 'N') : n < 0 ? 'O' : 'E');
  return (
    <dialog
      ref={dialog}
      className="free-pilot fixed-framing halley-flight uranus-encounter"
      aria-labelledby="earth-survey-title"
      onCancel={(e) => {
        e.preventDefault();
        onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="earth-survey-title">
          <Globe2 size={18} /> Reliefs de la Terre
        </h2>
        <span>{visit.altitude} km d’altitude</span>
        <button type="button" aria-label="Quitter le survol" onClick={onExit}>
          <X size={18} />
        </button>
      </header>
      <div
        className="pilot-field"
        ref={field}
        data-orbitable="true"
        tabIndex={0}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.35 : 0.08;
          const offset = (
            {
              ArrowLeft: [step, 0],
              ArrowRight: [-step, 0],
              ArrowUp: [0, step],
              ArrowDown: [0, -step],
            } as Record<string, number[]>
          )[e.key];
          if (offset) {
            e.preventDefault();
            change(panTerrain(visit, offset[0], offset[1], camera.framing.span * 6378));
          }
        }}
        role="img"
        aria-label={'Survol de la Terre · ' + (match?.[1].name ?? coordinate(visit.latitude, true))}
        onPointerDown={(e) => {
          if (drag.current || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            v: visit,
            span: camera.framing.span * 6378,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d?.id === e.pointerId)
            change(panTerrain(d.v, (e.clientX - d.x) / size.w, (e.clientY - d.y) / size.w, d.span), true);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div
          className="earth-through-lens"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        >
          <EarthDisc
            key={retry}
            region={local?.id === regionId ? local : undefined}
            regionId={regionId}
            view={camera.view}
            framing={camera.framing}
            sun={sun}
            resolution={Math.max(1, Math.round(resolution))}
            moving={moving}
          />
        </div>
        <div className="halley-earth-readout">
          <strong>{match?.[1].name ?? 'Terre'}</strong>
          <span>
            {coordinate(visit.latitude, true)} · {coordinate(visit.longitude, false)}
          </span>
        </div>
        <span className="halley-distance">
          {String(Math.floor(visit.minutes / 60)).padStart(2, '0')}:
          {String(visit.minutes % 60).padStart(2, '0')} UTC
        </span>
      </div>
      <section
        className="exo-instruments galactic-crossing halley-instruments"
        aria-label="Commandes du survol"
      >
        <div className="exo-rail">
          <label>
            Région{' '}
            <select
              value={match?.[0] ?? ''}
              onChange={(e) => {
                const s = terrainStops[e.currentTarget.value as TerrainStop];
                if (s)
                  change({
                    ...visit,
                    latitude: s.latitude,
                    longitude: s.longitude,
                    minutes: solarMinute(visit.date, s.longitude, 8),
                  });
              }}
            >
              {!match && <option value="">Point exploré</option>}
              {Object.entries(terrainStops).map(([key, s]) => (
                <option key={key} value={key}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {terrain && (
            <output>
              Au centre de l’image : {cell[1] > 0.5 ? 'eau' : 'terre ferme'}, altitude{' '}
              {(Math.round(cell[0] / 10) * 10).toLocaleString('fr-FR')} m
            </output>
          )}
        </div>
        <div className="exo-rail">
          <label>
            Altitude{' '}
            <input
              type="range"
              min="120"
              max="1800"
              step="10"
              value={visit.altitude}
              onChange={(e) => change({ ...visit, altitude: e.currentTarget.valueAsNumber }, true)}
            />
            <output>{visit.altitude} km</output>
          </label>
          <label>
            Inclinaison{' '}
            <input
              type="range"
              min="0"
              max="81"
              value={visit.tilt}
              onChange={(e) => change({ ...visit, tilt: e.currentTarget.valueAsNumber }, true)}
            />
            <output>{visit.tilt}°</output>
          </label>
          <label>
            Direction{' '}
            <input
              type="range"
              min="0"
              max="359"
              value={visit.bearing}
              onChange={(e) => change({ ...visit, bearing: e.currentTarget.valueAsNumber }, true)}
            />
            <output>{visit.bearing}°</output>
          </label>
        </div>
        <div className="exo-rail">
          <label>
            Heure UTC{' '}
            <input
              type="range"
              min="0"
              max="1439"
              value={visit.minutes}
              onChange={(e) => change({ ...visit, minutes: e.currentTarget.valueAsNumber }, true)}
            />
          </label>
          <button
            type="button"
            onClick={() => change({ ...visit, minutes: solarMinute(visit.date, visit.longitude, 8) })}
          >
            Lumière du matin
          </button>
          <button
            type="button"
            onClick={() => change({ ...visit, minutes: solarMinute(visit.date, visit.longitude, 17) })}
          >
            Lumière du soir
          </button>
          <label>
            <input
              type="checkbox"
              checked={visit.clouds}
              onChange={(e) => change({ ...visit, clouds: e.currentTarget.checked })}
            />{' '}
            Nuages simulés
          </label>
        </div>
        <div className="exo-rail">
          <label>
            Date UTC{' '}
            <input
              type="date"
              min="2000-01-01"
              max="2099-12-31"
              value={visit.date}
              onChange={(e) => {
                const date = e.currentTarget.value;
                if (date && e.currentTarget.validity.valid) change({ ...visit, date });
              }}
            />
          </label>
          <output>
            {solarAltitude(visit.latitude, visit.longitude, sun) < 0
              ? 'Soleil couché au centre de l’image'
              : 'Soleil levé au centre de l’image'}
            , hauteur {Math.round(solarAltitude(visit.latitude, visit.longitude, sun))}°
          </output>
        </div>
        {(worldUnavailable || (regionId && regionUnavailable === regionId)) && (
          <p role="status">
            {worldUnavailable
              ? 'Le relief de la Terre ne s’est pas chargé.'
              : 'Le relief détaillé de cette région ne s’est pas chargé.'}{' '}
            <button type="button" onClick={() => setRetry((n) => n + 1)}>
              Réessayer le chargement
            </button>
          </p>
        )}
        <details>
          <summary>Comment explorer le relief ?</summary>
          <p>
            Fais glisser le paysage ou utilise les flèches du clavier pour avancer. Avec une inclinaison de 0°, la
            caméra regarde droit vers le sol. Avec une direction de 0°, elle regarde vers le nord. Quand le
            Soleil est bas, les montagnes projettent leur ombre sur les vallées.
          </p>
          <p>
            UTC est l’heure commune à toute la planète. En France, ajoute 1 heure en hiver et 2 heures en été.
          </p>
          <p>
            Les altitudes viennent du relevé mondial ETOPO 2022. Les côtes et les lacs viennent des cartes Natural
            Earth. À l’équateur, il y a un point mesuré tous les 4,9 km environ. Dans les six régions
            proposées, il y en a un tous les 460 m environ du nord au sud. Les couleurs du sol sont celles de
            juillet 2004. La lumière du Soleil suit la date et l’heure choisies. Le niveau des lacs ne change
            jamais.
          </p>
          <p>
            <a
              href="https://www.ncei.noaa.gov/products/etopo-global-relief-model"
              target="_blank"
              rel="noreferrer"
            >
              Altitudes de la NOAA
            </a>{' '}
            ·{' '}
            <a
              href="https://www.naturalearthdata.com/downloads/10m-physical-vectors/"
              target="_blank"
              rel="noreferrer"
            >
              Côtes et lacs
            </a>{' '}
            ·{' '}
            <a
              href={BLUE_MARBLE_SOURCE}
              target="_blank"
              rel="noreferrer"
            >
              Couleurs de la NASA
            </a>
          </p>
        </details>
      </section>
    </dialog>
  );
}
