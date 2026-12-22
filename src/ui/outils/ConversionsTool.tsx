'use client';

/**
 * Tableau de conversion — longueurs, masses, contenances et aires (la virgule glisse, les zéros se posent d'un clic),
 * durées en base 60, et « Résoudre un problème » en trois étages pour n'importe quel énoncé.
 * Valide la compétence 4.2 du Permis PC : trois conversions réussies ET un problème mené jusqu'à la phrase-réponse.
 */

import { Check, Clock, Ruler, Workflow } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Quantity } from '@/engines/numbers/statement';
import { Dots } from '@/ui/dojo/games/parts';
import { Celebrate, Chip, Segmented } from '@/ui/kit';
import { ConversionTable, type TableSeed } from './ConversionTable';
import { FunnelPanel, EMPTY_PROBLEM, isProblemDraft, type ProblemDraft } from './FunnelPanel';
import { conversionTargetOf } from './conversions/convertible';
import { DurationTool, type DurationSeed } from './conversions/DurationTool';
import { SkillBanner, useToolSkill } from './shared';
import { useToolInHomework } from './place';
import { useToolDraft } from './useToolDraft';

type View = 'tableau' | 'durees' | 'probleme';
const isView = (v: unknown): v is View => v === 'tableau' || v === 'durees' || v === 'probleme';

/** Ce qui compte pour la compétence 4.2, gardé d'une visite à l'autre. */
interface Succes {
  keys: string[];
  problem: boolean;
}
const NO_SUCCES: Succes = { keys: [], problem: false };
const isSucces = (v: unknown): v is Succes =>
  typeof v === 'object' && v !== null && Array.isArray((v as Succes).keys) && typeof (v as Succes).problem === 'boolean';

export const CONVERSIONS_NEEDED = 3;

/** Un mot court sur téléphone (les trois choix tiennent sur une ligne), le nom complet ailleurs. */
function ShortLabel({ short, long }: { short: string; long: string }) {
  return (
    <>
      <span className="sm:hidden" aria-hidden="true">
        {short}
      </span>
      <span className="hidden sm:inline">{long}</span>
      <span className="sr-only sm:hidden">{long}</span>
    </>
  );
}

export function ConversionsTool() {
  const skill = useToolSkill('dojo-4-2');
  const inHomework = useToolInHomework();
  const [view, setView] = useToolDraft<View>('conversions/vue', 'tableau', isView);
  const [succes, setSucces] = useToolDraft<Succes>('conversions/succes', NO_SUCCES, isSucces);
  const [problem, setProblem] = useToolDraft<ProblemDraft>('conversions/probleme', EMPTY_PROBLEM, isProblemDraft);
  const [tableSeed, setTableSeed] = useState<TableSeed | null>(null);
  const [durationSeed, setDurationSeed] = useState<DurationSeed | null>(null);
  // Le nombre vient du problème (la donnée qu'elle convertit) : le tableau propose alors de le rapporter une fois converti.
  const [converted, setConverted] = useState<{ id: string; numberText: string; unit: string } | null>(null);
  const fromProblem = converted !== null;

  const onConversion = useCallback(
    (key: string) => setSucces((s) => (s.keys.includes(key) ? s : { ...s, keys: [...s.keys, key] })),
    [setSucces]
  );
  const onSolved = useCallback(() => setSucces((s) => (s.problem ? s : { ...s, problem: true })), [setSucces]);
  // Un nombre rapporté du problème n'est posé qu'une fois : en revenant sur l'onglet, elle retrouve SON travail.
  const tableSeedUsed = useCallback(() => setTableSeed(null), []);
  const durationSeedUsed = useCallback(() => setDurationSeed(null), []);

  useEffect(() => {
    if (succes.keys.length >= CONVERSIONS_NEEDED && succes.problem) skill.complete();
  }, [succes, skill]);

  const onConvert = (q: Quantity) => {
    const target = conversionTargetOf(q.unit);
    if (!target) return;
    const nonce = Date.now();
    if (target.kind === 'durees') {
      setDurationSeed({ nonce, value: q.numberText, unit: target.unit });
      setConverted({ id: q.id, numberText: q.numberText, unit: target.unit });
      setView('durees');
      return;
    }
    setTableSeed({ nonce, value: q.numberText, system: target.system, unit: target.unit });
    setConverted({ id: q.id, numberText: q.numberText, unit: target.unit });
    setView('tableau');
  };

  /**
   * `source` : le nombre et l'unité qu'elle vient de convertir. Quand c'est la donnée qu'elle avait choisi de convertir, le
   * nombre converti la REMPLACE dans ce qu'elle garde (375 cm devient 3,75 m) : sinon les deux restaient gardées et « Pas
   * toutes dans la même unité » continuait de s'afficher. La donnée de départ reste dans la liste. Une autre conversion
   * (un autre nombre tapé dans le tableau) n'enlève rien.
   */
  const onKeep = (numberText: string, unit: string, source?: { numberText: string; unit: string }) => {
    const id = `manuel-${Date.now().toString(36)}`;
    const replaced = converted && source && source.numberText === converted.numberText && source.unit === converted.unit ? converted.id : null;
    setProblem((p) => ({
      ...p,
      extras: [...p.extras, { id, numberText, unit }],
      kept: [...p.kept.filter((keptId) => keptId !== replaced), id],
      stage: 1,
    }));
    setConverted(null);
    setView('probleme');
  };

  return (
    <div data-tool-practice={view === 'tableau' ? undefined : ''} className="space-y-5">
      <Segmented<View>
        className="atelier-modes"
        label="Choisis un outil"
        value={view}
        onChange={setView}
        options={[
          { value: 'tableau', label: <ShortLabel short="Tableau" long="Le tableau" />, icon: <Ruler /> },
          { value: 'durees', label: <ShortLabel short="Durées" long="Les durées" />, icon: <Clock /> },
          { value: 'probleme', label: <ShortLabel short="Problème" long="Résoudre un problème" />, icon: <Workflow /> },
        ]}
      />

      {view === 'tableau' ? (
        <ConversionTable seed={tableSeed} onSeedUsed={tableSeedUsed} onSuccess={onConversion} onKeep={fromProblem ? onKeep : undefined} />
      ) : view === 'durees' ? (
        <DurationTool seed={durationSeed} onSeedUsed={durationSeedUsed} onSuccess={onConversion} onKeep={fromProblem ? onKeep : undefined} />
      ) : (
        <FunnelPanel draft={problem} setDraft={setProblem} onSolved={onSolved} onConvert={onConvert} />
      )}

      {skill.done || inHomework ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-bg-deep/40 px-4 py-3">
          <p className="text-ink-soft">Pour ton Permis PC, réussis {CONVERSIONS_NEEDED} conversions et 1 problème.</p>
          <Dots done={Math.min(succes.keys.length, CONVERSIONS_NEEDED)} total={CONVERSIONS_NEEDED} label="Conversions réussies" />
          <Chip tone={succes.problem ? 'kelp' : 'plain'} icon={succes.problem ? <Check /> : undefined} wrap>
            {succes.problem ? 'Un problème résolu' : 'Un problème à résoudre'}
          </Chip>
        </div>
      )}
      <SkillBanner skillId="dojo-4-2" earned={skill.earned} />
      <Celebrate show={skill.celebrating} message="Défi réussi" onDone={skill.stop} />
    </div>
  );
}
