'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { parseKey, tableHint, TABLE_MAX } from '@/engines/arithmetic';
import { useUiSound } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import { ignoreHeldEnter } from '../nombres/parts';
import { revealOnOpen, revealPanel } from '../reveal';
import { AzertyInput } from '../shared';
import type { HideState, TablesDraft } from './draft';
import { TableOfN } from './TableOfN';

function groups(n: number, factor: number) {
  return `${factor} ${factor === 1 ? 'rangée' : 'rangées'} de ${n} ${n === 1 ? 'jeton' : 'jetons'}`;
}

/** Chaque nouvelle rangée se pose sous la précédente, sans déplacer ni rétrécir les jetons déjà comptés. */
function Tokens({ n, factor }: { n: number; factor: number }) {
  const pitch = 14;
  const x = (152 - n * pitch) / 2;
  return (
    <svg className="table-jetons shrink-0" role="img" aria-label={groups(n, factor)} viewBox={`0 0 152 ${12 + factor * pitch}`}>
      <rect className="table-rangee-comptee" x={x - 2} y={6 + (factor - 1) * pitch}
        width={n * pitch + 4} height={pitch} rx={pitch / 4} />
      {Array.from({ length: n * factor }, (_, i) =>
        <image key={i} href="/illustrations/gouache-v1/maths-jeton.webp"
          x={x + (i % n + .07) * pitch} y={6 + (Math.floor(i / n) + .07) * pitch}
          width={pitch * .86} height={pitch * .86} />)}
    </svg>
  );
}

function explanation(n: number, factor: number) {
  return factor === 1 ? `1 rangée de ${n}` : `${(factor - 1) * n} + ${n} = ${factor * n}`;
}

export function TableChoice({ table, onChoose }: { table: number; onChoose: (table: number) => void }) {
  return (
    <label className="tables-choix flex flex-wrap items-center gap-3 font-semibold">
      <span>Quelle table ?</span>
      <select className="tap rounded-btn border-2 border-line bg-raised px-3" value={table}
        onChange={event => onChoose(Number(event.target.value))}>
        {Array.from({ length: TABLE_MAX }, (_, i) => <option key={i} value={i + 1}>Table de {i + 1}</option>)}
      </select>
    </label>
  );
}

export function StepTable({ draft, onChoose, onMove, onPractice }: {
  draft: TablesDraft;
  onChoose: (table: number) => void;
  onMove: (factor: number) => void;
  onPractice: () => void;
}) {
  const { table, factor = 1, hide } = draft;
  const add = useRef<HTMLButtonElement>(null);
  const resume = hide && hide.found.length + hide.helped.length < hide.hidden.length;
  const full = factor === TABLE_MAX;
  return (
    <div className="tables-pas mx-auto grid max-w-3xl gap-3">
      <TableChoice table={table} onChoose={onChoose} />
      <section className="tables-manipulation rounded-card border border-line bg-surface p-3 sm:p-5">
        <div className="grid gap-3">
          <div role="status" aria-atomic="true" className="tables-total tabular-nums">
            <h2 className="font-display text-3xl">{table} × {factor} = {table * factor}</h2>
            <p className="text-ink-soft">{explanation(table, factor)}</p>
          </div>
          <div className="tables-rangees grid grid-cols-2 gap-2">
            <Button ref={add} variant={full ? 'ghost' : 'primary'} aria-disabled={full}
              aria-label="Ajouter une rangée" onKeyDown={ignoreHeldEnter}
              onClick={() => { if (!full) onMove(factor + 1); }}>
              Ajouter<span> une rangée</span>
            </Button>
            {factor > 1 && <Button aria-label="Retirer une rangée" onKeyDown={ignoreHeldEnter} onClick={() => {
              if (factor === 2) add.current?.focus();
              onMove(factor - 1);
            }}>Retirer<span> une rangée</span></Button>}
          </div>
        </div>
        <Tokens n={table} factor={factor} />
      </section>
      {full && <Button variant="ghost" onKeyDown={ignoreHeldEnter} onClick={() => {
        onMove(1);
        add.current?.focus();
      }}>Revenir à une rangée</Button>}
      <Button className="justify-self-start" aria-label={resume ? undefined : `M’entraîner sur la table de ${table}`}
        variant={full ? 'primary' : 'secondary'} onClick={onPractice}>
        {resume ? 'Reprendre ma partie' : <>M’entraîner<span className="tables-precision"> sur la table de {table}</span></>}
      </Button>
      <details className="child-options">
        <summary onClick={revealOnOpen}>Voir toute la table de {table}</summary>
        <TableOfN n={table} size="grand" headingLevel={2} />
      </details>
    </div>
  );
}

type Correction = { key: string; stage: 'solution' | 'retry' | 'success' };

export function PracticeCard({ hide, remaining, onResolve, onAgain, onChoose, onGrid }: {
  hide: HideState;
  remaining: string[];
  onResolve: (key: string, result: 'found' | 'helped') => void;
  onAgain: () => void;
  onChoose: () => void;
  onGrid: () => void;
}) {
  const play = useUiSound();
  const [answer, setAnswer] = useState('');
  const [tries, setTries] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [hint, setHint] = useState(false);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const proceed = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const key = correction?.key ?? remaining[0];
  const factors = key && parseKey(key);
  const [a, b] = factors || [0, 0];
  const showing = correction?.stage === 'solution';
  const asking = !!factors && (!correction || correction.stage === 'retry');
  const finished = remaining.length === 0;
  const input = () => panel.current?.querySelector('input');
  // Un changement d'étape rend la main au clavier. Une frappe ne déplace jamais la fiche.
  useLayoutEffect(() => {
    if (!panel.current) return;
    const target = asking ? panel.current.querySelector('input') : proceed.current;
    revealPanel(panel.current, target);
  }, [key, asking, showing]);
  useLayoutEffect(() => {
    if (hint && panel.current) revealPanel(panel.current);
  }, [hint, tries]);

  const start = (retry: boolean) => {
    setAnswer('');
    setTries(0);
    setWrong(false);
    setHint(false);
    setCorrection(retry ? { key, stage: 'retry' } : null);
    if (!retry && finished && !showing) onAgain();
  };
  const reveal = (kind: 'found' | 'helped') => {
    play(kind === 'found' ? 'success' : 'step');
    setCorrection({ key, stage: kind === 'found' ? 'success' : 'solution' });
    // Dès que la solution a été lue, le calcul reviendra au prochain tour, même après un nouvel essai réussi.
    if (!correction) onResolve(key, kind);
  };
  const verify = () => {
    if (!answer || !asking) return;
    if (Number(answer) === a * b) return reveal('found');
    setTries(n => n + 1);
    setWrong(true);
    setHint(true);
    input()?.focus({ preventScroll: true });
    input()?.select();
  };
  const number = hide.hidden.length - remaining.length + (correction ? 0 : 1);
  return (
    <div className="tables-entrainement mx-auto grid max-w-2xl gap-3">
      <div ref={panel} className="grid gap-3 rounded-card border border-line bg-surface p-3 sm:p-5" tabIndex={-1}>
        {key && <p className="font-semibold text-ink-soft">
          <span className="tables-precision">{hide.scope === 'une' ? `Table de ${hide.table}` : 'Toutes les tables'} · </span>
          Calcul {number} sur {hide.hidden.length}
        </p>}
        {asking ? (
          <>
            <label className="tables-calcul flex flex-wrap items-center gap-2 font-display text-2xl tabular-nums">
              {a} × {b} =
              <AzertyInput aria-label={`${a} fois ${b} : écris le résultat`} inputMode="numeric"
                aria-describedby={hint ? hintId : undefined}
                autoComplete="off" value={answer} placeholder="?" className="tap w-20 px-1 text-center"
                onValueChange={value => {
                  if (/^\d{0,3}$/.test(value)) { setAnswer(value); setWrong(false); }
                }}
                onKeyDown={event => {
                  if (event.repeat && event.key.length === 1) event.preventDefault();
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (!event.repeat) verify();
                  }
                }} />
            </label>
            <div className="tables-actions flex flex-wrap gap-2">
              <Button variant="primary" disabled={!answer} onKeyDown={ignoreHeldEnter} onClick={verify}>Vérifier</Button>
              <Button variant="ghost" aria-label={hint ? 'Masquer l’indice' : 'Un indice'}
                aria-expanded={hint} aria-controls={hintId} onKeyDown={ignoreHeldEnter}
                onClick={() => setHint(!hint)}>{hint ? 'Masquer' : 'Un indice'}</Button>
            </div>
            <div role="status" aria-atomic="true" id={hintId} className="empty:sr-only">
              {hint && <p>{wrong && <strong>Essaie encore. </strong>}{tableHint(a, b, tries)}</p>}
            </div>
            {hint && <div className="tables-aides flex flex-wrap items-start gap-2">
              <details className="child-options">
                <summary onClick={revealOnOpen}>Voir les jetons</summary>
                <Tokens n={a} factor={b} />
              </details>
              <Button variant="ghost" onKeyDown={ignoreHeldEnter} onClick={() => reveal('helped')}>Voir la réponse</Button>
            </div>}
          </>
        ) : (
          <>
            <div role="status" aria-atomic="true" className="grid gap-2">
              {correction && factors && <>
                <p className="font-display text-2xl">{a} × {b} = {a * b}</p>
                {showing ? <><p>{explanation(a, b)}</p><Tokens n={a} factor={b} /></> : <p>Tu as trouvé !</p>}
              </>}
              {finished && !showing && <p>Partie terminée. {hide.helped.length > 0 && 'Rejoue pour revoir les calculs qui t’ont posé problème.'}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {showing && <Button variant="primary" ref={proceed} onKeyDown={ignoreHeldEnter}
                onClick={() => start(true)}>Cacher et réessayer</Button>}
              <Button variant={showing ? 'secondary' : 'primary'} ref={showing ? undefined : proceed}
                onKeyDown={ignoreHeldEnter} onClick={() => start(false)}>
                {!finished ? 'Calcul suivant' : showing ? 'Terminer la partie' : 'Rejouer'}
              </Button>
              {finished && !showing && <Button onClick={onChoose}>Changer de partie</Button>}
            </div>
          </>
        )}
      </div>
      {asking && !correction && !hint && <Button className="justify-self-start" variant="ghost" onClick={onGrid}>Voir les cases de ma partie</Button>}
    </div>
  );
}
