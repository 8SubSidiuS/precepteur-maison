import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, X } from 'lucide-react';
import { advanceSurvey, surveyCamera, surveySites, type SurveyPose } from '@/engines/cosmos/renderer/marsSurvey';
import { getSolarSlopes, loadSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import { surveyGpu } from '@/engines/cosmos/renderer/marsSurveyGpu';
import { surveySoftware } from '@/engines/cosmos/renderer/marsSurveySoftware';
import { decodeTerrain, type TerrainPatch } from '@/engines/cosmos/renderer/surveyTerrain';
import type { Vec3 } from '@/engines/cosmos/types';

type Site = keyof typeof surveySites;
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export function MarsSurvey({ onExit, sunlight }: { onExit: () => void; sunlight: Vec3 }) {
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null);
  const [site, setSite] = useState<Site>('olympus'),
    [pose, setPose] = useState<SurveyPose>(surveySites.olympus);
  const [cruising, setCruising] = useState(false),
    [natural, setNatural] = useState(false);
  const [material, setMaterial] = useState(()=>getSolarSlopes('mars')?.colour);
  useEffect(()=>{
    let mounted=true;
    void loadSolarSlopes('mars').then(s=>{if(mounted)setMaterial(s.colour);}).catch(()=>{});
    return ()=>{mounted=false;};
  },[]);
  const [patch, setPatch] = useState<TerrainPatch | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    setPatch(null);
    void fetch('/cosmos/models/mola-' + site + '-v1.bin', { signal: abort.signal })
      .then(async (response) => {
        if (response.ok) {
          const data = decodeTerrain(await response.arrayBuffer());
          if (!abort.signal.aborted) setPatch(data);
        }
      })
      .catch(() => {
        /* The global altimetry grid remains available. */
      });
    return () => abort.abort();
  }, [site]);
  const [unavailable, setUnavailable] = useState(false);
  const paint = useRef<(() => void) | null>(null),
    latest = useRef({ pose, natural, sunlight, patch, material, cruising });
  latest.current = { pose, natural, sunlight, patch, material, cruising };
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    let canvas = document.createElement('canvas');
    el.prepend(canvas);
    let renderer: ReturnType<typeof surveyGpu> | ReturnType<typeof surveySoftware> = null;
    let software = false;
    const fallback = () => {
      renderer?.dispose();
      canvas.remove();
      canvas = document.createElement('canvas');
      el.prepend(canvas);
      software = true;
      renderer = surveySoftware(canvas);
    };
    try {
      renderer = surveyGpu(canvas);
    } catch {
      /* Allocate a fresh 2D canvas below. */
    }
    if (!renderer) fallback();
    function draw() {
      if (!el || !renderer) return;
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        software ? 1 : 2,
        Math.sqrt((software ? 360000 : latest.current.cruising ? 1500000 : 3686400) / Math.max(1, el.clientWidth * el.clientHeight)),
      );
      const w = Math.max(1, Math.round(el.clientWidth * dpr)),
        h = Math.max(1, Math.round(el.clientHeight * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const { pose, natural, sunlight, patch, material } = latest.current;
      renderer.draw(pose, surveyCamera(pose, natural ? sunlight : null, patch), patch, material);
      canvas.dataset.material = material ? 'HRSC · TES' : 'aperçu';
      canvas.dataset.terrain = patch ? 'regional' : 'global';
      canvas.dataset.backend = software ? 'software' : 'webgl2';
    }
    const lost = (e: Event) => {
      e.preventDefault();
      fallback();
      draw();
      setUnavailable(!renderer);
    };
    const original = canvas;
    original.addEventListener('webglcontextlost', lost);
    setUnavailable(!renderer);
    paint.current = draw;
    const resize = new ResizeObserver(draw);
    resize.observe(el);
    draw();
    return () => {
      original.removeEventListener('webglcontextlost', lost);
      resize.disconnect();
      renderer?.dispose();
      canvas.remove();
      paint.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    paint.current?.();
  }, [pose, natural, sunlight, patch, material, cruising]);
  useEffect(() => {
    if (!cruising) return;
    let last = performance.now(),
      frame = 0;
    function tick(now: number) {
      if (now - last >= 48) {
        const km = Math.min(200, now - last) * 0.018;
        setPose((v) => advanceSurvey(v, km));
        last = now;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    const hide = () => {
      if (document.hidden) setCruising(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [cruising]);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  function look(yaw: number, tilt = 0) {
    setPose((p) => ({
      ...p,
      heading: (p.heading + yaw + 360) % 360,
      pitch: Math.max(-72, Math.min(22, p.pitch + tilt)),
    }));
  }
  const move = (km: number) => setPose((v) => advanceSurvey(v, km));
  return (
    <dialog ref={dialog} className="mars-survey" aria-labelledby="survey-title" onCancel={onExit}>
      <header>
        <h2 id="survey-title">Survol de Mars</h2>
        <button type="button" aria-label="Revenir en orbite" onClick={onExit}>
          <X />
        </button>
      </header>
      <div
        className="survey-field"
        ref={field}
        tabIndex={0}
        aria-label="Vue du survol. Flèches haut et bas pour avancer ou reculer, gauche et droite pour tourner."
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') move(20);
          else if (e.key === 'ArrowDown') move(-20);
          else if (e.key === 'ArrowLeft') look(-8);
          else if (e.key === 'ArrowRight') look(8);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          look((e.clientX - d.x) * 0.23, (d.y - e.clientY) * 0.15);
          drag.current = { id: d.id, x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div className="survey-readout">
          <span>
            {number.format(Math.abs(pose.lat))}° {pose.lat < 0 ? 'S' : 'N'} · {number.format(Math.abs(pose.lon))}°{' '}
            {pose.lon < 0 ? 'O' : 'E'}
          </span>
          <span>
            Direction {Math.round(pose.heading) % 360}° · {pose.altitude} km du sol
          </span>
        </div>
      </div>
      {unavailable && (
        <p role="status" className="px-4 py-2 text-sm">
          Ce navigateur n’arrive pas à dessiner le relief. Tu peux encore changer de lieu, avancer et tourner : ta
          position, ta direction et ta hauteur sont écrites juste au-dessus, en bas du cadre. Pour voir le paysage,
          essaie avec un autre navigateur ou un autre appareil.
        </p>
      )}
      <div className="survey-controls">
        <label>
          Point de départ{' '}
          <select
            value={site}
            onChange={(e) => {
              const id = e.target.value as Site;
              setSite(id);
              setCruising(false);
              setPose(surveySites[id]);
            }}
          >
            {Object.entries(surveySites).map(([id, s]) => (
              <option key={id} value={id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Altitude au-dessus du sol{' '}
          <input
            type="range"
            min={6}
            max={120}
            step={1}
            value={pose.altitude}
            aria-valuetext={pose.altitude + ' kilomètres'}
            onChange={(e) => {
              const altitude = e.target.valueAsNumber;
              setPose((v) => ({ ...v, altitude }));
            }}
          />
        </label>
        <label>
          Éclairage{' '}
          <select value={natural ? 'scene' : 'raking'} onChange={(e) => setNatural(e.target.value === 'scene')}>
            <option value="raking">Soleil bas (simulé)</option>
            <option value="scene">Soleil à l’heure du voyage</option>
          </select>
        </label>
        <div className="survey-helm" role="group" aria-label="Piloter le survol">
          <button type="button" aria-label="Virer à gauche" onClick={() => look(-12)}>
            <ArrowLeft />
          </button>
          <button type="button" aria-label="Avancer de 20 km" onClick={() => move(20)}>
            <ArrowUp />
          </button>
          <button type="button" aria-label="Reculer de 20 km" onClick={() => move(-20)}>
            <ArrowDown />
          </button>
          <button type="button" aria-label="Virer à droite" onClick={() => look(12)}>
            <ArrowRight />
          </button>
          <button type="button" aria-pressed={cruising} onClick={() => setCruising((v) => !v)}>
            {cruising ? <Pause /> : <Play />}
            {cruising ? 'Pause' : 'Vol continu'}
          </button>
        </div>
      </div>
      <footer>
        Glisse pour regarder autour de toi. Une direction de 0° vise le nord. Le relief a été mesuré au laser par
        l’instrument MOLA, en orbite autour de Mars.{' '}
        {patch
          ? 'Autour du point de départ, il y a un point tous les 1,9 km environ, du nord au sud.'
          : 'Pour l’instant, il y a un point tous les 30 km environ, du nord au sud.'}{' '}
        {material ? <>Les couleurs viennent des sondes Mars Express et Mars Global Surveyor. Les détails plus fins sont simulés. <a href="https://doi.org/10.17169/refubium-40624">Filtres HRSC</a> · <a href="https://pds-geosciences.wustl.edu/missions/mgs/tesspecial.html">Clarté du sol (TES)</a> · </> : 'Pour l’instant, la couleur du sol est simulée. '}
        <a href="https://pds-geosciences.wustl.edu/missions/mgs/megdr.html">Données MOLA</a>.
      </footer>
    </dialog>
  );
}
