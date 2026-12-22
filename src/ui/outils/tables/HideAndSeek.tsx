'use client';

/**
 * Cache-cache : des cases du tableau (ou des lignes d'une table) sont cachées, il faut les retrouver.
 * Pas de chrono, pas de score : on écrit le résultat, un indice doux aide si ce n'est pas encore ça,
 * et « Montrer la réponse » est toujours là. Les cases montrées avec de l'aide reviennent au « Encore » suivant.
 */

import { Eye, RotateCw, Shuffle } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cellKey, tableHint, TABLE_MAX, type HideScope } from '@/engines/arithmetic';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { useUiSound } from '@/ui/hooks';
import { Button, Segmented } from '@/ui/kit';
import { AzertyInput } from '../shared';
import { COUNT_BY_BAND, newRound, type TablesDraft } from './draft';
import { ignoreHeldEnter } from '../nombres/parts';
import { revealPanel } from '../reveal';
import { PracticeCard, TableChoice } from './StepTable';
import { PythagoreGrid, type Cell } from './PythagoreGrid';

function AnswerInput({
  a,
  b,
  value,
  wrong,
  hintId,
  onType,
  onFocus,
}: {
  a: number;
  b: number;
  value: string;
  wrong: boolean;
  hintId?: string;
  onType: (value: string) => void;
  onFocus: () => void;
}) {
  const length = String(a * b).length;
  return (
    <AzertyInput
      value={value}
      onValueChange={(raw) => {
        const digits = raw.replace(/\D/g, '');
        if (digits.length <= length) return onType(digits);
        // Une réponse déjà pleine (donc fausse, sinon la case serait montrée) : le chiffre qu'elle tape ensuite
        // la remplace au lieu de se perdre en silence, elle n'a pas à effacer d'abord.
        onType(value.length >= length ? digits.slice(-1) : digits.slice(0, length));
      }}
      onFocus={onFocus}
      // Une case retrouvée disparaît et le focus passe à la case suivante : un chiffre tenu enfoncé (la touche répète) se tapait dans
      // la suivante, puis dans celle d'après, et chaque essai faux comptait pour les indices. Un seul chiffre par appui (comme DigitCell).
      onKeyDown={(event) => {
        if (event.repeat && event.key.length === 1) event.preventDefault();
      }}
      data-cell={`${a}-${b}`}
      inputMode="numeric"
      autoComplete="off"
      aria-label={`${a} fois ${b} : écris le résultat`}
      aria-describedby={hintId}
      placeholder="?"
      className={cn(
        'tap w-full min-w-11 px-1 text-center font-display text-[1.05rem] tabular-nums',
        wrong ? 'border-hint bg-hint-soft' : 'border-accent/60 bg-raised'
      )}
    />
  );
}

export function HideAndSeek({
  draft,
  update,
  resumeGrid = false,
}: {
  resumeGrid?: boolean;
  draft: TablesDraft;
  update: (change: (prev: TablesDraft) => TablesDraft) => void;
}) {
  const play = useUiSound();
  const { band } = useAgeUi();
  const count = COUNT_BY_BAND[band];
  const hide = draft.hide;
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [wrong, setWrong] = useState<Record<string, boolean>>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  // Dans le grand tableau les deux sens partagent un résultat, mais pas la position du champ ni son indice.
  const [active, setActive] = useState<Cell | null>(null);
  const position = active?.join('-');
  const hintId = useId();
  const inlineHint = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [choosing, setChoosing] = useState(false);
  const setup = useRef<HTMLDivElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (choosing && setup.current) {
      const selected = setup.current.querySelector<HTMLButtonElement>('button[aria-checked="true"]');
      revealPanel(setup.current, resumeButton.current ?? selected);
    }
  }, [choosing]);
  const againButton = useRef<HTMLButtonElement>(null);
  /** La case qui vient d'être retrouvée : le focus passe à la suivante (sans cela il retombe sur la page). */
  const justFound = useRef<[number, number] | null>(null);
  /** Un tour vient d'être lancé par « Cacher des cases » ou « Rejouer » (le bouton disparaît) : le focus va sur la première case à retrouver. */
  const justStarted = useRef(resumeGrid && !hide?.single);

  const hidden = useMemo(() => new Set(hide?.hidden ?? []), [hide?.hidden]);
  const found = useMemo(() => new Set(hide?.found ?? []), [hide?.found]);
  const helped = useMemo(() => new Set(hide?.helped ?? []), [hide?.helped]);
  const remaining = hide ? hide.hidden.filter((k) => !found.has(k) && !helped.has(k)) : [];
  const finished = hide !== null && remaining.length === 0;

  // Un changement de réglage reste provisoire jusqu'au démarrage explicite du nouveau tour.
  const [chosenScope, setChosenScope] = useState<HideScope>(hide?.scope ?? 'tout');
  const [chosenTable, setChosenTable] = useState(draft.table);
  const scope = hide?.scope ?? 'tout';
  const table = hide?.scope === 'une' ? hide.table : draft.table;
  const choose = () => {
    setChosenScope(scope);
    setChosenTable(table);
    setChoosing(true);
  };

  const startRound = (nextScope: HideScope, nextTable: number, single = false) => {
    justStarted.current = !single;
    setChoosing(false);
    update(prev => newRound(prev, nextScope, nextTable, count, single));
    setTyped({});
    setWrong({});
    setAttempts({});
    setActive(null);
  };

  const answer = (a: number, b: number, key: string, value: string) => {
    const pos = `${a}-${b}`;
    setTyped((t) => ({ ...t, [pos]: value }));
    const length = String(a * b).length;
    if (value.length < length) {
      setWrong((w) => ({ ...w, [pos]: false }));
      return;
    }
    if (Number(value) === a * b) {
      play('success');
      setWrong((w) => ({ ...w, [pos]: false }));
      justFound.current = [a, b];
      update((prev) =>
        prev.hide && !prev.hide.found.includes(key) ? { ...prev, hide: { ...prev.hide, found: [...prev.hide.found, key] } } : prev
      );
      return;
    }
    const tries = (attempts[pos] ?? 0) + 1;
    setAttempts((t) => ({ ...t, [pos]: tries }));
    setWrong((w) => ({ ...w, [pos]: true }));
  };

  // Une case retrouvée (ou montrée avec « Montrer la réponse ») devient un nombre : le champ qui avait le focus disparaît, et le
  // bouton « Montrer la réponse » devient inactif. Au clavier, l'enfant continue sur la case suivante (dans l'ordre du tableau),
  // puis sur la première si elle était la dernière.
  useEffect(() => {
    const from = justFound.current;
    if (!from) return;
    justFound.current = null;
    const inputs = Array.from(root.current?.querySelectorAll<HTMLInputElement>('input[data-cell]') ?? []);
    const at = (input: HTMLInputElement) => (input.dataset.cell ?? '0-0').split('-').map(Number) as [number, number];
    const next = inputs.find((input) => {
      const [x, y] = at(input);
      return x > from[0] || (x === from[0] && y > from[1]);
    });
    // Plus aucune case à retrouver : la suite naturelle est « Rejouer ».
    (next ?? inputs[0] ?? againButton.current)?.focus();
  }, [hide?.found, hide?.helped]);

  // Revenir aux mêmes cases rend la main au dernier champ, y compris si la saisie est incomplète.
  useEffect(() => {
    if (choosing || !hide || hide.single || !justStarted.current) return;
    justStarted.current = false;
    const inputs = root.current?.querySelectorAll<HTMLInputElement>('input[data-cell]');
    const target = Array.from(inputs ?? []).find(el => el.dataset.cell === position);
    (target ?? inputs?.[0])?.focus();
  }, [hide, choosing, position]);

  const activeKey = active && cellKey(...active, scope === 'une');
  const activeOpen = activeKey && remaining.includes(activeKey) ? activeKey : null;
  const hintText = activeOpen && active && position && wrong[position]
    ? `Pas encore. ${tableHint(...active, attempts[position])}` : '';
  const rowHint = hintText && (
    <div className="tables-indice w-full" ref={inlineHint} id={hintId}><Hint>{hintText}</Hint></div>
  );
  useLayoutEffect(() => {
    const row = inlineHint.current?.closest<HTMLElement>('li, tbody');
    if (row) revealPanel(row);
  }, [position, hintText, choosing]);

  const showAnswer = () => {
    if (!activeOpen) return;
    const open = activeOpen;
    justFound.current = active;
    play('step');
    update((prev) =>
      prev.hide && !prev.hide.helped.includes(open) && !prev.hide.found.includes(open)
        ? { ...prev, hide: { ...prev.hide, helped: [...prev.hide.helped, open] } }
        : prev
    );
  };

  const activeFactors = activeOpen ? active : null;

  const renderHidden = ({ a, b, key }: { a: number; b: number; key: string }) => (
    <AnswerInput
      a={a}
      b={b}
      value={typed[`${a}-${b}`] ?? ''}
      hintId={hintText && position === `${a}-${b}` ? hintId : undefined}
      wrong={wrong[`${a}-${b}`] ?? false}
      onType={(value) => answer(a, b, key, value)}
      onFocus={() => setActive([a, b])}
    />
  );

  const displayRound = (single: boolean) => {
    justStarted.current = !single;
    setActive(null);
    setTyped({});
    setWrong({});
    update(prev => prev.hide ? { ...prev, hide: { ...prev.hide, single } } : prev);
  };

  if (!hide || choosing) {
    return (
      <div ref={setup} tabIndex={-1} className="mx-auto grid w-full max-w-2xl gap-3">
        {hide && !finished && (
          <div className="grid justify-items-start gap-2">
            <Button ref={resumeButton} onKeyDown={ignoreHeldEnter} onClick={() => {
              justStarted.current = true;
              setChoosing(false);
            }}>Revenir à ma partie</Button>
            <p>Si tu démarres une nouvelle partie, elle remplacera celle en cours.</p>
          </div>
        )}
        <Segmented<HideScope>
          label="Où jouer ?"
          className="tables-portee"
          value={chosenScope}
          onChange={setChosenScope}
          options={[
            { value: 'tout', label: 'Toutes les tables' },
            { value: 'une', label: 'Une seule table' },
          ]}
        />
        {chosenScope === 'une' && <TableChoice table={chosenTable} onChoose={setChosenTable} />}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onKeyDown={ignoreHeldEnter} onClick={() => startRound(chosenScope, chosenTable, true)}>
            Un calcul à la fois
          </Button>
          <Button icon={<Shuffle />} onKeyDown={ignoreHeldEnter} onClick={() => startRound(chosenScope, chosenTable)}>
            Cacher des cases
          </Button>
        </div>
      </div>
    );
  }

  if (hide.single) {
    return <PracticeCard hide={hide} remaining={remaining}
      onResolve={(key, result) => update(prev => {
        const round = prev.hide;
        if (!round || !round.hidden.includes(key) || round.helped.includes(key) || round.found.includes(key)) return prev;
        return { ...prev, hide: { ...round, [result]: [...round[result], key] } };
      })}
      onGrid={() => displayRound(false)}
      onAgain={() => startRound(scope, table, true)}
      onChoose={choose}
    />;
  }

  const message = finished
    ? helped.size > 0
      ? 'Bien joué ! Clique sur « Rejouer » pour réessayer les cases jaunes.'
      : 'Tu as retrouvé tous les résultats !'
    : `Il reste ${remaining.length} résultat${remaining.length > 1 ? 's' : ''} à trouver. Touche un « ? » et écris le résultat.`;

  return (
    <div ref={root} className="tables-partie space-y-4">
      {scope === 'tout' ? (
        <PythagoreGrid
          selected={draft.selected}
          onSelect={(cell: Cell) => update((prev) => ({ ...prev, selected: cell }))}
          hidden={hidden}
          found={found}
          helped={helped}
          renderHidden={renderHidden}
          hint={rowHint && active ? { row: active[0], content: rowHint } : undefined}
        />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label={`La table de ${table}, avec des lignes cachées`}>
          {Array.from({ length: TABLE_MAX }, (_, i) => i + 1).map((k) => {
            const key = cellKey(table, k, true);
            const isHidden = hidden.has(key);
            const isFound = found.has(key);
            const isHelped = helped.has(key);
            return (
              <li
                key={k}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-btn border px-3 py-1.5 tabular-nums',
                  isFound ? 'border-kelp bg-kelp-soft' : isHelped ? 'border-hint bg-hint-soft' : 'border-line/70 bg-raised'
                )}
              >
                <span className="text-[1.1rem] text-ink-soft">
                  {table} × {k}
                </span>
                {isHidden && !isFound && !isHelped ? (
                  <span className="w-24">{renderHidden({ a: table, b: k, key })}</span>
                ) : (
                  <span className="font-display text-[1.2rem] font-semibold text-ink">= {table * k}</span>
                )}
                {activeOpen === key && rowHint}
              </li>
            );
          })}
        </ul>
      )}

      {!hintText && <Hint tone={finished ? 'good' : 'info'}>{message}</Hint>}
      <div className="flex flex-wrap items-center gap-2">
        {finished ? (
          <Button ref={againButton} variant="primary" icon={<RotateCw />} onKeyDown={ignoreHeldEnter}
            onClick={() => startRound(scope, table)}>Rejouer</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => displayRound(true)}>Un calcul à la fois</Button>
            {activeFactors && <Button icon={<Eye />} onKeyDown={ignoreHeldEnter} onClick={showAnswer}>
              Montrer la réponse de {activeFactors[0]} × {activeFactors[1]}
            </Button>}
          </>
        )}
        <Button variant="ghost" onClick={choose}>Changer de partie</Button>
      </div>
    </div>
  );
}
