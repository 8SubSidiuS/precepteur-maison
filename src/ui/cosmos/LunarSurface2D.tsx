'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { LitDirectionProjection, LunarPhaseObservables } from '@/engines/cosmos/types';
import { createLunarPainter } from '@/engines/cosmos/renderer/lunarPainter';
import { lunarDiscView } from '@/engines/cosmos/renderer/lunarDisc';
import { MOON_ALBEDO_MAP, MOON_TERRAIN_MAP, moonPreview } from '@/engines/cosmos/renderer/moonSurface';

const downloads = new Map<string, Promise<ImageData>>();
function loadMap(url: string) {
  const existing = downloads.get(url);
  if (existing) return existing;
  const promise = (async () => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponible');
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  })();
  downloads.set(url, promise);
  promise.catch(() => downloads.delete(url));
  return promise;
}
let low: ReturnType<typeof moonPreview> | undefined;
interface PortraitProps {
  radius: number;
  resolution?: number;
  instantPreviewResolution?: number;
  close?: boolean;
  longExposure?: boolean;
  moving?: boolean;
}
type LunarView = NonNullable<ReturnType<typeof lunarDiscView>>;

export function LunarSurface2D({
  lunar,
  direction,
  ...portrait
}: PortraitProps & {
  lunar: LunarPhaseObservables;
  direction: LitDirectionProjection;
}) {
  const view = useMemo(() => lunarDiscView(lunar, direction), [lunar, direction]);
  return view ? <LunarSurfacePortrait {...portrait} view={view} /> : null;
}

export function LunarSurfacePortrait({
  view,
  radius,
  resolution = 80,
  instantPreviewResolution,
  close = false,
  longExposure = false,
  moving = false,
}: PortraitProps & { view: LunarView }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof createLunarPainter> | null>(null);
  const large = resolution > 128;
  const [maps, setMaps] = useState<
    Partial<Record<'color' | 'terrain' | 'localColor' | 'localTerrain', ImageData>>
  >({});
  useEffect(() => {
    if (!('CanvasRenderingContext2D' in window)) return;
    let active = true;
    function load() {
      const files = [
        ['color', MOON_ALBEDO_MAP],
        ['terrain', MOON_TERRAIN_MAP],
        ['localColor', '/cosmos/textures/ptolemaeus-color-v1.webp'],
        ['localTerrain', '/cosmos/textures/ptolemaeus-terrain-v1.webp'],
      ] as const;
      for (const [key, url] of files) {
        if (!close && (key === 'localColor' || key === 'localTerrain')) continue;
        void loadMap(url)
          .then((value) => {
            if (active) setMaps((prior) => (prior[key] === value ? prior : { ...prior, [key]: value }));
          })
          .catch(() => {});
      }
    }
    load();
    window.addEventListener('online', load);
    return () => {
      active = false;
      window.removeEventListener('online', load);
    };
  }, [close]);
  const surface = useMemo(() => {
    const fallback = (low ??= moonPreview());
    const combine = (map: ImageData | typeof fallback.color, local?: ImageData) =>
      close && local ? { width: map.width, height: map.height, data: map.data, local } : map;
    return {
      color: combine(maps.color ?? fallback.color, maps.localColor),
      terrain: combine(maps.terrain ?? fallback.terrain, maps.localTerrain),
    };
  }, [close, maps]);
  useEffect(() => {
    if (!('CanvasRenderingContext2D' in window) || !canvas.current) return;
    painter.current = createLunarPainter(canvas.current, large, instantPreviewResolution);
    return () => {
      painter.current?.dispose();
      painter.current = null;
    };
  }, [large, instantPreviewResolution]);
  useEffect(() => {
    if (!painter.current) return;
    painter.current.render({ draw: { view, resolution, close, longExposure, moving }, maps: surface });
  }, [view, surface, resolution, close, longExposure, moving]);
  return (
    <foreignObject
      x={-radius}
      y={-radius}
      width={radius * 2}
      height={radius * 2}
      pointerEvents="none"
      aria-hidden="true"
    >
      <canvas
        ref={canvas}
        width={resolution}
        height={resolution}
        style={{ display: 'block', width: '100%', height: '100%' }}
      />
    </foreignObject>
  );
}
