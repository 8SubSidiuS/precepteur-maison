'use client';

/**
 * Histogrammes sobres : barres de 24 px au plus, extrémité arrondie de 4 px côté données,
 * 2 px d'air entre les barres collées, valeur au bout de la barre, tableau associé.
 */

import { useId, useState } from 'react';
import { niceTicks } from '../format';
import { barPath, ChartFrame, ChartTooltip, labelStep, legibleSize, showsLabel, useRenderedScale } from './ChartFrame';

/* ---------- Colonnes (une série) ---------- */

export interface ColumnDatum {
  label: string;
  value: number;
}

const CW = 360;
const CH = 180;
const CM = { top: 18, right: 12, bottom: 28, left: 30 };

export function ColumnChart({
  title,
  subtitle,
  description,
  data,
  unit,
  unitOne,
  maxValue,
  example,
  footnote,
  color = 'var(--c-cap)',
  categoryLabel = 'Période',
}: {
  title: string;
  subtitle?: string;
  description: string;
  data: ColumnDatum[];
  unit: string;
  /** Unité au singulier (« soir »), pour 0 et 1 : « 1 soir », jamais « 1 soirs ». Par défaut, `unit`. */
  unitOne?: string;
  /** Maximum de l'axe (ex. 7 jours par semaine). */
  maxValue?: number;
  example?: boolean;
  footnote?: string;
  color?: string;
  /** En-tête de la première colonne du tableau (« Période », « Matière »…). */
  categoryLabel?: string;
}) {
  const uid = useId();
  const [active, setActive] = useState<number | null>(null);
  const [svgRef, scale] = useRenderedScale(CW);
  if (data.length === 0) return null;
  const unitOf = (value: number) => (unitOne !== undefined && Math.abs(value) < 2 ? unitOne : unit);
  // Un comptage (minutes, soirs) se gradue en nombres entiers : jamais « 0.5 min », ni de point décimal.
  const ticks = niceTicks(maxValue ?? Math.max(...data.map((d) => d.value), 1), maxValue && maxValue <= 7 ? maxValue : 4, true);
  const top = ticks[ticks.length - 1];
  // Texte à 11 px au moins à l'écran (7,6 px sur un téléphone de 320 px) : agrandi dans le repère du dessin, avec la marge
  // des graduations, et des étiquettes d'axe une sur deux (ou moins) quand elles ne tiennent plus côte à côte.
  const fsTick = legibleSize(10.5, scale);
  const fsValue = legibleSize(11, scale);
  const fsLabel = legibleSize(10, scale);
  const left = Math.max(CM.left, Math.ceil(Math.max(...ticks.map((tick) => String(tick).length)) * fsTick * 0.58) + 12);
  const plotW = CW - left - CM.right;
  const plotH = CH - CM.top - CM.bottom;
  const slot = plotW / data.length;
  const step = labelStep(Math.max(...data.map((d) => d.label.length)), fsLabel, slot);
  const barW = Math.min(24, slot - 6);
  const y = (v: number) => CM.top + plotH - (Math.max(0, v) / top) * plotH;

  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      example={example}
      footnote={footnote}
      table={{
        caption: `${title} : valeurs`,
        columns: [
          { key: 'label', header: categoryLabel },
          { key: 'value', header: `Valeur (${unit})`, numeric: true },
        ],
        rows: data.map((d) => ({ label: d.label, value: d.value })),
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${CW} ${CH}`}
        role="group"
        aria-labelledby={`${uid}-t`}
        aria-describedby={`${uid}-d`}
        className="block h-auto w-full overflow-visible"
      >
        <title id={`${uid}-t`}>{title}</title>
        <desc id={`${uid}-d`}>{description}</desc>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={left} x2={CW - CM.right} y1={y(tick)} y2={y(tick)} stroke="var(--c-line)" strokeWidth={1} />
            <text aria-hidden="true" x={left - 6} y={y(tick) + fsTick / 3} textAnchor="end" fontSize={fsTick} fill="var(--c-ink-soft)">
              {tick.toLocaleString('fr-FR')}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = left + slot * i + slot / 2;
          const h = plotH - (y(d.value) - CM.top);
          return (
            <g key={d.label}>
              <path d={barPath(cx - barW / 2, y(d.value), barW, h, 4, 'up')} fill={color} opacity={active === null || active === i ? 1 : 0.7} />
              {d.value > 0 ? (
                <text aria-hidden="true" x={cx} y={y(d.value) - 5} textAnchor="middle" fontSize={fsValue} fontWeight={700} fill="var(--c-ink)">
                  {d.value}
                </text>
              ) : null}
              {showsLabel(i, data.length, step) ? (
                <text aria-hidden="true" x={cx} y={CH - 9} textAnchor="middle" fontSize={fsLabel} fill="var(--c-ink-soft)">
                  {d.label}
                </text>
              ) : null}
              <rect
                x={cx - slot / 2}
                y={CM.top}
                width={slot}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${d.label} : ${d.value} ${unitOf(d.value)}`}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            </g>
          );
        })}
      </svg>
      {active !== null ? (
        <ChartTooltip xPct={((left + slot * active + slot / 2) / CW) * 100} yPct={(y(data[active].value) / CH) * 100}>
          <strong>{data[active].label}</strong> · {data[active].value} {unitOf(data[active].value)}
        </ChartTooltip>
      ) : null}
    </ChartFrame>
  );
}
