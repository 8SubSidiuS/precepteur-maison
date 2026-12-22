'use client';
import { Maximize2, Orbit, RotateCcw, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  cassiniNames,
  encounters,
  loadCassini,
  moonIds,
  moonLens,
  moonPhase,
  moonShadow,
  moonStart,
  type CassiniMoon,
  type CassiniPose,
  type CassiniShape,
} from '@/engines/cosmos/renderer/cassiniMoons';
import { MotionBudget } from '@/engines/cosmos/renderer/motionBudget';
import { voyagerGpu } from '@/engines/cosmos/renderer/voyagerGpu';
import { deLabel } from '@/ui/text';
import { paintVoyager, probeVertexStride, type ProbeShadow } from '@/engines/cosmos/renderer/voyagerMesh';

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi));
const angle = (x: number) => (x >= 0 && x < 360 ? x : ((x % 360) + 360) % 360);
const km = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: x < 100 ? 1 : 0 });
function readVisit() {
  const q = new URLSearchParams(location.search);
  const id = moonIds.find((m) => m === q.get('lune-cassini')) ?? 'hyperion';
  const preset = id === 'hyperion' ? encounters.find((e) => e.frame === q.get('prise-cassini')) : undefined;
  const pose = preset ? { ...preset, zoom: 1 } : moonStart(id);
  const v = q.get('vue-cassini')?.split(',').map(Number);
  if (v?.length === 4 && v.every(Number.isFinite)) {
    pose.west = angle(v[0]);
    pose.lat = clamp(v[1], -90, 90);
    pose.sunWest = angle(v[2]);
    pose.zoom = clamp(v[3], 0.65, 7);
  }
  return { id, pose };
}

function MoonCanvas({
  shape,
  pose,
  moving,
  porous,
  onGpu,
}: {
  shape: CassiniShape;
  pose: CassiniPose;
  moving: boolean;
  porous: boolean;
  onGpu: (v: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<((pose: CassiniPose, moving: boolean, porous: boolean) => void) | null>(null);
  const [software, setSoftware] = useState(false);
  useLayoutEffect(() => {
    const c = canvas.current!;
    const lost = (e: Event) => {
      e.preventDefault();
      setSoftware(true);
    };
    c.addEventListener('webglcontextlost', lost);
    let gpu: ReturnType<typeof voyagerGpu> = null;
    try {
      if (!software) gpu = voyagerGpu(c, shape.full);
    } catch {
      setSoftware(true);
    }
    onGpu(!!gpu);
    const ctx = gpu ? null : c.getContext('2d');
    const budget = gpu
      ? new MotionBudget(2600000, 1200000, 96000)
      : new MotionBudget(450000, 175000, 24000);
    let shadow: ProbeShadow | undefined,
      sunKey = '',
      raf = 0;
    let last: CassiniPose | undefined,
      motion = false,
      pits = false,
      probe = 0;
    const paint = () => {
      raf = 0;
      if (!last || (!gpu && !ctx)) return;
      const t = performance.now(),
        pose = last;
      const w = c.clientWidth,
        h = c.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      const scale = motion
        ? dpr * budget.scale(w * dpr, h * dpr)
        : Math.min(dpr, 4096 / Math.max(w, h), Math.sqrt((gpu ? 8294400 : 1450000) / (w * h)));
      const width = Math.max(1, Math.round(w * scale)),
        height = Math.max(1, Math.round(h * scale));
      if (c.width !== width) c.width = width;
      if (c.height !== height) c.height = height;
      const framing = w < 560 && !c.closest('.clear-view') ? { ...pose, zoom: pose.zoom * 0.86 } : pose;
      const lens = moonLens(framing, shape.radiusKm, width, height);
      const key = [pose.sunWest, pose.sunLat].join('/');
      const mesh = motion && !gpu ? shape.coarse : shape.full;
      if (
        !shadow ||
        sunKey !== key ||
        (!motion && shadow.projected.length < (3 * shape.full.vertices.length) / probeVertexStride)
      ) {
        shadow = moonShadow(mesh, lens.sun);
        sunKey = key;
      }
      if (gpu) gpu.draw(lens, shadow, motion, pits);
      else if (ctx)
        ctx.putImageData(
          new ImageData(paintVoyager(mesh, lens, shadow, width, height), width, height),
          0,
          0,
        );
      if (motion && gpu) {
        // Drawing submits work asynchronously. Sample the next presentation
        // opportunity, excluding any idle time between pointer events.
        probe = requestAnimationFrame(() => budget.observe(performance.now() - t, width * height));
      } else if (motion) budget.observe(performance.now() - t, width * height);
      c.dataset.backend = gpu ? 'webgl2' : 'software';
      c.dataset.simulatedPits = String(!!gpu && pits && !!mesh.porous);
      c.dataset.triangles = String(mesh.indices.length / 3);
      c.dataset.frame = [
        motion ? 'motion' : 'still',
        pose.west,
        pose.lat,
        pose.zoom,
        pose.sunWest,
        pose.km,
      ].join('/');
    };
    const request = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    draw.current = (pose, moving, porous) => {
      pits = porous;
      last = pose;
      motion = moving;
      request();
    };
    const ro = new ResizeObserver(request);
    ro.observe(c);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(probe);
      draw.current = null;
      c.removeEventListener('webglcontextlost', lost);
      gpu?.dispose();
      // A detached canvas cannot be reused. Release it before a tour of
      // eleven moons can evict a still-visible WebGL context on mobile.
      if (gpu)
        queueMicrotask(() => {
          if (!c.isConnected) c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
        });
    };
  }, [shape, software, onGpu]);
  useLayoutEffect(() => {
    draw.current?.(pose, moving, porous);
  }, [pose, moving, shape, software, porous]);
  return <canvas key={Number(software)} ref={canvas} aria-hidden="true" />;
}

export function CassiniMoons({ onExit }: { onExit: () => void }) {
  const [{ id, pose }, setVisit] = useState(readVisit);
  const [gpu, setGpu] = useState(false);
  const [porous, setPorous] = useState(
    () => new URLSearchParams(location.search).get('grain-cassini') !== 'mesure',
  );
  const [shape, setShape] = useState<CassiniShape>(),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const [moving, setMoving] = useState(false),
    [immersive, setImmersive] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const name = cassiniNames[id];
  const phase = moonPhase(moonLens(pose, shape?.radiusKm ?? 1, 1, 1));
  const preset = id === 'hyperion' ? encounters.find((e) => e.km === pose.km) : undefined;
  const aligned =
    preset &&
    pose.lat === preset.lat &&
    Math.abs(pose.west - preset.west) < 0.001 &&
    Math.abs(pose.sunWest - preset.sunWest) < 0.001;

  useLayoutEffect(() => {
    const d = dialog.current!,
      previous = document.activeElement;
    d.showModal();
    return () => {
      clearTimeout(timer.current);
      d.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    let live = true;
    const load = () =>
      loadCassini(id)
        .then((s) => {
          if (live) {
            setFailed(false);
            setShape(s);
          }
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    void load();
    window.addEventListener('online', load);
    return () => {
      live = false;
      window.removeEventListener('online', load);
    };
  }, [id, retry]);
  useEffect(() => {
    if (moving) return;
    const url = new URL(location.href);
    url.searchParams.set('lune-cassini', id);
    if (!porous && id === 'hyperion') url.searchParams.set('grain-cassini', 'mesure');
    else url.searchParams.delete('grain-cassini');
    if (preset) url.searchParams.set('prise-cassini', preset.frame);
    else url.searchParams.delete('prise-cassini');
    url.searchParams.set(
      'vue-cassini',
      [pose.west, pose.lat, pose.sunWest, pose.zoom].map((x) => Number(x.toFixed(3))).join(','),
    );
    if (url.href !== location.href) history.replaceState(null, '', url);
  }, [id, pose, preset, moving, porous]);

  function select(m: CassiniMoon, next = moonStart(m)) {
    if (m !== id) {
      setShape(undefined);
      setFailed(false);
    }
    clearTimeout(timer.current);
    setMoving(false);
    pointers.current.clear();
    setVisit({ id: m, pose: next });
  }
  function adjust(yaw: number, pitch: number, factor: number, light?: number) {
    setVisit((prev) => {
      const p = prev.pose;
      return {
        ...prev,
        pose: {
          ...p,
          west: angle(p.west + yaw / p.zoom),
          lat: clamp(p.lat + pitch / p.zoom, -90, 90),
          zoom: clamp(p.zoom * factor, 0.65, 7),
          sunWest: light ?? p.sunWest,
        },
      };
    });
    setMoving(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMoving(false), 160);
  }
  useEffect(() => {
    const f = field.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      adjust(0, 0, Math.exp(-clamp(e.deltaY, -150, 150) * 0.002));
    };
    f.addEventListener('wheel', wheel, { passive: false });
    return () => f.removeEventListener('wheel', wheel);
  }, []);
  function toggle() {
    setImmersive(!immersive);
    field.current?.focus({ preventScroll: true });
  }
  return (
    <dialog
      ref={dialog}
      className={
        'free-pilot fixed-framing halley-flight uranus-encounter cassini-moons' +
        (immersive ? ' clear-view' : '')
      }
      aria-labelledby="cassini-title"
      onCancel={(e) => {
        e.preventDefault();
        if (immersive) toggle();
        else onExit();
      }}
    >
      <header className="pilot-header">
        <h2 id="cassini-title">
          <Orbit size={18} /> Petites lunes de Saturne
        </h2>
        <span>Sonde Cassini</span>
        <button type="button" aria-label="Masquer les instruments" onClick={toggle}>
          <Maximize2 size={18} />
        </button>
        <button type="button" aria-label="Quitter le survol" onClick={onExit}>
          <X size={18} />
        </button>
      </header>
      <div
        ref={field}
        className="pilot-field"
        data-orbitable="true"
        tabIndex={0}
        role="group"
        aria-label={'Survol ' + deLabel(name)}
        aria-describedby="cassini-help"
        onKeyDown={(e) => {
          const dir = (
            {
              ArrowRight: [8, 0, 1],
              ArrowLeft: [-8, 0, 1],
              ArrowUp: [0, 6, 1],
              ArrowDown: [0, -6, 1],
              '+': [0, 0, 1.18],
              '=': [0, 0, 1.18],
              '-': [0, 0, 1 / 1.18],
            } as Record<string, number[]>
          )[e.key];
          if (dir) {
            e.preventDefault();
            adjust(dir[0], dir[1], dir[2]);
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || pointers.current.size >= 2) return;
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => {
          const old = pointers.current.get(e.pointerId);
          if (!old) return;
          const x = e.clientX,
            y = e.clientY;
          pointers.current.set(e.pointerId, { x, y });
          if (pointers.current.size === 2) {
            const other = [...pointers.current.entries()].find(([i]) => i !== e.pointerId)![1];
            const span = (x: number, y: number) => Math.max(12, Math.hypot(x - other.x, y - other.y));
            adjust(0, 0, span(x, y) / span(old.x, old.y));
          } else {
            const sensitivity = 150 / Math.min(e.currentTarget.clientWidth, e.currentTarget.clientHeight);
            adjust((x - old.x) * sensitivity, (y - old.y) * sensitivity, 1);
          }
        }}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onPointerUp={(e) => pointers.current.delete(e.pointerId)}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
      >
        <div className="uranian-surface" data-world={id}>
          {shape ? (
            <MoonCanvas shape={shape} pose={pose} moving={moving} porous={porous} onGpu={setGpu} />
          ) : (
            <div role="status" className="cassini-wait">
              {failed ? (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setFailed(false);
                    setRetry((v) => v + 1);
                  }}
                >
                  Recharger le relief
                </button>
              ) : (
                'Chargement du relief…'
              )}
            </div>
          )}
        </div>
        {!immersive && (
          <>
            <div className="halley-earth-readout">
              <strong>{name}</strong>
              <span>{aligned ? 'Point de vue de Cassini' : 'Vue libre'}</span>
            </div>
            <span className="halley-distance">
              {shape && <>Taille · {shape.spanKm.map(km).join(' × ')} km</>}
            </span>
            <span className="cassini-phase">Phase {Math.round(phase)}°</span>
          </>
        )}
      </div>
      {immersive && (
        <button type="button" className="pilot-instruments" onClick={toggle}>
          Afficher les instruments
        </button>
      )}
      <section
        className="exo-instruments galactic-crossing cassini-controls"
        aria-label="Commandes de Cassini"
      >
        <div className="exo-rail" role="group" aria-label="Choisir une lune">
          {moonIds.map((m) => (
            <button type="button" key={m} aria-pressed={id === m} onClick={() => select(m)}>
              {cassiniNames[m]}
            </button>
          ))}
        </div>
        <div className="cassini-dials">
          <label>
            Zoom{' '}
            <input
              type="range"
              min=".65"
              step=".01"
              max="7"
              value={pose.zoom}
              onChange={(e) => adjust(0, 0, +e.target.value / pose.zoom)}
            />
            <output>× {pose.zoom.toFixed(1).replace('.', ',')}</output>
          </label>
          <label>
            Position du Soleil{' '}
            <input
              type="range"
              min="0"
              max="360"
              step=".01"
              value={pose.sunWest}
              onChange={(e) => adjust(0, 0, 1, +e.target.value)}
            />
            <output>{Math.round(pose.sunWest)}° O</output>
          </label>
          <button type="button" onClick={() => select(id)}>
            <RotateCcw size={15} /> Recentrer
          </button>
        </div>
        {id === 'hyperion' && (
          <div className="exo-rail" role="group" aria-label="Points de vue de Cassini">
            {gpu && (
              <button type="button" aria-pressed={porous} onClick={() => setPorous(!porous)}>
                Petits cratères simulés
              </button>
            )}
            <span>Se placer comme Cassini, à</span>
            {encounters
              .slice()
              .sort((a, b) => a.km - b.km)
              .map((e) => (
                <button
                  type="button"
                  key={e.frame}
                  aria-pressed={!!aligned && e === preset}
                  onClick={() => select(id, { ...e, zoom: 1 })}
                >
                  {km(e.km)} km
                </button>
              ))}
          </div>
        )}
        <p id="cassini-help">
          Glisse pour tourner autour de la lune. Utilise deux doigts ou la molette pour zoomer. Au clavier,
          utilise les flèches et les touches + et −. La phase dit comment la lune est éclairée : à 0°, tu vois tout
          son côté éclairé. À 180°, tu vois son côté dans l’ombre.
        </p>
        <details>
          <summary>Que montre le relief {deLabel(name)} ?</summary>
          <p>
            La forme de cette lune vient des photos de la sonde Cassini.{' '}
            {shape && `L’ordinateur la dessine avec ${km(shape.full.indices.length / 3)} petits triangles. `}
            Les ombres suivent la position du Soleil. La couleur et le grain de la glace sont simulés. Les
            trois nombres de la taille donnent la longueur, la largeur et la hauteur de la lune.
          </p>
          {preset && (
            <p>
              La photo {preset.frame} indique où se trouvaient Cassini et le Soleil. L’image est ensuite cadrée pour
              ton écran. La forme d’Hypérion est connue à moins d’un kilomètre près dans la zone la mieux
              observée. Sur la face opposée, l’erreur peut atteindre 6 km.{' '}
              {gpu
                ? 'L’ordinateur ajoute des petits cratères inventés. Appuie sur « Petits cratères simulés » pour les enlever et garder seulement la forme mesurée.'
                : 'Cet appareil montre seulement la forme mesurée, sans petits cratères simulés.'}
            </p>
          )}
          <p>
            <a href="https://sbn.psi.edu/pds/resource/doi/saturnsatshape_1.0.html">
              Modèles de forme de Cassini
            </a>
            {preset && (
              <>
                {' '}
                ·{' '}
                <a href="https://sbnarchive.psi.edu/pds4/cassini/saturn_satellite_shape_models_V1_0/document/hyperion_document.pdf">
                  Observations d’Hypérion
                </a>
              </>
            )}
          </p>
        </details>
      </section>
    </dialog>
  );
}
