'use client';

import type { ReactNode } from 'react';
import type { RevisitSituation } from '@/shared/agent/discovery';
import { ReadAloudButton } from '@/ui/kit';
import { BarDiagram } from './BarDiagram';
import { Rectangle } from './Demonstration';
import { ExampleText } from './Distinguish';

// En gros caractères, donner la priorité à l’aide demandée si la question
// et son dessin ne tiennent pas ensemble dans la fenêtre du rappel.
export function revealHint(panel: HTMLElement, clue: HTMLElement) {
  // Sur un petit écran, le défilement passe du contenu au cadre de la fenêtre.
  let available = window.innerHeight;
  for (let box = panel.parentElement; box; box = box.parentElement) {
    const css = getComputedStyle(box);
    if (!box.clientHeight || !['auto', 'scroll'].includes(css.overflowY)) continue;
    const padding = (parseFloat(css.scrollPaddingTop) || 0) + (parseFloat(css.scrollPaddingBottom) || 0);
    available = Math.min(available, box.clientHeight - padding);
  }
  const target = panel.getBoundingClientRect().height <= available ? panel : clue;
  target.scrollIntoView?.({
    block: target.getBoundingClientRect().height > available ? 'start' : 'nearest',
    behavior: 'instant',
  });
}

// Garder chaque mesure sur une ligne sans modifier le contenu publié ou lu.
const joinUnits = (s: string) =>
  s.replace(/(\d) (?=(?:cm|km|m|g|kg|mL|cL|L|s|secondes?|min)\b)/gu, '$1\u00a0');

export function RecallQuestion({ question, clue }: { question: string; clue?: RevisitSituation }) {
  const text = joinUnits(question);
  if (!clue?.hint_focus || question !== clue.question) return text;
  return <ExampleText item={{ text, focus: joinUnits(clue.hint_focus) }} />;
}

export function RecallHint({
  card,
  spoken = true,
  children,
}: {
  card: RevisitSituation;
  spoken?: boolean;
  children?: ReactNode;
}) {
  if (!card.hint) return null;
  const figure = card.hint_focus ? card.demonstration : undefined;
  return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      {card.hint_focus && (
        <span className="sr-only">Mots soulignés dans la question · {card.hint_focus}</span>
      )}
      <p className="reading">{card.hint}</p>
      {figure?.type === 'bars' && <BarDiagram data={figure} />}
      {figure?.type === 'perimeter' && (
        <div className="mx-auto max-w-[19rem]">
          <Rectangle figure={figure} />
        </div>
      )}
      {spoken && (
        <div className="flex flex-wrap items-center gap-2">
          <ReadAloudButton text={card.hint} label="Lire l’indice" />
          {children}
        </div>
      )}
    </div>
  );
}
