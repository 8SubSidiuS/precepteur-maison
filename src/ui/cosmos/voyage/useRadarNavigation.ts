import { useEffect, useRef } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { moveOnSurface, type SurfacePose } from '@/engines/cosmos/renderer/surfaceRadar';

type Contact = { x: number; y: number };
export function useSurfaceNavigation<T extends SurfacePose>(
  field: RefObject<HTMLDivElement | null>,
  radiusKm: number,
  limit: number,
  visit: T,
  span: number,
  change: (next: T, moving?: boolean) => void,
) {
  const state = useRef({ visit, span, change });
  state.current = { visit, span, change };
  const points = useRef(new Map<number, Contact>());
  const gesture = useRef<{ start: T; span: number; centre: Contact; distance: number } | null>(null);
  function zoom(height: number) {
    return Math.max(6, Math.min(limit, Math.round(height)));
  }
  function geometry() {
    const [a, b] = Array.from(points.current.values());
    if (!a) return null;
    return b
      ? {
          centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        }
      : { centre: a, distance: 0 };
  }
  function restart() {
    const g = geometry();
    gesture.current = g ? { ...g, start: state.current.visit, span: state.current.span } : null;
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (points.current.delete(e.pointerId)) restart();
  }
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const current = state.current,
        unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      const height = Math.max(
        6,
        Math.min(
          limit,
          Math.round(current.visit.height * Math.exp(Math.max(-2, Math.min(2, e.deltaY * unit * 0.0018)))),
        ),
      );
      if (height === current.visit.height) return;
      const next = { ...current.visit, height };
      current.visit = next;
      current.change(next, true);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [field, limit]);
  return {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.button !== 0 || points.current.size >= 2) return;
      points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      e.currentTarget.setPointerCapture(e.pointerId);
      restart();
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      if (!points.current.has(e.pointerId)) return;
      points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const start = gesture.current,
        g = geometry();
      if (!start || !g) return;
      const w = Math.max(1, e.currentTarget.clientWidth);
      const next = moveOnSurface(
        start.start,
        (g.centre.x - start.centre.x) / w,
        (g.centre.y - start.centre.y) / w,
        start.span,
        radiusKm,
      );
      const aimed = g.distance
        ? { ...next, height: zoom((start.start.height * start.distance) / g.distance) }
        : next;
      state.current.visit = aimed;
      change(aimed, true);
    },
    onLostPointerCapture: end,
    onPointerCancel: end,
    onPointerUp: end,
    onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
      const step = e.shiftKey ? 0.3 : 0.08;
      const axes: Record<string, [number, number]> = {
        ArrowLeft: [step, 0],
        ArrowRight: [-step, 0],
        ArrowUp: [0, step],
        ArrowDown: [0, -step],
      };
      if (axes[e.key]) {
        e.preventDefault();
        const [x, y] = axes[e.key];
        change(moveOnSurface(visit, x, y, span, radiusKm));
      } else if (['+', '=', '-', 'PageDown', 'PageUp'].includes(e.key)) {
        e.preventDefault();
        change({ ...visit, height: zoom(visit.height * (e.key === '-' || e.key === 'PageUp' ? 1.25 : 0.8)) });
      }
    },
  };
}
