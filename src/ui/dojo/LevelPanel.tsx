'use client';

import { ArrowRight, Eye } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { LevelMedal } from '@/ui/illustrations/dojo/emblemes';
import { toneColor } from '@/ui/illustrations/dojo/progress';
import { Button, ButtonLink, Card, Chip, Meter } from '@/ui/kit';
import { LEVEL_GOALS, levelName, levelTone, pickByAge, TOOL_HREF, type LevelView, type SkillView } from './curriculum';
import { SkillMedal } from './medals';
import { TracksAttempt } from './TracksAttempt';
import { useAppleKeyboard } from './useAppleKeyboard';

function SkillRow({ skill }: { skill: SkillView }) {
  const { band } = useAgeUi();
  const apple = useAppleKeyboard();
  const isTool = Boolean(skill.text.tool);
  const href = skill.text.tool ? TOOL_HREF[skill.text.tool] : `/dojo/${skill.skillId}`;
  // Une compétence de la boîte à outils réussie avant l'ouverture de son niveau est acquise (le total la compte) : la fiche ne dit jamais
  // « Bientôt » à côté de « Réussi » (B-04). L'outil est ouvert à tout moment : le lien « Ouvrir l'outil » reste proposé.
  const reachable = skill.playable || (skill.done && isTool);
  return (
    <li data-skill={skill.skillId}>
      <Card
        tone={skill.done ? 'kelp' : skill.isNext ? 'tinted' : 'plain'}
        className={cn('flex flex-wrap items-center gap-4 p-4', !reachable && !skill.done && 'opacity-75')}
      >
        <SkillMedal skillId={skill.skillId} level={skill.level} done={skill.done} size={band === 'explorateur' ? 64 : 52} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 tabIndex={-1} className="scroll-mt-2 text-[1.1rem] text-ink">{skill.text.title}</h3>
            {skill.isNext ? <Chip tone="accent">Prochain</Chip> : null}
            {skill.done ? <Chip tone="kelp">Réussi</Chip> : null}
          </div>
          <p className="reading text-[0.95rem] text-ink-soft">{pickByAge((apple && skill.text.instructionMac) || skill.text.instruction, band)}</p>
        </div>
        <div className="shrink-0">
          {reachable ? (
            <TracksAttempt skillId={skill.skillId}>
              <ButtonLink
                href={href}
                variant={skill.isNext ? 'soft' : skill.done ? 'ghost' : 'secondary'}
                iconRight={<ArrowRight />}
                ariaLabel={`${skill.done ? 'Rejouer' : isTool ? 'Ouvrir l’outil' : 'Jouer'} : ${skill.text.title}`}
              >
                {skill.done ? 'Rejouer' : isTool ? 'Ouvrir l’outil' : 'Jouer'}
              </ButtonLink>
            </TracksAttempt>
          ) : skill.done ? null : (
            <Chip tone="plain">Bientôt</Chip>
          )}
        </div>
      </Card>
    </li>
  );
}

/**
 * Le détail du niveau choisi sur la carte. Quand le niveau n'est pas encore ouvert, c'est
 * « le prochain niveau » : on montre ce qu'on y fera, sans rien verrouiller de façon punitive.
 * Son médaillon est celui de la carte (l'objet peint du niveau, dans la brume tant qu'il est fermé : jamais un drapeau, K5) et son nom est
 * celui de tous les enfants (K1).
 */
export function LevelPanel({ level, isNextDestination }: { level: LevelView; isNextDestination: boolean }) {
  const { band, maxChoices } = useAgeUi();
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const name = levelName(level.level);
  // Le compteur se montre dès qu'une compétence du niveau est acquise, même si le niveau n'est pas ouvert : le total « N / 17 » la compte.
  const showCount = level.unlocked || level.done > 0;

  // Au plus `maxChoices` compétences à la fois (3 / 4 / 5 selon l'âge) : la prochaine passe toujours en premier.
  const { visible, hidden } = useMemo(() => {
    if (expanded || level.skills.length <= maxChoices) return { visible: level.skills, hidden: 0 };
    const ranked = [...level.skills].sort((a, b) => Number(b.isNext) - Number(a.isNext) || Number(a.done) - Number(b.done));
    const keep = new Set(ranked.slice(0, maxChoices).map((s) => s.skillId));
    return { visible: level.skills.filter((s) => keep.has(s.skillId)), hidden: level.skills.length - maxChoices };
  }, [expanded, level.skills, maxChoices]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <LevelMedal
          level={level.level}
          state={level.complete && level.unlocked ? 'done' : level.unlocked ? 'open' : isNextDestination ? 'next' : 'far'}
          color={toneColor(levelTone(level.level))}
          className="h-14 w-[4.9rem] shrink-0"
        />
        <div className="min-w-0 flex-[1_1_11rem] [overflow-wrap:anywhere]">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            {level.unlocked ? `Niveau ${level.level}` : isNextDestination ? `Niveau ${level.level} · le prochain à ouvrir` : `Niveau ${level.level} · plus loin sur la route`}
          </p>
          <h2 id="niveau-titre" tabIndex={-1} className="scroll-mt-2 text-[1.5rem] text-ink">
            {name}
          </h2>
          <p className="reading text-ink-soft">{pickByAge(LEVEL_GOALS[level.level], band)}</p>
        </div>
        {showCount ? (
          <div className="w-40 space-y-1.5">
            <p className="text-right text-[0.88rem] font-medium text-ink">
              {level.done} / {level.total}
            </p>
            <Meter value={level.done} max={level.total} tone="kelp" label={`Niveau ${level.level} : défis réussis`} />
          </div>
        ) : null}
      </div>
      <a href={`#dojo-niveau-${level.level}`} className="tap inline-flex items-center rounded-btn text-sm font-semibold text-ink-soft underline underline-offset-4">
        Choisir un autre niveau
      </a>

      {!level.unlocked ? (
        <Card tone="sea" className="flex items-center gap-3 p-4">
          <Eye className="size-5 shrink-0 text-cap" aria-hidden="true" />
          <p className="text-ink">
            {isNextDestination
              ? `Termine le niveau ${level.level - 1} pour ouvrir celui-ci.`
              : 'Pour ouvrir ce niveau, termine les niveaux précédents.'}
          </p>
        </Card>
      ) : null}

      <ul ref={list} className="grid gap-3 md:grid-cols-2" aria-label={`Les défis du niveau ${level.level}`}>
        {visible.map((skill) => (
          <SkillRow key={skill.skillId} skill={skill} />
        ))}
      </ul>
      {hidden > 0 ? (
        <Button variant="ghost" onClick={() => {
          const firstNew = level.skills.find(skill => !visible.includes(skill));
          setExpanded(true);
          requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-skill="${firstNew?.skillId}"] h3`)?.focus());
        }}>
          Voir {hidden === 1 ? 'l’autre défi' : `les ${hidden} autres`}
        </Button>
      ) : null}
    </div>
  );
}
