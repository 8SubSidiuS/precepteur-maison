'use client';

/**
 * La droite et ses zooms. Chaque zoom ouvre une loupe animée sous la droite : l'intervalle choisi s'agrandit en une
 * nouvelle droite avec dix petits pas, dix fois plus fins. Avec « moins de mouvement », la loupe apparaît sans bouger.
 * Seule la droite la plus fine se touche : un clic tombe sur la graduation la plus proche (aimantation).
 */

import { motion } from 'framer-motion';
import { useMemo } from 'react';
import { LINE_INTERVALS, decimalText, describeZoom, lineEnd, lineTicks, parseSpec, type LineSpec } from '@/engines/numbers/number-line';
import { LINE_GEOMETRY, TickLine, intervalZones, tickZones } from '../nombres/TickLine';
import { marksOnLine, tickDefs, type PointOnLine } from './model';

export interface LineStackProps {
  levels: LineSpec[];
  /** Les zooms faits : la graduation de gauche de chaque intervalle. */
  zooms: number[];
  points: PointOnLine[];
  /** Que fait un clic sur la droite la plus fine ? */
  interactive: 'ticks' | 'intervals';
  labels: 'all' | 'ends';
  calm: boolean;
  onPickTick: (levelIndex: number, tickIndex: number) => void;
  onPickInterval: (lowerIndex: number) => void;
}

const pos = (index: number) => index / LINE_INTERVALS;

function Loupe({ from, to, calm }: { from: number; to: number; calm: boolean }) {
  const { WIDTH, x } = LINE_GEOMETRY;
  const edge = (left: number, right: number) => `${x(from)},0 ${x(to)},0 ${right},90 ${left},90`;
  return (
    <svg viewBox={`0 0 ${WIDTH} 90`} preserveAspectRatio="none"
      className="block h-10 w-full sm:h-14" aria-hidden="true">
      <motion.polygon points={edge(x(0), x(1))}
        initial={calm ? false : { points: edge(x(from), x(to)) }}
        animate={{ points: edge(x(0), x(1)) }} transition={{ duration: calm ? 0 : .6, ease: 'easeOut' }}
        fill="var(--c-wax-soft)" stroke="var(--c-accent-deep)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function LineStack({ levels, zooms, points, interactive, labels, calm, onPickTick, onPickInterval }: LineStackProps) {
  const deepest = levels.length - 1;
  const stacks = useMemo(
    () =>
      levels.map((spec) => {
        const parsed = parseSpec(spec);
        return {
          spec,
          ticks: tickDefs(spec, labels),
          texts: lineTicks(spec).map((t) => t.text),
          end: parsed ? decimalText(lineEnd(parsed)) : '',
          marks: marksOnLine(spec, points),
        };
      }),
    [levels, labels, points]
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[0.78rem] text-ink-soft" aria-hidden="true">
        <span>← plus petit</span>
        <span className="rounded-chip border border-line bg-raised px-2.5 py-0.5 font-semibold text-ink">
          1 petit pas = +{stacks[deepest]?.spec.step ?? levels[0]?.step}
        </span>
        <span>plus grand →</span>
      </div>
      {stacks.map(({ spec, ticks, texts, end, marks }, k) => {
        const isDeepest = k === deepest;
        const zones =
          isDeepest && interactive === 'ticks'
            ? tickZones(ticks, (i) => labels === 'ends' && i > 0 && i < LINE_INTERVALS
              ? `Graduation à ${i} pas du départ`
              : `Graduation ${texts[i]}`)
            : isDeepest && interactive === 'intervals'
              ? intervalZones(ticks, (i) => `Zoomer entre ${texts[i]} et ${texts[i + 1]}`)
              : undefined;
        const zoomedAt = k < deepest ? zooms[k] : undefined;
        return (
          <div key={k} data-testid={k > 0 ? 'loupe' : undefined}>
            {k > 0 ? <Loupe from={pos(zooms[k - 1])} to={pos(zooms[k - 1] + 1)} calm={calm} /> : null}
            <TickLine
              zoomStart={k > 0}
              ticks={ticks}
              marks={marks}
              zones={zones}
              bracket={zoomedAt !== undefined ? { from: pos(zoomedAt), to: pos(zoomedAt + 1) } : null}
              label={k === 0 ? `Droite graduée de ${spec.start} à ${end}, un petit pas vaut ${spec.step}` : `Zoom ${k} : de ${spec.start} à ${end}, un petit pas vaut ${spec.step}`}
              onPickZone={(id) => (interactive === 'ticks' ? onPickTick(k, Number(id)) : onPickInterval(Number(id)))}
            />
            {k > 0 && (
              <p className={k === deepest ? 'mt-1 text-center text-sm text-ink-soft' : 'sr-only'}>
                <strong className="font-semibold text-ink">Loupe ×10 · </strong>
                {describeZoom(levels[k - 1], zooms[k - 1])}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
