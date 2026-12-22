'use client';

/**
 * Le tableau de Pythagore de 1 à 10. Quand on survole, touche ou rejoint une case au clavier, sa ligne et sa
 * colonne s'allument et le résultat est en couleur à leur croisement. La case « miroir » (7 × 8 et 8 × 7)
 * est cerclée : c'est le même résultat.
 *
 * Clavier : les flèches changent de case, Entrée ou Espace garde la case touchée.
 * En mode cache-cache, certaines cases sont remplacées par un champ (`renderHidden`).
 */

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cellKey, TABLE_MAX } from '@/engines/arithmetic';
import { cn } from '@/ui/cn';

export type Cell = [number, number];

const NUMBERS = Array.from({ length: TABLE_MAX }, (_, i) => i + 1);

export function PythagoreGrid({
  selected,
  onSelect,
  hidden,
  found,
  helped,
  renderHidden,
  hint,
}: {
  selected: Cell | null;
  onSelect: (cell: Cell) => void;
  /** Les cases cachées (identifiants du moteur : le plus petit facteur d'abord). */
  hidden?: ReadonlySet<string>;
  /** Cases retrouvées : elles se montrent en vert. */
  found?: ReadonlySet<string>;
  /** Cases montrées avec de l'aide : en ambre doux, elles reviendront. */
  helped?: ReadonlySet<string>;
  hint?: { row: number; content: ReactNode };
  renderHidden?: (args: { a: number; b: number; key: string }) => ReactNode;
}) {
  const root = useRef<HTMLTableElement>(null);
  const [hover, setHover] = useState<Cell | null>(null);
  const [focused, setFocused] = useState<Cell | null>(null);
  const active = hover ?? focused ?? selected;
  // Une seule case reçoit le focus avec Tab (les flèches font le reste). Les champs cachés restent atteignables.
  const tabStop: Cell = focused ?? selected ?? [1, 1];

  const focusCell = (a: number, b: number) => {
    const el = root.current?.querySelector<HTMLElement>(`[data-cell="${a}-${b}"]`);
    el?.focus();
  };

  const onKey = (a: number, b: number) => (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    // Dans un champ de saisie, les flèches gauche et droite servent à écrire : on ne bouge que si le champ est vide.
    const typing = target instanceof HTMLInputElement && target.value !== '';
    let next: Cell | null = null;
    if (event.key === 'ArrowRight' && !typing) next = [a, Math.min(TABLE_MAX, b + 1)];
    else if (event.key === 'ArrowLeft' && !typing) next = [a, Math.max(1, b - 1)];
    else if (event.key === 'ArrowDown') next = [Math.min(TABLE_MAX, a + 1), b];
    else if (event.key === 'ArrowUp') next = [Math.max(1, a - 1), b];
    else if (event.key === 'Home' && !typing) next = [a, 1];
    else if (event.key === 'End' && !typing) next = [a, TABLE_MAX];
    if (!next) return;
    event.preventDefault();
    focusCell(next[0], next[1]);
  };

  return (
    <div className="tables-defilement relative overflow-x-auto rounded-card border border-line/70 bg-surface p-2 sm:p-3">
      <table
        ref={root}
        role="grid"
        aria-label="Tableau de multiplication de 1 à 10"
        className="mx-auto border-separate border-spacing-1"
        onMouseLeave={() => setHover(null)}
      >
        <thead>
          <tr>
            <th scope="col" className="text-[0.8rem] font-semibold text-ink-faint">
              <span aria-hidden="true">×</span>
              <span className="sr-only">Facteurs</span>
            </th>
            {NUMBERS.map((c) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  'rounded-md px-1 text-center font-display text-[1.05rem] tabular-nums transition-colors',
                  active?.[1] === c ? 'bg-accent text-on-accent' : 'bg-accent-soft/60 text-ink'
                )}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        {NUMBERS.map((r) => (
          <tbody key={r}>
            <tr>
              <th
                scope="row"
                className={cn(
                  'rounded-md px-2 text-center font-display text-[1.05rem] tabular-nums transition-colors',
                  active?.[0] === r ? 'bg-accent text-on-accent' : 'bg-accent-soft/60 text-ink'
                )}
              >
                {r}
              </th>
              {NUMBERS.map((c) => {
                const key = cellKey(r, c);
                const isHidden = hidden?.has(key) ?? false;
                const isFound = found?.has(key) ?? false;
                const isHelped = helped?.has(key) ?? false;
                const inLine = active !== null && (active[0] === r || active[1] === c);
                const isActive = active !== null && active[0] === r && active[1] === c;
                const isMirror = active !== null && active[0] === c && active[1] === r && r !== c;
                const showHidden = isHidden && !isFound && !isHelped;
                const tone = isActive
                  ? 'border-accent bg-accent text-on-accent'
                  : isMirror
                    ? 'border-accent bg-accent-soft text-ink ring-2 ring-accent/60'
                    : isFound
                      ? 'border-kelp bg-kelp-soft text-ink'
                      : isHelped
                        ? 'border-hint bg-hint-soft text-ink'
                        : inLine
                          ? 'border-accent/30 bg-accent-soft text-ink'
                          : 'border-line/70 bg-raised text-ink';
                return (
                  <td key={c} className="p-0 text-center">
                    {showHidden && renderHidden ? (
                      <div
                        onKeyDown={onKey(r, c)}
                        onFocus={() => {
                          setHover(null);
                          setFocused([r, c]);
                        }}
                        onMouseEnter={() => setHover([r, c])}
                        className="flex justify-center"
                      >
                        {renderHidden({ a: r, b: c, key })}
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-cell={`${r}-${c}`}
                        tabIndex={tabStop[0] === r && tabStop[1] === c ? 0 : -1}
                        aria-label={`${r} fois ${c} égale ${r * c}`}
                        aria-current={selected?.[0] === r && selected?.[1] === c ? 'true' : undefined}
                        onClick={() => onSelect([r, c])}
                        onMouseEnter={() => setHover([r, c])}
                        onFocus={() => {
                          setHover(null);
                          setFocused([r, c]);
                        }}
                        onBlur={() => setFocused((f) => (f && f[0] === r && f[1] === c ? null : f))}
                        onKeyDown={onKey(r, c)}
                        className={cn(
                          'tap w-full cursor-pointer rounded-md border-2 px-1 font-display text-[1.05rem] tabular-nums outline-none transition-colors',
                          'focus-visible:ring-4 focus-visible:ring-accent/40',
                          tone
                        )}
                      >
                        {r * c}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
            {hint?.row === r && (
              <tr role="presentation">
                <td role="presentation" colSpan={NUMBERS.length + 1}>{hint.content}</td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}
