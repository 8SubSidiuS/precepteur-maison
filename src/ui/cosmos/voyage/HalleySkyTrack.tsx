import { useLayoutEffect, useMemo, useRef } from 'react';
import { COMET_CONTROLS } from '@/engines/cosmos/labs/comet';
import { halleyFromEarth } from '@/engines/cosmos/renderer/halleyEarth';
import type { FlightCamera } from '@/engines/cosmos/renderer/planetFlight';

export function HalleySkyTrack({
  day,
  sky,
  width,
  height,
}: {
  day: number;
  sky: FlightCamera;
  width: number;
  height: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const samples = useMemo(() => {
    const points = [];
    for (let i = -40; i <= 40; i++) {
      const delta = i / 4,
        epoch = day + delta;
      if (epoch >= COMET_CONTROLS.days.min && epoch <= COMET_CONTROLS.days.max)
        points.push({ delta, sight: halleyFromEarth(epoch).sight });
    }
    return points;
  }, [day]);
  useLayoutEffect(() => {
    const c = ref.current!,
      ctx = c.getContext('2d');
    if (!ctx) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(width * scale);
    c.height = Math.round(height * scale);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#d4e8ef';
    ctx.fillStyle = '#d4e8ef';
    ctx.lineWidth = 1;
    let last: ReturnType<typeof sky.project> = null;
    for (const { delta, sight } of samples) {
      const p = sky.project(sight);
      if (last && p) {
        ctx.setLineDash(delta > 0 ? [3, 5] : []);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      if (p && Number.isInteger(delta) && delta !== 0) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      last = p;
    }
  }, [samples, sky, width, height]);
  return (
    <canvas
      ref={ref}
      className="halley-sky-track"
      aria-label="Trajet de Halley dans le ciel pendant vingt jours, vu de la Terre"
    />
  );
}
