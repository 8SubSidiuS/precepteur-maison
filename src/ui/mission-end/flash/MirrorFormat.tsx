'use client';

/**
 * Format 1 — « Le miroir inversé » : on retourne la situation (« Et si… ? ») et l'enfant
 * dit ce qui change. Visuel : un miroir vertical qui renvoie le titre de la mission à l'envers.
 */

import { Equal, FlipHorizontal2, TrendingDown, TrendingUp } from 'lucide-react';
import { NumberAttempt } from '../NumberAttempt';
import { isArithmetic } from '@/shared/agent/calculation-variants';
import { isEngineVariant } from '@/shared/agent/engine-variant';
import { useState, type ReactNode } from 'react';
import { Card, ReadAloudButton } from '@/ui/kit';
import { missionShortTitle } from '@/ui/missions';
import { useChoiceHotkeys } from '../shared';
import { AnswerButton } from './AnswerButton';
import type { FormatViewProps } from './types';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';

const TREND_ICON: Record<'up' | 'down' | 'same', ReactNode> = {
  up: <TrendingUp />,
  down: <TrendingDown />,
  same: <Equal />,
};

export function MirrorFormat({ mission, prompt, options, tried, locked, onAnswer, choicesShown, onShowChoices }: FormatViewProps & {choicesShown?:boolean;onShowChoices?:()=>void}) {
  const title = missionShortTitle(mission);
  const agent = mission.aidsSource === 'agent';
  const [choices,showChoices]=useState(!!choicesShown);
  const target=mission.flashValidation15s.transferStep;
  const correct=options.find(o=>o.isCorrect)?.text;
  const numeric=!choices && agent && target && isArithmetic(mission.steps[target-1]?.notion) && isEngineVariant(mission) && correct;
  useChoiceHotkeys(
    options.length,
    (index) => {
      const option = options[index];
      if (option && !tried.has(option.id)) onAnswer({ kind: 'option', optionId: option.id }, [option.id]);
    },
    !locked && !numeric
  );

  return (
    <Card tone="sea" className="overflow-hidden p-0">
      {/* Repère visuel avant / après sans texte renversé (confort dyslexie) : situation de départ → changement. */}
      {!agent && <div className="grid grid-cols-1 items-center gap-2 border-b border-cap/15 px-5 py-3.5 sm:grid-cols-[1fr_auto_1fr] sm:gap-3">
        <div className="min-w-0 rounded-lg bg-raised/75 px-3 py-1.5">
          <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-ink-soft">1 · Situation de départ</span>
          <p className="truncate font-display text-[1rem] text-ink">{title}</p>
        </div>
        <span className="mx-auto flex size-9 items-center justify-center rounded-full border border-cap/30 bg-raised text-cap shadow-soft">
          <FlipHorizontal2 className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 rounded-lg border border-dashed border-cap/40 bg-raised/55 px-3 py-1.5">
          <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-ink-soft">2 · On change un détail</span>
          <p className="truncate font-display text-[1rem] text-ink">Quel est l’effet sur le résultat ?</p>
        </div>
      </div>}

      <div className="flash-question space-y-5 p-5 sm:p-6">
        <div className="space-y-2">
          <p className="reading break-words text-[1.2rem] font-medium leading-snug text-ink"><ReadingPassage text={prompt} label="Consigne du défi" /></p>
          <ReadAloudButton autoRead={!locked && !tried.size} text={prompt} />
        </div>

        {numeric ? <NumberAttempt answer={numeric} disabled={locked} onChoices={()=>{onShowChoices?.();showChoices(true);}}
          onCheck={ok=>onAnswer({kind:ok?'right':'wrong'})}/> : <div role="group" aria-label="Les réponses possibles" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((option, index) => (
            <AnswerButton
              key={option.id}
              index={index}
              icon={option.trend ? TREND_ICON[option.trend] : undefined}
              label={option.text}
              tone="cap"
              tried={tried.has(option.id)}
              disabled={locked}
              onClick={() => onAnswer({ kind: 'option', optionId: option.id }, [option.id])}
            >
              <ReadingText text={option.text} />
            </AnswerButton>
          ))}
        </div>}
      </div>
    </Card>
  );
}
