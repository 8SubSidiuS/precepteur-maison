'use client';
import { useRef, type PointerEvent } from 'react';
import type { Pt } from '@/engines/geometry/vec';
import { InlineSvgFigure } from './InlineSvgFigure';

export function DraggableFigure({ drawing, description, point, move, tapToPlace = false, height = 250 }: {
  drawing: string; description: string; point: Pt; height?: number; tapToPlace?: boolean; move: (p: Pt, dragging: boolean) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const grab = useRef<{ id: number; x: number; y: number; offset: Pt } | null>(null);
  function position(clientX: number, clientY: number) {
    const rect = frame.current!.getBoundingClientRect();
    return { x: (clientX - rect.left) * 360 / rect.width, y: (clientY - rect.top) * height / rect.height };
  }
  function finish(e: PointerEvent<HTMLSpanElement>) {
    if (grab.current?.id === e.pointerId) grab.current = null;
  }
  return <div ref={frame} className="relative isolate min-w-0 overflow-hidden rounded-btn select-none"
    onClick={tapToPlace ? e => {
      if (e.detail && !(e.target as Element).closest('[data-grab]')) move(position(e.clientX, e.clientY), false);
    } : undefined}>
    <InlineSvgFigure svg={drawing} description={description} />
    <span aria-hidden="true" data-grab className="absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full active:cursor-grabbing active:ring-2 active:ring-accent/60"
      style={{
        left: `clamp(1.375rem, ${point.x / 3.6}%, calc(100% - 1.375rem))`,
        top: `clamp(1.375rem, ${point.y * 100 / height}%, calc(100% - 1.375rem))`,
      }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary || grab.current) return;
        const p = position(e.clientX, e.clientY);
        grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, offset: { x: point.x - p.x, y: point.y - p.y } };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const g = grab.current;
        if (!g || g.id !== e.pointerId || (e.clientX === g.x && e.clientY === g.y)) return;
        g.x = e.clientX; g.y = e.clientY;
        const p = position(e.clientX, e.clientY);
        move({ x: p.x + g.offset.x, y: p.y + g.offset.y }, true);
      }}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
  </div>;
}
