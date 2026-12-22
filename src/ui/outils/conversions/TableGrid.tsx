'use client';

/**
 * Le tableau de conversion : une colonne par unité (deux chiffres par colonne pour les aires, trois pour les volumes), les chiffres de l'enfant,
 * une virgule rangée ENTRE deux colonnes (juste après le chiffre des unités) qui glisse jusqu'à la colonne d'arrivée,
 * et des cases en pointillé pour les zéros qui manquent : c'est elle qui les pose, d'un clic.
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ConversionPlan } from '@/engines/numbers/conversion';
import { cn } from '@/ui/cn';

/** Le rang d'une case dans une colonne à plusieurs chiffres, depuis la droite. */
const RANKS = [['unités', 'unit.'], ['dizaines', 'diz.'], ['centaines', 'cent.']] as const;
const rankOf = (positions: number[], pos: number) => RANKS[positions.length - 1 - positions.indexOf(pos)];

export interface TableGridProps {
  plan: ConversionPlan;
  /** Étape en cours (1 : poser le nombre, 2 : choisir l'arrivée, 3 : compléter les zéros, 4 : lire). */
  step: 1 | 2 | 3 | 4;
  benchmark: string;
  /** Rangs des zéros déjà posés par l'enfant. */
  validatedZeros: number[];
  /** Mouvement réduit : la virgule saute au lieu de glisser. */
  calm: boolean;
  onPickTo: (symbol: string) => void;
  onPlaceZero: (pos: number) => void;
}

export function TableGrid({ plan, benchmark, step, validatedZeros, calm, onPickTo, onPlaceZero }: TableGridProps) {
  const { columns, positions, from, to, placed } = plan;
  const count = positions.length;
  const typedAt = new Map(placed.map((p) => [p.pos, p.digit]));
  const zeroSet = new Set(plan.zeros);
  const columnOf = new Map<number, (typeof columns)[number]>();
  for (const col of columns) for (const pos of col.positions) columnOf.set(pos, col);
  const firstPending = plan.zeros.find((z) => !validatedZeros.includes(z));
  const topPos = positions[0];

  const commaAfter = to && step >= 2 ? to.exp : from.exp;
  const commaIndex = Math.max(0, positions.indexOf(commaAfter));
  const fromIndex = Math.max(0, positions.indexOf(from.exp));
  const distance = Math.abs(commaIndex - fromIndex);
  const direction = Math.sign(commaIndex - fromIndex);
  const [scrub, setScrub] = useState<number | null>(null);
  const canReplay = plan.ok && step >= 2 && to !== null && distance > 0;
  const reviewing = Boolean(canReplay && scrub !== null);
  const currentIndex = reviewing ? fromIndex + direction * Math.min(scrub ?? 0, distance) : commaIndex;
  const commaLeft = `${((currentIndex + 1) / count) * 100}%`;
  const trail = { a: Math.min(fromIndex, currentIndex), b: Math.max(fromIndex, currentIndex) };
  useEffect(() => setScrub(null), [plan.typed, plan.system.id, from.symbol, to?.symbol, step]);

  const grid: CSSProperties = { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` };
  // Les aires et les masses avec t et q ont beaucoup de colonnes : le tableau défile dans sa carte, jamais la page.
  const minWidth = `${count * (count > 8 ? 1.65 : 2.65)}rem`;
  const scroller = useRef<HTMLDivElement>(null);

  const unitInView = step >= 2 && to ? to.symbol : from.symbol;
  const scrollPosition = positions[currentIndex];
  const underColumn = columnOf.get(scrollPosition);
  const underCursor = underColumn?.unit;
  const place = underCursor ? underCursor.exp === scrollPosition ? underCursor.symbol : `${rankOf(underColumn!.positions, scrollPosition)[0]} de ${underCursor.symbol}` : 'case sans unité';
  const positionLabel = scrub === 0 ? `Départ en ${from.symbol}` : scrub === distance ? `Arrivée en ${unitInView}` : `Case ${scrub} sur ${distance} · ${place}`;
  const colStepFactor = 10 ** plan.system.width;
  useEffect(() => {
    const box = scroller.current;
    const head = box?.querySelector<HTMLElement>(`[data-position="${scrollPosition}"]`);
    if (!box || !head || box.scrollWidth <= box.clientWidth) return;
    const room = box.getBoundingClientRect();
    const unit = head.getBoundingClientRect();
    const margin = 26;
    if (unit.right + margin > room.right) box.scrollLeft += unit.right + margin - room.right;
    else if (unit.left - margin < room.left) box.scrollLeft += unit.left - margin - room.left;
  }, [scrollPosition, plan.system.id, count]);

  const cellContent = (pos: number): { text: string; kind: 'typed' | 'zero-pending' | 'zero-done' | 'empty' } => {
    if (pos === topPos) {
      // Les chiffres qui dépassent la première colonne s'écrivent tous dans celle-ci.
      const overflow = placed.filter((p) => p.pos >= topPos).map((p) => p.digit).join('');
      if (overflow) return { text: overflow, kind: 'typed' };
    }
    const digit = typedAt.get(pos);
    if (digit !== undefined) return { text: digit, kind: 'typed' };
    if (step >= 3 && zeroSet.has(pos)) {
      return validatedZeros.includes(pos) ? { text: '0', kind: 'zero-done' } : { text: '0', kind: 'zero-pending' };
    }
    return { text: '', kind: 'empty' };
  };

  return (
    <div className="space-y-2 rounded-card border border-line/70 bg-surface py-3">
      <div className="mx-auto max-w-3xl space-y-1 px-3 text-sm text-ink" aria-label="Repères visuels du tableau">
        {canReplay ? <p><strong>De {from.symbol} à {unitInView}</strong> · La virgule se déplace de {distance} case{distance > 1 ? 's' : ''} vers la {direction > 0 ? 'droite' : 'gauche'}.</p>
          : step > 1 && <p>La virgule se place au bord droit de la colonne <strong>{unitInView}</strong>.</p>}
        <details className="text-ink-soft">
          <summary className="tap cursor-pointer py-1 font-semibold">Combien vaut une colonne ?</summary>
          <p>{benchmark}</p>
          <p>Si tu passes à la colonne de gauche, ton nombre est divisé par {colStepFactor} (÷ {colStepFactor}). Si tu passes à celle de droite, il est multiplié par {colStepFactor} (× {colStepFactor}).</p>
        </details>
      </div>
      <div ref={scroller} className="relative overflow-x-auto">
      <div className="maths-table-marge">
      <div
        role="table"
        aria-label={`Tableau de conversion : ${plan.system.label.toLowerCase()}`}
        className="mx-auto max-w-3xl"
        style={{ minWidth }}
        data-comma-after={commaAfter}
      >
        <div role="row" className="grid" style={grid}>
          {columns.map((col) => {
            const symbol = col.unit?.symbol ?? '';
            const isTo = Boolean(to && col.unit && col.unit.symbol === to.symbol);
            const isFrom = col.unit?.symbol === from.symbol;
            const span: CSSProperties = { gridColumn: `span ${col.positions.length}` };
            if (!col.unit) {
              return (
                <div key={col.key} role="columnheader" aria-label="Colonne sans nom" style={span} className="px-0.5">
                  <span className="block h-11 rounded-lg bg-bg-deep/30" aria-hidden="true" />
                </div>
              );
            }
            return (
              <div key={col.key} role="columnheader" style={span} className="px-0.5" data-col={symbol}>
                <button
                  type="button"
                  aria-pressed={isTo}
                  aria-label={`Convertir vers ${symbol}`}
                  title={`Convertir vers ${symbol}`}
                  onClick={() => onPickTo(symbol)}
                  className={cn(
                    'tap w-full cursor-pointer rounded-lg px-0.5 font-display text-[1rem] transition-colors sm:text-lg',
                    isTo
                      ? 'bg-kelp text-on-kelp'
                      : isFrom
                        ? 'bg-wax-soft text-ink ring-2 ring-wax'
                        : 'bg-bg-deep/60 text-ink-soft hover:bg-accent-soft',
                    step === 2 && !isTo && !isFrom && 'ring-2 ring-accent/50'
                  )}
                  style={{ minWidth: 0 }}
                >
                  {symbol}
                </button>
              </div>
            );
          })}
        </div>
        {plan.system.width > 1 ? (
          <div className="mt-0.5 grid text-center text-[0.64rem] font-semibold text-ink-faint" style={grid} aria-hidden="true">
            {positions.map((pos) => {
              const col = columnOf.get(pos);
              const label = col && col.positions.length > 1 ? rankOf(col.positions, pos)[1] : '';
              return <span key={pos}>{label}</span>;
            })}
          </div>
        ) : null}
        <div className="grid" style={grid} aria-hidden="true">
          {columns.map((col) => {
            const isFromCol = col.unit?.symbol === from.symbol;
            const isToCol = Boolean(to && col.unit?.symbol === to.symbol && step >= 2);
            const shiftDir = to && step >= 2 ? (commaIndex > fromIndex ? '→' : commaIndex < fromIndex ? '←' : '') : '';
            return (
              <div key={col.key} style={{ gridColumn: `span ${col.positions.length}` }} className="h-4 text-center text-[0.68rem] font-semibold text-ink-soft">
                {isFromCol && isToCol
                  ? 'même unité'
                  : isFromCol
                    ? `${shiftDir === '←' ? '← ' : ''}départ${shiftDir === '→' ? ' →' : ''}`
                    : isToCol
                      ? 'arrivée'
                      : ''}
              </div>
            );
          })}
        </div>

        <div className="relative" role="row">
          <div className="grid" style={grid}>
            {positions.map((pos, index) => {
              const col = columnOf.get(pos);
              const { text, kind } = cellContent(pos);
              const isTo = Boolean(to && col?.unit && col.unit.symbol === to.symbol && step >= 2);
              const isFrom = col?.unit?.symbol === from.symbol;
              const isCurrent =
                (step === 1 && pos === from.exp) || (step === 3 && kind === 'zero-pending' && pos === firstPending) || (step === 4 && isTo && kind !== 'empty');
              const sub = col && col.positions.length > 1 ? rankOf(col.positions, pos)[0] : null;
              const label = `${col?.unit?.symbol ?? 'colonne sans nom'}${sub ? `, ${sub}` : ''} : ${text || 'vide'}${kind === 'zero-pending' ? ', zéro à compléter' : ''}`;
              const base = cn(
                'relative flex h-14 items-center justify-center border-2 font-display tabular-nums transition-colors sm:h-16',
                count > 8 ? 'text-[1.1rem]' : 'text-[1.5rem] sm:text-[1.8rem]',
                index === 0 ? 'rounded-l-lg' : '',
                index === count - 1 ? 'rounded-r-lg' : '',
                isTo ? 'border-kelp/50 bg-kelp-soft' : isFrom ? 'border-wax/60 bg-wax-soft/60' : 'border-line bg-raised',
                (reviewing ? index === currentIndex : isCurrent) && 'z-10 ring-4 ring-accent/50'
              );
              if (kind === 'zero-pending') {
                return (
                  <button
                    key={pos}
                    type="button"
                    role="cell"
                    data-position={pos}
                    data-zero-pending="true"
                    aria-label={`${label}. Clique pour poser ce zéro.`}
                    onClick={() => { setScrub(null); onPlaceZero(pos); }}
                    className={cn(base, 'cursor-pointer border-dashed border-wax bg-wax-soft/40 text-ink-faint hover:bg-wax-soft', count > 8 && 'text-[1rem]')}
                  >
                    0
                  </button>
                );
              }
              return (
                <div key={pos} role="cell" data-position={pos} aria-label={label} className={cn(base, kind === 'zero-done' && 'border-kelp text-ink', kind === 'typed' && 'text-ink', kind === 'empty' && 'text-ink-faint')}>
                  {kind === 'empty' ? <span aria-hidden="true">·</span> : text}
                </div>
              );
            })}
          </div>

          <div className="maths-glissiere" aria-hidden="true" style={{ backgroundSize: `${100 / count}% .55rem` }}>
            {trail.a !== trail.b && <span className="maths-trajet" style={{
              left: `${((trail.a + 1) / count) * 100}%`, width: `${((trail.b - trail.a) / count) * 100}%`
            }} />}
            <span className="maths-depart" style={{ left: `${((fromIndex + 1) / count) * 100}%` }} />
            <span className="maths-curseur" data-testid="virgule" data-after={scrollPosition}
              style={{ left: commaLeft, transition: calm || reviewing ? 'none' : 'left 550ms cubic-bezier(.4,0,.2,1)' }}>
              <span>,</span>
            </span>
          </div>
        </div>
      </div>
      </div>
      </div>
      {canReplay && <div className="mx-auto max-w-3xl space-y-1 px-3">
        <button type="button" className="tap font-semibold text-accent-deep" aria-expanded={reviewing}
          onClick={() => setScrub(reviewing ? null : 0)}>
          {reviewing ? 'Revenir au tableau final' : 'Suivre la virgule case par case'}
        </button>
        {reviewing && <label className="block text-sm text-ink">
          <span>{positionLabel}</span>
          <input type="range" min={0} max={distance} value={scrub ?? 0} dir={direction < 0 ? 'rtl' : 'ltr'}
            aria-label="Position de la virgule sur le trajet" aria-valuetext={positionLabel}
            onChange={event => setScrub(event.currentTarget.valueAsNumber)} className="block min-h-11 w-full accent-accent" />
        </label>}
      </div>}
    </div>
  );
}
