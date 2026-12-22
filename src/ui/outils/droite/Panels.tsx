'use client';

/**
 * Les trois activités de la droite graduée :
 * - Placer : elle tape un nombre (« 2,37 ») ou touche une graduation ; l'outil dit où il est, et propose la loupe.
 * - Lire : elle marque un point sur la droite, tape son abscisse ; l'outil vérifie et aide sans donner la réponse.
 * - Ranger : elle touche des nombres du plus petit au plus grand ; l'outil l'arrête gentiment si l'un des restants est plus petit.
 */

import { ArrowRightLeft, Eye, Plus, Wand2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { checkReading, isNextInOrder, placeNumber } from '@/engines/numbers/line-reading';
import { decimalText, fitSpec, lineTicks, parsePoint, sortAscending, type LineSpec } from '@/engines/numbers/number-line';
import { ratEq } from '@/engines/numbers/rational';
import { Hint } from '@/ui/dojo/games/parts';
import { cn } from '@/ui/cn';
import { Button, Toggle } from '@/ui/kit';
import { CopyResultButton } from '../shared';
import { NumberField, TwoStepButton, ignoreHeldEnter } from '../nombres/parts';
import type { UndoApi } from '../nombres/useUndo';
import { MAX_POINTS, readPoints, type LineDraft } from './model';

interface PanelProps {
  draft: LineDraft;
  apply: UndoApi<LineDraft>['apply'];
  levels: LineSpec[];
  /** Un nombre vient d'être retiré de la liste (son rang) : le bouton qui avait le focus disparaît, l'outil y met le focus ailleurs. */
  onRemoved?: (index: number) => void;
}

/** L'identifiant du champ où l'on tape un nombre : c'est là que va le focus quand il n'y a plus de nombre à retirer. */
export const ADD_NUMBER_ID = 'droite-ajout';
/** Marque la croix « Retirer » de chaque nombre de la liste. */
export const REMOVE_POINT_ATTR = 'data-retirer-point';

/** Ajoute un nombre à la liste : il se tape, on valide avec Entrée ou le bouton. */
function AddNumber({ draft, apply, label, button }: Pick<PanelProps, 'draft' | 'apply'> & { label: string; button: string }) {
  const value = parsePoint(draft.typed);
  const full = draft.points.length >= MAX_POINTS;
  const add = () => {
    if (!value || full) return;
    const text = decimalText(value);
    apply((d) => ({
      ...d,
      typed: '',
      points: d.points.some((p) => parsePoint(p) && ratEq(parsePoint(p)!, value)) ? d.points : [...d.points, text],
      order: [],
    }));
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1">
        <span className="block text-[0.85rem] font-medium text-ink-soft">{label}</span>
        <NumberField
          id={ADD_NUMBER_ID}
          value={draft.typed}
          onValueChange={(typed) => apply((d) => ({ ...d, typed }), { coalesce: 'nombre' })}
          label={label}
          signed
          className="w-36"
          onEnter={add}
        />
      </label>
      <Button
        variant="primary"
        size="lg"
        icon={<Plus />}
        disabled={!value || full}
        onClick={(event) => {
          add();
          // Le nombre est rangé et le champ se vide : le bouton devient inactif, et la suite est d'écrire le nombre suivant (au
          // clavier seulement : au doigt, le clavier de l'écran ne rouvre pas à chaque nombre).
          if (event.detail === 0) document.getElementById(ADD_NUMBER_ID)?.focus();
        }}
      >
        {button}
      </Button>
      {full ? <span className="text-[0.9rem] text-ink-soft">Tu as déjà {MAX_POINTS} nombres : retires-en un pour en ajouter.</span> : null}
    </div>
  );
}

function PointChips({ draft, apply, onRemoved }: Pick<PanelProps, 'draft' | 'apply' | 'onRemoved'>) {
  if (draft.points.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Les nombres placés">
      {draft.points.map((p, index) => (
        <li key={p}>
          <span className="inline-flex items-center gap-1 rounded-chip border-2 border-accent/50 bg-accent-soft py-1 pl-3.5 pr-1 font-display text-[1.1rem] text-ink">
            {p}
            <button
              type="button"
              aria-label={`Retirer ${p}`}
              {...{ [REMOVE_POINT_ATTR]: '' }}
              onClick={() => {
                onRemoved?.(index);
                apply((d) => ({ ...d, points: d.points.filter((q) => q !== p), order: [] }));
              }}
              className="tap grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-ink/10 hover:text-ink"
            >
              <X className="size-4" />
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------------- */

export function PlacePanel({ draft, apply, levels, onZoom, onRemoved }: PanelProps & { onZoom: (level: number, lowerIndex: number) => void }) {
  const points = readPoints(draft.points);
  const last = points[points.length - 1];
  const placement = last ? placeNumber(levels, last.value) : null;
  return (
    <div className="space-y-4">
      <AddNumber draft={draft} apply={apply} label="Le nombre à placer" button="Placer sur la droite" />
      <PointChips draft={draft} apply={apply} onRemoved={onRemoved} />
      <div aria-live="polite" className="space-y-2">
        {placement ? (
          <Hint tone={placement.onTick ? 'good' : 'info'}>{placement.sentence}</Hint>
        ) : null}
        {placement?.zoom ? (
          <Button variant="soft" onClick={() => onZoom(placement.level, placement.zoom!.lowerIndex)}>
            {placement.zoom.label}
          </Button>
        ) : null}
      </div>
      {last && placement && placement.level >= 0 ? (
        <CopyResultButton text={placement.sentence} label="Copier pour mon cahier" />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------- */

export function ReadPanel({
  draft,
  apply,
  levels,
  showAll,
  onShowAll,
  onSuggest,
}: PanelProps & { showAll: boolean; onShowAll: (on: boolean) => void; onSuggest: () => void }) {
  const marked = draft.marked ? parsePoint(draft.marked) : null;
  // Un point posé avant un agrandissement peut rester sur la droite du haut.
  const level = marked ? placeNumber(levels, marked)?.level ?? -1 : -1;
  const spec = levels[level];
  const ticks = spec ? lineTicks(spec) : [];
  const steps = marked ? ticks.findIndex(tick => ratEq(tick.value, marked)) : -1;
  const verdict = marked && spec && draft.checked ? checkReading(spec, marked, draft.reading) : null;
  const solution = draft.revealed || verdict?.status === 'juste';
  const next = useRef<HTMLButtonElement>(null);
  const reading = useRef<HTMLDivElement>(null);
  const wasSolved = useRef(solution);
  useEffect(() => {
    if (solution && !wasSolved.current) next.current?.focus({ preventScroll: true });
    wasSolved.current = solution;
  }, [solution]);
  const explain = steps === 0 ? 'A est sur la première graduation.'
    : steps > 0 ? `Pars de ${ticks[0].text}. Fais ${steps} pas de ${spec.step} vers la droite.` : null;
  return (
    <div className="space-y-4">
      {marked ? (
        <div className="space-y-3">
          {!solution && (
            <div ref={reading} className="rounded-card border-2 border-accent/40 bg-accent-soft/60 p-4">
              <p className="mb-1 font-display text-[1.2rem] text-ink">Sur quel nombre se trouve le point A ?</p>
              <p className="mb-3 text-[0.88rem] text-ink-soft">Ce nombre s’appelle l’abscisse de A.</p>
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1">
                  <span className="block text-[0.85rem] font-medium text-ink-soft">Ta réponse</span>
                  <NumberField
                    value={draft.reading}
                    onValueChange={(reading) => apply((d) => ({ ...d, reading, checked: false }), { coalesce: 'abscisse' })}
                    label="L’abscisse du point A"
                    signed
                    className="w-36"
                    placeholder="?"
                    onEnter={() => apply((d) => ({ ...d, checked: true }))}
                  />
                </label>
                <Button variant="primary" size="lg" onClick={() => apply((d) => ({ ...d, checked: true }))}>
                  Vérifier mon abscisse
                </Button>
              </div>
            </div>
          )}
          <div aria-live="polite" className="space-y-2">
            {!solution && explain && <span className="sr-only">{explain}</span>}
            {solution ? (
              <Hint tone={draft.revealed ? 'info' : 'good'}>
                <span>{draft.revealed ? `L’abscisse du point A est ${decimalText(marked)}.` : `Oui, le point A a pour abscisse ${decimalText(marked)}.`}</span>
                {explain && <span className="block">{explain}</span>}
              </Hint>
            ) : verdict?.status === 'pas-encore' ? (
              <Hint tone="hint">Pas encore. {verdict.hint}</Hint>
            ) : verdict?.status === 'vide' ? (
              <Hint tone="info">{verdict.hint}</Hint>
            ) : (
              <Hint tone="info">Compte les espaces entre les traits. Le premier trait est ton départ.</Hint>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {verdict?.status === 'juste' ? (
              <CopyResultButton text={`Le point A a pour abscisse ${decimalText(marked)}.`} label="Copier pour mon cahier" />
            ) : !draft.revealed ? (
              <TwoStepButton
                key={draft.marked}
                label="Voir l’abscisse"
                confirmLabel="Oui, montre-moi"
                question="Tu veux voir l’abscisse ?"
                icon={<Eye />}
                variant="secondary"
                onConfirm={() => apply((d) => ({ ...d, revealed: true }))}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button ref={next} variant={!marked || solution ? 'primary' : 'secondary'}
          onClick={event => {
            onSuggest();
            if (event.detail === 0) requestAnimationFrame(() => reading.current?.querySelector('input')?.focus());
          }}>
          {marked ? 'Un autre point' : 'Propose-moi un point'}
        </Button>
        <Toggle checked={showAll} onChange={onShowAll} label="Montrer tous les nombres sous la droite" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */

export function SortPanel({ draft, apply, onFit, onRemoved }: PanelProps & { onFit: () => void }) {
  const [miss, setMiss] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  /** Un nombre vient d'être rangé (ou le rangement recommence) : le bouton qui avait le focus est devenu inactif. */
  const refocusChoice = useRef(false);
  // Le focus passe au premier nombre qu'il reste à ranger ; quand il n'y en a plus, le cadre de l'outil le rattrape.
  useEffect(() => {
    if (!refocusChoice.current) return;
    refocusChoice.current = false;
    list.current?.querySelector<HTMLElement>('button[data-choisir]:not(:disabled)')?.focus();
  });
  const points = readPoints(draft.points);
  const ordered = draft.order;
  const remaining = points.filter((p) => !ordered.includes(p.text));
  const done = points.length >= 2 && remaining.length === 0;
  const sequence = ordered.join(' < ');
  const sorted = sortAscending(points.map((p) => p.value)).map(decimalText);

  const pick = (text: string) => {
    const value = parsePoint(text);
    if (!value) return;
    if (isNextInOrder(remaining.map((r) => r.value), value)) {
      setMiss(null);
      refocusChoice.current = true;
      apply((d) => ({ ...d, order: [...d.order, text] }));
    } else {
      setMiss(text);
    }
  };

  return (
    <div className="space-y-4">
      <AddNumber draft={draft} apply={apply} label="Un nombre à ranger" button="Ajouter à ma liste" />
      {points.length > 0 ? (
        <>
          <p className="font-medium text-ink" id="ranger-titre">
            {points.length < 2 || done ? 'Ta liste' : 'Touche les nombres du plus petit au plus grand'}
          </p>
          <ul ref={list} aria-labelledby="ranger-titre" className="flex flex-wrap gap-2">
            {points.map((p, index) => {
              const rank = ordered.indexOf(p.text);
              const placed = rank >= 0;
              return (
                <li key={p.text} className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={placed || points.length < 2}
                    data-choisir=""
                    aria-label={placed ? `${p.text}, rangé en position ${rank + 1}` : `Choisir ${p.text}`}
                    onClick={() => pick(p.text)}
                    // Le focus passe au nombre suivant après chaque choix : une Entrée tenue ne range pas toute la liste.
                    onKeyDown={ignoreHeldEnter}
                    className={cn(
                      'tap inline-flex cursor-pointer items-center gap-2 rounded-btn border-2 px-4 font-display text-[1.15rem] transition-colors',
                      placed ? 'border-kelp bg-kelp-soft text-ink' : miss === p.text ? 'border-hint bg-hint-soft text-ink' : 'border-line bg-raised text-ink hover:border-ink-faint'
                    )}
                  >
                    {placed ? <span className="grid size-6 place-items-center rounded-full bg-kelp text-[0.8rem] text-on-kelp">{rank + 1}</span> : null}
                    {p.text}
                  </button>
                  <button
                    type="button"
                    aria-label={`Retirer ${p.text}`}
                    {...{ [REMOVE_POINT_ATTR]: '' }}
                    onClick={() => {
                      onRemoved?.(index);
                      apply((d) => ({ ...d, points: d.points.filter((q) => q !== p.text), order: [] }));
                    }}
                    className="tap grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-ink/10 hover:text-ink"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <div aria-live="polite" className="space-y-2">
        {done ? (
          <Hint tone="good">Bien rangé : {sequence}.</Hint>
        ) : miss ? (
          <Hint tone="hint">Pas encore. Parmi ceux qui restent, il y en a un plus petit que {miss}. Regarde leur place sur la droite.</Hint>
        ) : points.length < 2 ? null : (
          <Hint tone="info">
            {ordered.length === 0 ? 'Quel est le plus petit ?' : `Rangés : ${sequence}. Quel est le suivant ?`}
          </Hint>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="soft" icon={<Wand2 />} disabled={points.length === 0 || fitSpec(points.map((p) => p.value)) === null} onClick={onFit}>
          Ajuster la droite à mes nombres
        </Button>
        <Button
          variant="ghost"
          icon={<ArrowRightLeft />}
          disabled={ordered.length === 0}
          onClick={() => {
            refocusChoice.current = true;
            apply((d) => ({ ...d, order: [] }));
          }}
        >
          Recommencer le rangement
        </Button>
        {done ? <CopyResultButton text={sorted.join(' < ')} label="Copier pour mon cahier" /> : null}
      </div>
    </div>
  );
}
