'use client';

/**
 * Répartition d'un total en parts (modes de réponse, crans d'aide) : une barre horizontale à 100 % par
 * semaine, 2 px d'air entre les segments, légende et tableau associé. Les parts sont lisibles sans la
 * couleur : l'ordre des segments est fixe (comme la légende) et chaque barre porte son équivalent texte.
 */

import { useId } from 'react';
import { barPath, ChartFrame, legibleSize, useRenderedScale, type LegendItem } from './ChartFrame';

export interface ShareSeries {
  key: string;
  label: string;
  /** Jeton CSS de la couleur, ex. `var(--c-cap)`. */
  color: string;
}

export interface ShareRow {
  label: string;
  /** Part de chaque série de 0 à 1, dans l'ordre de `series`. */
  shares: number[];
}

const W = 360;
const ROW_H = 30;
const BAR_H = 16;
const LEFT = 58;
const RIGHT = 8;
const GAP = 2;

const pct = (share: number) => Math.round(share * 100);

export function StackedShareChart({
  title,
  subtitle,
  description,
  series,
  rows,
  footnote,
}: {
  title: string;
  subtitle?: string;
  /** Phrase lue par les lecteurs d'écran : ce que montre le graphique. */
  description: string;
  series: ShareSeries[];
  rows: ShareRow[];
  footnote?: string;
}) {
  const uid = useId();
  const [svgRef, scale] = useRenderedScale(W);
  if (rows.length === 0) return null;
  // Texte à 11 px au moins à l'écran (7,6 px sur un téléphone de 320 px) : agrandi dans le repère du dessin, avec la marge
  // des dates de semaine.
  const fs = legibleSize(10.5, scale);
  const left = Math.max(LEFT, Math.ceil(Math.max(...rows.map((row) => row.label.length)) * fs * 0.58) + 12);
  const plotW = W - left - RIGHT;
  const height = rows.length * ROW_H + 6;
  const legend: LegendItem[] = series.map((item) => ({ label: item.label, color: item.color }));

  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      legend={legend}
      footnote={footnote}
      table={{
        caption: `${title} : parts par semaine`,
        columns: [
          { key: 'label', header: 'Semaine du' },
          ...series.map((item) => ({ key: item.key, header: `${item.label} (%)`, numeric: true })),
        ],
        rows: rows.map((row) => ({
          label: row.label,
          ...Object.fromEntries(series.map((item, i) => [item.key, pct(row.shares[i] ?? 0)])),
        })),
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${height}`}
        role="group"
        aria-labelledby={`${uid}-t`}
        aria-describedby={`${uid}-d`}
        className="block h-auto w-full overflow-visible"
      >
        <title id={`${uid}-t`}>{title}</title>
        <desc id={`${uid}-d`}>{description}</desc>
        {rows.map((row, r) => {
          const y = r * ROW_H + 6;
          const total = row.shares.reduce((sum, share) => sum + share, 0) || 1;
          let x = left;
          const spoken = series.map((item, i) => `${item.label} ${pct(row.shares[i] ?? 0)} %`).join(', ');
          return (
            <g key={row.label} role="img" aria-label={`Semaine du ${row.label} : ${spoken}`} tabIndex={0}>
              <text aria-hidden="true" x={left - 8} y={y + BAR_H - 4} textAnchor="end" fontSize={fs} fill="var(--c-ink-soft)">
                {row.label}
              </text>
              {series.map((item, i) => {
                const share = (row.shares[i] ?? 0) / total;
                const width = share * plotW;
                const start = x;
                x += width;
                if (width < 1) return null;
                const drawn = Math.max(0, width - GAP);
                return <path key={item.key} d={barPath(start, y, drawn, BAR_H, 3, 'right')} fill={item.color} />;
              })}
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
}
