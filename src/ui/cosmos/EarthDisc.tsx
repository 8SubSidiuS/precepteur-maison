'use client';

import { useEffect, useRef, useState } from 'react';
import {
  EARTH_DAY_MAP,
  EARTH_MATERIAL_MAP,
  earthPreview,
  type EarthMap,
} from '@/engines/cosmos/renderer/earthSurface';
import { loadRegion, regionAt, type EarthRegion } from '@/engines/cosmos/renderer/earthRegion';
import type { TerrainStop } from '@/engines/cosmos/renderer/earthTerrainFlight';
import { loadTopography, type EarthTopography } from '@/engines/cosmos/renderer/earthTopography';
import { loadEarthOptics } from '@/engines/cosmos/renderer/earthOpticsLoader';
import type { EarthPortrait } from '@/engines/cosmos/renderer/earthPortrait';
import {
  acquireEarthRelief,
  withinReliefFlight,
  type EarthRelief,
} from '@/engines/cosmos/renderer/earthRelief';
import { createEarthPainter } from '@/engines/cosmos/renderer/earthPainter';
import {
  EARTH_DISC_RADIUS,
  type EarthWindow,
  type EarthView,
  type GlobePoint,
} from '@/engines/cosmos/renderer/earthDisc';

import { cacheFlightAssetOnControl } from '@/engines/cosmos/renderer/flightAsset';

interface Maps {
  ground: EarthMap;
  material: EarthMap;
}
let preview: Maps | undefined;

export async function loadCloudCoverage() {
  const map = (preview ??= earthPreview()).material;
  return new ImageData(new Uint8ClampedArray(map.data), map.width, map.height);
}

interface Props {
  regionId?: TerrainStop;
  region?: EarthRegion;
  relief?: EarthRelief;
  moving?: boolean;
  view: EarthView;
  sun: GlobePoint;
  roll?: number;
  framing?: EarthWindow;
  resolution: number;
  onAccelerationChange?: (active: boolean) => void;
}

function terrainWidth({ resolution, framing }: Pick<Props, 'resolution' | 'framing'>): 4096 | 8192 {
  if (framing?.flight) return framing.span < 0.42 ? 8192 : 4096;
  return resolution >= 1024 || (framing?.span ?? 2) < 0.3 ? 8192 : 4096;
}

function SoftwareEarth({ region, relief, view, sun, resolution, roll = 0, framing, moving }: Props) {
  const height = Math.round(resolution / (framing?.aspect ?? 1));
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof createEarthPainter> | null>(null);
  const large = resolution >= 256;
  const detail = terrainWidth({ resolution, framing });
  const [topography, setTopography] = useState<EarthTopography>();
  useEffect(() => {
    if (!large || !('CanvasRenderingContext2D' in window)) return;
    let alive = true;
    const load = () =>
      loadTopography(detail)
        .catch(() => loadTopography(4096))
        .then((map) => {
          if (alive) setTopography(map);
        })
        .catch(() => {});
    void load();
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener('online', load);
    };
  }, [detail, large]);
  useEffect(() => {
    if (!canvas.current || !('CanvasRenderingContext2D' in window)) return;
    painter.current = createEarthPainter(canvas.current, large);
    return () => {
      painter.current?.dispose();
      painter.current = null;
    };
  }, [large]);
  const [optics, setOptics] = useState<Uint8Array<ArrayBuffer> | null>(null);
  useEffect(() => {
    if (!('CanvasRenderingContext2D' in window)) return;
    let alive = true;
    void loadEarthOptics().then((data) => {
      if (alive) setOptics(data);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!optics) return;
    const surface = (preview ??= earthPreview());
    painter.current?.render(
      { resolution, view, sun, roll, framing, moving },
      { ...surface, optics, relief, topography, region },
    );
  }, [
    resolution,
    framing,
    roll,
    relief,
    topography,
    region,
    optics,
    moving,
    view.longitude,
    view.latitude,
    view.distanceRadii,
    sun.longitude,
    sun.latitude,
    sun.distanceAu,
  ]);
  return (
    <canvas
      ref={canvas}
      width={resolution}
      height={height}
      aria-hidden="true"
      className="earth-disc"
      data-earth-backend="software"
      data-earth-surface="loading"
    />
  );
}

function AcceleratedEarth(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const terrainDetail = terrainWidth(props);
  const [engine, setEngine] = useState<EarthPortrait | null>(null);
  useEffect(() => {
    if (!navigator.gpu || !canvas.current) return;
    const target = canvas.current;
    let controller = new AbortController();
    let stopped = false;
    function reset() {
      controller.abort();
      setEngine(null);
    }
    async function initialise() {
      reset();
      controller = new AbortController();
      const signal = controller.signal;
      try {
        const { createEarthPortrait } = await import('@/engines/cosmos/renderer/earthPortrait');
        if (signal.aborted) return;
        const portrait = await createEarthPortrait(target, signal, reset, props.relief, terrainDetail);
        if (!stopped && !signal.aborted) setEngine(portrait);
      } catch {
        /* SoftwareEarth can render the entire lesson. */
      }
    }
    void initialise();
    window.addEventListener('online', initialise);
    return () => {
      stopped = true;
      controller.abort();
      window.removeEventListener('online', initialise);
    };
  }, [props.relief, terrainDetail]);
  useEffect(() => {
    if (!engine) return;
    engine.setRegion(props.region);
    const draw = () => engine.draw(props.view, props.sun, props.roll ?? 0, props.framing);
    draw();
    document.addEventListener('visibilitychange', draw);
    return () => document.removeEventListener('visibilitychange', draw);
  }, [
    engine,
    props.region,
    props.view.longitude,
    props.view.latitude,
    props.view.distanceRadii,
    props.sun.longitude,
    props.sun.latitude,
    props.sun.distanceAu,
    props.roll,
    props.resolution,
    props.framing,
  ]);
  useEffect(() => {
    props.onAccelerationChange?.(!!engine);
  }, [engine, props.onAccelerationChange]);
  return (
    <span className="earth-render" style={props.framing ? { aspectRatio: props.framing.aspect } : undefined}>
      {!engine && (
        <SoftwareEarth
          {...props}
          resolution={Math.min(
            480,
            props.resolution,
            props.framing?.flight
              ? Math.max(128, Math.round(Math.sqrt(180_000 * props.framing.aspect)))
              : 480,
          )}
        />
      )}
      <canvas
        ref={canvas}
        width={props.resolution}
        height={Math.round(props.resolution / (props.framing?.aspect ?? 1))}
        aria-hidden="true"
        style={{ display: engine ? 'block' : 'none' }}
        className="earth-disc"
        data-earth-backend="webgpu"
        data-earth-region={engine ? props.region?.id : undefined}
        data-earth-topography={engine?.terrainWidth}
        data-earth-relief={engine && props.relief ? 'himalaya' : undefined}
        data-earth-surface={engine?.surfaceQuality ?? 'loading'}
      />
    </span>
  );
}

export function EarthDisc(props: Props) {
  const regionId =
    props.regionId ??
    (props.framing && props.framing.span < 0.65
      ? regionAt(props.view.latitude, props.view.longitude)
      : undefined);
  const [local, setLocal] = useState<EarthRegion>();
  useEffect(() => {
    if (!regionId) return;
    let alive = true;
    const load = () =>
      loadRegion(regionId)
        .then((r) => {
          if (alive) setLocal(r);
        })
        .catch(() => {});
    void load();
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.removeEventListener('online', load);
    };
  }, [regionId]);
  const region = props.region ?? (local?.id === regionId ? local : undefined);
  const near = !!props.framing?.flight && withinReliefFlight(props.view);
  const [map, setMap] = useState<EarthRelief>(),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    if (!near || map) return;
    let current = true;
    setFailed(false);
    const load = () =>
      acquireEarthRelief()
        .then((data) => {
          if (current) {
            setMap(data);
            setFailed(false);
          }
        })
        .catch(() => {
          if (current) setFailed(true);
        });
    void load();
    window.addEventListener('online', load);
    return () => {
      current = false;
      window.removeEventListener('online', load);
    };
  }, [near, map, attempt]);
  const relief = near ? map : undefined;
  return (
    <>
      {props.resolution >= 384 ? (
        <AcceleratedEarth {...props} relief={relief} region={region} />
      ) : (
        <SoftwareEarth {...props} relief={relief} region={region} />
      )}
      {near && failed && (
        <button
          className="crab-load voyager-retry"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => retry((n) => n + 1)}
        >
          Recharger le relief de l’Himalaya
        </button>
      )}
    </>
  );
}

/** Keep the diagram's radius and foreground annotations in the same SVG coordinates. */
export function EarthDiscMarker({
  x,
  y,
  radius,
  ...props
}: Props & { x: number; y: number; radius: number }) {
  const extent = radius / EARTH_DISC_RADIUS;
  return (
    <foreignObject
      x={x - extent}
      y={y - extent}
      width={2 * extent}
      height={2 * extent}
      pointerEvents="none"
      aria-hidden="true"
    >
      <EarthDisc {...props} />
    </foreignObject>
  );
}
