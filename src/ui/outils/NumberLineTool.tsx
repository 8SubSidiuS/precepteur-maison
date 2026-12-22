'use client';

/**
 * Droite graduée — elle choisit le début et le pas (1, 0,1, 0,01…), place un nombre en le tapant (« 2,37 ») ou en touchant
 * une graduation (le clic s'aimante à la graduation la plus proche), lit l'abscisse d'un point qu'elle a marqué, zoome entre
 * deux graduations avec une loupe (« entre 2,3 et 2,4, il y a 10 petits pas ») et range des nombres du plus petit au plus grand.
 */

import { Eraser, Search, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { lineLevels } from '@/engines/numbers/line-reading';
import {
  canZoom,
  decimalText,
  fitSpec,
  lineTicks,
  parsePoint,
  parseSpec,
  sanitizeSignedText,
  shiftSpec,
} from '@/engines/numbers/number-line';
import { Hint } from '@/ui/dojo/games/parts';
import { useCalmMotion } from '@/ui/hooks';
import { Button, Segmented } from '@/ui/kit';
import { LineStack } from './droite/LineStack';
import { MAX_POINTS, EMPTY_LINE, isLineDraft, readPoints, type LineDraft, type LineMode, type PointOnLine } from './droite/model';
import { ADD_NUMBER_ID, PlacePanel, ReadPanel, REMOVE_POINT_ATTR, SortPanel } from './droite/Panels';
import { ScaleControls } from './droite/ScaleControls';
import { UndoBar } from './nombres/parts';
import { useUndo } from './nombres/useUndo';
import { useToolDraft } from './useToolDraft';

const MODES: Array<{ value: LineMode; label: string }> = [
  { value: 'placer', label: 'Placer un nombre' },
  { value: 'lire', label: 'Lire un point' },
  { value: 'ranger', label: 'Ranger des nombres' },
];

/** Ce qui change quand l'échelle change : les zooms, le point marqué et les vérifications n'ont plus de sens. */
const rescaled = { zoom: [] as number[], marked: null, reading: '', checked: false, revealed: false, order: [] as string[] };

export function NumberLineTool() {
  const calm = useCalmMotion();
  const [draft, setDraft] = useToolDraft<LineDraft>('droite/ligne', EMPTY_LINE, isLineDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<LineDraft>(setDraft);
  const [loupe, setLoupe] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  /** Le rang du nombre qui vient d'être retiré (-1 : tous) : la croix qui avait le focus a disparu, le focus va au nombre voisin. */
  const removedAt = useRef<number | null>(null);
  const onRemoved = useCallback((index: number) => {
    removedAt.current = index;
  }, []);
  const loupeButton = useRef<HTMLButtonElement>(null);
  const zoomOutButton = useRef<HTMLButtonElement>(null);
  /** Un intervalle vient d'être choisi (ou le dernier zoom retiré) : le bouton qui avait le focus a disparu, le focus revient à la loupe. */
  const refocusLoupe = useRef(false);

  const levels = useMemo(() => lineLevels({ start: draft.start, step: draft.step }, draft.zoom), [draft.start, draft.step, draft.zoom]);
  const valid = levels.length > 0;
  const deepest = levels[levels.length - 1];
  const zoomable = valid && canZoom(deepest);

  const points = useMemo<PointOnLine[]>(() => {
    if (draft.mode === 'lire') {
      const marked = draft.marked ? parsePoint(draft.marked) : null;
      return marked ? [{ id: 'A', value: marked, label: draft.revealed ? `A = ${decimalText(marked)}` : 'A', tone: draft.revealed ? 'target' : 'mine' }] : [];
    }
    return readPoints(draft.points).map((p) => ({
      id: `p-${p.text}`,
      value: p.value,
      label: p.text,
      tone: draft.mode === 'ranger' && draft.order.includes(p.text) ? 'ordered' : 'mine',
    }));
  }, [draft.mode, draft.marked, draft.revealed, draft.points, draft.order]);

  const change = (patch: Partial<LineDraft>) => apply((d) => ({ ...d, ...rescaled, ...patch }));

  const suggestPoint = () => {
    if (!valid) return;
    const choices = lineTicks(deepest).slice(1, -1).filter(tick => tick.text !== draft.marked);
    const tick = choices[Math.floor(Math.random() * choices.length)];
    if (!tick) return;
    setLoupe(false);
    setShowAll(false);
    pickTick(levels.length - 1, tick.index);
  };

  const pickTick = (levelIndex: number, tickIndex: number) => {
    const tick = lineTicks(levels[levelIndex])[tickIndex];
    if (!tick) return;
    if (draft.mode === 'lire') {
      apply((d) => ({ ...d, marked: tick.text, reading: '', checked: false, revealed: false }));
      return;
    }
    if (draft.points.length >= MAX_POINTS) return;
    apply((d) => (d.points.includes(tick.text) ? d : { ...d, points: [...d.points, tick.text], order: [] }));
  };
  const pickInterval = (lowerIndex: number) => {
    refocusLoupe.current = true;
    apply((d) => ({ ...d, zoom: [...d.zoom, lowerIndex] }));
    setLoupe(false);
  };
  const zoomTo = (level: number, lowerIndex: number) => {
    refocusLoupe.current = true;
    setLoupe(false);
    apply((d) => ({ ...d, zoom: [...d.zoom.slice(0, level), lowerIndex] }));
  };
  const shift = (direction: -1 | 1) => {
    const next = shiftSpec({ start: draft.start, step: draft.step }, direction);
    if (next) change({ start: next.start });
  };
  const fit = () => {
    const spec = fitSpec(readPoints(draft.points).map((p) => p.value));
    if (spec) change({ start: spec.start, step: spec.step });
  };

  // Après un retrait : le nombre voisin (le suivant, ou le précédent si c'était le dernier), sinon le champ où taper le suivant.
  useEffect(() => {
    const index = removedAt.current;
    if (index === null) return;
    removedAt.current = null;
    const crosses = Array.from(root.current?.querySelectorAll<HTMLElement>(`[${REMOVE_POINT_ATTR}]`) ?? []);
    const neighbour = index >= 0 ? crosses[Math.min(index, crosses.length - 1)] : undefined;
    (neighbour ?? root.current?.querySelector<HTMLElement>(`#${ADD_NUMBER_ID}`))?.focus();
  });

  useEffect(() => {
    if (!refocusLoupe.current) return;
    refocusLoupe.current = false;
    // Au plus fin, la loupe est grisée : le focus va alors à « Dézoomer », qui est là.
    const target = loupeButton.current && !loupeButton.current.disabled ? loupeButton.current : zoomOutButton.current;
    target?.focus();
  });

  const hasWork =
    draft.points.length > 0 || draft.marked !== null || draft.typed !== '' || draft.zoom.length > 0 || draft.start !== EMPTY_LINE.start || draft.step !== EMPTY_LINE.step;

  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && loupe) {
      event.stopPropagation();
      setLoupe(false);
      return;
    }
    onKeyDown(event);
  };

  const modeInstruction = () => {
    if (!valid || loupe) return null;
    if (draft.mode === 'lire') return draft.marked === null ? 'Clique sur « Propose-moi un point », ou sur une graduation pour placer le point A.' : null;
    if (draft.mode === 'placer') return draft.points.length ? null : 'Touche une graduation ou écris un nombre dans la case sous la droite.';
    if (!draft.points.length) return 'Choisis deux nombres à ranger. Touche les graduations ou écris les nombres un par un.';
    return draft.points.length === 1 ? 'Ajoute encore un nombre pour pouvoir les ranger.' : null;
  };
  const instruction = modeInstruction();

  return (
    <div ref={root} data-tool-practice="" className="space-y-4" onKeyDown={onKey}>
      <div className="space-y-1.5">
        <Segmented<LineMode>
          className="atelier-modes"
          label="Que veux-tu faire ?"
          value={draft.mode}
          onChange={(mode) => {
            // La loupe est un geste unique : armée dans « Placer », elle ne doit pas détourner les touchers de « Lire ».
            setLoupe(false);
            setShowAll(false);
            apply((d) => ({ ...d, mode }));
          }}
          options={MODES}
        />
        {instruction ? <p className="reading text-[0.92rem] text-ink-soft">{instruction}</p> : null}
      </div>

      {!valid ? (
        <Hint tone="hint">Pas encore. Écris où la droite commence, par exemple 0. Un petit pas doit être plus grand que 0, par exemple 0,1.</Hint>
      ) : (
        <>
          <div className="rounded-card border border-line/70 bg-surface p-3 sm:p-4">
            <LineStack
              levels={levels}
              zooms={draft.zoom}
              points={points}
              interactive={loupe ? 'intervals' : 'ticks'}
              labels={draft.mode === 'lire' && !showAll ? 'ends' : 'all'}
              calm={calm}
              onPickTick={pickTick}
              onPickInterval={pickInterval}
            />
          </div>

          <div className="droite-commandes">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                ref={loupeButton}
                variant={loupe ? 'soft' : 'secondary'}
                size="sm"
                icon={<Search />}
                aria-pressed={loupe}
                disabled={!zoomable}
                onClick={() => setLoupe((on) => !on)}
              >
                {loupe ? 'Ne pas zoomer' : 'Zoomer entre deux graduations'}
              </Button>
              {draft.zoom.length > 0 && levels.length > 1 ? (
                <Button
                  ref={zoomOutButton}
                  variant="ghost"
                  size="sm"
                  icon={<ZoomOut />}
                  onClick={() => {
                    // Le dernier niveau retiré : « Dézoomer » disparaît, le focus revient à la loupe.
                    refocusLoupe.current = draft.zoom.length === 1;
                    apply((d) => ({ ...d, zoom: d.zoom.slice(0, -1) }));
                  }}
                >
                  Dézoomer
                </Button>
              ) : null}
              {!zoomable ? <span className="text-[0.88rem] text-ink-soft">On ne peut pas zoomer plus : les petits pas sont déjà très fins.</span> : null}
              {loupe ? (
                <span className="text-[0.88rem] text-ink-soft" role="status">
                  Clique sur l’espace à agrandir, entre deux graduations.
                </span>
              ) : null}
            </div>

            {draft.mode === 'placer' ? (
              <PlacePanel draft={draft} apply={apply} levels={levels} onZoom={zoomTo} onRemoved={onRemoved} />
            ) : draft.mode === 'lire' ? (
              <ReadPanel draft={draft} apply={apply} levels={levels} showAll={showAll} onShowAll={setShowAll} onSuggest={suggestPoint} />
            ) : (
              <SortPanel draft={draft} apply={apply} levels={levels} onFit={fit} onRemoved={onRemoved} />
            )}
          </div>
        </>
      )}

      <ScaleControls
        start={draft.start}
        step={draft.step}
        onStart={(start) => change({ start: sanitizeSignedText(start) })}
        onStep={(step) => change({ step })}
        onShift={shift}
        valid={valid && parseSpec({ start: draft.start, step: draft.step }) !== null}
      />

      <div className="flex flex-wrap items-center gap-3">
        <UndoBar
          onUndo={undo}
          canUndo={canUndo}
          onRestart={() => {
            forget();
            setLoupe(false);
            setDraft(EMPTY_LINE);
          }}
          hasWork={hasWork}
          restartQuestion="Tout effacer, y compris la droite ?"
        />
        {/* Dans « Lire un point », la droite ne montre que le point A : les nombres placés ailleurs n'y sont pas visibles, et un
            bouton qui les efface en silence ne doit pas y être. */}
        {draft.points.length > 0 && draft.mode !== 'lire' ? (
          <Button
            variant="ghost"
            icon={<Eraser />}
            onClick={() => {
              removedAt.current = -1;
              apply((d) => ({ ...d, points: [], order: [], typed: '' }));
            }}
          >
            Retirer tous les points
          </Button>
        ) : null}
      </div>
    </div>
  );
}
