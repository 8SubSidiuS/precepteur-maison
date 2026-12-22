'use client';

/**
 * Cadre commun des graphiques SVG : titre, sous-titre, légende (dès 2 séries),
 * pastille « Exemple » pour les données de démonstration, infobulle, et une vue
 * tableau toujours disponible (équivalent texte du graphique).
 */

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cn } from '@/ui/cn';
import { DataTable, type DataColumn } from '../DataTable';
import { Disclosure, ExampleBadge } from '../blocks';

/**
 * Taille minimale, À L'ÉCRAN, du texte d'un graphique. Les dessins sont tracés dans un repère de 360 unités de large puis
 * réduits à la largeur du cadre : sur un téléphone de 320 px le dessin n'a que 260 px, et un texte de 10,5 unités s'y lisait
 * à 7,6 px. Le texte est donc agrandi (dans le repère du dessin) de ce qu'il faut pour rester lisible.
 */
export const MIN_TEXT_PX = 11;

/** Taille (en unités du dessin) d'un texte de `base` unités quand 1 unité vaut `scale` pixels : jamais sous `MIN_TEXT_PX` à l'écran. */
export function legibleSize(base: number, scale: number): number {
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  // Plafonné au double : un cadre mesuré à 0 px ou un repère absurde ne doit pas faire exploser le texte.
  return Math.min(base * 2, Math.max(base, MIN_TEXT_PX / safe));
}

/**
 * Pas d'étiquettes d'axe : 1 = toutes, 2 = une sur deux… Une étiquette de date (« 14 sept. ») occupe à peu près `0,5 × taille`
 * par caractère ; elle doit tenir dans la place de son repère (`slot`, en unités du dessin) avec un peu d'air. Les écrans
 * larges gardent toutes leurs étiquettes.
 */
export function labelStep(longestLabelChars: number, fontSize: number, slot: number): number {
  if (!(slot > 0)) return 1;
  const width = longestLabelChars * fontSize * 0.5 + 6;
  return Math.max(1, Math.ceil(width / slot));
}

/** Les étiquettes montrées avec un pas donné : toujours la dernière (la plus récente), puis une tous les `step`. */
export function showsLabel(index: number, count: number, step: number): boolean {
  return (count - 1 - index) % step === 0;
}

/**
 * Combien de pixels vaut une unité du dessin (largeur affichée ÷ largeur du repère), mesuré sur le `<svg>` lui-même et
 * suivi quand le cadre change de taille (rotation, fenêtre). 1 tant que rien n'est mesuré (rendu serveur, tests sans mise
 * en page) : le dessin garde alors ses tailles d'origine.
 */
export function useRenderedScale(viewBoxWidth: number): [RefObject<SVGSVGElement | null>, number] {
  const ref = useRef<SVGSVGElement | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const width = element.getBoundingClientRect().width;
      if (width > 0) setScale(width / viewBoxWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewBoxWidth]);
  return [ref, scale];
}

export interface LegendItem {
  label: string;
  /** Jeton CSS de la couleur, ex. `var(--c-cap)`. */
  color: string;
}

export function ChartFrame({
  title,
  subtitle,
  example,
  legend,
  table,
  footnote,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  example?: boolean;
  legend?: LegendItem[];
  table: { caption: string; columns: DataColumn[]; rows: Array<Record<string, ReactNode>> };
  footnote?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn('min-w-0 max-w-full space-y-2.5 overflow-x-clip rounded-card border border-line/70 bg-surface p-3.5', className)}>
      <figcaption className="space-y-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[0.95rem] font-semibold text-ink">{title}</span>
          {example ? <ExampleBadge /> : null}
        </span>
        {subtitle ? <span className="block text-[0.82rem] text-ink-soft">{subtitle}</span> : null}
      </figcaption>

      {legend && legend.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.82rem] text-ink-soft" aria-label="Légende">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-1 w-4 rounded-full" style={{ background: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="relative">{children}</div>

      {footnote ? <p className="text-[0.78rem] text-ink-soft">{footnote}</p> : null}

      {/* Sept graphiques sur la page du journal : le nom dit de quel graphique il s'agit (le texte visible en est le début). */}
      <Disclosure summary="Voir les valeurs en tableau" summaryLabel={`Voir les valeurs en tableau : ${title}`} className="bg-transparent">
        <DataTable caption={table.caption} columns={table.columns} rows={table.rows} />
      </Disclosure>
    </figure>
  );
}

/**
 * Alignement horizontal d'une infobulle : centrée sur son point, mais accrochée par son bord gauche près du bord gauche du
 * cadre et par son bord droit près du bord droit. Centrée partout avec un simple plancher à 14 %, « 7 sept. · 0 soir » dépassait
 * du cadre (rogné) dès que le cadre faisait moins de 300 px, c'est-à-dire sur tous les téléphones.
 */
export function tooltipAnchor(xPct: number): { left: number; shift: '0%' | '-50%' | '-100%' } {
  const left = Math.max(0, Math.min(100, Number.isFinite(xPct) ? xPct : 50));
  return { left, shift: left < 35 ? '0%' : left > 65 ? '-100%' : '-50%' };
}

/** Infobulle positionnée en pourcentage du cadre du graphique. */
export function ChartTooltip({
  xPct,
  yPct,
  children,
}: {
  xPct: number;
  yPct: number;
  children: ReactNode;
}) {
  const { left, shift } = tooltipAnchor(xPct);
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute z-10 whitespace-nowrap rounded-btn border border-line bg-raised px-2.5 py-1.5 text-[0.8rem] text-ink shadow-soft"
      style={{ left: `${left}%`, top: `calc(${yPct}% - 10px)`, transform: `translate(${shift}, -100%)` }}
    >
      {children}
    </div>
  );
}

/** Tracé d'une barre : extrémité de données arrondie (4 px), côté socle droit. */
export function barPath(x: number, y: number, w: number, h: number, r: number, dir: 'up' | 'right'): string {
  if (w <= 0 || h <= 0) return '';
  if (dir === 'up') {
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
  }
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} L${x},${y + h} Z`;
}
