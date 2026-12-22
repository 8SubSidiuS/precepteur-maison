import type { KeyboardEvent, PointerEvent } from 'react';

interface Point { x: number; y: number }

/** Le rail visible et sa zone de saisie utilisent les mêmes extrémités, même après un redimensionnement. */
export function SceneTrack({ start, end, min, max, step, value, label, valueText, onPick, hitWidth = 38 }: {
  start: Point; end: Point; min: number; max: number; step: number; value: number;
  label: string; valueText: string; onPick: (next: number) => void; hitWidth?: number;
}) {
  const snap = (raw: number) => {
    const next = raw <= min ? min : raw >= max ? max : min + Math.round((raw - min) / step) * step;
    const limited = Math.min(max, Math.max(min, Number(next.toFixed(8))));
    if (limited !== value) onPick(limited);
  };
  const point = (event: PointerEvent<SVGLineElement>) => {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const pos = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const dx = end.x - start.x, dy = end.y - start.y;
    const t = ((pos.x - start.x) * dx + (pos.y - start.y) * dy) / (dx * dx + dy * dy);
    snap(min + t * (max - min));
  };
  const key = (event: KeyboardEvent<SVGLineElement>) => {
    switch (event.key) {
      case 'ArrowUp': case 'ArrowRight': snap(value + step); break;
      case 'ArrowDown': case 'ArrowLeft': snap(value - step); break;
      case 'Home': snap(min); break;
      case 'End': snap(max); break;
      default: return;
    }
    event.preventDefault();
  };
  const ratio = (value - min) / (max - min);
  return <g><line className="invention-rail-tactile" role="slider" tabIndex={0} aria-label={label}
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={valueText}
    x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="transparent" strokeWidth={hitWidth}
    strokeLinecap="round" vectorEffect="non-scaling-stroke"
    onKeyDown={key}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      point(event);
    }}
    onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event); }}
    onPointerUp={event => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        point(event);
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }} />
    <g className="invention-focus-curseur" aria-hidden="true" transform={`translate(${start.x + ratio * (end.x - start.x)} ${start.y + ratio * (end.y - start.y)})`}>
      <circle r="21" fill="none" stroke="#37332c" strokeWidth="4" vectorEffect="non-scaling-stroke" />
      <circle r="21" fill="none" stroke="#fff0bc" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </g>
  </g>;
}
