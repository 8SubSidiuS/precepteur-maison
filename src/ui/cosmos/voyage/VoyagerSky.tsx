'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  loadProbeMesh,
  paintVoyager,
  voyagerShadows,
  type ProbeMesh,
} from '@/engines/cosmos/renderer/voyagerMesh';
import { voyagerGpu } from '@/engines/cosmos/renderer/voyagerGpu';
import { voyagerLens } from '@/engines/cosmos/renderer/voyagerView';
import type { FlightCamera } from '@/engines/cosmos/renderer/planetFlight';
import type { SpacecraftBody } from '@/engines/cosmos/physics/webb';
import type { Vec3 } from '@/engines/cosmos/types';

export function VoyagerSky({
  probe,
  inspectionLight,
  earth,
  camera,
  w,
  h,
  moving,
}: {
  probe: SpacecraftBody;
  inspectionLight: boolean;
  earth: Vec3;
  camera: FlightCamera;
  w: number;
  h: number;
  moving: boolean;
}) {
  const gpuCanvas = useRef<HTMLCanvasElement>(null),
    cpuCanvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof voyagerGpu>>(null);
  const [mesh, setMesh] = useState<ProbeMesh | null>(null),
    [attempt, retry] = useState(0),
    [error, setError] = useState(false);
  const [software, setSoftware] = useState(false);
  const kind = probe.id === 'webb' ? 'webb' : 'voyager';
  useEffect(() => {
    let open = true;
    loadProbeMesh(kind)
      .then((value) => {
        if (open) setMesh(value);
      })
      .catch(() => {
        if (open) setError(true);
      });
    return () => {
      open = false;
    };
  }, [attempt, kind]);
  useLayoutEffect(() => {
    const c = gpuCanvas.current;
    if (!mesh || !c || software) return;
    const lost = (e: Event) => {
      e.preventDefault();
      setSoftware(true);
    };
    c.addEventListener('webglcontextlost', lost);
    try {
      engine.current = voyagerGpu(c, mesh);
    } catch {
      engine.current = null;
    }
    if (!engine.current) setSoftware(true);
    return () => {
      c.removeEventListener('webglcontextlost', lost);
      engine.current?.dispose();
      engine.current = null;
    };
  }, [mesh, software]);
  useLayoutEffect(() => {
    const c = software ? cpuCanvas.current : gpuCanvas.current;
    if (!c || !mesh || (!software && !engine.current)) return;
    const scale = Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt((software ? (moving ? 155000 : 720000) : 2200000) / (w * h)),
    );
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale));
    if (c.width !== width) c.width = width;
    if (c.height !== height) c.height = height;
    const lens = voyagerLens(probe, earth, camera, w, h, inspectionLight);
    const shadow = voyagerShadows(mesh, lens.sun);
    if (software) {
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.putImageData(new ImageData(paintVoyager(mesh, lens, shadow, width, height), width, height), 0, 0);
    } else engine.current!.draw(lens, shadow);
    c.dataset.probe = probe.id;
    c.dataset.triangles = String(mesh.indices.length / 3);
    c.dataset.frame = lens.eye.map((n) => n.toFixed(2)).join('/');
  }, [camera, probe, earth, w, h, moving, mesh, software, inspectionLight]);
  return (
    <>
      {!software && (
        <canvas className="voyager-mesh" ref={gpuCanvas} data-probe-backend="webgl2" aria-hidden="true" />
      )}
      {software && (
        <canvas className="voyager-mesh" ref={cpuCanvas} data-probe-backend="software" aria-hidden="true" />
      )}
      {error && (
        <button
          className="voyager-retry"
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            setError(false);
            retry((n) => n + 1);
          }}
        >
          Recharger le modèle 3D
        </button>
      )}
    </>
  );
}
