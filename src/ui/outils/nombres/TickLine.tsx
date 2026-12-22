'use client';

/**
 * Une droite graduée dessinée en SVG (le dessin s'adapte à la largeur, jusqu'à 360 px) avec, par-dessus, de vrais boutons
 * transparents : un par graduation (ou par intervalle). Un clic tombe toujours sur la zone la plus proche — c'est
 * l'aimantation — et tout se fait aussi au clavier : flèches pour se déplacer, Entrée ou Espace pour choisir.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export interface TickDef {
  /** Position de 0 (gauche) à 1 (droite). */
  pos: number;
  label?: string;
  /** Une graduation principale est plus longue et son nombre est en gras. */
  major?: boolean;
}

export interface MarkDef {
  id: string;
  pos: number;
  label: string;
  tone: 'mine' | 'target' | 'ordered' | 'hint';
}

export interface Zone {
  id: string;
  /** Début et fin de la zone cliquable, de 0 à 1. */
  from: number;
  to: number;
  ariaLabel: string;
  pressed?: boolean;
}

const WIDTH = 1000;
const MARGIN = 36;
const LINE_Y = 92;

const x = (pos: number) => MARGIN + pos * (WIDTH - 2 * MARGIN);

const MARK_TONE: Record<MarkDef['tone'], { fill: string; stroke: string }> = {
  mine: { fill: 'var(--c-accent)', stroke: 'var(--c-accent-deep)' },
  target: { fill: 'var(--c-wax)', stroke: 'var(--c-hint)' },
  ordered: { fill: 'var(--c-kelp)', stroke: 'var(--c-kelp)' },
  hint: { fill: 'var(--c-lilac)', stroke: 'var(--c-lilac)' },
};

export function TickLine({
  ticks,
  marks = [],
  zones,
  onPickZone,
  label,
  bracket,
  walkedSteps,
  zoomStart = false,
  height = 190,
  children,
  className,
}: {
  ticks: TickDef[];
  marks?: MarkDef[];
  /** Les zones cliquables : une par graduation, ou une par intervalle pour la loupe. */
  zones?: Zone[];
  onPickZone?: (id: string) => void;
  label: string;
  /** Un intervalle mis en évidence (la loupe est dessus). */
  bracket?: { from: number; to: number } | null;
  /** Les intervalles déjà parcourus depuis la première graduation. */
  walkedSteps?: number;
  zoomStart?: boolean;
  height?: number;
  children?: ReactNode;
  className?: string;
}) {
  const [cursor, setCursor] = useState(0);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const active = zones && cursor < zones.length ? cursor : 0;

  const move = (event: KeyboardEvent, index: number) => {
    if (!zones) return;
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(zones.length - 1, index + 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = zones.length - 1;
    else return;
    event.preventDefault();
    setCursor(next);
    refs.current[next]?.focus();
  };

  const area = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(WIDTH);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth) setWidth(el.clientWidth); };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);
  const font = Math.max(32, Math.min(65, 12000 / width));
  const tickEnds: number[] = [];
  const tickLabels = ticks.map(t => {
    if (!t.label) return null;
    const half = t.label.length * (font + 4) * .32;
    const center = Math.max(half + 4, Math.min(WIDTH - half - 4, x(t.pos)));
    let lane = tickEnds.findIndex(end => end + 8 < center - half);
    if (lane === -1) lane = tickEnds.length;
    tickEnds[lane] = center + half;
    return { center, lane };
  });
  // Une grande graduation en gras monte plus haut que sa voisine en chiffres fins.
  const rowHeight = Math.ceil((font + 4) * 1.4);
  const fullHeight = height + Math.max(0, tickEnds.length - 1) * rowHeight + (font - 32);
  // Une voie libre par libellé, y compris lorsque plusieurs décimaux sont presque au même endroit.
  const laneEnds: number[] = [];
  const placedMarks = [...marks].sort((a, b) => a.pos - b.pos).map(mark => {
    const halfWidth = Math.min(WIDTH / 2 - 8, Math.max(25, mark.label.length * font * .33));
    const labelX = Math.max(halfWidth + 5, Math.min(WIDTH - halfWidth - 5, x(mark.pos)));
    let lane = laneEnds.findIndex(end => end + 12 < labelX - halfWidth);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = labelX + halfWidth;
    return { mark, lane, labelX };
  });
  const markHeadroom = laneEnds.length ? Math.max(0, Math.ceil((font + 2) * 1.2) - (LINE_Y - 34)) : 0;
  const marksTop = Math.max(0, laneEnds.length - 1) * rowHeight + markHeadroom;
  const extraTop = walkedSteps === undefined ? marksTop : Math.max(marksTop, font + 8);
  return (
    <div ref={area} className={cn('outil-graduations relative w-full select-none', className)}>
      <svg viewBox={`0 ${-extraTop} ${WIDTH} ${fullHeight + extraTop}`} className="block h-auto w-full" role="img" aria-label={label}>
        <title>{label}</title>
        {zoomStart && <path d={`M ${x(0)} ${-extraTop} V${LINE_Y} M ${x(1)} ${-extraTop} V${LINE_Y}`}
          fill="none" stroke="var(--c-wax)" strokeWidth="2" />}
        {bracket ? (
          <g>
          <path d={`M ${x(bracket.from)} ${fullHeight} V${LINE_Y} H${x(bracket.to)} V${fullHeight}`}
            fill="var(--c-wax-soft)" stroke="var(--c-wax)" strokeWidth="2" />
          <rect
            x={x(bracket.from)}
            y={LINE_Y - 34}
            width={Math.max(2, x(bracket.to) - x(bracket.from))}
            height={68}
            rx={10}
            fill="var(--c-wax-soft)"
            stroke="var(--c-wax)"
            strokeWidth={3}
          />
          <image href="/illustrations/gouache-v1/atelier-loupe.webp"
            transform={`rotate(-90 ${x((bracket.from + bracket.to) / 2)} ${LINE_Y})`}
            x={x(bracket.from) - 3} y={LINE_Y - 47} width={142} height={136} aria-hidden="true" />
          </g>
        ) : null}
        <line x1={x(0) - 14} x2={x(1) + 14} y1={LINE_Y} y2={LINE_Y} stroke="var(--c-ink)" strokeWidth={5} strokeLinecap="round" />
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={x(t.pos)} x2={x(t.pos)} y1={LINE_Y - (t.major ? 22 : 13)} y2={LINE_Y + (t.major ? 22 : 13)} stroke="var(--c-ink)" strokeWidth={t.major ? 5 : 3.5} strokeLinecap="round" />
            {tickLabels[i] && (
              <g>
              {tickLabels[i].lane > 0 && <line x1={x(t.pos)} x2={tickLabels[i].center}
                y1={LINE_Y + 23} y2={LINE_Y + 28 + rowHeight * tickLabels[i].lane}
                stroke="var(--c-line)" strokeWidth={2} />}
              <text
                x={tickLabels[i].center}
                y={LINE_Y + 64 + rowHeight * tickLabels[i].lane + (font - 32)}
                textAnchor="middle"
                fontSize={t.major ? font + 4 : font}
                fontWeight={t.major ? 700 : 500}
                fill="var(--c-ink)"
                style={{ fontFamily: 'var(--font-display, inherit)' }}
              >
                {t.label}
              </text>
              </g>
            )}
          </g>
        ))}
        {walkedSteps !== undefined && ticks.slice(1, walkedSteps + 1).map((tick, i) => {
          const left = x(ticks[i].pos);
          const right = x(tick.pos);
          const y = LINE_Y - 9;
          const center = (left + right) / 2;
          const rise = Math.min(115, (right - left) * .9);
          const showCount = (right - left) * width / WIDTH > 42;
          return <g key={i} aria-hidden="true">
            <path className="fraction-pas"
              d={`M${left} ${y} Q${center} ${y - rise} ${right} ${y}`}
              pathLength="1" fill="none" stroke="var(--c-accent-deep)" strokeWidth={5} strokeLinecap="round" />
            {showCount && <text x={center} y={y - rise / 2 - 7} textAnchor="middle" fill="var(--c-accent-deep)"
              fontSize={font} fontWeight="650">{i + 1}</text>}
          </g>;
        })}
        {placedMarks.map(({ mark: m, lane, labelX }) => {
          const tone = MARK_TONE[m.tone];
          const top = LINE_Y - 34 - lane * rowHeight;
          return (
            <g key={m.id}>
              <line x1={labelX} x2={x(m.pos)} y1={top + 10} y2={LINE_Y} stroke={tone.stroke} strokeWidth={3} strokeDasharray="6 5" />
              {m.tone === 'target'
                ? <rect x={x(m.pos) - 11} y={LINE_Y - 11} width={22} height={22} rx={2} transform={`rotate(45 ${x(m.pos)} ${LINE_Y})`} fill={tone.fill} stroke={tone.stroke} strokeWidth={4} />
                : <circle cx={x(m.pos)} cy={LINE_Y} r={14} fill={tone.fill} stroke={tone.stroke} strokeWidth={4} />}
              <text x={labelX} y={top} textAnchor="middle" fontSize={font + 2} fontWeight={700} fill="var(--c-ink)" style={{ paintOrder: 'stroke' }} stroke="var(--c-surface)" strokeWidth={8}>
                {m.label}
              </text>
            </g>
          );
        })}
      </svg>
      {zones ? (
        <div role="group" aria-label={`${label} : touche une graduation`} className="absolute inset-0">
          {zones.map((zone, i) => (
            <button
              key={zone.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              aria-label={zone.ariaLabel}
              aria-pressed={zone.pressed}
              tabIndex={i === active ? 0 : -1}
              onFocus={() => setCursor(i)}
              onKeyDown={(event) => move(event, i)}
              onClick={() => onPickZone?.(zone.id)}
              className="absolute top-0 h-full cursor-pointer rounded-lg bg-transparent outline-none transition-colors hover:bg-accent/10 focus-visible:bg-accent/15 focus-visible:ring-4 focus-visible:ring-accent/50"
              style={{ left: `${(Math.max(0, x(zone.from)) / WIDTH) * 100}%`, width: `${((Math.min(WIDTH, x(zone.to)) - Math.max(0, x(zone.from))) / WIDTH) * 100}%` }}
            />
          ))}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** Les zones cliquables d'une droite : une par graduation, qui se touchent à mi-chemin (aimantation généreuse). */
export function tickZones(ticks: TickDef[], labelOf: (index: number) => string, pressedIndex?: (index: number) => boolean): Zone[] {
  return ticks.map((t, i) => {
    const before = i === 0 ? t.pos - (ticks[1] ? (ticks[1].pos - t.pos) / 2 : 0.05) : (ticks[i - 1].pos + t.pos) / 2;
    const after = i === ticks.length - 1 ? t.pos + (i > 0 ? (t.pos - ticks[i - 1].pos) / 2 : 0.05) : (t.pos + ticks[i + 1].pos) / 2;
    return { id: String(i), from: before, to: after, ariaLabel: labelOf(i), pressed: pressedIndex?.(i) };
  });
}

/** Les zones cliquables entre deux graduations, pour la loupe. */
export function intervalZones(ticks: TickDef[], labelOf: (lowerIndex: number) => string): Zone[] {
  return ticks.slice(0, -1).map((t, i) => ({ id: String(i), from: t.pos, to: ticks[i + 1].pos, ariaLabel: labelOf(i) }));
}

export const LINE_GEOMETRY = { WIDTH, MARGIN, LINE_Y, x };
