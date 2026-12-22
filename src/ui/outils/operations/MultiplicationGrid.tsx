'use client';

/**
 * La grille d'une multiplication posée à la française : les deux nombres alignés à droite (virgules oubliées),
 * une ligne de produit par chiffre du multiplicateur avec ses propres retenues juste au-dessus, le zéro de
 * décalage déjà posé, l'addition finale, puis la virgule placée en comptant les chiffres après la virgule.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  columnPhrase,
  COMMA_ID,
  DECIMAL_COUNT_ID,
  decimalCountSentence,
  formatDigits,
  placeName,
  placeShort,
  productCarryId,
  productCellId,
  sumCarryId,
  sumCellId,
  type MultiplicationPlan,
} from '@/engines/arithmetic';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import type { Work } from './draft';
import { focusGridCell, AidBox, ResultBox, type Tone } from './GridCells';
import { AzertyInput } from '../shared';

/** « p1:2 » → { row: 'p1', pos: 2 }. */
const split = (id: string) => {
  const at = id.indexOf(':');
  return { row: id.slice(0, at), pos: Number(id.slice(at + 1)) };
};

/** Les chiffres que l'enfant a écrits sur la dernière ligne (le produit sans virgule), du plus grand rang au plus petit. */
function typedProduct(plan: MultiplicationPlan, work: Work): string {
  const ids = plan.sum
    ? Array.from({ length: plan.product.length }, (_, pos) => sumCellId(pos))
    : Object.keys(plan.rows[0].cells).map((pos) => productCellId(0, Number(pos)));
  const positions = ids.map((id) => ({ pos: split(id).pos, digit: work.cells[id] ?? '0' }));
  positions.sort((x, y) => y.pos - x.pos);
  return positions.map((p) => p.digit).join('');
}

export function MultiplicationGrid({
  plan,
  work,
  commit,
  marks,
  onTouch,
  onSubmit,
}: {
  plan: MultiplicationPlan;
  work: Work;
  commit: (change: (prev: Work) => Work) => void;
  marks: Record<string, Tone>;
  onTouch: (id: string) => void;
  onSubmit: () => void;
}) {
  const { band } = useAgeUi();
  const big = band === 'explorateur';
  const root = useRef<HTMLTableElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const cellOrder = plan.order.filter((id) => id !== DECIMAL_COUNT_ID && id !== COMMA_ID);
  const allFilled = cellOrder.every((id) => work.cells[id]);
  const nextEmpty = cellOrder.find((id) => !work.cells[id]) ?? null;

  // La dernière case remplie, le curseur passe tout seul à la question de la virgule.
  const wasFull = useRef(allFilled);
  useEffect(() => {
    if (allFilled && !wasFull.current && plan.commaNeeded) {
      wrapper.current?.querySelector<HTMLElement>(`[data-cell="${DECIMAL_COUNT_ID}"]`)?.focus();
    }
    wasFull.current = allFilled;
  }, [allFilled, plan.commaNeeded]);
  const activeCell = focused ?? nextEmpty;
  const active = activeCell ? split(activeCell) : null;
  const activePos = active?.pos ?? null;
  const productRow = active?.row.match(/^pc?(\d+)$/);
  const multiplierPos = productRow ? Number(productRow[1]) : null;
  const multiplicandPos = multiplierPos !== null && activePos !== null ? activePos - multiplierPos : null;

  const n = plan.multiplicand.length;
  const L = plan.product.length;
  const positions = Array.from({ length: plan.width }, (_, k) => plan.width - 1 - k); // de gauche à droite

  const focusCell = (id: string | undefined) => {
    if (id) focusGridCell(root.current?.querySelector<HTMLElement>(`[data-cell="${id}"]`));
  };

  const write = (id: string, digit: string, kind: 'cells' | 'aids') => {
    commit((w) => ({ ...w, [kind]: { ...w[kind], [id]: digit }, solved: false }));
    onTouch(id);
  };

  /** Plusieurs chiffres d'un coup (collage, dictée) : ils s'écrivent case après case, dans l'ordre du calcul. */
  const writeMany = (id: string, digits: string[]) => {
    const start = cellOrder.indexOf(id);
    const targets = cellOrder.slice(start, start + digits.length);
    commit((w) => ({
      ...w,
      cells: { ...w.cells, ...Object.fromEntries(targets.map((target, k) => [target, digits[k]])) },
      solved: false,
    }));
    targets.forEach(onTouch);
    focusCell(cellOrder[start + targets.length] ?? targets[targets.length - 1]);
  };

  const carryAbove = (id: string): string | null => {
    const { row, pos } = split(id);
    if (row === 's') return pos >= 1 && pos <= L - 1 ? sumCarryId(pos) : null;
    const j = Number(row.slice(1));
    return pos >= j + 1 && pos <= j + n - 1 ? productCarryId(j, pos) : null;
  };
  const resultBelow = (aidId: string): string => {
    const { row, pos } = split(aidId);
    return row === 'sc' ? sumCellId(pos) : productCellId(Number(row.slice(2)), pos);
  };

  const onResultKey = (id: string) => (event: KeyboardEvent<HTMLInputElement>) => {
    const idx = cellOrder.indexOf(id);
    const sameRow = (other: string | undefined) => (other && split(other).row === split(id).row ? other : undefined);
    switch (event.key) {
      case 'ArrowUp': {
        event.preventDefault();
        const above = carryAbove(id);
        if (above) focusCell(above);
        return true;
      }
      case 'ArrowLeft':
        event.preventDefault();
        focusCell(sameRow(cellOrder[idx + 1]));
        return true;
      case 'ArrowRight':
        event.preventDefault();
        focusCell(sameRow(cellOrder[idx - 1]));
        return true;
      case 'Enter':
        event.preventDefault();
        if (allFilled) onSubmit();
        return true;
      case ',':
      case '.':
      case ';':
        event.preventDefault();
        return true;
      case 'Backspace': {
        const previous = sameRow(cellOrder[idx - 1]);
        if (!work.cells[id] && previous) {
          event.preventDefault();
          write(previous, '', 'cells');
          focusCell(previous);
          return true;
        }
        return false;
      }
      default:
        return false;
    }
  };

  const onAidKey = (id: string) => (event: KeyboardEvent<HTMLInputElement>) => {
    const { row, pos } = split(id);
    const sibling = (delta: number) => (row === 'sc' ? `sc:${pos + delta}` : `${row}:${pos + delta}`);
    switch (event.key) {
      case 'ArrowDown':
      case 'Enter':
        event.preventDefault();
        focusCell(resultBelow(id));
        return true;
      case 'ArrowLeft':
        event.preventDefault();
        focusCell(sibling(1));
        return true;
      case 'ArrowRight':
        event.preventDefault();
        focusCell(sibling(-1));
        return true;
      case 'ArrowUp':
        event.preventDefault();
        return true;
      default:
        return false;
    }
  };

  const tint = (pos: number) => (activePos === pos ? 'bg-accent-soft/60' : '');
  const digitSize = big ? 'text-[1.9rem]' : 'text-[1.5rem]';
  const colLabel = (pos: number) => placeName(pos);

  const carryRow = (rowKey: string, label: string, lo: number, hi: number, idOf: (pos: number) => string) => (
    <tr key={`${rowKey}-carries`}>
      <th scope="row" className="pr-2 text-right text-[0.75rem] font-semibold leading-tight text-ink-soft">
        {label}
      </th>
      {positions.map((pos) => {
        if (pos < lo || pos > hi) return <td key={pos} className={tint(pos)} />;
        const id = idOf(pos);
        const resultId = rowKey === 'sc' ? sumCellId(pos) : productCellId(Number(rowKey.slice(2)), pos);
        return (
          <td key={pos} className={cn('align-bottom', tint(pos))}>
            <div className="flex justify-center">
              <AidBox
                cellId={id}
                value={work.aids[id] ?? ''}
                label={`${label}, ${columnPhrase(pos)}`}
                crossed={Boolean(work.aids[id]) && Boolean(work.cells[resultId])}
                tone={marks[id] ?? 'neutral'}
                onDigit={(d) => {
                  write(id, d, 'aids');
                  focusCell(resultId);
                }}
                onClear={() => write(id, '', 'aids')}
                onKey={onAidKey(id)}
                onFocus={() => setFocused(id)}
              />
            </div>
          </td>
        );
      })}
    </tr>
  );

  const resultCell = (id: string, pos: number, rowLabel: string) => (
    <td key={pos} className={cn('pt-1', tint(pos))}>
      <div className="flex justify-center">
        <ResultBox
          cellId={id}
          value={work.cells[id] ?? ''}
          label={`${rowLabel}, ${columnPhrase(pos)}`}
          compact
          big={big}
          current={nextEmpty === id}
          tone={marks[id] ?? 'neutral'}
          onDigit={(d) => {
            write(id, d, 'cells');
            focusCell(cellOrder[cellOrder.indexOf(id) + 1]);
          }}
          onDigits={(digits) => writeMany(id, digits)}
          onClear={() => write(id, '', 'cells')}
          onKey={onResultKey(id)}
          onFocus={() => setFocused(id)}
        />
      </div>
    </td>
  );

  return (
    <div ref={wrapper} className="space-y-4">
      <p className="text-[0.95rem] text-ink-soft">
        {plan.commaNeeded
          ? 'On aligne les nombres à droite et on oublie les virgules pour l’instant : on calcule'
          : 'On aligne les nombres à droite : on calcule'}{' '}
        <strong className="font-semibold text-ink">
          {plan.multiplicand} × {plan.multiplier}
        </strong>
        .
      </p>
      {/* `relative` : les `sr-only` des en-têtes restent dans le conteneur défilant (voir ColumnsGrid). */}
      <div className="maths-cahier relative overflow-x-auto rounded-card border border-line/70 bg-surface p-2 sm:p-3">
        <table ref={root} className="mx-auto border-separate border-spacing-x-1 border-spacing-y-1 text-center">
          <caption className="sr-only">
            Multiplication posée : {plan.a.text} fois {plan.b.text}. Les nombres sont alignés à droite, sans tenir compte des
            virgules.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-20 min-w-0 sm:w-28" />
              {positions.map((pos) => (
                <th key={pos} scope="col" className={cn('rounded-t-lg px-1 pb-1 text-[0.85rem] font-semibold text-ink-soft', tint(pos))}>
                  <span aria-hidden="true">{placeShort(pos)}</span>
                  <span className="sr-only">{colLabel(pos)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className="pr-2" />
              {positions.map((pos) => (
                <td key={pos} data-facteur-actif={multiplicandPos === pos && multiplicandPos !== null && multiplicandPos < n || undefined} className={cn('font-display tabular-nums text-ink', digitSize)}>
                  {pos < n ? plan.multiplicand[n - 1 - pos] : ''}
                </td>
              ))}
            </tr>
            <tr className="[&>td]:border-b-4 [&>td]:border-ink/60 [&>th]:border-b-4 [&>th]:border-ink/60">
              <th scope="row" className="pr-2 text-right font-display text-[1.7rem] text-accent-deep dark:text-accent">
                <span aria-hidden="true">×</span>
                <span className="sr-only">fois</span>
              </th>
              {positions.map((pos) => (
                <td key={pos} data-facteur-actif={multiplierPos === pos && multiplicandPos !== null && multiplicandPos < n || undefined} className={cn('font-display tabular-nums text-ink', digitSize)}>
                  {pos < plan.multiplier.length ? plan.multiplier[plan.multiplier.length - 1 - pos] : ''}
                </td>
              ))}
            </tr>

            {plan.rows.flatMap((row) => {
              const j = row.index;
              const cells = Object.keys(row.cells).map(Number);
              const isLastRow = j === plan.rows.length - 1;
              const rowLabel = `Ligne ${j + 1}`;
              const out = [];
              if (n > 1) out.push(carryRow(`pc${j}`, `Retenues, ligne ${j + 1}`, j + 1, j + n - 1, (pos) => productCarryId(j, pos)));
              out.push(
                <tr key={`p${j}`} className={cn(isLastRow && plan.sum && '[&>td]:border-b-4 [&>td]:border-ink/60 [&>th]:border-b-4 [&>th]:border-ink/60')}>
                  <th scope="row" className="pr-2 text-right text-[0.8rem] font-semibold leading-tight text-ink-soft">
                    {rowLabel}
                    <span className="block font-normal">
                      × {row.digit} {j > 0 ? `(${placeName(j)})` : ''}
                    </span>
                  </th>
                  {positions.map((pos) => {
                    if (pos < j) {
                      // Le zéro de décalage est déjà posé : la ligne commence un rang plus à gauche.
                      return (
                        <td key={pos} className={cn('font-display text-ink-faint/70', digitSize, tint(pos))} title="Zéro de décalage">
                          0
                        </td>
                      );
                    }
                    if (!cells.includes(pos)) return <td key={pos} className={tint(pos)} />;
                    return resultCell(productCellId(j, pos), pos, `${rowLabel}, chiffre du produit`);
                  })}
                </tr>
              );
              return out;
            })}

            {plan.sum
              ? [
                  carryRow('sc', 'Retenues de l’addition', 1, L - 1, (pos) => sumCarryId(pos)),
                  <tr key="sum">
                    <th scope="row" className="pr-2 pt-1 text-right font-display text-[1.1rem] text-kelp">
                      Total
                    </th>
                    {positions.map((pos) =>
                      pos < L ? (
                        resultCell(sumCellId(pos), pos, 'Total des lignes')
                      ) : (
                        <td key={pos} className={tint(pos)} />
                      )
                    )}
                  </tr>,
                ]
              : null}
          </tbody>
        </table>
      </div>

      {plan.commaNeeded && allFilled ? <CommaStep plan={plan} work={work} commit={commit} marks={marks} onTouch={onTouch} /> : null}
    </div>
  );
}

/** Dernière étape : compter les chiffres après la virgule dans les deux nombres, puis poser la virgule. */
function CommaStep({
  plan,
  work,
  commit,
  marks,
  onTouch,
}: {
  plan: MultiplicationPlan;
  work: Work;
  commit: (change: (prev: Work) => Work) => void;
  marks: Record<string, Tone>;
  onTouch: (id: string) => void;
}) {
  const digits = typedProduct(plan, work).padStart(plan.decimals.total + 1, '0');
  const padded = digits.length > typedProduct(plan, work).length;
  const counted = work.decimalsCount !== '';
  const final = work.commaAt !== null ? formatDigits(digits, work.commaAt) : null;

  return (
    <div className="space-y-3 rounded-card border border-wax/40 bg-wax-soft p-4" aria-label="Placer la virgule">
      <p className="font-semibold text-ink">Dernière étape : la virgule</p>
      <label className="flex flex-wrap items-center gap-2 text-ink">
        <span>
          Compte les chiffres après la virgule dans {plan.a.text}, puis dans {plan.b.text}. Combien y en a-t-il en tout ?
        </span>
        <AzertyInput
          value={work.decimalsCount}
          onValueChange={(raw) => {
            const digit = raw.replace(/\D/g, '').slice(-1);
            commit((w) => ({ ...w, decimalsCount: digit, solved: false }));
            onTouch(DECIMAL_COUNT_ID);
          }}
          inputMode="numeric"
          autoComplete="off"
          aria-label="Nombre de chiffres après la virgule en tout"
          data-cell={DECIMAL_COUNT_ID}
          className={cn(
            'tap w-14 text-center font-display text-xl',
            marks[DECIMAL_COUNT_ID] === 'wrong' ? 'border-hint bg-hint-soft' : marks[DECIMAL_COUNT_ID] === 'ok' ? 'border-kelp bg-kelp-soft' : ''
          )}
        />
      </label>
      {marks[DECIMAL_COUNT_ID] === 'ok' ? (
        <p className="text-[0.92rem] text-ink-soft">{decimalCountSentence(plan)}.</p>
      ) : null}

      {counted ? (
        <div className="space-y-2">
          <p className="text-ink">
            Touche le chiffre qui sera <strong className="font-semibold">juste avant la virgule</strong>.
            {padded ? ' Il manquait des chiffres : j’ai ajouté des zéros devant.' : ''}
          </p>
          <div className="flex flex-wrap items-end gap-1" role="group" aria-label="Le résultat sans virgule">
            {digits.split('').map((digit, idx) => {
              const fromRight = digits.length - 1 - idx;
              const chosen = work.commaAt === fromRight;
              return (
                <span key={idx} className="inline-flex items-end">
                  <button
                    type="button"
                    data-cell={idx === 0 ? COMMA_ID : undefined}
                    aria-label={`Mettre la virgule après le chiffre ${digit}, ${fromRight} chiffre${fromRight > 1 ? 's' : ''} après la virgule`}
                    aria-pressed={chosen}
                    onClick={() => {
                      commit((w) => ({ ...w, commaAt: fromRight, solved: false }));
                      onTouch(COMMA_ID);
                    }}
                    className={cn(
                      'tap cursor-pointer rounded-btn border-2 px-2 font-display text-2xl tabular-nums transition-colors',
                      'focus-visible:ring-4 focus-visible:ring-accent/40',
                      chosen
                        ? marks[COMMA_ID] === 'wrong'
                          ? 'border-hint bg-hint-soft text-ink'
                          : marks[COMMA_ID] === 'ok'
                            ? 'border-kelp bg-kelp-soft text-ink'
                            : 'border-accent bg-accent-soft text-ink'
                        : 'border-line bg-raised text-ink hover:border-ink-faint',
                      idx < digits.length - typedProduct(plan, work).length && 'text-ink-faint'
                    )}
                  >
                    {digit}
                  </button>
                  {chosen && fromRight > 0 ? <span className="px-0.5 font-display text-3xl text-accent-deep dark:text-accent" aria-hidden="true">,</span> : null}
                </span>
              );
            })}
          </div>
          {final ? (
            <p className="text-ink">
              Ton résultat : <strong className="font-display text-xl tabular-nums">{final}</strong>
            </p>
          ) : (
            <Hint tone="info">Compte les chiffres en partant de la droite.</Hint>
          )}
        </div>
      ) : null}
    </div>
  );
}
