'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { smoothStep } from '@/engines/cosmos/physics/stationFlight';
export function useOrbitalZoom(auto: number, pause: () => void, calm: boolean) {
  const [manual, setManual] = useState<number | null>(null);
  const zoom = manual ?? auto,
    current = useRef(zoom),
    tween = useRef(0);
  current.current = zoom;
  const cancel = useCallback(() => cancelAnimationFrame(tween.current), []);
  useEffect(() => cancel, [cancel]);
  function aim(target: number, animate: boolean) {
    cancel();
    pause();
    const to = Math.min(1, Math.max(0, target)),
      from = current.current;
    if (to === from || !animate || calm || typeof CanvasRenderingContext2D === 'undefined') {
      setManual(to);
      return;
    }
    setManual(from);
    const start = performance.now(),
      duration = 420 + 700 * Math.abs(to - from);
    function tick(now: number) {
      const f = Math.min(1, (now - start) / duration);
      setManual(from + (to - from) * smoothStep(f));
      if (f < 1) tween.current = requestAnimationFrame(tick);
    }
    tween.current = requestAnimationFrame(tick);
  }
  return { zoom, manual, setManual, aim, cancel };
}
