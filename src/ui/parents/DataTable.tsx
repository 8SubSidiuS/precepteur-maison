'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export interface DataColumn {
  key: string;
  header: ReactNode;
  /** Aligner à droite (valeurs numériques). */
  numeric?: boolean;
}

/**
 * Tableau simple et accessible : légende, en-têtes de colonnes, défilement horizontal
 * si le téléphone est trop étroit. Sert aussi de « vue tableau » des graphiques.
 *
 * Quand le tableau déborde (téléphone de 320 px, où il fait 18 rem de large), sa zone défilante prend le focus clavier et
 * porte la légende du tableau pour nom : sans cela, au clavier, on ne pouvait pas faire défiler les colonnes cachées
 * (axe : « scrollable-region-focusable »). Quand il tient, aucun arrêt de tabulation en plus.
 */
export function DataTable({
  caption,
  columns,
  rows,
  className,
}: {
  caption: string;
  columns: DataColumn[];
  rows: Array<Record<string, ReactNode>>;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // Replié dans un « Voir les valeurs en tableau » : largeur nulle, rien à défiler ; l'ouverture déclenche une nouvelle mesure.
    const measure = () => setScrollable(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [columns.length, rows.length]);

  return (
    <div
      ref={scroller}
      {...(scrollable ? { tabIndex: 0, role: 'region', 'aria-label': caption } : {})}
      className={cn('overflow-x-auto rounded-card border border-line/70 bg-raised', className)}
    >
      <table className="w-full min-w-[18rem] border-collapse text-left text-[0.85rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line/70 bg-bg-deep/40">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn('px-3 py-2 font-semibold text-ink-soft', column.numeric && 'text-right')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-line/50 last:border-b-0">
              {columns.map((column, columnIndex) => {
                const Cell = columnIndex === 0 ? 'th' : 'td';
                return (
                  <Cell
                    key={column.key}
                    scope={columnIndex === 0 ? 'row' : undefined}
                    className={cn(
                      'px-3 py-2 align-top text-ink',
                      columnIndex === 0 && 'font-medium',
                      column.numeric && 'text-right tabular-nums'
                    )}
                  >
                    {row[column.key]}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
