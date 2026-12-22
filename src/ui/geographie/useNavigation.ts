import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { moveView, radius, unproject, wrap, zoomAt, type Pixel, type Size, type View } from '@/engines/lesson-visual/activities/globe';

import { useStudyPosition } from '@/ui/lecons/StudyPosition';

export function useNavigation(home: View, size: Size, positionKey?: string) {
  const [view, setView] = useStudyPosition(positionKey, home);
  const [moving, setMoving] = useState(false);
  const current = useRef(view);
  const pointers = useRef(new Map<number, Pixel>());
  const start = useRef<Pixel | null>(null);
  const dragged = useRef(false);
  const flight = useRef(0);
  const still = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stage = useRef<HTMLDivElement>(null);

  const update = useCallback((next: View, fast = true) => {
    cancelAnimationFrame(flight.current);
    clearTimeout(still.current);
    current.current = next;
    setView(next);
    setMoving(fast);
    if (fast) still.current = setTimeout(() => setMoving(false), 120);
  }, []);

  useEffect(() => () => {
    cancelAnimationFrame(flight.current);
    clearTimeout(still.current);
  }, []);

  function fly(to: View) {
    const from = current.current;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return update(to, false);
    const t0 = performance.now();
    const turn = wrap(to.lon - from.lon);
    const wide = Math.hypot(turn, to.lat - from.lat) > 40;
    function frame(t: number) {
      const dt = Math.min(1, Math.max(0, (t - t0) / (wide ? 560 : 300)));
      if (dt === 1) return update(to, false);
      const k = dt * dt * (3 - 2 * dt);
      const zoom = Math.exp(Math.log(from.zoom) * (1 - k) + Math.log(to.zoom) * k);
      update({
        lon: wrap(from.lon + k * turn), lat: from.lat + k * (to.lat - from.lat),
        zoom: wide ? 1 + (zoom - 1) * (2 * k - 1) ** 2 : zoom,
      });
      flight.current = requestAnimationFrame(frame);
    }
    cancelAnimationFrame(flight.current);
    flight.current = requestAnimationFrame(frame);
  }

  // A passive React wheel handler cannot prevent the page scrolling underneath the globe.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    function wheel(event: WheelEvent) {
      if (!element || event.metaKey || event.altKey || !event.deltaY) return;
      const bounds = element.getBoundingClientRect();
      const p = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const factor = Math.exp(-Math.sign(event.deltaY) * Math.min(0.35, Math.abs(event.deltaY) * (event.deltaMode ? 0.1 : 0.003)));
      const next = zoomAt(current.current, size, factor, p);
      if (next.zoom === current.current.zoom && !event.ctrlKey) return;
      event.preventDefault();
      update(next);
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [size, update]);

  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || pointers.current.size >= 2) return;
    const p = { x: e.clientX, y: e.clientY };
    if (!pointers.current.size) {
      cancelAnimationFrame(flight.current);
      start.current = p;
      dragged.current = false;
    } else dragged.current = true;
    pointers.current.set(e.pointerId, p);
    // Transfer both fingers to the stage before a moving pin leaves the screen.
    if (pointers.current.size === 2) {
      for (const id of pointers.current.keys()) e.currentTarget.setPointerCapture(id);
    } else {
      (e.target as Element).setPointerCapture(e.pointerId);
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(e.pointerId);
    if (!previous || !start.current) return;
    if (!dragged.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) < 5) return;
    if (!dragged.current) e.currentTarget.setPointerCapture(e.pointerId);
    dragged.current = true;
    const p = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, p);
    const other = [...pointers.current.values()].find(value => value !== p);
    const dx = p.x - previous.x, dy = p.y - previous.y;
    if (!other) return update(moveView(current.current, size, dx, dy));
    const distance = (a: Pixel) => Math.max(8, Math.hypot(a.x - other.x, a.y - other.y));
    const bounds = e.currentTarget.getBoundingClientRect();
    const focus = { x: (previous.x + other.x) / 2 - bounds.left, y: (previous.y + other.y) / 2 - bounds.top };
    const next = zoomAt(current.current, size, distance(p) / distance(previous), focus);
    update(moveView(next, size, dx / 2, dy / 2));
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (e.type === 'lostpointercapture' && e.currentTarget.hasPointerCapture(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) start.current = null;
  }
  function key(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = Math.min(55, radius(view, size) * 0.25);
    switch (e.key) {
      case 'ArrowRight': update(moveView(view, size, -step, 0)); break;
      case 'ArrowLeft': update(moveView(view, size, step, 0)); break;
      case 'ArrowUp': update(moveView(view, size, 0, step)); break;
      case 'ArrowDown': update(moveView(view, size, 0, -step)); break;
      case '+': case '=': update(zoomAt(view, size, 1.5)); break;
      case '-': update(zoomAt(view, size, 1 / 1.5)); break;
      case 'Home': fly(home); break;
      default: return;
    }
    e.stopPropagation();
    e.preventDefault();
  }
  return {
    stage, view, moving, fly,
    zoom: (factor: number) => fly(zoomAt(view, size, factor)),
    handlers: {
      onPointerDown: down, onPointerMove: move, onPointerUp: release, onPointerCancel: release,
      onLostPointerCapture: release, onKeyDown: key,
      onClickCapture(e: React.MouseEvent) {
        if (dragged.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); }
      },
      onDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
        if ((e.target as Element).closest('button')) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        const point = unproject({ x: e.clientX - bounds.left, y: e.clientY - bounds.top }, view, size);
        if (point) fly({ ...zoomAt(view, size, 2), ...point });
      },
    },
  };
}
