'use client';

/**
 * Courbe simple à une série : trait de 2 px, points de 8 px cernés de la couleur de fond,
 * lavis léger sous la courbe, grille discrète, dernière valeur étiquetée.
 * Accessible : titre et description SVG, points atteignables au clavier, tableau associé.
 */

import { useId, useState } from 'react';
import { niceTicks } from '../format';
import { ChartFrame, ChartTooltip, labelStep, legibleSize, showsLabel, useRenderedScale } from './ChartFrame';

export interface LinePoint {
  label: string;
  value: number;
}

const W = 360;
const H = 190;
const M = { top: 16, right: 40, bottom: 30, left: 38 };

/** Graduation de l'axe vertical : entiers si toutes les graduations le sont, sinon avec les décimales de la courbe. */
function fmtTickOf(ticks: number[], v: number, decimals: number): string {
  if (ticks.every(Number.isInteger)) return v.toLocaleString('fr-FR');
  return v.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function LineChart({
  title,
  subtitle,
  description,
  points,
  unit,
  decimals = 0,
  domainMax,
  example,
  footnote,
  color = 'var(--c-cap)',
}: {
  title: string;
  subtitle?: string;
  /** Phrase lue par les lecteurs d'écran : ce que montre la courbe. */
  description: string;
  points: LinePoint[];
  unit: string;
  decimals?: number;
  /** Maximum de l'axe vertical (par défaut : déduit des données). */
  domainMax?: number;
  example?: boolean;
  footnote?: string;
  color?: string;
}) {
  const uid = useId();
  const [active, setActive] = useState<number | null>(null);
  const [svgRef, scale] = useRenderedScale(W);
  if (points.length === 0) return null;

  const maxValue = Math.max(...points.map((p) => p.value), 1);
  const ticks = niceTicks(domainMax ?? maxValue, 4);
  const top = ticks[ticks.length - 1];
  // Texte à 11 px au moins à l'écran (7,6 px sur un téléphone de 320 px) : agrandi dans le repère du dessin, avec ses marges,
  // et des étiquettes de semaine une sur deux (ou moins) quand elles ne tiennent plus côte à côte.
  const fsTick = legibleSize(10.5, scale);
  const fsLast = legibleSize(12, scale);
  const left = Math.max(M.left, Math.ceil(Math.max(...ticks.map((tick) => fmtTickOf(ticks, tick, decimals).length)) * fsTick * 0.58) + 12);
  const plotW = W - left - M.right;
  // Plus le texte est grand, plus l'axe du bas lui laisse de place : la graduation « 0,0 » ne touche pas la 1re date.
  const bottom = M.bottom + Math.max(0, Math.round((fsTick - 10.5) * 0.8));
  const plotH = H - M.top - bottom;
  const x = (i: number) => left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const step = labelStep(Math.max(...points.map((p) => p.label.length)), fsTick, points.length === 1 ? plotW : plotW / (points.length - 1));
  const y = (v: number) => M.top + plotH - (Math.max(0, v) / top) * plotH;
  const fmt = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const fmtTick = (v: number) => fmtTickOf(ticks, v, decimals);

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1).toFixed(1)},${M.top + plotH} L${x(0).toFixed(1)},${M.top + plotH} Z`;
  const last = points[points.length - 1];
  const focus = active !== null ? points[active] : null;

  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      example={example}
      footnote={footnote}
      table={{
        caption: `${title} : valeurs par point`,
        columns: [
          { key: 'label', header: 'Semaine du' },
          { key: 'value', header: unit ? `Valeur (${unit})` : 'Valeur', numeric: true },
        ],
        rows: points.map((p) => ({ label: p.label, value: fmt(p.value) })),
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-labelledby={`${uid}-t`}
        aria-describedby={`${uid}-d`}
        className="block h-auto w-full overflow-visible"
      >
        <title id={`${uid}-t`}>{title}</title>
        <desc id={`${uid}-d`}>{description}</desc>

        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={left} x2={W - M.right} y1={y(tick)} y2={y(tick)} stroke="var(--c-line)" strokeWidth={1} />
            <text aria-hidden="true" x={left - 6} y={y(tick) + fsTick / 3} textAnchor="end" fontSize={fsTick} fill="var(--c-ink-soft)">
              {fmtTick(tick)}
            </text>
          </g>
        ))}

        {active !== null ? (
          <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH} stroke="var(--c-ink-faint)" strokeWidth={1} />
        ) : null}

        <path d={area} fill={color} opacity={0.1} />
        <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

        {points.map((p, i) => (
          <g key={p.label}>
            <circle cx={x(i)} cy={y(p.value)} r={active === i ? 5.5 : 4.5} fill={color} stroke="var(--c-surface)" strokeWidth={2} />
            {showsLabel(i, points.length, step) ? (
              <text aria-hidden="true" x={x(i)} y={H - 10} textAnchor="middle" fontSize={fsTick} fill="var(--c-ink-soft)">
                {p.label}
              </text>
            ) : null}
            <circle
              cx={x(i)}
              cy={y(p.value)}
              r={16}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={`${p.label} : ${fmt(p.value)} ${unit}`}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              style={{ outlineOffset: 2 }}
            />
          </g>
        ))}

        <text
          aria-hidden="true"
          x={x(points.length - 1) + 9}
          y={y(last.value) + fsLast / 3}
          fontSize={fsLast}
          fontWeight={700}
          fill="var(--c-ink)"
        >
          {fmt(last.value)}
        </text>
      </svg>
      {focus && active !== null ? (
        <ChartTooltip xPct={(x(active) / W) * 100} yPct={(y(focus.value) / H) * 100}>
          <strong>{focus.label}</strong> · {fmt(focus.value)} {unit}
        </ChartTooltip>
      ) : null}
    </ChartFrame>
  );
}
