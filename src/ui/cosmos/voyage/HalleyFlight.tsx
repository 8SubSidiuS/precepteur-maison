'use client';
import { useLayoutEffect, useEffect, useRef, useMemo, useState } from 'react';
import { X, Orbit } from 'lucide-react';
import { COMET_CONTROLS, HALLEY_PERIHELION_JD_TDB } from '@/engines/cosmos/labs/comet';
import { AU_METERS, J2000_JD_TDB, SUN_NOMINAL_RADIUS_M } from '@/engines/cosmos/physics/constants';
import { add3, norm3, scale3, tdbSecToUtcIso } from '@/engines/cosmos/physics/ephemeris';
import {
  cometView,
  cometPreset,
  halleyEnvironment,
  halleyStops,
  type HalleyStop,
} from '@/engines/cosmos/renderer/halleyFlight';
import { geocentricCamera, halleyFromEarth } from '@/engines/cosmos/renderer/halleyEarth';
import { HalleyOrbitMap } from './HalleyOrbitMap';
import { HalleySkyTrack } from './HalleySkyTrack';
import { halleyFrame } from '@/engines/cosmos/renderer/halleyOptics';
import { flightCamera, flightRuler } from '@/engines/cosmos/renderer/planetFlight';
import { solarExtent } from '@/engines/cosmos/renderer/flightSun';
import { tangentAxes } from '@/engines/cosmos/renderer/discProjection';
import { CatalogueSky } from './CatalogueSky';
import { Raster } from './FlightRasterCanvas';

const presets: Record<HalleyStop, string> = {
  tails: 'Les deux queues',
  coma: 'Dans la chevelure',
  surface: 'Au noyau',
};
const minKm = 14,
  maxKm = 32e6;
const locale = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const calendar = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export function HalleyFlight({
  onExit,
  initialDay = 0,
  initialEarth = false,
}: {
  onExit: () => void;
  initialDay?: number;
  initialEarth?: boolean;
}) {
  const [view, setView] = useState(() => cometPreset('tails')),
    [day, setDay] = useState(initialDay);
  const [earth, setEarth] = useState(initialEarth),
    [fov, setFov] = useState(8);
  const [pan, setPan] = useState({ x: 0, y: 0 }),
    [track, setTrack] = useState(false);
  const [emissionDelay, setEmissionDelay] = useState(0);
  const [chart, setChart] = useState(false);
  const [exposure, setExposure] = useState(1.5);
  const observation = useMemo(() => halleyFromEarth(day), [day]);
  const emissionDay = earth ? observation.emissionDay : day - emissionDelay;
  const env = useMemo(() => halleyEnvironment(emissionDay), [emissionDay]);
  const pose = useMemo(
    () => (earth ? geocentricCamera(observation, env, fov, pan.x, pan.y) : view),
    [earth, observation, env, fov, pan, view],
  );
  const [dust, setDust] = useState(true),
    [ions, setIons] = useState(true),
    [playing, setPlaying] = useState(false),
    [moving, setMoving] = useState(false),
    [approaching, setApproaching] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null),
    pointers = useRef(new Map<number, { x: number; y: number }>()),
    rest = useRef(0),
    approachFrame = useRef(0);
  const [size, setSize] = useState({ w: 600, h: 330 });
  function stopApproach() {
    cancelAnimationFrame(approachFrame.current);
    setApproaching(false);
  }
  function motion() {
    stopApproach();
    setMoving(true);
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => setMoving(false), 150);
  }
  function zoom(factor: number) {
    motion();
    if (earth) setFov((v) => clamp(v * factor, 0.5, 60));
    else
      setView((v) => ({
        ...v,
        distance: clamp(
          v.distance * factor,
          minKm,
          v.centred ? Math.max(maxKm, (observation.rangeAu * AU_METERS) / 1000) : maxKm,
        ),
      }));
  }
  function turn(dx: number, dy: number) {
    motion();
    if (earth) {
      const sensitivity = Math.tan((fov * Math.PI) / 360) * 2;
      setPan((p) => ({ x: clamp(p.x + dx * sensitivity, -1, 1), y: clamp(p.y + dy * sensitivity, -1, 1) }));
      return;
    }
    setView((v) => ({ ...v, yaw: (v.yaw + dx) % (2 * Math.PI), pitch: clamp(v.pitch + dy, -1.52, 1.52) }));
  }
  function seek(v: number) {
    setPlaying(false);
    motion();
    setEmissionDelay(0);
    setDay(v);
  }
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useLayoutEffect(() => {
    const d = dialog.current!,
      f = field.current!,
      previous = document.activeElement;
    d.showModal();
    f.focus({ preventScroll: true });
    const resize = () => {
      const w = f.clientWidth,
        h = f.clientHeight;
      if (w && h) setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(f);
    function wheel(e: WheelEvent) {
      if (e.target instanceof Element && e.target.closest('.halley-orbit-map')) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? f.clientHeight : 1);
      zoomRef.current(Math.exp(clamp(delta * 0.002, -1, 1)));
    }
    f.addEventListener('wheel', wheel, { passive: false });
    return () => {
      clearTimeout(rest.current);
      cancelAnimationFrame(approachFrame.current);
      observer.disconnect();
      f.removeEventListener('wheel', wheel);
      d.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setDay((v) => Math.min(COMET_CONTROLS.days.max, v + 1));
    }, 220);
    return () => window.clearInterval(timer);
  }, [playing]);
  useEffect(() => {
    if (day >= COMET_CONTROLS.days.max) setPlaying(false);
  }, [day]);
  useEffect(() => {
    if (playing || moving || approaching) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('scene') !== 'vol-planetaire' || url.searchParams.get('pilotage') !== 'halley')
      return;
    if (earth) url.searchParams.set('poste', 'terre');
    else url.searchParams.delete('poste');
    if (day) url.searchParams.set('jour-halley', String(day));
    else url.searchParams.delete('jour-halley');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [day, earth, playing, moving, approaching]);
  const camera = useMemo(() => cometView(pose, size.w, size.h), [pose, size]);
  const sky = useMemo(
    () =>
      flightCamera(
        {
          eye: add3(env.heliocentricAu, scale3(env.toEcliptic(camera.eye), 1000 / AU_METERS)),
          front: env.toEcliptic(camera.front),
          up: env.toEcliptic(camera.up),
          right: env.toEcliptic(camera.right),
          distance: (pose.distance * 1000) / AU_METERS,
          focalScale: camera.focalScale,
        },
        size.w,
        size.h,
      ),
    [env, camera, pose.distance, size],
  );
  const targetQuality =
    moving || playing || approaching
      ? 0.62
      : Math.min(1.5, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  const quality = Math.min(targetQuality, Math.sqrt(1300000 / (size.w * size.h)));
  const w = Math.max(1, Math.round(size.w * quality)),
    h = Math.max(1, Math.round(size.h * quality));
  const exposureEv = earth ? exposure : (pose.exposureEv ?? 0);
  const frame = useMemo(() => {
    const optics = halleyFrame(env, cometView(pose, w, h), w, h, dust, ions);
    return { ...optics, gain: optics.gain * 2 ** exposureEv };
  }, [env, pose, w, h, dust, ions, exposureEv]);
  const stamp = [
    day,
    pose.distance,
    pose.pitch,
    pose.yaw,
    pose.roll,
    pose.focalRatio,
    pose.panX,
    pose.panY,
    pose.centred,
    earth ? exposure : pose.exposureEv,
    emissionDay,
    w,
    h,
    dust,
    ions,
    moving || playing || approaching,
  ].join('/');
  const date = calendar.format(
    new Date(tdbSecToUtcIso((HALLEY_PERIHELION_JD_TDB + day - J2000_JD_TDB) * 86400)),
  );
  const sun = sky.body([0, 0, 0]),
    solarRadii = (norm3(sky.eye) * AU_METERS) / SUN_NOMINAL_RADIUS_M,
    across = (2 * solarExtent * sky.focal) / Math.sqrt(solarRadii ** 2 - 1);
  const rangeAlongAxis = camera.body([0, 0, 0])?.depth ?? norm3(camera.eye);
  const scaleBar = flightRuler((rangeAlongAxis * 1000) / AU_METERS, camera.focal, size.w < 600 ? 80 : 108);
  function observeFromEarth() {
    stopApproach();
    setPan({ x: 0, y: 0 });
    setEarth(true);
    setChart(false);
    setEmissionDelay(0);
  }
  const visit = (key: HalleyStop) => {
    setChart(false);
    setPlaying(false);
    stopApproach();
    setEarth(false);
    setEmissionDelay(0);
    setView(cometPreset(key));
  };
  function approach() {
    if (approaching) {
      stopApproach();
      return;
    }
    setPlaying(false);
    const start = pose.distance <= halleyStops.surface * 1.05 ? cometPreset('tails') : pose;
    if (earth) {
      setEmissionDelay(day - observation.emissionDay);
      setView({ ...start, exposureEv: exposure });
      setEarth(false);
    }
    const end = cometPreset('surface');
    const yawDelta = Math.atan2(Math.sin(end.yaw - start.yaw), Math.cos(end.yaw - start.yaw));
    const normalRatio = Math.min(size.h * 1.18, size.w * 1.12) / Math.min(size.w, size.h);
    const began = performance.now();
    const duration = Math.max(
      1600,
      (11500 * Math.log(start.distance / end.distance)) / Math.log(halleyStops.tails / end.distance),
    );
    setApproaching(true);
    function advance(now: number) {
      const t = Math.min(1, (now - began) / duration);
      if (t >= 1) {
        setEmissionDelay(0);
        setView(end);
        setApproaching(false);
        return;
      }
      const k = t * t * (3 - 2 * t);
      setView({
        distance: start.distance * (end.distance / start.distance) ** k,
        yaw: start.yaw + yawDelta * k,
        pitch: start.pitch + (end.pitch - start.pitch) * k,
        centred: start.centred,
        exposureEv: (earth ? exposure : (start.exposureEv ?? 0)) * (1 - k),
        roll: (start.roll ?? 0) * (1 - k),
        focalRatio:
          start.focalRatio === undefined
            ? undefined
            : start.focalRatio * (normalRatio / start.focalRatio) ** k,
        panX: (start.panX ?? 0) * (1 - k),
        panY: (start.panY ?? 0) * (1 - k),
      });
      approachFrame.current = requestAnimationFrame(advance);
    }
    approachFrame.current = requestAnimationFrame(advance);
  }
  return (
    <dialog
      className="free-pilot fixed-framing halley-flight"
      aria-labelledby="halley-title"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="halley-title">
          <Orbit size={18} />
          Vol autour de Halley
        </h2>
        <span>{date}</span>
        <button type="button" aria-label="Quitter le vol autour de Halley" onClick={onExit}>
          <X size={18} />
        </button>
      </header>
      <div
        className="pilot-field"
        ref={field}
        tabIndex={0}
        aria-label={
          earth
            ? 'Télescope terrestre. Flèches pour déplacer le champ, plus et moins pour grossir.'
            : 'Vue de Halley. Flèches pour tourner, plus et moins pour changer de distance.'
        }
        onKeyDown={(e) => {
          const action: Record<string, () => void> = {
            ArrowLeft: () => turn(-0.14, 0),
            ArrowRight: () => turn(0.14, 0),
            ArrowUp: () => turn(0, 0.12),
            ArrowDown: () => turn(0, -0.12),
            '+': () => zoom(0.7),
            '=': () => zoom(0.7),
            '-': () => zoom(1.4),
          };
          if (action[e.key]) {
            e.preventDefault();
            action[e.key]();
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || pointers.current.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          e.currentTarget.focus({ preventScroll: true });
        }}
        onPointerMove={(e) => {
          const touches = pointers.current,
            prior = touches.get(e.pointerId);
          if (!prior) return;
          const other =
            touches.size === 2 ? [...touches.entries()].find(([id]) => id !== e.pointerId)?.[1] : undefined;
          if (other) {
            const from = Math.hypot(prior.x - other.x, prior.y - other.y),
              to = Math.hypot(e.clientX - other.x, e.clientY - other.y);
            if (from > 1 && to > 1) zoom(from / to);
          } else turn((prior.x - e.clientX) * 0.006, (e.clientY - prior.y) * 0.006);
          touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onLostPointerCapture={(e) => {
          pointers.current.delete(e.pointerId);
        }}
      >
        <div
          className="halley-background"
          style={{ opacity: Math.max(0.035, 0.61 * Math.sqrt(frame.gain / 2 ** exposureEv)) }}
        >
          <CatalogueSky view={[sky, size.w, size.h, 10 + 2.5 * Math.log10(2) * exposureEv]} />
        </div>
        {sun &&
          sun.x >= -across &&
          sun.x < size.w + across &&
          sun.y >= -across &&
          sun.y < size.h + across && (
            <div
              className="flight-world"
              style={{ width: across, height: across, left: sun.x - across / 2, top: sun.y - across / 2 }}
            >
              <Raster
                request={{
                  id: 'sun',
                  size: 80,
                  distanceRadii: solarRadii,
                  ...tangentAxes(sky.eye, sky),
                  sunlight: [0, 0, 0],
                  flattening: 1,
                }}
                signature={'halley-sun/' + day}
              />
            </div>
          )}
        <Raster
          className="flight-deep-sky halley-radiance"
          request={{
            halley: frame,
            eye: sky.eye,
            right: sky.right,
            up: sky.up,
            front: sky.front,
            width: w,
            height: h,
            cx: w / 2,
            cy: h / 2,
            focal: frame.f,
            observing: moving || playing || approaching ? null : 'sun',
          }}
          signature={stamp}
        />
        {earth && track && <HalleySkyTrack day={day} sky={sky} width={size.w} height={size.h} />}
        {earth && (
          <div className="halley-earth-readout">
            <strong>Depuis la Terre</strong>
            <span>
              Halley est à {observation.rangeAu.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} UA · à{' '}
              {Math.round(observation.elongation)}° du Soleil dans le ciel
            </span>
            <span>
              Sa lumière met {Math.floor(observation.lightSeconds / 60)} min{' '}
              {Math.floor(observation.lightSeconds % 60)} s à arriver
            </span>
          </div>
        )}
        {chart && <HalleyOrbitMap day={day} onEarth={observeFromEarth} onComet={() => visit('tails')} />}
        <div className="flight-ruler" aria-label={'Échelle à la distance du noyau, ' + scaleBar.label}>
          <span>{scaleBar.label}</span>
          <i style={{ width: scaleBar.pixels }} />
        </div>
        <span className="halley-distance">{locale.format(norm3(camera.eye))} km du noyau</span>
      </div>
      <div className="exo-instruments galactic-crossing halley-instruments">
        <div className="exo-rail" role="group" aria-label="Points de vue sur Halley">
          {(Object.keys(presets) as HalleyStop[]).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={!earth && view.distance === halleyStops[k]}
              onClick={() => visit(k)}
            >
              {presets[k]}
            </button>
          ))}
          <button type="button" aria-pressed={earth} onClick={observeFromEarth}>
            Depuis la Terre
          </button>
          <button type="button" aria-pressed={approaching} onClick={approach}>
            {approaching ? 'Interrompre l’approche' : 'Voler jusqu’au noyau'}
          </button>
        </div>
        {earth ? (
          <label>
            Largeur de ciel visible
            <input
              type="range"
              aria-label="Largeur de ciel visible"
              min={0.5}
              max={60}
              step=".1"
              value={fov}
              aria-valuetext={fov.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' degrés'}
              onChange={(e) => {
                motion();
                setFov(Number(e.target.value));
              }}
            />
            <output>{fov.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}°</output>
          </label>
        ) : (
          <label>
            Distance de vol{' '}
            <input
              type="range"
              aria-label="Distance de vol"
              aria-valuetext={locale.format(norm3(camera.eye)) + ' kilomètres du noyau'}
              min={Math.log10(minKm)}
              max={Math.log10(
                view.centred
                  ? Math.max(maxKm, (observation.rangeAu * AU_METERS) / 1000, view.distance)
                  : maxKm,
              )}
              step=".001"
              value={Math.log10(view.distance)}
              onChange={(e) => {
                motion();
                setView({ ...view, distance: 10 ** Number(e.target.value) });
              }}
            />
          </label>
        )}
        <label>
          Date du passage{' '}
          <input
            type="range"
            min={COMET_CONTROLS.days.min}
            max={COMET_CONTROLS.days.max}
            step="1"
            value={day}
            aria-valuetext={date}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <output>{date}</output>
        </label>
        <div className="exo-rail">
          <button type="button" onClick={() => seek(0)}>
            Au plus près du Soleil
          </button>
          {earth && (
            <button type="button" onClick={() => seek(60)}>
              Près de la Terre
            </button>
          )}
          <button type="button" onClick={() => seek(33)}>
            Passage de la sonde Giotto
          </button>
          <button
            type="button"
            aria-pressed={playing}
            onClick={() => {
              stopApproach();
              if (day >= COMET_CONTROLS.days.max) setDay(COMET_CONTROLS.days.min);
              setPlaying((v) => !v);
            }}
          >
            {playing ? 'Arrêter le temps' : 'Animer le passage'}
          </button>
        </div>
        <div className="exo-rail" role="group" aria-label="Repères et matière visible">
          <button type="button" aria-pressed={chart} onClick={() => setChart((v) => !v)}>
            Carte des orbites
          </button>
          {earth && (
            <button type="button" aria-pressed={track} onClick={() => setTrack((v) => !v)}>
              Trajet dans le ciel
            </button>
          )}
          <button type="button" aria-pressed={dust} onClick={() => setDust((v) => !v)}>
            Queue de poussières
          </button>
          <button type="button" aria-pressed={ions} onClick={() => setIons((v) => !v)}>
            Queue d’ions
          </button>
        </div>
        {earth && (
          <label>
            Luminosité de l’image
            <input
              type="range"
              aria-label="Luminosité de l’image"
              min="-2"
              max="4"
              step=".25"
              value={exposure}
              onChange={(e) => {
                motion();
                setExposure(Number(e.target.value));
              }}
            />
            <output>×{(2 ** exposure).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}</output>
          </label>
        )}
        <details>
          <summary>Pourquoi les deux queues se séparent-elles ?</summary>
          <p>
            Tourne autour de la comète pour voir ses deux queues. Elles partent de la chevelure, le nuage de gaz
            et de poussières qui entoure le noyau.
          </p>
          <p>
            La queue d’ions est faite de gaz chargé
            d’électricité. Le vent solaire, un courant de particules venu du Soleil, la pousse à l’opposé du
            Soleil. L’autre queue est faite de poussières. Elles gardent une partie du mouvement de la comète. La
            gravité du Soleil et la poussée de sa lumière courbent leur trajet.
          </p>
          <p>
            Halley se trouve à {env.distanceAu.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} UA du
            Soleil. 1 UA est la distance moyenne entre la Terre et le Soleil, environ 150 millions de km.
          </p>
          <p>
            L’ordinateur suit les poussières lancées pendant vingt jours et le gaz lancé pendant six heures. La
            quantité de matière, les jets, les détails du sol et l’orientation du noyau sont simulés. L’éclat
            des poussières change selon la place du Soleil et la tienne. Les couleurs aident à distinguer le
            gaz et les poussières.
          </p>
          <p>
            La carte des orbites montre la Terre et Halley au même instant. Tourne-la pour voir que
            l’orbite de Halley est inclinée. Les astres y sont dessinés plus gros qu’en vrai.
          </p>
          {earth && (
            <p>
              « Depuis la Terre » montre Halley comme dans un télescope, sans l’air qui trouble la vue. Au départ,
              le nord du ciel est en haut. « Trajet dans le ciel » dessine son chemin devant les étoiles : un
              trait plein avant la date choisie, des pointillés après. Un repère marque chaque jour. Le calcul
              tient compte du temps que met la lumière à venir jusqu’à nous.
            </p>
          )}
          <p>
            La forme du noyau vient des photos des sondes Giotto et Vega, étudiées par Philip Stooke et Alain
            Abergel. Elle est connue à environ 0,5 à 1 km près.
          </p>
          <p>
            <a href="https://sbn.psi.edu/pds/resource/stkshape.html" target="_blank" rel="noreferrer">
              Forme du noyau · NASA PDS
            </a>
            {' · '}
            <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">
              Trajectoire · JPL Horizons
            </a>
            {' · '}
            <a
              href="https://www.esa.int/articles/about-us/directorates/science/rosetta/giotto-s-comet-results"
              target="_blank"
              rel="noreferrer"
            >
              Survol de Giotto · ESA
            </a>
            {' · '}
            <a href="https://asteroid.lowell.edu/comet/dustphase/table" target="_blank" rel="noreferrer">
              Diffusion des poussières · Lowell
            </a>
          </p>
        </details>
      </div>
    </dialog>
  );
}
