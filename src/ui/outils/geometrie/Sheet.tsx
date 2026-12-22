'use client';

/**
 * La feuille : un SVG en centimètres (viewBox 20 × 14), papier blanc, quadrillé ou pointé, la figure de
 * l'enfant, l'instrument actif, l'aimantation, et une couche d'éléments focalisables pour Tab.
 * Cette couche ne fait que dessiner et transmettre : toute la logique est dans `instruments.ts` et `Feuille.tsx`.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import {
  angleBetween,
  arcOf,
  dist,
  formatDeg,
  formatLength,
  objectLabel,
  parseCm,
  parseDegrees,
  perp,
  pointName,
  posOf,
  projectOnLine,
  roundMm,
  shapeOfObject,
  sub,
  unit,
  type FigObj,
  type Figure,
  type Pt,
  type Snap,
} from '@/engines/geometry';
import { CompassOverlay, ProtractorOverlay, RulerOverlay, SquareOverlay } from './Overlays';
import {
  angleMarkGeometry,
  annotationAnchor,
  clipToSheet,
  equalTicks,
  labelPlacement,
  measureGeometry,
  rightAngleCorners,
  strokeEnds,
  SHEET,
  type Paper,
} from './layout';
import { buildDirection, describeSnap, squareFoot, squareLockedPoint, squareSupport, type Step } from './instruments';

const Y = (y: number): number => SHEET.h - y;
const pointsAttr = (ps: Pt[]): string => ps.map((p) => `${p.x},${Y(p.y)}`).join(' ');

const TEXT_STYLE = {
  fontFamily: 'var(--font-body-active)',
  paintOrder: 'stroke',
  stroke: 'var(--c-raised)',
  strokeLinejoin: 'round',
} as const;

function refPoint(fig: Figure, ref: { id: string } | { x: number; y: number } | null): Pt | null {
  if (!ref) return null;
  return 'id' in ref ? posOf(fig, ref.id) : { x: ref.x, y: ref.y };
}

/* ------------------------------------------------------------------ */
/* Papier                                                              */
/* ------------------------------------------------------------------ */

function PaperLayer({ paper, scale }: { paper: Paper; scale: number }) {
  const px = (n: number) => n / scale;
  const verticals = Array.from({ length: SHEET.w - 1 }, (_, i) => i + 1);
  const horizontals = Array.from({ length: SHEET.h - 1 }, (_, i) => i + 1);
  return (
    <g pointerEvents="none" aria-hidden="true">
      <rect x={0} y={0} width={SHEET.w} height={SHEET.h} style={{ fill: 'var(--c-raised)' }} />
      {paper === 'quadrille' ? (
        <g style={{ stroke: 'var(--c-line)' }} strokeLinecap="square">
          {verticals.map((x) => (
            <line key={`v${x}`} x1={x} y1={0} x2={x} y2={SHEET.h} strokeWidth={px(x % 5 === 0 ? 1.4 : 0.9)} strokeOpacity={x % 5 === 0 ? 0.95 : 0.6} />
          ))}
          {horizontals.map((y) => (
            <line key={`h${y}`} x1={0} y1={y} x2={SHEET.w} y2={y} strokeWidth={px(y % 5 === 0 ? 1.4 : 0.9)} strokeOpacity={y % 5 === 0 ? 0.95 : 0.6} />
          ))}
        </g>
      ) : null}
      {paper === 'pointe' ? (
        <g style={{ stroke: 'var(--c-ink-faint)' }} strokeLinecap="round" strokeWidth={px(3.4)} strokeOpacity={0.55}>
          {horizontals.map((y) => (
            <line key={`d${y}`} x1={1} y1={y} x2={SHEET.w - 1} y2={y} strokeDasharray={`0 1`} />
          ))}
          {/* Les points de la dernière colonne (la ligne pointillée s'arrête avant). */}
          {horizontals.map((y) => (
            <line key={`e${y}`} x1={SHEET.w - 1} y1={y} x2={SHEET.w - 1} y2={y} />
          ))}
        </g>
      ) : null}
      <rect x={0} y={0} width={SHEET.w} height={SHEET.h} fill="none" style={{ stroke: 'var(--c-line)' }} strokeWidth={px(2)} />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* La figure                                                           */
/* ------------------------------------------------------------------ */

/** Seul le dernier trait posé se dessine. La mine et le graphite partagent le même angle. */
function CompassStroke({ center, radius, start, span, scale, onEnd }: {
  center: Pt; radius: number; start: number; span: number; scale: number; onEnd: () => void;
}) {
  const [phase, setPhase] = useState(0);
  const full = span >= Math.PI * 2;
  useEffect(() => {
    let frame = 0;
    const begin = performance.now();
    const tick = (now: number) => {
      const time = Math.min(1, (now - begin) / (full ? 1450 : 850));
      if (time >= 1) { onEnd(); return; }
      setPhase(time);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [full, onEnd]);
  const settle = full ? 0 : .2;
  const progress = Math.max(0, (phase - settle) / (1 - settle));
  const angle = phase < settle ? start + span / 2 * (1 - phase / settle) : start + span * progress;
  const point = (a: number) => `${center.x + radius * Math.cos(a)} ${Y(center.y + radius * Math.sin(a))}`;
  const halfArc = `A ${radius} ${radius} 0 0 0`;
  const drawing = `M ${point(start)} ${halfArc} ${point(start + span * progress / 2)} ${halfArc} ${point(start + span * progress)}`;
  return <g pointerEvents="none" aria-hidden="true" data-trace-compas="true">
    <path d={drawing} fill="none" stroke="var(--c-cap)" strokeWidth={2 / scale} strokeLinecap="round" />
    <CompassOverlay center={center} radius={radius} theta={angle} scale={scale} shape={full ? 'circle' : 'arc'} showArc={false} />
  </g>;
}

function ObjectView({ fig, o, scale, hot, focused }: { fig: Figure; o: FigObj; scale: number; hot: boolean; focused: boolean }) {
  const px = (n: number) => n / scale;
  const halo = hot ? 'var(--c-wax)' : focused ? 'var(--c-accent)' : null;
  const shape = shapeOfObject(fig, o);

  if (shape && (shape.kind === 'segment' || shape.kind === 'line' || shape.kind === 'ray')) {
    const ends = strokeEnds(shape);
    if (!ends) return null;
    return (
      <g pointerEvents="none">
        {halo ? <line x1={ends[0].x} y1={Y(ends[0].y)} x2={ends[1].x} y2={Y(ends[1].y)} style={{ stroke: halo }} strokeWidth={px(9)} strokeLinecap="round" strokeOpacity={0.55} /> : null}
        <line x1={ends[0].x} y1={Y(ends[0].y)} x2={ends[1].x} y2={Y(ends[1].y)} style={{ stroke: 'var(--c-ink)' }} strokeWidth={px(2.4)} strokeLinecap="round" />
      </g>
    );
  }
  if (shape && shape.kind === 'circle') {
    return (
      <g pointerEvents="none">
        {halo ? <circle cx={shape.c.x} cy={Y(shape.c.y)} r={shape.r} fill="none" style={{ stroke: halo }} strokeWidth={px(9)} strokeOpacity={0.55} /> : null}
        <circle cx={shape.c.x} cy={Y(shape.c.y)} r={shape.r} fill="none" style={{ stroke: 'var(--c-cap)' }} strokeWidth={px(2)} />
      </g>
    );
  }
  if (shape && shape.kind === 'arc') {
    const s = { x: shape.c.x + shape.r * Math.cos(shape.from), y: shape.c.y + shape.r * Math.sin(shape.from) };
    const e = { x: shape.c.x + shape.r * Math.cos(shape.from + shape.span), y: shape.c.y + shape.r * Math.sin(shape.from + shape.span) };
    const d = `M ${s.x} ${Y(s.y)} A ${shape.r} ${shape.r} 0 ${shape.span > Math.PI ? 1 : 0} 0 ${e.x} ${Y(e.y)}`;
    return (
      <g pointerEvents="none">
        {halo ? <path d={d} fill="none" style={{ stroke: halo }} strokeWidth={px(9)} strokeLinecap="round" strokeOpacity={0.55} /> : null}
        <path d={d} fill="none" style={{ stroke: 'var(--c-cap)' }} strokeWidth={px(2)} strokeLinecap="round" />
      </g>
    );
  }

  switch (o.kind) {
    case 'rightAngle': {
      const at = posOf(fig, o.at);
      if (!at) return null;
      const c = rightAngleCorners(at, o.u, o.v);
      return (
        <polyline
          pointerEvents="none"
          points={pointsAttr([c[1], c[2], c[3]])}
          fill="none"
          style={{ stroke: hot ? 'var(--c-wax)' : 'var(--c-kelp)' }}
          strokeWidth={px(hot ? 4 : 2.4)}
          strokeLinejoin="round"
        />
      );
    }
    case 'equal': {
      const sa = fig.objects.find((x) => x.id === o.a);
      const sb = fig.objects.find((x) => x.id === o.b);
      const shapes = [sa, sb].map((x) => (x ? shapeOfObject(fig, x) : null));
      return (
        <g pointerEvents="none" style={{ stroke: hot ? 'var(--c-wax)' : 'var(--c-kelp)' }} strokeWidth={px(hot ? 4 : 2.4)} strokeLinecap="round">
          {shapes.flatMap((s, k) =>
            s && s.kind === 'segment'
              ? equalTicks(s.a, s.b, o.ticks).map((t, i) => <line key={`${k}-${i}`} x1={t[0].x} y1={Y(t[0].y)} x2={t[1].x} y2={Y(t[1].y)} />)
              : []
          )}
        </g>
      );
    }
    case 'measure': {
      const a = posOf(fig, o.a);
      const b = posOf(fig, o.b);
      if (!a || !b) return null;
      const g = measureGeometry(a, b);
      return (
        <g pointerEvents="none" style={{ stroke: hot ? 'var(--c-wax)' : 'var(--maths-encre, var(--c-accent-deep))' }} strokeWidth={px(hot ? 3.5 : 1.8)} strokeLinecap="round">
          <line x1={g.from.x} y1={Y(g.from.y)} x2={g.to.x} y2={Y(g.to.y)} />
          <line x1={g.tickA[0].x} y1={Y(g.tickA[0].y)} x2={g.tickA[1].x} y2={Y(g.tickA[1].y)} />
          <line x1={g.tickB[0].x} y1={Y(g.tickB[0].y)} x2={g.tickB[1].x} y2={Y(g.tickB[1].y)} />
          <text x={g.label.x} y={Y(g.label.y)} fontSize={0.52} fontWeight={700} textAnchor="middle" dominantBaseline="middle" strokeWidth={0} style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...TEXT_STYLE, strokeWidth: 0.16 }}>
            {pointName(fig, o.a)}
            {pointName(fig, o.b)} = {formatLength(roundMm(dist(a, b)))}
          </text>
        </g>
      );
    }
    case 'angle': {
      const a = posOf(fig, o.a);
      const v = posOf(fig, o.v);
      const b = posOf(fig, o.b);
      if (!a || !v || !b) return null;
      const m = angleMarkGeometry(a, v, b);
      if (!m) return null;
      return (
        <g pointerEvents="none">
          <path
            d={`M ${m.start.x} ${Y(m.start.y)} A 0.95 0.95 0 ${m.large ? 1 : 0} ${m.sweepCcw ? 0 : 1} ${m.end.x} ${Y(m.end.y)}`}
            fill="none"
            style={{ stroke: hot ? 'var(--c-wax)' : 'var(--maths-encre, var(--c-accent-deep))' }}
            strokeWidth={px(hot ? 4 : 2.2)}
            strokeLinecap="round"
          />
          <text x={m.label.x} y={Y(m.label.y)} fontSize={0.52} fontWeight={700} textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...TEXT_STYLE, strokeWidth: 0.16 }}>
            {formatDeg(angleBetween(a, v, b) ?? 0)}
          </text>
        </g>
      );
    }
    default:
      return null;
  }
}

function PointView({ fig, id, selected, focused, scale }: { fig: Figure; id: string; selected: boolean; focused: boolean; scale: number }) {
  const px = (n: number) => n / scale;
  const p = fig.points.find((q) => q.id === id);
  if (!p) return null;
  const place = labelPlacement(fig, p);
  const arm = 0.2;
  return (
    <g pointerEvents="none">
      {selected || focused ? <circle cx={p.x} cy={Y(p.y)} r={px(15)} fill="none" style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(2.6)} /> : null}
      <path d={`M ${p.x - arm} ${Y(p.y) - arm} L ${p.x + arm} ${Y(p.y) + arm} M ${p.x - arm} ${Y(p.y) + arm} L ${p.x + arm} ${Y(p.y) - arm}`} style={{ stroke: 'var(--c-ink)' }} strokeWidth={px(2.6)} strokeLinecap="round" />
      <text
        x={p.x + place.dx}
        y={Y(p.y + place.dy)}
        fontSize={0.62}
        fontWeight={700}
        textAnchor={place.anchor}
        dominantBaseline="middle"
        style={{ fill: 'var(--c-ink)', ...TEXT_STYLE, strokeWidth: 0.2 }}
      >
        {p.name}
      </text>
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* L'instrument actif                                                  */
/* ------------------------------------------------------------------ */

function InstrumentLayer({
  fig,
  step,
  aim,
  snap,
  scale,
  typed,
  onGrabSquare,
}: {
  fig: Figure;
  step: Step;
  aim: Pt | null;
  snap: Snap | null;
  scale: number;
  typed: string;
  onGrabSquare: (event: PointerEvent) => void;
}) {
  const px = (n: number) => n / scale;
  const target = snap?.pos ?? aim;

  if (step.i === 'rule' && step.first) {
    const from = refPoint(fig, step.first);
    if (!from) return null;
    let dir: Pt | null = null;
    let length: number | null = null;
    if (step.mode === 'length' && step.aim) {
      dir = step.aim;
      length = parseCm(typed);
    } else if (target) {
      const v = sub(target, from);
      const l = Math.hypot(v.x, v.y);
      if (l >= 0.05) {
        dir = unit(v);
        length = roundMm(l);
      }
    }
    if (!dir) return null;
    const end = length === null ? null : { x: from.x + dir.x * length, y: from.y + dir.y * length };
    const infinite = step.mode === 'line' ? clipToSheet(from, dir) : step.mode === 'ray' ? clipToSheet(from, dir, 0) : null;
    return (
      <g>
        <RulerOverlay from={from} direction={dir} length={length} scale={scale} />
        {infinite ? (
          <line x1={infinite[0].x} y1={Y(infinite[0].y)} x2={infinite[1].x} y2={Y(infinite[1].y)} style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(2)} strokeDasharray={`${px(8)} ${px(6)}`} pointerEvents="none" />
        ) : end ? (
          <line x1={from.x} y1={Y(from.y)} x2={end.x} y2={Y(end.y)} style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(2)} strokeDasharray={`${px(8)} ${px(6)}`} pointerEvents="none" />
        ) : null}
      </g>
    );
  }

  if (step.i === 'square' && step.line) {
    const sup = squareSupport(step, fig);
    const foot = squareFoot(step, fig);
    if (!sup || !foot) return null;
    const along = sup.support.d;
    const n0 = perp(along);
    const normal = { x: n0.x * step.side, y: n0.y * step.side };
    const throughPos = refPoint(fig, step.through);
    const lockedId = squareLockedPoint(step, fig);
    if (step.mode === 'parallel') {
      // L'équerre glisse, contre une règle, jusqu'au point : on la montre déjà à l'arrivée.
      const shift = throughPos ? sub(throughPos, projectOnLine(throughPos, sup.support).point) : { x: 0, y: 0 };
      const f2 = { x: foot.x + shift.x, y: foot.y + shift.y };
      return (
        <SquareOverlay
          foot={f2}
          along={along}
          normal={normal}
          scale={scale}
          locked={Boolean(throughPos)}
          guideDir={along}
          guideTo={throughPos}
          onGrab={undefined}
        />
      );
    }
    const lockedPos = lockedId ? posOf(fig, lockedId) : null;
    return <SquareOverlay foot={foot} along={along} normal={normal} scale={scale} locked={Boolean(lockedId)} guideDir={normal} guideTo={lockedPos} onGrab={onGrabSquare} />;
  }

  if (step.i === 'compass') {
    const centerPos = refPoint(fig, step.center);
    if (centerPos) {
      const typedRadius = parseCm(typed);
      const radius = typedRadius ?? step.radius ?? (target ? dist(centerPos, target) : null);
      if (radius === null || radius < 0.1) return null;
      const theta = target ? Math.atan2(target.y - centerPos.y, target.x - centerPos.x) : 0.8;
      return <CompassOverlay center={centerPos} radius={Math.min(radius, 18)} theta={theta} scale={scale} shape={step.shape} showArc />;
    }
    // L'écartement est gardé : on montre le cercle fantôme là où le centre irait.
    if (step.radius !== null && target && step.shape === 'circle') {
      return <circle cx={target.x} cy={Y(target.y)} r={step.radius} fill="none" style={{ stroke: 'var(--c-cap)' }} strokeWidth={px(1.6)} strokeDasharray={`${px(5)} ${px(7)}`} strokeOpacity={0.6} pointerEvents="none" />;
    }
    return null;
  }

  if (step.i === 'protractor' && step.center) {
    const c = refPoint(fig, step.center);
    if (!c) return null;
    const basePos = refPoint(fig, step.base);
    if (!basePos) {
      // Le rapporteur suit la souris pour montrer comment il s'alignera.
      const dir = target ? unit(sub(target, c)) : null;
      if (!dir) return <circle cx={c.x} cy={Y(c.y)} r={px(14)} fill="none" style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(2.4)} pointerEvents="none" />;
      return <ProtractorOverlay points={fig.points} center={c} baseDir={dir} side={step.flip ? -1 : 1} scale={scale} reading={null} ghostDeg={null} baseName={null} />;
    }
    const baseDir = unit(sub(basePos, c)) ?? { x: 1, y: 0 };
    const baseId = step.base && 'id' in step.base ? step.base.id : null;
    const centerId = 'id' in step.center ? step.center.id : null;
    const baseName = baseId && centerId ? `[${pointName(fig, centerId)}${pointName(fig, baseId)})` : null;
    if (step.mode === 'measure') {
      let side: 1 | -1 = step.flip ? -1 : 1;
      let reading: { toward: Pt; deg: number } | null = null;
      if (target && dist(target, c) > 0.1) {
        const cr = baseDir.x * (target.y - c.y) - baseDir.y * (target.x - c.x);
        side = cr >= 0 ? 1 : -1;
        const deg = angleBetween(basePos, c, target);
        if (deg !== null) reading = { toward: target, deg };
      }
      return <ProtractorOverlay points={fig.points} center={c} baseDir={baseDir} side={side} scale={scale} reading={reading} ghostDeg={null} baseName={baseName} />;
    }
    const deg = step.deg ?? (() => {
      const typedDeg = parseDegrees(typed);
      return typedDeg !== null && typedDeg >= 1 && typedDeg <= 179 ? typedDeg : null;
    })();
    const side: 1 | -1 = step.flip ? -1 : 1;
    const ghost = deg !== null ? buildDirection(c, basePos, deg, side === 1) : null;
    return (
      <g>
        <ProtractorOverlay points={fig.points} center={c} baseDir={baseDir} side={side} scale={scale} reading={null} ghostDeg={deg} baseName={baseName} />
        {ghost ? (
          <line x1={c.x} y1={Y(c.y)} x2={c.x + ghost.x * 12} y2={Y(c.y + ghost.y * 12)} style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(2)} strokeDasharray={`${px(8)} ${px(6)}`} pointerEvents="none" />
        ) : null}
      </g>
    );
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* La feuille complète                                                 */
/* ------------------------------------------------------------------ */

export interface FocusItem {
  id: string;
  kind: 'point' | 'object';
  anchor: Pt;
  label: string;
}

function describeObject(fig: Figure, o: FigObj): string {
  switch (o.kind) {
    case 'segment': {
      const a = posOf(fig, o.a);
      const b = posOf(fig, o.b);
      return `Segment ${objectLabel(fig, o)}${a && b ? `, ${formatLength(roundMm(dist(a, b)))}` : ''}`;
    }
    case 'line':
      return `Droite ${objectLabel(fig, o)}`;
    case 'ray':
      return `Demi-droite ${objectLabel(fig, o)}`;
    case 'circle':
      return `Cercle de centre ${pointName(fig, o.c)}, rayon ${formatLength(o.r)}`;
    case 'arc':
      return `Arc de cercle de centre ${pointName(fig, o.c)}, rayon ${formatLength(o.r)}`;
    case 'rightAngle':
      return `Angle droit en ${pointName(fig, o.at)}`;
    case 'equal':
      return 'Codage de deux longueurs égales';
    case 'measure':
      return `Mesure de ${pointName(fig, o.a)}${pointName(fig, o.b)}`;
    case 'angle':
      return `Angle ${pointName(fig, o.a)}${pointName(fig, o.v)}${pointName(fig, o.b)}`;
  }
}

/** Les éléments que Tab parcourt : d'abord les points, puis les tracés et les codages. */
export function focusItems(fig: Figure): FocusItem[] {
  const items: FocusItem[] = fig.points.map((p) => ({
    id: p.id,
    kind: 'point' as const,
    anchor: { x: p.x, y: p.y },
    label: `Point ${p.name}, à ${formatLength(roundMm(p.x))} du bord gauche et ${formatLength(roundMm(p.y))} du bas`,
  }));
  for (const o of fig.objects) {
    const shape = shapeOfObject(fig, o);
    let anchor: Pt | null = null;
    if (shape) {
      if (shape.kind === 'segment') anchor = { x: (shape.a.x + shape.b.x) / 2, y: (shape.a.y + shape.b.y) / 2 };
      else if (shape.kind === 'line' || shape.kind === 'ray') {
        const ends = strokeEnds(shape);
        anchor = ends ? { x: (ends[0].x + ends[1].x) / 2, y: (ends[0].y + ends[1].y) / 2 } : null;
      } else if (shape.kind === 'circle') anchor = { x: shape.c.x + shape.r * Math.cos(0.8), y: shape.c.y + shape.r * Math.sin(0.8) };
      else {
        const mid = arcOf(shape.c, shape.r, shape.from, shape.span);
        const a = mid.from + mid.span / 2;
        anchor = { x: shape.c.x + shape.r * Math.cos(a), y: shape.c.y + shape.r * Math.sin(a) };
      }
    } else {
      anchor = annotationAnchor(fig, o);
    }
    if (anchor) items.push({ id: o.id, kind: 'object', anchor, label: describeObject(fig, o) });
  }
  return items;
}

export interface SheetProps {
  freshCurve: { id: string; start: number } | null;
  onTraceEnd: () => void;
  svgRef: RefObject<SVGSVGElement | null>;
  fig: Figure;
  paper: Paper;
  zoom: number;
  scale: number;
  step: Step;
  /** Position visée (souris, pavé tactile ou viseur au clavier), en cm. */
  aim: Pt | null;
  snap: Snap | null;
  /** Le viseur du clavier est actif : on dessine un petit réticule. */
  keyboardAim: boolean;
  selectedId: string | null;
  focusedId: string | null;
  hot: ReadonlySet<string>;
  /** Ce que l'enfant est en train de taper (longueur, écartement, degrés). */
  typed: string;
  onAim: (pos: Pt | null) => void;
  onPick: (pos: Pt) => void;
  onFocusItem: (item: FocusItem | null) => void;
  onActivateItem: (item: FocusItem) => void;
  onDragSquare: (pos: Pt) => void;
}

export function Sheet(props: SheetProps) {
  const { svgRef, fig, paper, zoom, scale, step, aim, snap, keyboardAim, selectedId, focusedId, hot, typed } = props;
  const px = (n: number) => n / scale;
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(false);

  const toCm = (event: { clientX: number; clientY: number }): Pt => {
    const rect = svgRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 0 ? rect.width : SHEET.w * 40;
    const h = rect && rect.height > 0 ? rect.height : SHEET.h * 40;
    const left = rect?.left ?? 0;
    const top = rect?.top ?? 0;
    return { x: ((event.clientX - left) / w) * SHEET.w, y: SHEET.h - ((event.clientY - top) / h) * SHEET.h };
  };

  const items = focusItems(fig);
  const label = snap ? describeSnap(fig, snap) : null;
  const snapped = snap && snap.kind !== 'free';

  const onGrabSquare = (event: PointerEvent) => {
    event.stopPropagation();
    dragRef.current = true;
    setDragging(true);
    try {
      (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    } catch {
      // Capture indisponible : le glisser marche quand même tant que le pointeur reste sur la feuille.
    }
  };
  const endDrag = () => {
    dragRef.current = false;
    setDragging(false);
  };

  return (
    <>
    <svg
      ref={svgRef}
      viewBox={`0 0 ${SHEET.w} ${SHEET.h}`}
      role="group"
      aria-label="Feuille de géométrie, 20 centimètres sur 14"
      className="block h-auto select-none rounded-[calc(var(--r-card)*0.6)]"
      style={{
        width: `${zoom * 100}%`,
        maxWidth: 'none',
        touchAction: 'manipulation',
        cursor: dragging ? 'grabbing' : 'crosshair',
        // L'espacement des lettres de la page (en px) serait lu en cm dans la feuille : on le remet à zéro.
        letterSpacing: 'normal',
        wordSpacing: 'normal',
      }}
      onPointerMove={(event: PointerEvent<SVGSVGElement>) => {
        const pos = toCm(event);
        if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
        if (dragRef.current) props.onDragSquare(pos);
        else props.onAim(pos);
      }}
      onPointerLeave={() => {
        if (!dragRef.current) props.onAim(null);
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={(event: MouseEvent<SVGSVGElement>) => {
        if (dragRef.current) return;
        const pos = toCm(event);
        if (Number.isFinite(pos.x) && Number.isFinite(pos.y)) props.onPick(pos);
      }}
    >
      <PaperLayer paper={paper} scale={scale} />
      <g pointerEvents="none" aria-label="Échelle de la figure : 1 cm">
        <rect x=".15" y="13.2" width="2.6" height=".7" fill="white" opacity=".88" />
        <path d="M.35 13.43v.22m0-.11h1m0-.11v.22" fill="none" stroke="#21394a" strokeWidth=".06" />
        <text x="1.48" y="13.72" fill="#21394a" fontSize=".46">1 cm</text>
      </g>
      <g>
        {fig.objects.map((o) => {
          if (props.freshCurve?.id === o.id && (o.kind === 'arc' || o.kind === 'circle')) {
            const center = posOf(fig, o.c);
            if (center) return <CompassStroke key={o.id} center={center} radius={o.r} start={props.freshCurve.start}
              span={o.kind === 'circle' ? Math.PI * 2 : o.span} scale={scale} onEnd={props.onTraceEnd} />;
          }
          return <ObjectView key={o.id} fig={fig} o={o} scale={scale} hot={hot.has(o.id)} focused={focusedId === o.id} />;
        })}
      </g>
      {!props.freshCurve && <InstrumentLayer fig={fig} step={step} aim={aim} snap={snap} scale={scale} typed={typed} onGrabSquare={onGrabSquare} />}
      <g>
        {fig.points.map((p) => (
          <PointView key={p.id} fig={fig} id={p.id} selected={selectedId === p.id || hot.has(p.id)} focused={focusedId === p.id} scale={scale} />
        ))}
      </g>

      {/* Ce qui sera visé au prochain clic. */}
      {snap ? (
        <g pointerEvents="none" aria-hidden="true" data-testid="aimantation">
          {snapped ? (
            <circle cx={snap.pos.x} cy={Y(snap.pos.y)} r={px(11)} fill="none" style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(2.6)} />
          ) : (
            <circle cx={snap.pos.x} cy={Y(snap.pos.y)} r={px(3.5)} style={{ fill: 'var(--c-accent)' }} fillOpacity={0.7} />
          )}
          {label && <title>{label}</title>}
        </g>
      ) : null}
      {keyboardAim && aim ? (
        <path
          pointerEvents="none"
          aria-hidden="true"
          d={`M ${aim.x - 0.5} ${Y(aim.y)} h 1 M ${aim.x} ${Y(aim.y) - 0.5} v 1`}
          style={{ stroke: 'var(--c-accent)' }}
          strokeWidth={px(2.2)}
          strokeLinecap="round"
        />
      ) : null}

      {/* Tab parcourt les points puis les tracés ; Entrée fait comme un clic dessus. */}
      <g aria-label="Points et tracés de la feuille">
        {items.map((item) => (
          <circle
            key={item.id}
            cx={item.anchor.x}
            cy={Y(item.anchor.y)}
            r={0.32}
            fill="transparent"
            pointerEvents="none"
            tabIndex={0}
            role="button"
            aria-label={item.label}
            data-item={item.id}
            onFocus={() => props.onFocusItem(item)}
            onBlur={() => props.onFocusItem(null)}
            onKeyDown={(event: KeyboardEvent<SVGCircleElement>) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                props.onActivateItem(item);
              }
            }}
            style={{ outline: 'none' }}
          />
        ))}
      </g>
    </svg>
    <p aria-hidden="true" className="sticky left-0 min-h-6 px-2 py-0.5 text-sm font-medium text-ink-soft">
      {label}
    </p>
    </>
  );
}
