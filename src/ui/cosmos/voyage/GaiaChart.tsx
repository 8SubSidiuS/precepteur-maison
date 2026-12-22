import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Navigation, X } from 'lucide-react';
import { scale3 } from '@/engines/cosmos/physics/ephemeris';
import type { Vec3 } from '@/engines/cosmos/types';
import {
  chartCamera,
  chartGpu,
  chartPoints,
  chartSoftware,
  pickChart,
  projectChart,
} from '@/engines/cosmos/renderer/gaiaChart';
import {
  loadGaiaNeighbours,
  lyPerPc,
  type GaiaNeighbours,
  type GaiaSelection,
} from '@/engines/cosmos/renderer/gaiaNeighbours';
import { auPerLightYear } from '@/engines/cosmos/renderer/planetFlight';

const fmt = (n: number, digits = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const scales = [5, 10, 25, 50, 100];
const initialView = { yaw: -0.67, pitch: 0.46 };
export function GaiaChart({
  day,
  eye,
  previous,
  close,
  fly,
}: {
  day: number;
  eye: Vec3;
  previous: GaiaSelection | null;
  close: () => void;
  fly: (choice: GaiaSelection) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<GaiaNeighbours | null>(previous?.catalogue ?? null),
    [failed, fail] = useState(false),
    [attempt, retry] = useState(0);
  const [row, choose] = useState(previous?.row ?? 0),
    [query, search] = useState('');
  const [radius, zoom] = useState(
    previous
      ? (scales.find((s) => s >= Math.hypot(...previous.catalogue.position(previous.row, day))) ?? 100)
      : 10,
  );
  const [angles, look] = useState(initialView),
    [size, resize] = useState({ width: 600, height: 400 });
  const stage = useRef<HTMLDivElement>(null),
    gpu = useRef<HTMLCanvasElement>(null),
    software = useRef<HTMLCanvasElement>(null);
  const [generation, restore] = useState(0);
  const painter = useRef<ReturnType<typeof chartGpu>>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    const el = dialog.current!,
      opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (data) return;
    let live = true;
    fail(false);
    void loadGaiaNeighbours()
      .then((d) => {
        if (live) setData(d);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [attempt, data]);
  useLayoutEffect(() => {
    const el = stage.current!;
    const update = () => resize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ob = new ResizeObserver(update);
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  const points = useMemo(() => (data ? chartPoints(data, day) : null), [data, day]);
  const camera = useMemo(
    () => chartCamera(size.width, size.height, radius, angles.yaw, angles.pitch),
    [size, radius, angles],
  );
  const count = data?.within(radius) ?? 0;
  useLayoutEffect(() => {
    if (!points) return;
    const canvas = gpu.current!;
    const changed = (e: Event) => {
      e.preventDefault();
      restore((v) => v + 1);
    };
    canvas.addEventListener('webglcontextlost', changed);
    canvas.addEventListener('webglcontextrestored', changed);
    try {
      painter.current = chartGpu(canvas, points);
    } catch {
      painter.current = null;
    }
    return () => {
      canvas.removeEventListener('webglcontextlost', changed);
      canvas.removeEventListener('webglcontextrestored', changed);
      painter.current?.dispose();
      painter.current = null;
    };
  }, [points, generation]);
  useLayoutEffect(() => {
    if (!points || !size.width || !size.height) return;
    const useGpu = !!painter.current,
      el = (useGpu ? gpu : software).current!;
    gpu.current!.hidden = !useGpu;
    software.current!.hidden = useGpu;
    const dpr = Math.min(devicePixelRatio || 1, useGpu ? 2 : 1.5),
      w = Math.round(size.width * dpr),
      h = Math.round(size.height * dpr);
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
    if (painter.current) painter.current.draw(camera, count, dpr);
    else {
      const ctx = el.getContext('2d');
      if (ctx) chartSoftware(ctx, points, count, camera);
    }
  }, [points, camera, count, size, generation]);
  function turn(dx: number, dy: number) {
    look((v) => ({ yaw: v.yaw + dx, pitch: Math.min(1.48, Math.max(-1.48, v.pitch + dy)) }));
  }
  function select(i: number) {
    choose(i);
    if (i >= count && data) zoom(scales.find((s) => i < data.within(s)) ?? 100);
  }
  function scale(pc: number) {
    zoom(pc);
    if (data && row >= data.within(pc)) choose(0);
  }
  const hits = useMemo(() => data?.search(query) ?? [], [query, data]);
  const pos = data?.position(row, day),
    dist = pos ? Math.hypot(...pos) : 0;
  const uncertainty = dist * lyPerPc * (data?.error(row) ?? 0);
  const mark = pos ? projectChart(...pos, camera) : null;
  const ship = scale3(eye, 1 / (lyPerPc * auPerLightYear));
  const projectedShip =
    Math.hypot(...ship) < radius && Math.hypot(...ship) > 0.02 * radius
      ? projectChart(...ship, camera)
      : null;
  const ring = (r: number) =>
    Array.from({ length: 97 }, (_, i) => {
      const a = (i * Math.PI) / 48;
      const [x, y] = projectChart(r * Math.cos(a), r * Math.sin(a), 0, camera);
      return x + ',' + y;
    }).join(' ');
  return (
    <dialog
      className="gaia-chart"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      aria-labelledby="gaia-title"
    >
      <header>
        <div>
          <small>GAIA DR3 · ESA</small>
          <h2 id="gaia-title">Les étoiles autour du Soleil</h2>
        </div>
        <button type="button" aria-label="Fermer la carte Gaia" onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="gaia-grid">
        <div
          className="gaia-view"
          ref={stage}
          tabIndex={0}
          role="group"
          aria-label="Carte des étoiles en 3D. Utilise les flèches pour tourner, + et − pour zoomer."
          onKeyDown={(e) => {
            if (e.key.startsWith('Arrow')) {
              e.preventDefault();
              turn(
                e.key === 'ArrowLeft' ? -0.15 : e.key === 'ArrowRight' ? 0.15 : 0,
                e.key === 'ArrowUp' ? 0.12 : e.key === 'ArrowDown' ? -0.12 : 0,
              );
            }
            if (e.key === '+' || e.key === '-') {
              e.preventDefault();
              scale(
                scales[
                  Math.max(0, Math.min(scales.length - 1, scales.indexOf(radius) + (e.key === '+' ? -1 : 1)))
                ],
              );
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || drag.current) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              startX: e.clientX,
              startY: e.clientY,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || e.pointerId !== d.id) return;
            if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) d.moved = true;
            if (d.moved) turn((e.clientX - d.x) * 0.008, (e.clientY - d.y) * 0.008);
            d.x = e.clientX;
            d.y = e.clientY;
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            drag.current = null;
            if (!d.moved && points) {
              const box = e.currentTarget.getBoundingClientRect();
              const hit = pickChart(points, count, camera, e.clientX - box.left, e.clientY - box.top);
              if (hit >= 0) select(hit);
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          <svg className="gaia-orbits" aria-hidden="true">
            {[0.25, 0.5, 0.75, 1].map((r) => (
              <polyline
                key={r}
                points={ring(radius * r)}
                fill="none"
                stroke="currentColor"
                strokeDasharray={r === 1 ? undefined : '2 5'}
              />
            ))}
          </svg>
          <canvas ref={gpu} data-gaia-renderer="webgl2" aria-hidden="true" />
          <canvas ref={software} hidden data-gaia-renderer="software" aria-hidden="true" />
          <span className="gaia-sun" style={{ left: '50%', top: '50%' }}>
            Soleil
          </span>
          {projectedShip && (
            <span className="gaia-ship" style={{ left: projectedShip[0], top: projectedShip[1] }}>
              Vaisseau
            </span>
          )}
          {data && mark && (
            <span className="gaia-mark" style={{ left: mark[0], top: mark[1] }} aria-hidden="true" />
          )}
          <small className="gaia-scale">Rayon : {fmt(radius * lyPerPc, 0)} années-lumière</small>
        </div>
        <section className="gaia-side">
          <fieldset>
            <legend>Jusqu’à quelle distance du Soleil ? (en années-lumière)</legend>
            <div>
              {scales.map((s) => (
                <button type="button" key={s} aria-pressed={radius === s} onClick={() => scale(s)}>
                  {fmt(s * lyPerPc, 0)}
                </button>
              ))}
            </div>
          </fieldset>
          {!data ? (
            <p role="status">
              {failed ? 'La liste des étoiles ne s’est pas chargée.' : 'Chargement de la liste des étoiles…'}{' '}
              {failed && (
                <button type="button" onClick={() => retry((a) => a + 1)}>
                  Réessayer
                </button>
              )}
            </p>
          ) : (
            <>
              <small>{fmt(count, 0)} étoiles repérées par le satellite Gaia dans cette zone</small>
              <label>
                Rechercher une étoile
                <input
                  type="search"
                  placeholder="Barnard, Wolf 359, numéro Gaia…"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              {query && (
                <div className="gaia-hits">
                  {hits.length ? (
                    hits.map((i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() => {
                          select(i);
                          search('');
                        }}
                      >
                        {data.label(i)}
                      </button>
                    ))
                  ) : (
                    <small>Aucune étoile trouvée. Vérifie l’orthographe.</small>
                  )}
                </div>
              )}
              <div className="gaia-source" aria-live="polite">
                <h3>{data.label(row)}</h3>
                <small>Gaia DR3 {data.id(row)}</small>
                <p>{fmt(dist * lyPerPc, 2)} années-lumière du Soleil</p>
                <small>
                  Distance connue à {uncertainty < 0.001 ? 'moins de 0,001' : fmt(uncertainty, 3)} année-lumière près.
                  Éclat vu par Gaia : magnitude {fmt(data.magnitude(row), 2)}. Plus ce nombre est petit, plus
                  l’étoile brille dans le ciel.
                </small>
              </div>
              <div className="gaia-paging">
                <button
                  type="button"
                  disabled={row === 0}
                  aria-label="Étoile précédente"
                  onClick={() => select(row - 1)}
                >
                  <ArrowLeft size={16} />
                </button>
                <span>
                  {fmt(row + 1, 0)} / {fmt(count, 0)}
                </span>
                <button
                  type="button"
                  disabled={row + 1 >= count}
                  aria-label="Étoile suivante"
                  onClick={() => select(row + 1)}
                >
                  <ArrowRight size={16} />
                </button>
              </div>
              <button type="button" className="gaia-depart" onClick={() => fly({ catalogue: data, row })}>
                <Navigation size={16} /> Rejoindre cette étoile
              </button>
            </>
          )}
        </section>
      </div>
      <footer>
        Glisse pour tourner la carte. Touche une étoile pour la choisir, puis « Rejoindre cette étoile ». Les
        points sont dessinés plus gros que les vraies étoiles.{' '}
        <a href="https://dc.g-vo.org/tableinfo/gaia.dr3lite" target="_blank" rel="noreferrer">
          Mesures ESA/Gaia/DPAC
        </a>
      </footer>
    </dialog>
  );
}
