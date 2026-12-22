'use client';

/**
 * Les instruments dessinés sur la feuille : règle graduée, équerre, compas et rapporteur.
 * Semi-transparents (on voit toujours la figure dessous), sans jamais intercepter un clic,
 * et ils disparaissent dès que le tracé est fait. Tout est en cm (viewBox de la feuille).
 */

import { useId } from 'react';
import { angleOf, formatLength, pointOnCircle, sub, unit, type Pt } from '@/engines/geometry';
import {
  ARC_HALF_SPAN_DEG,
  PROTRACTOR_RADIUS_CM,
  SHEET,
  SQUARE_HANDLE_CM,
  SQUARE_LEG_CM,
  clipToSheet,
  protractorGeometry,
  rulerGeometry,
  squareGeometry,
} from './layout';

const Y = (y: number): number => SHEET.h - y;
const pt = (p: Pt): string => `${p.x},${Y(p.y)}`;
const poly = (ps: Pt[]): string => ps.map(pt).join(' ');

const LABEL_STYLE = {
  fontFamily: 'var(--font-body-active)',
  paintOrder: 'stroke',
  stroke: 'var(--c-raised)',
  strokeLinejoin: 'round',
} as const;

function Material({ id, origin, direction, wood = false }: { id: string; origin: Pt; direction: Pt; wood?: boolean }) {
  const angle = -angleOf(direction) * 180 / Math.PI;
  return <defs>
    <pattern id={id} patternUnits="userSpaceOnUse" width="22" height="14"
      patternTransform={`translate(${origin.x} ${Y(origin.y)}) rotate(${angle})`}>
      <image href={`/illustrations/gouache-v1/${wood ? 'bois' : 'maths-acrylique'}.webp`}
        width="22" height="14" preserveAspectRatio="none" />
    </pattern>
  </defs>;
}

/* ------------------------------------------------------------------ */
/* Règle                                                               */
/* ------------------------------------------------------------------ */

export function RulerOverlay({
  from,
  direction,
  length,
  scale,
}: {
  from: Pt;
  direction: Pt;
  /** Longueur lue (cm), ou `null` si on ne la connaît pas encore. */
  length: number | null;
  scale: number;
}) {
  const px = (n: number) => n / scale;
  const materialId = useId();
  const g = rulerGeometry(from, direction, length ?? 0, scale >= 26);
  const end = length === null ? null : { x: from.x + direction.x * length, y: from.y + direction.y * length };
  return (
    <g pointerEvents="none" data-instrument="regle" aria-hidden="true">
      <polygon points={poly(g.corners)} style={{ fill: 'var(--c-wax)', stroke: 'var(--c-hint)' }} fillOpacity={0.2} strokeOpacity={0.65} strokeWidth={px(1.5)} />
      <Material id={materialId} origin={from} direction={direction} wood />
      <polygon points={poly(g.corners)} fill={`url(#${materialId})`} fillOpacity={0.44} />
      <circle cx={from.x} cy={Y(from.y)} r={px(4)} fill="none" stroke="var(--c-hint)" strokeWidth={px(1.5)} />
      {g.ticks.map((t, i) => (
        <line key={i} x1={t.a.x} y1={Y(t.a.y)} x2={t.b.x} y2={Y(t.b.y)} style={{ stroke: 'var(--c-ink)' }} strokeOpacity={t.kind === 'mm' ? 0.45 : 0.7} strokeWidth={px(t.kind === 'cm' ? 1.6 : 1)} />
      ))}
      {g.labels.map((l) => (
        <text key={l.text} x={l.at.x} y={Y(l.at.y)} fontSize={0.42} textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--c-ink)', ...LABEL_STYLE, strokeWidth: .045 }}>
          {l.text}
        </text>
      ))}
      {end ? (
        <>
          <circle cx={g.marker.x} cy={Y(g.marker.y)} r={px(5)} style={{ fill: 'var(--c-accent)' }} />
          <text
            x={end.x + g.normal.x * -0.45}
            y={Y(end.y + g.normal.y * -0.45)}
            fontSize={0.55}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...LABEL_STYLE, strokeWidth: 0.16 }}
          >
            {formatLength(length ?? 0)}
          </text>
        </>
      ) : null}
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Équerre                                                             */
/* ------------------------------------------------------------------ */

export function SquareOverlay({
  foot,
  along,
  normal,
  scale,
  locked,
  guideDir,
  guideTo,
  onGrab,
}: {
  foot: Pt;
  along: Pt;
  normal: Pt;
  scale: number;
  /** L'équerre est aimantée sur un point. */
  locked: boolean;
  /** La direction du trait de tracé (le bord perpendiculaire, ou le bord posé sur la parallèle). */
  guideDir: Pt;
  /** Le point par lequel passe le trait de tracé, s'il y en a un (il est entouré). */
  guideTo?: Pt | null;
  /** Poignée pour glisser (facultatif) : appelée au début d'un glisser. */
  onGrab?: (event: React.PointerEvent) => void;
}) {
  const px = (n: number) => n / scale;
  const materialId = useId();
  const g = squareGeometry(foot, along, normal, SQUARE_LEG_CM, scale >= 26);
  const outer = `M ${g.outer.map(pt).join(' L ')} Z`;
  const inner = `M ${g.inner.map(pt).join(' L ')} Z`;
  // Le trait qui sera tracé, de part et d'autre de l'angle droit.
  const guide = clipToSheet(foot, guideDir);
  const handle = { x: foot.x + along.x * SQUARE_HANDLE_CM + normal.x * .73, y: foot.y + along.y * SQUARE_HANDLE_CM + normal.y * .73 };
  const tone = locked ? 'var(--c-kelp)' : 'var(--c-cap)';
  return (
    <g data-instrument="equerre">
      <g pointerEvents="none" aria-hidden="true">
        {guide ? (
          <line x1={guide[0].x} y1={Y(guide[0].y)} x2={guide[1].x} y2={Y(guide[1].y)} style={{ stroke: tone }} strokeWidth={px(2)} strokeDasharray={`${px(8)} ${px(6)}`} strokeOpacity={0.9} />
        ) : null}
        {guideTo ? <circle cx={guideTo.x} cy={Y(guideTo.y)} r={px(7)} style={{ fill: 'none', stroke: tone }} strokeWidth={px(2)} /> : null}
        <path d={`${outer} ${inner}`} fillRule="evenodd" style={{ fill: tone, stroke: tone }} fillOpacity={0.2} strokeOpacity={0.85} strokeWidth={px(2)} strokeLinejoin="round" />
        <Material id={materialId} origin={foot} direction={along} />
        <path d={`${outer} ${inner}`} fillRule="evenodd" fill={`url(#${materialId})`} fillOpacity={0.36} />
        {[g.ticksU, g.ticksN].map((ticks, k) =>
          ticks.map((t, i) => (
            <line key={`${k}-${i}`} x1={t.a.x} y1={Y(t.a.y)} x2={t.b.x} y2={Y(t.b.y)} style={{ stroke: 'var(--c-ink)' }} strokeOpacity={t.kind === 'mm' ? 0.4 : 0.65} strokeWidth={px(t.kind === 'cm' ? 1.5 : 1)} />
          ))
        )}
        {[g.labelsU, g.labelsN].map((labels, k) =>
          labels.map((l) => (
            <text key={`${k}-${l.text}`} x={l.at.x} y={Y(l.at.y)} fontSize={0.38} textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--c-ink)', ...LABEL_STYLE, strokeWidth: .045 }}>
              {l.text}
            </text>
          ))
        )}
        <polyline points={poly([g.corner[1], g.corner[2], g.corner[3]])} fill="none" style={{ stroke: 'var(--c-kelp)' }} strokeWidth={px(2.2)} strokeLinejoin="round" />
        <text
          x={foot.x + (along.x + normal.x) * 0.62}
          y={Y(foot.y + (along.y + normal.y) * 0.62)}
          fontSize={0.38}
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="middle"
          style={{ fill: 'var(--c-kelp)', ...LABEL_STYLE, strokeWidth: 0.12 }}
        >
          90°
        </text>
      </g>
      {onGrab ? (
        <g
          onPointerDown={onGrab}
          onClick={(e) => e.stopPropagation()}
          style={{ cursor: 'grab', touchAction: 'none' }}
          data-testid="poignee-equerre"
        >
          <circle cx={handle.x} cy={Y(handle.y)} r={Math.max(px(22), .34)} fill="transparent" />
          <circle cx={handle.x} cy={Y(handle.y)} r={.31} fill="#79633c" stroke="#eac780" strokeWidth={.07} />
          <path
            d={`M ${handle.x - 0.22} ${Y(handle.y)} h 0.44 M ${handle.x} ${Y(handle.y) - 0.22} v 0.44`}
            style={{ stroke: 'var(--c-raised)' }}
            strokeWidth={px(2.2)}
            strokeLinecap="round"
          />
        </g>
      ) : null}
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Compas                                                              */
/* ------------------------------------------------------------------ */

/** Le haut percé de la branche pivote sur la charnière. Son extrémité reste sur le papier. */
function CompassLeg({ hinge, foot, pencil }: { hinge: Pt; foot: Pt; pencil?: boolean }) {
  const dx = foot.x - hinge.x;
  const dy = Y(foot.y) - Y(hinge.y);
  const height = Math.hypot(dx, dy) / .95;
  const width = height * (pencil ? 79 : 47) / 512;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI - 90;
  return <g transform={`translate(${hinge.x} ${Y(hinge.y)}) rotate(${angle})`}>
    <path d={`M0 0V${height * .95}`} stroke="var(--c-ink-soft)" strokeWidth={width * .16} />
    <image href={`/illustrations/gouache-v1/compas-${pencil ? 'mine' : 'pointe'}.webp`}
      x={-width * (pencil ? .35 : .5)} y={-height * .05} width={width} height={height} preserveAspectRatio="none" />
  </g>;
}

export function CompassOverlay({
  center,
  radius,
  theta,
  scale,
  shape,
  showArc,
}: {
  center: Pt;
  radius: number;
  /** Direction (radians) vers laquelle la mine du compas se pose. */
  theta: number;
  scale: number;
  shape: 'arc' | 'circle';
  /** Montrer l'aperçu du tracé (cercle ou arc) en pointillés. */
  showArc: boolean;
}) {
  const px = (n: number) => n / scale;
  const tip = pointOnCircle(center, radius, theta);
  const legs = Math.max(6, radius / 2 + 2.2);
  const h = Math.sqrt(Math.max(0.01, legs * legs - (radius / 2) * (radius / 2)));
  const m = { x: (center.x + tip.x) / 2, y: (center.y + tip.y) / 2 };
  const along = unit(sub(tip, center)) ?? { x: 1, y: 0 };
  // Garder la même normale tout autour du cercle évite un demi-tour brusque à la verticale.
  const n = { x: -along.y, y: along.x };
  const hinge = { x: m.x + n.x * h, y: m.y + n.y * h };
  const pivotWidth = Math.max(px(11), .63);
  const half = (ARC_HALF_SPAN_DEG * Math.PI) / 180;
  const arcStart = pointOnCircle(center, radius, theta - half);
  const arcEnd = pointOnCircle(center, radius, theta + half);
  return (
    <g pointerEvents="none" aria-hidden="true" data-instrument="compas">
      {showArc ? (
        shape === 'circle' ? (
          <circle cx={center.x} cy={Y(center.y)} r={radius} fill="none" style={{ stroke: 'var(--c-cap)' }} strokeWidth={px(2)} strokeDasharray={`${px(7)} ${px(6)}`} strokeOpacity={0.9} />
        ) : (
          <path d={`M ${arcStart.x} ${Y(arcStart.y)} A ${radius} ${radius} 0 0 0 ${arcEnd.x} ${Y(arcEnd.y)}`} fill="none" style={{ stroke: 'var(--c-cap)' }} strokeWidth={px(2)} strokeDasharray={`${px(7)} ${px(6)}`} strokeOpacity={0.9} />
        )
      ) : null}
      <line x1={center.x} y1={Y(center.y)} x2={tip.x} y2={Y(tip.y)}
        stroke="var(--c-ink-soft)" strokeOpacity={.65} strokeWidth={px(1.2)} strokeDasharray={`${px(3)} ${px(4)}`} />
      <circle cx={center.x} cy={Y(center.y)} r={px(7)} fill="var(--c-raised)" stroke="var(--c-hint)" strokeWidth={px(2)} />
      <circle cx={center.x} cy={Y(center.y)} r={px(2)} fill="var(--c-ink)" />
      <circle cx={tip.x} cy={Y(tip.y)} r={px(4)} fill="var(--c-cap)" stroke="var(--c-raised)" strokeWidth={px(1.5)} />
      <CompassLeg hinge={hinge} foot={center} />
      <CompassLeg hinge={hinge} foot={tip} pencil />
      <g transform={`translate(${hinge.x} ${Y(hinge.y)}) rotate(${-theta * 180 / Math.PI})`}>
        <circle r={pivotWidth * .34} fill="var(--c-surface)" />
        <image href="/illustrations/gouache-v1/compas-pivot.webp" x={-pivotWidth / 2} y={-pivotWidth * .91}
          width={pivotWidth} height={pivotWidth * 160 / 114} />
      </g>
      <text
        x={m.x - n.x * 0.55}
        y={Y(m.y - n.y * 0.55)}
        fontSize={0.55}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="middle"
        style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...LABEL_STYLE, strokeWidth: 0.16 }}
      >
        {formatLength(radius)}
      </text>
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Rapporteur                                                          */
/* ------------------------------------------------------------------ */

export function ProtractorOverlay({
  center,
  baseDir,
  side,
  scale,
  reading,
  ghostDeg,
  baseName,
  points,
}: {
  center: Pt;
  /** Direction (unitaire) du côté sur lequel le 0 est aligné. */
  baseDir: Pt;
  side: 1 | -1;
  scale: number;
  /** L'angle visé (mesure) : un point est visé, on en lit la valeur sur LA bonne graduation. */
  reading: { toward: Pt; deg: number } | null;
  /** L'angle à construire (demi-droite fantôme). */
  ghostDeg: number | null;
  baseName: string | null;
  points: Pt[];
}) {
  const px = (n: number) => n / scale;
  const R = PROTRACTOR_RADIUS_CM;
  const materialId = useId();
  const g = protractorGeometry(center, baseDir, side, R, scale >= 30);
  const dirAt = (deg: number): Pt => {
    const a = angleOf(baseDir) + side * (deg * Math.PI) / 180;
    return { x: Math.cos(a), y: Math.sin(a) };
  };
  const arcTo: number | null = reading ? Math.round(reading.deg) : ghostDeg;
  const goodArc: Pt[] = [];
  if (arcTo !== null) {
    for (let deg = 0; deg < arcTo; deg += 3) goodArc.push(pointOnCircle(center, R, angleOf(baseDir) + side * ((deg * Math.PI) / 180)));
    goodArc.push(pointOnCircle(center, R, angleOf(baseDir) + side * ((arcTo * Math.PI) / 180)));
  }
  const pointAt = (deg: number, r: number): Pt => {
    const d = dirAt(deg);
    return { x: center.x + d.x * r, y: center.y + d.y * r };
  };
  // La lecture reste près de la graduation. On réserve la place du nombre et des noms des points déjà posés.
  const labelAt = (candidates: Pt[], halfWidth: number): Pt => {
    const bounded = candidates.map(p => ({
      x: Math.max(halfWidth + .1, Math.min(SHEET.w - halfWidth - .1, p.x)),
      y: Math.max(.4, Math.min(SHEET.h - .4, p.y)),
    }));
    return bounded.find(p => points.every(q => Math.abs(p.x - q.x) > halfWidth + .65 || Math.abs(p.y - q.y) > .75)) ?? bounded[0];
  };
  const readAt = arcTo === null ? null : labelAt([
    pointAt(arcTo, R + .8), pointAt(arcTo / 2, R * .48), pointAt(arcTo / 2, R * .28),
  ], .95);
  const below = dirAt(-90);
  const zeroAt = labelAt([.56, .27, -.35].map(f => ({
    x: center.x + baseDir.x * R * f + below.x * .52,
    y: center.y + baseDir.y * R * f + below.y * .52,
  })), 1.1);
  return (
    <g pointerEvents="none" aria-hidden="true" data-instrument="rapporteur">
      <polygon points={poly(g.base)} style={{ fill: 'var(--c-cap)', stroke: 'var(--c-cap)' }} fillOpacity={0.1} strokeOpacity={0.6} strokeWidth={px(1.5)} />
      <polygon points={poly(g.outline)} style={{ fill: 'var(--c-cap)', stroke: 'var(--c-cap)' }} fillOpacity={0.13} strokeOpacity={0.8} strokeWidth={px(2)} strokeLinejoin="round" />
      <Material id={materialId} origin={center} direction={baseDir} />
      <polygon points={poly(g.base)} fill={`url(#${materialId})`} fillOpacity={.42} />
      <polygon points={poly(g.outline)} fill={`url(#${materialId})`} fillOpacity={.24} />
      {g.ticks.map((t) => (
        <line key={`${t.deg}`} x1={t.a.x} y1={Y(t.a.y)} x2={t.b.x} y2={Y(t.b.y)} style={{ stroke: 'var(--c-ink)' }} strokeOpacity={t.kind === 'one' ? 0.35 : 0.7} strokeWidth={px(t.kind === 'ten' ? 1.6 : 1)} />
      ))}
      {/* L'autre graduation : visible mais effacée, pour ne pas la lire par erreur. */}
      {g.otherLabels.map((l) => (
        <text key={`o${l.text}-${l.at.x.toFixed(2)}`} x={l.at.x} y={Y(l.at.y)} fontSize={0.3} textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--c-ink-faint)' }} fillOpacity={0.5}>
          {l.text}
        </text>
      ))}
      {/* La bonne graduation : elle part de 0 sur le côté aligné, en gras et en couleur. */}
      {g.goodLabels.map((l) => (
        <text key={`g${l.deg}`} x={l.at.x} y={Y(l.at.y)} fontSize={0.36} fontWeight={700} textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...LABEL_STYLE, strokeWidth: .05 }}>
          {l.text}
        </text>
      ))}
      {/* Le 0 est bien marqué du côté aligné. */}
      <circle cx={pointAt(0, R).x} cy={Y(pointAt(0, R).y)} r={px(5)} style={{ fill: 'var(--c-accent)' }} />
      {baseName ? (
        <text x={zeroAt.x} y={Y(zeroAt.y)} fontSize={0.4} fontWeight={700} textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...LABEL_STYLE, strokeWidth: 0.14 }}>
          0° sur {baseName}
        </text>
      ) : null}
      {goodArc.length > 1 ? (
        <polyline points={poly(goodArc)} fill="none" style={{ stroke: 'var(--c-accent)' }} strokeWidth={px(5)} strokeLinecap="round" strokeOpacity={0.85} />
      ) : null}
      {arcTo !== null && readAt ? (
        <>
          <line
            x1={center.x}
            y1={Y(center.y)}
            x2={pointAt(arcTo, R + 0.4).x}
            y2={Y(pointAt(arcTo, R + 0.4).y)}
            style={{ stroke: 'var(--c-accent)' }}
            strokeWidth={px(2)}
            strokeDasharray={`${px(7)} ${px(5)}`}
          />
          <circle cx={pointAt(arcTo, R).x} cy={Y(pointAt(arcTo, R).y)} r={px(6)} style={{ fill: 'var(--c-accent)', stroke: 'var(--c-raised)' }} strokeWidth={px(2)} />
          <text
            x={readAt.x}
            y={Y(readAt.y)}
            fontSize={0.7}
            fontWeight={800}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ fill: 'var(--maths-encre, var(--c-accent-deep))', ...LABEL_STYLE, strokeWidth: 0.2 }}
          >
            {arcTo}°
          </text>
        </>
      ) : null}
      <circle cx={center.x} cy={Y(center.y)} r={px(5)} style={{ fill: 'none', stroke: 'var(--c-ink)' }} strokeWidth={px(1.5)} />
    </g>
  );
}
