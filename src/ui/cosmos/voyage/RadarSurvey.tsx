'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Radar as RadarIcon, X } from 'lucide-react';
import { loadSolarSlopes, type SolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import { measurement, titanEcho, sotraSection } from '@/engines/cosmos/renderer/titanSurvey';
import {
  reliefSection,
  profilePose,
  radarFrame,
  radarRadius,
  radarSites,
  radarSiteHeight,
  readRadar,
  surfaceNormal,
  surveyAltitude,
  visitSite,
  type RadarBody,
  type RadarLayer,
  type RadarVisit,
} from '@/engines/cosmos/renderer/surfaceRadar';
import { venusSignal, maxwellProfile } from '@/engines/cosmos/renderer/venusSurvey';
import { solarLensPixels } from '@/engines/cosmos/renderer/solarDetail';
import { useSurfaceNavigation } from './useRadarNavigation';
import { Raster } from './FlightRasterCanvas';

const layers: Record<RadarLayer, string> = {
  echo: 'Échos radar',
  compose: 'Radar et relief',
  altitude: 'Altitudes',
  mesures: 'Zones mesurées',
  emission: 'Micro-ondes du sol',
};
const siteAt = (v: RadarVisit, body: RadarBody) =>
  Object.entries(radarSites[body]).find(([, s]) => s.lat === v.lat && s.lon === v.lon);
function save(v: RadarVisit, body: RadarBody) {
  const url = new URL(location.href),
    site = siteAt(v, body);
  if (site) url.searchParams.set('site-radar', site[0]);
  else url.searchParams.delete('site-radar');
  for (const [key, value] of Object.entries({
    'lat-radar': v.lat,
    'lon-radar': v.lon,
    'cap-radar': v.bearing,
    'angle-radar': v.tilt,
    'alt-radar': v.height,
    'lampe-radar': v.lamp,
    'couche-radar': v.layer,
  }))
    url.searchParams.set(key, String(value));
  history.replaceState(null, '', url);
}
function locationText(v: RadarVisit) {
  const num = (n: number) => Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  return num(v.lat) + '° ' + (v.lat < 0 ? 'S' : 'N') + ' · ' + num(v.lon) + '° ' + (v.lon < 0 ? 'O' : 'E');
}
export function RadarSurvey({ body, onExit }: { body: RadarBody; onExit: () => void }) {
  const venus = body === 'venus',
    world = venus ? 'Vénus' : 'Titan',
    mission = venus ? 'Magellan' : 'Cassini',
    radius = radarRadius[body];
  const [v, setV] = useState(() =>
    readRadar(new URLSearchParams(typeof window === 'undefined' ? '' : location.search), body),
  );
  const [terrain, setTerrain] = useState<SolarSlopes>(),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [size, setSize] = useState({ w: 800, h: 450, dpr: 1 }),
    [moving, setMoving] = useState(false),
    [playing, setPlaying] = useState(false),
    [immersive, setImmersive] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null),
    expand = useRef<HTMLButtonElement>(null),
    wasImmersive = useRef(false),
    timer = useRef(0),
    animation = useRef(0),
    flightIndex = useRef<number | null>(null),
    latest = useRef(v),
    addressAt = useRef(-Infinity),
    pendingAddress = useRef(false);
  function flushAddress() {
    if (!pendingAddress.current) return;
    save(latest.current, body);
    addressAt.current = performance.now();
    pendingAddress.current = false;
  }
  useLayoutEffect(() => {
    const d = dialog.current!,
      f = field.current!,
      opener = document.activeElement;
    d.showModal();
    const resize = () =>
      setSize({ w: Math.max(1, f.clientWidth), h: Math.max(1, f.clientHeight), dpr: devicePixelRatio });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(f);
    return () => {
      observer.disconnect();
      clearTimeout(timer.current);
      cancelAnimationFrame(animation.current);
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    if (immersive) field.current?.focus({ preventScroll: true });
    else if (wasImmersive.current) expand.current?.focus({ preventScroll: true });
    wasImmersive.current = immersive;
  }, [immersive]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      setFailed(false);
      void loadSolarSlopes(body)
        .then((data) => {
          if (alive) setTerrain(data);
        })
        .catch(() => {
          if (alive) setFailed(true);
        });
    };
    load();
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener('online', load);
    };
  }, [attempt, body]);
  function stopFlight() {
    cancelAnimationFrame(animation.current);
    animation.current = 0;
    setPlaying(false);
    setMoving(false);
    flushAddress();
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stopFlight();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', flushAddress);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', flushAddress);
    };
  }, [body]);
  function present(next: RadarVisit, motion: boolean, continuous = false) {
    clearTimeout(timer.current);
    latest.current = next;
    pendingAddress.current = true;
    if (!motion || performance.now() - addressAt.current >= 450) flushAddress();
    setMoving(motion);
    if (motion && !continuous)
      timer.current = window.setTimeout(() => {
        flushAddress();
        setMoving(false);
      }, 160);
    setV(next);
  }
  function change(next: RadarVisit, motion = false) {
    cancelAnimationFrame(animation.current);
    animation.current = 0;
    setPlaying(false);
    flightIndex.current = null;
    present(next, motion);
  }
  const aspect = size.w / size.h,
    alt = terrain ? surveyAltitude(terrain, v.lat, v.lon) : 0,
    n = surfaceNormal(v.lat, v.lon);
  const request = radarFrame(
    v,
    solarLensPixels(size.w, size.h, size.dpr, moving, 240000, immersive),
    aspect,
    alt,
    body,
  );
  request.moving = moving;
  const span =
    2 *
    request.lens!.halfWidth *
    radius *
    Math.hypot(...request.lens!.eye.map((eye, i) => eye - n[i] * (1 + alt / (1000 * radius))));
  const gestures = useSurfaceNavigation(field, radius, venus ? 12000 : 2800, v, span, change);
  const nearSotra = !venus && Math.abs(v.lat + 14.6) < 2 && Math.abs(v.lon + 40) < 3;
  const nearMaxwell = venus && v.lat >= 61 && v.lat <= 69 && v.lon >= -1 && v.lon <= 12;
  const section = useMemo(() => {
    if (!terrain) return;
    if (nearMaxwell) return reliefSection(terrain, maxwellProfile.ridge, maxwellProfile.trough, 160);
    if (nearSotra) return sotraSection(terrain);
  }, [terrain, nearSotra, nearMaxwell]);
  const sectionEnd = section ? section.points.length - 1 : 0;
  const profileAt =
    flightIndex.current === null
      ? (section?.points.findIndex(
          (p) => Math.abs(p.lat - v.lat) < 0.001 && Math.abs(p.lon - v.lon) < 0.001,
        ) ?? -1)
      : Math.round(flightIndex.current);
  function flySection() {
    if (!section) return;
    if (playing) {
      stopFlight();
      return;
    }
    let index = profileAt >= 0 && profileAt < sectionEnd ? (flightIndex.current ?? profileAt) : 0;
    let previous = performance.now();
    function advance(time: number) {
      const canvas = field.current?.querySelector('canvas');
      if (!canvas) {
        stopFlight();
        return;
      }
      const elapsed = time - previous;
      if (elapsed >= 40 && canvas.dataset.frame === canvas.dataset.requested) {
        index = Math.min(sectionEnd, index + (Math.min(160, elapsed) * sectionEnd) / 24000);
        previous = time;
        sample(index);
        if (index >= sectionEnd) {
          stopFlight();
          return;
        }
      }
      animation.current = requestAnimationFrame(advance);
    }
    const points = section.points;
    const sample = (i: number) => {
      flightIndex.current = i;
      present({ ...v, ...profilePose(points, i), height: venus ? 36 : 24, tilt: 54 }, true, true);
    };
    setPlaying(true);
    sample(index);
    animation.current = requestAnimationFrame(advance);
  }
  const profileY = (metres: number) => (venus ? 38 - metres / 330 : 3 + (1200 - metres) / 100);
  const profileStart = venus ? 'Sommet des monts Maxwell' : 'Fond du creux Sotra',
    profileFinish = venus ? 'Fond du cratère Cleopatra' : 'Sommet du mont Doom';
  const site = siteAt(v, body),
    px = new Float32Array(2);
  if (terrain?.titan) titanEcho(terrain.titan, ...n, px);
  const emission = new Float32Array(2);
  if (terrain?.venus) {
    const u = 0.5 + v.lon / 360,
      t = 0.5 - v.lat / 180;
    venusSignal(terrain.venus, u, t, px);
    venusSignal(terrain.venus, u, t, emission, true);
  }
  const measured = terrain ? measurement(terrain, 0.5 + v.lon / 360, 0.5 - v.lat / 180) : 0;
  const frame = [
    v.lat,
    v.lon,
    v.height,
    v.tilt,
    v.bearing,
    v.lamp,
    v.layer,
    request.size,
    size.w,
    size.h,
    moving,
  ].join('/');
  return (
    <dialog
      ref={dialog}
      className={'free-pilot fixed-framing halley-flight uranus-encounter' + (immersive ? ' clear-view' : '')}
      aria-labelledby={body + '-radar-heading'}
      onCancel={(e) => {
        e.preventDefault();
        if (immersive) setImmersive(false);
        else onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id={body + '-radar-heading'}>
          <RadarIcon size={18} />
          Radar de {world}
        </h2>
        <span>{mission}</span>
        <button
          ref={expand}
          type="button"
          title="Masquer les instruments"
          aria-label="Masquer les instruments"
          onClick={() => setImmersive(true)}
        >
          <Maximize2 size={18} />
        </button>
        <button type="button" onClick={onExit} aria-label="Quitter le survol radar">
          <X size={18} />
        </button>
      </header>
      <div
        ref={field}
        className="pilot-field"
        role="img"
        aria-label={'Survol de ' + world + ' · ' + (site?.[1].label ?? locationText(v))}
        tabIndex={0}
        data-orbitable="true"
        style={{ touchAction: 'none' }}
        {...gestures}
      >
        {terrain && (
          <div
            className="uranian-surface"
            data-world={body}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          >
            <Raster request={request} signature={frame} surveyData={terrain} />
          </div>
        )}
        {!immersive && (
          <div className="halley-earth-readout">
            <strong>
              {site?.[1].label ??
                (profileAt === 0
                  ? profileStart
                  : profileAt === sectionEnd && section
                    ? profileFinish
                    : world)}
            </strong>
            <span>{locationText(v)}</span>
          </div>
        )}
        {!immersive && (
          <span className="halley-distance">
            {v.height.toLocaleString('fr-FR')} km {venus ? 'au-dessus du point visé' : 'd’altitude'}
          </span>
        )}
      </div>
      {immersive && (
        <button type="button" className="pilot-instruments" onClick={() => setImmersive(false)}>
          Afficher les instruments
        </button>
      )}
      <section
        className="exo-instruments galactic-crossing halley-instruments"
        aria-label="Instruments radar"
      >
        {!terrain && (
          <p role="status">
            {failed ? (
              <>
                {'Le relief mesuré par ' + mission + ' ne s’est pas chargé. '}
                <button type="button" onClick={() => setAttempt((i) => i + 1)}>
                  Réessayer le chargement
                </button>
              </>
            ) : (
              'Chargement du relief mesuré par ' + mission + '…'
            )}
          </p>
        )}
        <div className="exo-rail">
          <label>
            Destination{' '}
            <select
              value={site?.[0] ?? ''}
              onChange={(e) => {
                const s = visitSite(body, e.currentTarget.value);
                if (s)
                  change({
                    ...v,
                    height: radarSiteHeight(body, e.currentTarget.value),
                    lat: s.lat,
                    lon: s.lon,
                    layer: e.currentTarget.value === 'mithrim' && v.layer === 'echo' ? 'altitude' : v.layer,
                  });
              }}
            >
              {!site && <option value="">Point exploré</option>}
              {Object.entries(radarSites[body]).map(([key, s]) => (
                <option value={key} key={key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {terrain && (
            <output>
              Altitude du point visé : {Math.round(alt).toLocaleString('fr-FR')} m,{' '}
              {venus
                ? measured > 0.96
                  ? 'mesurée en détail'
                  : Math.abs(measured - 0.5) < 0.03
                    ? 'mesurée, moins en détail'
                    : measured < 0.04
                      ? 'estimée'
                      : 'en partie estimée'
                : measured >= 0.95
                  ? 'mesurée'
                  : measured <= 0.05
                    ? 'estimée'
                    : 'en partie estimée'}
            </output>
          )}
        </div>
        {venus && v.layer === 'emission' && terrain && (
          <output>
            Micro-ondes émises au point visé (de 0 à 1) :{' '}
            {emission[1] > 0.75
              ? (emission[0] / emission[1]).toLocaleString('fr-FR', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })
              : 'pas de mesure'}
          </output>
        )}
        {section && (
          <div>
            <div className="exo-rail">
              {[0, sectionEnd].map((index) => (
                <button
                  type="button"
                  key={index}
                  onClick={() => {
                    const p = section.points[index];
                    change({ ...v, lat: p.lat, lon: p.lon, height: venus ? 48 : 32 });
                  }}
                >
                  {index === 0 ? profileStart : profileFinish}
                </button>
              ))}
            </div>
            <details>
              <summary>
                {venus
                  ? 'Coupe des monts Maxwell au cratère Cleopatra'
                  : 'Coupe du creux Sotra au mont Doom'}
              </summary>
              <figure style={{ margin: '4px 0', maxWidth: 520 }}>
                <svg
                  viewBox="0 0 240 40"
                  role="img"
                  aria-label={
                    venus
                      ? 'Coupe du relief, du sommet des monts Maxwell au fond du cratère Cleopatra'
                      : 'Coupe du relief, du creux Sotra au mont Doom, de gauche à droite'
                  }
                  style={{ width: '100%', height: 76 }}
                >
                  <path
                    d={'M 0 ' + profileY(0) + ' H 240'}
                    stroke="currentColor"
                    opacity=".35"
                    strokeDasharray="2 3"
                    fill="none"
                  />
                  <polyline
                    points={section.points
                      .map((p, i) => (i * 240) / sectionEnd + ',' + profileY(p.metres))
                      .join(' ')}
                    stroke="#75cec5"
                    strokeWidth="1.1"
                    fill="none"
                  />
                  {profileAt >= 0 && (
                    <circle
                      cx={(profileAt * 240) / sectionEnd}
                      cy={profileY(section.points[profileAt].metres)}
                      r="2.5"
                      fill="#f8d09c"
                    />
                  )}
                </svg>
                <figcaption>
                  Cette coupe mesure {section.lengthKm.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km de long.
                  Entre ses deux bouts, la différence d’altitude est de{' '}
                  {(
                    Math.abs(section.points[sectionEnd].metres - section.points[0].metres) / 1000
                  ).toLocaleString('fr-FR', {
                    maximumFractionDigits: 2,
                  })}{' '}
                  km. Le trait pointillé marque l’altitude 0.
                </figcaption>
              </figure>
              <button type="button" onClick={flySection}>
                {playing ? 'Mettre le survol en pause' : 'Survoler la coupe'}
              </button>
              <label>
                Parcourir la coupe{' '}
                <input
                  type="range"
                  min={0}
                  max={sectionEnd}
                  value={profileAt < 0 ? 0 : profileAt}
                  onChange={(e) => {
                    const p = section.points[e.currentTarget.valueAsNumber];
                    change({ ...v, lat: p.lat, lon: p.lon, height: venus ? 48 : 32 }, true);
                  }}
                />
              </label>
            </details>
          </div>
        )}
        <div className="exo-rail">
          {(Object.entries(layers) as [RadarLayer, string][])
            .filter(([key]) => venus || key !== 'emission')
            .map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === v.layer}
                onClick={() => change({ ...v, layer: key })}
              >
                {label}
              </button>
            ))}
        </div>
        <p>
          {v.layer === 'emission'
            ? 'Un sol chaud émet des micro-ondes. Bleu : il en émet peu pour sa température. Orange : il en émet beaucoup. Gris : pas de mesure.'
            : v.layer === 'echo'
              ? px[1] > 0.5
                ? 'Plus le gris est clair, plus le sol renvoie les ondes du radar. Ocre : pas d’image radar.'
                : 'Il n’y a pas d’image radar à cet endroit. La couleur ocre montre le relief.'
              : v.layer === 'compose'
                ? 'Le radar de ' +
                  mission +
                  ' montre les détails du terrain. Les couleurs indiquent l’altitude. Une lampe imaginaire éclaire le relief pour créer des ombres.'
                : v.layer === 'mesures'
                  ? venus
                    ? 'Turquoise : altitude mesurée en détail. Sable : altitude mesurée, moins en détail. Violet : altitude estimée.'
                    : 'Turquoise : altitude mesurée. Violet : altitude estimée.'
                  : 'Bleu : terrains bas. Sable : terrains hauts. L’altitude 0 correspond à une boule de ' +
                    radius.toLocaleString('fr-FR') +
                    ' km de rayon.'}
        </p>
        <div className="exo-rail">
          {(
            [
              ['height', venus ? 'Hauteur de survol' : 'Altitude', 6, venus ? 12000 : 2800, ' km'],
              ['tilt', 'Inclinaison', 0, 82, '°'],
              ['bearing', 'Direction', 0, 359, '°'],
              ...(v.layer === 'echo' || v.layer === 'emission'
                ? []
                : [['lamp', 'Direction de la lumière', 0, 359, '°']]),
            ] as ['height' | 'tilt' | 'bearing' | 'lamp', string, number, number, string][]
          ).map(([key, label, min, max, unit]) => (
            <label key={key}>
              {label}
              <input
                type="range"
                min={min}
                max={max}
                value={v[key]}
                onChange={(e) => change({ ...v, [key]: e.currentTarget.valueAsNumber }, true)}
              />
              <output>
                {v[key]}
                {unit}
              </output>
            </label>
          ))}
        </div>
        {venus ? (
          <details>
            <summary>Comment lire les images radar ?</summary>
            <p>
              Glisse ou utilise les flèches pour voler. Pour changer de hauteur, pince avec deux doigts, tourne la
              molette ou appuie sur + ou −. Une direction de 0° vise le nord. Les noms des lieux sont en
              latin : « mons » veut dire mont, et « montes », monts.
            </p>
            <p>
              Un radar envoie des ondes et écoute leur écho. Ces ondes traversent les nuages épais de Vénus.
              Sur l’image, un sol brillant est rugueux ou tourné vers le radar.
            </p>
            <p>
              De près, l’image radar a un point tous les 75 m. Mais le radar ne distinguait pas les détails plus
              petits que 100 à 200 m. Là où il a vu le sol sous deux angles, le relief montre des formes de 1 à
              3 km de large. Ailleurs, l’altitude vient d’une autre mesure, moins détaillée. Là où rien n’a été
              mesuré, elle est estimée. Les raccords entre ces zones sont estimés aussi.
            </p>
            <p>
              « Micro-ondes du sol » compare ce que le sol émet avec ce qu’émettrait un objet parfaitement noir à
              la même température. Le résultat va de 0 à 1 : les savants l’appellent l’émissivité. Les couleurs
              et la lumière sont ajoutées pour t’aider à lire l’image.
            </p>
            <p>
              <a href="https://pds-geosciences.wustl.edu/missions/magellan/" target="_blank" rel="noreferrer">
                Mesures radar de Magellan
              </a>
              {' · '}
              <a
                href="https://pds-geosciences.wustl.edu/missions/magellan/stereo_topography.htm"
                target="_blank"
                rel="noreferrer"
              >
                Relief mesuré par Herrick et ses collègues
              </a>
              {' · '}
              <a
                href="https://astrogeology.usgs.gov/search/map/venus_magellan_global_microwave_emissivity_4641m"
                target="_blank"
                rel="noreferrer"
              >
                Micro-ondes du sol · USGS
              </a>
            </p>
          </details>
        ) : (
          <details>
            <summary>Comment lire les images radar ?</summary>
            <p>
              Glisse ou utilise les flèches pour survoler Titan. Pour changer de hauteur, pince avec deux doigts ou
              tourne la molette. Une direction de 0° vise le nord.
            </p>
            <p>
              Les noms des lieux sont en latin : « mare » veut dire mer, « insula » île, « montes » monts et
              « patera » creux.
            </p>
            <p>
              Un radar envoie des ondes et écoute leur écho. Ces ondes traversent la brume de Titan. Les mers de
              Titan sont très lisses : elles renvoient peu d’ondes vers le radar et paraissent sombres. Un
              terrain qui renvoie mal les ondes paraît sombre lui aussi.
            </p>
            <p>
              Les altitudes viennent de trois méthodes. La sonde Cassini a mesuré la hauteur du sol juste sous
              elle. Elle a aussi pris des images radar sous deux angles. Enfin, un calcul appelé SARtopo a tiré
              des altitudes des échos.
            </p>
            <p>
              Dans les six zones détaillées, il y a un
              point tous les 1,4 km du nord au sud. Entre les mesures, l’altitude est estimée. La lumière sur le
              relief est simulée.
            </p>
            <p>
              Autour des trois mers du Nord, de l’île de Mayda et de Sotra, l’image radar a
              un point tous les 176 m. Les plus petits détails visibles changent selon le passage de Cassini.
            </p>
            <p>
              <a href="https://doi.org/10.7298/m4dv-gv95" target="_blank" rel="noreferrer">
                Altitudes · Corlies et Hayes
              </a>
              {' · '}
              <a href="https://doi.org/10.7298/smda-t742" target="_blank" rel="noreferrer">
                Échos polaires · Birch et Hayes
              </a>
              {' · '}
              <a href="https://doi.org/10.7298/4az4-gk54" target="_blank" rel="noreferrer">
                Échos équatoriaux · Birch et Hayes
              </a>
              {' · '}
              <a href="https://data.caltech.edu/records/q5jxe-2jw23" target="_blank" rel="noreferrer">
                Relief de Sotra et du mont Doom · Kirk
              </a>
            </p>
          </details>
        )}
      </section>
    </dialog>
  );
}
