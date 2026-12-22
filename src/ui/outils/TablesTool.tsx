'use client';

/**
 * Tables de multiplication — trois façons de les regarder, sans chrono ni score :
 * - le tableau de Pythagore de 1 à 10 (la ligne et la colonne s'allument au survol, au clic ou au clavier) ;
 * - une seule table en grand (« la table de 7 ») ;
 * - cache-cache : des cases cachées à retrouver, avec un « Encore » doux.
 * Le travail est gardé (la vue, la case touchée, la partie en cours). Le panneau « Montrer la table de 4 »
 * de la division réutilise `TableOfN`.
 */

import { useState } from 'react';
import { Grid3x3, List, Shuffle } from 'lucide-react';
import { useAgeUi } from '@/ui/age';
import { Segmented } from '@/ui/kit';
import { useToolDraft } from './useToolDraft';
import { COUNT_BY_BAND, newRound, INITIAL_TABLES_DRAFT, isTablesDraft, type TablesDraft, type TablesView } from './tables/draft';
import { WorkshopPainting } from './WorkshopHeader';
import { CountingTray } from './tables/CountingTray';
import { HideAndSeek } from './tables/HideAndSeek';
import { PythagoreGrid } from './tables/PythagoreGrid';
import { StepTable } from './tables/StepTable';

function Sentence({ cell }: { cell: [number, number] | null }) {
  return (
    <p className="tables-phrase min-h-[3.25rem] text-[1.15rem] leading-snug text-ink" role="status" aria-live="polite">
      {cell ? (
        <>
          <strong className="font-display tabular-nums">
            {cell[0]} × {cell[1]} = {cell[0] * cell[1]}
          </strong>
          {cell[0] !== cell[1] ? (
            <span className="block text-[0.95rem] text-ink-soft tabular-nums">
              {cell[1]} × {cell[0]} = {cell[0] * cell[1]} aussi : c’est la case cerclée.
            </span>
          ) : (
            <span className="block text-[0.95rem] text-ink-soft">Deux fois le même nombre : les jetons forment un carré.</span>
          )}
        </>
      ) : (
        <span className="text-ink-soft">Touche une case : sa ligne et sa colonne s’allument.</span>
      )}
    </p>
  );
}

export function TablesTool() {
  const { band } = useAgeUi();
  const [resumeGrid, setResumeGrid] = useState(false);
  const [draft, setDraft] = useToolDraft<TablesDraft>('tables/vue', INITIAL_TABLES_DRAFT, isTablesDraft);
  const update = (change: (prev: TablesDraft) => TablesDraft) => setDraft(change);

  return (
    <div data-tool-practice="" className="tables-atelier grid gap-3">
      <Segmented<TablesView>
        className="atelier-modes"
        label="Choisis une vue"
        value={draft.view}
        onChange={(view) => { setResumeGrid(false); update((prev) => ({ ...prev, view })); }}
        options={[
          { value: 'une', label: 'Une table', icon: <List /> },
          { value: 'cache', label: 'Cache-cache', icon: <Shuffle /> },
          { value: 'tableau', label: 'Le tableau', icon: <Grid3x3 /> },
        ]}
      />

      {draft.view === 'tableau' ? (
        <div className="tables-consulter">
          <Sentence cell={draft.selected} />
          <PythagoreGrid selected={draft.selected} onSelect={(selected) => update((prev) => ({ ...prev, selected }))} />
          <div className="tables-explication">
            {draft.selected ? (
              <CountingTray cell={draft.selected} onTurn={() => update(prev => ({
                ...prev, selected: prev.selected ? [prev.selected[1], prev.selected[0]] : null,
              }))} />
            ) : (
              <div className="tables-exemple">
                <WorkshopPainting tool="tables" thumbnail />
                <p>Pour trouver <strong>6 × 7</strong>, suis la ligne du 6 et la colonne du 7.</p>
                <p>À leur rencontre, tu trouveras le résultat.</p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {draft.view === 'une' && <StepTable draft={draft}
        onChoose={table => update(prev => ({ ...prev, table, factor: 1 }))}
        onMove={factor => update(prev => ({ ...prev, factor }))}
        onPractice={() => {
          setResumeGrid(true);
          update(prev => prev.hide && prev.hide.found.length + prev.hide.helped.length < prev.hide.hidden.length
            ? { ...prev, view: 'cache' }
            : newRound(prev, 'une', prev.table, COUNT_BY_BAND[band], true));
        }}
      />}

      {draft.view === 'cache' ? <HideAndSeek resumeGrid={resumeGrid} draft={draft} update={update} /> : null}
    </div>
  );
}
