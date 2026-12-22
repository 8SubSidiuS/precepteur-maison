'use client';

/**
 * La grille d'une addition ou d'une soustraction : tout est aligné sur la virgule, on écrit les chiffres du
 * résultat de droite à gauche (le curseur avance tout seul), les retenues se notent dans de petites cases
 * au-dessus (flèche Haut) et se barrent quand la colonne est calculée.
 */

import { useRef, useState, type KeyboardEvent } from 'react';
import {
  aidCellId,
  columnPhrase,
  placeName,
  placeShort,
  resultCellId,
  symbolText,
  type ColumnsPlan,
} from '@/engines/arithmetic';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { PlaceExchange } from './PlaceExchange';
import type { Work } from './draft';
import { focusGridCell, AidBox, ResultBox, type Tone } from './GridCells';

const columnOf = (id: string) => Number(id.slice(id.indexOf(':') + 1));
const rowOf = (id: string) => id.slice(0, id.indexOf(':'));

type ColDef = { kind: 'digit'; i: number } | { kind: 'comma' };

export function ColumnsGrid({
  plan,
  work,
  commit,
  marks,
  onTouch,
  onSubmit,
}: {
  plan: ColumnsPlan;
  work: Work;
  commit: (change: (prev: Work) => Work) => void;
  marks: Record<string, Tone>;
  onTouch: (id: string) => void;
  /** Entrée dans une case quand tout est rempli : l'enfant demande à vérifier. */
  onSubmit: () => void;
}) {
  const { band } = useAgeUi();
  const big = band === 'explorateur';
  const root = useRef<HTMLTableElement>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const symbol = symbolText(plan.op);
  const columns: ColDef[] = [];
  plan.powers.forEach((_, i) => {
    if (i === plan.intColumns && plan.intColumns < plan.powers.length) columns.push({ kind: 'comma' });
    columns.push({ kind: 'digit', i });
  });

  const focusCell = (id: string | undefined) => {
    if (id) focusGridCell(root.current?.querySelector<HTMLElement>(`[data-cell="${id}"]`));
  };

  const nextEmpty = plan.order.find((id) => !work.cells[id]);
  const current = nextEmpty ?? null;
  const activeColumn = focused ? columnOf(focused) : current ? columnOf(current) : null;
  const nameOf = (i: number) => placeName(plan.powers[i]);

  const lastAidRow = plan.aidRows[plan.aidRows.length - 1];

  const writeResult = (id: string, digit: string) => {
    commit((w) => ({ ...w, cells: { ...w.cells, [id]: digit }, solved: false }));
    onTouch(id);
    const idx = plan.order.indexOf(id);
    focusCell(plan.order[idx + 1]);
  };
  /** Plusieurs chiffres d'un coup (collage, dictée) : ils s'écrivent de droite à gauche, case après case. */
  const writeMany = (id: string, digits: string[]) => {
    const start = plan.order.indexOf(id);
    const targets = plan.order.slice(start, start + digits.length);
    commit((w) => ({
      ...w,
      cells: { ...w.cells, ...Object.fromEntries(targets.map((target, k) => [target, digits[k]])) },
      solved: false,
    }));
    targets.forEach(onTouch);
    focusCell(plan.order[start + targets.length] ?? targets[targets.length - 1]);
  };
  const clearResult = (id: string) => {
    commit((w) => ({ ...w, cells: { ...w.cells, [id]: '' }, solved: false }));
    onTouch(id);
  };
  const writeAid = (id: string, digit: string) => {
    commit((w) => ({ ...w, aids: { ...w.aids, [id]: digit } }));
    onTouch(id);
    // La retenue est notée : on revient à la case du résultat de la même colonne.
    focusCell(resultCellId(columnOf(id)));
  };
  const clearAid = (id: string) => {
    commit((w) => ({ ...w, aids: { ...w.aids, [id]: '' } }));
    onTouch(id);
  };

  const onResultKey = (id: string) => (event: KeyboardEvent<HTMLInputElement>) => {
    const idx = plan.order.indexOf(id);
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault();
        if (lastAidRow) focusCell(aidCellId(lastAidRow.id, columnOf(id)));
        return true;
      case 'ArrowLeft':
        event.preventDefault();
        focusCell(plan.order[idx + 1]);
        return true;
      case 'ArrowRight':
        event.preventDefault();
        focusCell(plan.order[idx - 1]);
        return true;
      case 'Enter':
        event.preventDefault();
        if (plan.order.every((cell) => work.cells[cell])) onSubmit();
        return true;
      case ',':
      case '.':
      case ';':
        // La virgule est déjà posée dans la grille : rien à écrire.
        event.preventDefault();
        return true;
      case 'Backspace':
        if (!work.cells[id] && idx > 0) {
          // Case déjà vide : on recule d'une case vers la droite et on l'efface.
          event.preventDefault();
          const previous = plan.order[idx - 1];
          clearResult(previous);
          focusCell(previous);
          return true;
        }
        return false;
      default:
        return false;
    }
  };

  const onAidKey = (id: string) => (event: KeyboardEvent<HTMLInputElement>) => {
    const row = rowOf(id);
    const col = columnOf(id);
    const rowIndex = plan.aidRows.findIndex((r) => r.id === row);
    switch (event.key) {
      case 'ArrowDown':
      case 'Enter':
        event.preventDefault();
        focusCell(rowIndex < plan.aidRows.length - 1 ? aidCellId(plan.aidRows[rowIndex + 1].id, col) : resultCellId(col));
        return true;
      case 'ArrowUp':
        event.preventDefault();
        if (rowIndex > 0) focusCell(aidCellId(plan.aidRows[rowIndex - 1].id, col));
        return true;
      case 'ArrowLeft':
        event.preventDefault();
        if (col > 0) focusCell(aidCellId(row, col - 1));
        return true;
      case 'ArrowRight':
        event.preventDefault();
        if (col < plan.powers.length - 1) focusCell(aidCellId(row, col + 1));
        return true;
      default:
        return false;
    }
  };

  const tint = (i: number) => (activeColumn === i ? 'bg-accent-soft/60' : '');
  const digitSize = big ? 'text-[2rem]' : 'text-[1.6rem]';

  return (
    // `relative` : les textes réservés aux lecteurs d'écran (`sr-only`, positionnés en absolu) restent dans ce conteneur
    // défilant ; sans cela, ils dépassent à droite du tableau et élargissent toute la page (défilement de côté sur téléphone).
    <div className="space-y-2">
    <p className="text-[0.82rem] text-ink-soft">
      Commence à droite. Avance d’une colonne vers la gauche à chaque étape.
      {plan.intColumns < plan.powers.length ? ' Les virgules restent alignées l’une sous l’autre.' : ''}
    </p>
    <div className="maths-cahier relative overflow-x-auto rounded-card border border-line/70 bg-surface p-2 sm:p-3">
      <table ref={root} className="mx-auto border-separate border-spacing-x-0.5 border-spacing-y-1.5 text-center sm:border-spacing-x-1">
        <caption className="sr-only">
          Opération posée : {plan.a.text} {plan.op === '-' ? 'moins' : 'plus'} {plan.b.text}. Les colonnes sont alignées sur la
          virgule.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-16 min-w-0 sm:w-20" />
            {columns.map((col, k) =>
              col.kind === 'comma' ? (
                <th key={`c${k}`} scope="col" className="w-5 rounded-t-lg bg-wax-soft text-ink">
                  <span aria-hidden="true">,</span>
                  <span className="sr-only">virgule</span>
                </th>
              ) : (
                <th
                  key={col.i}
                  scope="col"
                  className={cn('rounded-t-lg px-1 pb-1 text-[0.9rem] font-semibold text-ink-soft', tint(col.i))}
                >
                  <span aria-hidden="true">{placeShort(plan.powers[col.i])}</span>
                  <span className="sr-only">{nameOf(col.i)}</span>
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody>
          {plan.aidRows.map((row) => (
            <tr key={row.id}>
              <th scope="row" className="pr-1 text-right text-[0.7rem] font-semibold leading-tight text-ink-soft sm:pr-2 sm:text-[0.78rem]">
                {row.label}
              </th>
              {columns.map((col, k) => {
                if (col.kind === 'comma') return <td key={`c${k}`} className="bg-wax-soft" />;
                const id = aidCellId(row.id, col.i);
                const resultFilled = Boolean(work.cells[resultCellId(col.i)]);
                return (
                  <td key={col.i} className={cn('align-top', tint(col.i))}>
                    <div className="flex justify-center">
                      <AidBox
                        cellId={id}
                        value={work.aids[id] ?? ''}
                        label={`${row.label}, colonne des ${nameOf(col.i)}`}
                        crossed={Boolean(work.aids[id]) && resultFilled}
                        tone={marks[id] ?? 'neutral'}
                        onDigit={(d) => writeAid(id, d)}
                        onClear={() => clearAid(id)}
                        onKey={onAidKey(id)}
                        onFocus={() => setFocused(id)}
                      />
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}

          <tr>
            <th scope="row" className="pr-2" />
            {columns.map((col, k) =>
              col.kind === 'comma' ? (
                <td key={`c${k}`} className={cn('bg-wax-soft font-display text-ink', digitSize)}>
                  ,
                </td>
              ) : (
                <td key={col.i} className={cn('font-display tabular-nums text-ink', digitSize, tint(col.i))}>
                  {plan.top[col.i] || (plan.topPad[col.i] ? <span className="text-ink-faint/60" aria-hidden="true">0</span> : '')}
                </td>
              )
            )}
          </tr>
          <tr className="[&>td]:border-b-4 [&>td]:border-ink/60 [&>th]:border-b-4 [&>th]:border-ink/60">
            <th scope="row" className="pr-2 text-right font-display text-[1.8rem] text-accent-deep dark:text-accent">
              <span aria-hidden="true">{symbol}</span>
              <span className="sr-only">{plan.op === '-' ? 'moins' : 'plus'}</span>
            </th>
            {columns.map((col, k) =>
              col.kind === 'comma' ? (
                <td key={`c${k}`} className={cn('bg-wax-soft font-display text-ink', digitSize)}>
                  ,
                </td>
              ) : (
                <td key={col.i} className={cn('font-display tabular-nums text-ink', digitSize, tint(col.i))}>
                  {plan.bottom[col.i] || (plan.bottomPad[col.i] ? <span className="text-ink-faint/60" aria-hidden="true">0</span> : '')}
                </td>
              )
            )}
          </tr>
          <tr>
            <th scope="row" className="pr-2 pt-2 text-right font-display text-[1.8rem] text-kelp">
              =
            </th>
            {columns.map((col, k) => {
              if (col.kind === 'comma') {
                return (
                  <td key={`c${k}`} className="bg-wax-soft pt-2 font-display text-[1.8rem] text-ink">
                    ,
                  </td>
                );
              }
              const id = resultCellId(col.i);
              if (plan.result[col.i] === null) {
                return (
                  <td key={col.i} className="pt-2 text-ink-faint" aria-hidden="true">
                    ·
                  </td>
                );
              }
              return (
                <td key={col.i} className={cn('pt-2', tint(col.i))}>
                  <div className="flex justify-center">
                    <ResultBox
                      cellId={id}
                      value={work.cells[id] ?? ''}
                      label={`Chiffre du résultat, ${columnPhrase(plan.powers[col.i])}`}
                      big={big}
                      current={current === id}
                      tone={marks[id] ?? 'neutral'}
                      onDigit={(d) => writeResult(id, d)}
                      onDigits={(digits) => writeMany(id, digits)}
                      onClear={() => clearResult(id)}
                      onKey={onResultKey(id)}
                      onFocus={() => setFocused(id)}
                    />
                  </div>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
    {activeColumn !== null && (
      <PlaceExchange key={plan.powers[activeColumn] + plan.op} power={plan.powers[activeColumn]} subtract={plan.op === '-'} />
    )}
    </div>
  );
}
