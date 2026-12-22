'use client';

/**
 * Trousse de géométrie : une vraie feuille à instruments (règle, équerre, compas, rapporteur) où l'on refait
 * son exercice du cahier. La feuille libre est le mode par défaut. Le bouton « Défi du permis » ouvre deux
 * constructions guidées, avec les mêmes instruments, qui valident ensemble la compétence 4.3 du Permis PC.
 * Tout le travail se trouve dans `geometrie/` ; la géométrie elle-même, dans `@/engines/geometry`.
 */

import { Check, FilePenLine, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, Celebrate, Chip } from '@/ui/kit';
import { DEFIS, type DefiId } from './geometrie/defis-spec';
import { Feuille } from './geometrie/Feuille';
import { SkillBanner, useToolSkill } from './shared';
import { useToolInHomework } from './place';
import { useToolDraft } from './useToolDraft';

type Mode = 'libre' | DefiId;
type Solved = Record<DefiId, boolean>;

const isMode = (v: unknown): v is Mode => v === 'libre' || v === 'perp' || v === 'isocele';
const isSolved = (v: unknown): v is Solved =>
  typeof v === 'object' && v !== null && typeof (v as Solved).perp === 'boolean' && typeof (v as Solved).isocele === 'boolean';
const NONE_SOLVED: Solved = { perp: false, isocele: false };

export function GeometryTool() {
  const skill = useToolSkill('dojo-4-3');
  const inHomework = useToolInHomework();
  const { complete } = skill;
  const [mode, setMode] = useToolDraft<Mode>('geometrie/mode', 'libre', isMode);
  const [solved, setSolved] = useToolDraft<Solved>('geometrie/defis', NONE_SOLVED, isSolved);
  const [choosing, setChoosing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  /** Le bouton qui avait le focus vient de disparaître avec le panneau des défis : le focus va sur « Défi du permis », ou sur l'énoncé choisi. */
  const focusAfter = useRef<'trigger' | 'defi' | null>(null);

  // La compétence 4.3 est validée quand les deux constructions sont vérifiées, chacune sur sa propre feuille.
  useEffect(() => {
    if (solved.perp && solved.isocele) complete();
  }, [solved, complete]);

  const defiMode = mode === 'libre' ? null : DEFIS[mode];
  const open = (next: Mode) => {
    if (choosing && next !== 'libre') focusAfter.current = 'defi';
    setMode(next);
    setChoosing(false);
  };

  useEffect(() => {
    const wanted = focusAfter.current;
    if (!wanted) return;
    focusAfter.current = null;
    if (wanted === 'trigger') trigger.current?.focus();
    else root.current?.querySelector<HTMLElement>('[data-defi-panel]')?.focus();
  });

  return (
    <div ref={root} className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {defiMode ? <h2 className="text-[1.15rem] text-ink">{defiMode.title}</h2> :
          <div className="flex flex-wrap gap-2" aria-label="Défis du permis réussis">
            {solved.perp && <Chip tone="kelp" icon={<Check />}>Perpendiculaire</Chip>}
            {solved.isocele && <Chip tone="kelp" icon={<Check />}>Triangle isocèle</Chip>}
          </div>}
        {mode === 'libre' ? inHomework ? null : (
          <Button ref={trigger} variant="soft" size="sm" icon={<Trophy />} aria-expanded={choosing} onClick={() => setChoosing((c) => !c)}>
            Défi du permis
          </Button>
        ) : (
          <Button ref={trigger} variant="secondary" size="sm" icon={<FilePenLine />} onClick={() => open('libre')}>
            Ma feuille libre
          </Button>
        )}
      </div>

      {choosing ? (
        <Card tone="sea" className="space-y-3 p-4" as="section" aria-label="Choisis un défi">
          <p className="font-medium text-ink">Choisis une figure. Je te guiderai étape par étape.</p>
          <div className="flex flex-wrap gap-3">
            {(Object.values(DEFIS)).map((d, i) => (
              <Button key={d.id} variant="secondary" icon={solved[d.id] ? <Check /> : undefined} onClick={() => open(d.id)}>
                Défi {i + 1} : {d.title.toLowerCase()}
              </Button>
            ))}
            <Button
              variant="ghost"
              onClick={() => {
                focusAfter.current = 'trigger';
                setChoosing(false);
              }}
            >
              Je reste sur ma feuille
            </Button>
          </div>
        </Card>
      ) : null}

      <Feuille
        key={mode}
        draftKey={defiMode ? `geometrie/defi-${defiMode.id}` : 'geometrie/feuille'}
        defi={defiMode ?? undefined}
        defiSolved={defiMode ? solved[defiMode.id] : false}
        onDefiSolved={() => {
          if (!defiMode || solved[defiMode.id]) return;
          setSolved((s) => ({ ...s, [defiMode.id]: true }));
        }}
      />

      <SkillBanner skillId="dojo-4-3" earned={skill.earned} />
      <Celebrate show={skill.celebrating} message="Défi réussi" onDone={skill.stop} />
    </div>
  );
}
