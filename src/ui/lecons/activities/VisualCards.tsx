'use client';

import { useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { cardChoices, graphicDescription, type VisualCards, type VisualCard } from '@/engines/lesson-visual/activities/visual-cards';
import { acceptedLabels, bandChoice } from '@/engines/lesson-visual/activities/fraction-cards';
import { graphicDrawing } from '@/engines/lesson-visual/activities/card-drawing';
import { InlineSvgFigure } from '../InlineSvgFigure';
import { useStudyState } from '../useStudyState';

export function Graphic({ graphic }: { graphic: NonNullable<VisualCard['graphic']> }) {
  return (
    <div className="space-y-2 text-center">
      <InlineSvgFigure
        svg={graphicDrawing(graphic)}
        description={graphicDescription(graphic)}
        className={graphic.type === 'clock' ? 'mx-auto max-w-[14rem]' : 'mx-auto max-w-[25rem]'}
      />
      {graphic.type === 'rhythm' && <p className="text-sm text-ink-soft">Rond plein = frappe · Rond vide = silence</p>}
      {graphic.type === 'route' && (
        <p className="flex flex-wrap justify-center gap-x-4 text-sm">
          <span><span className="text-[#db7828]" aria-hidden="true">●</span> Départ</span>
          <span><span className="text-[#183951]" aria-hidden="true">●</span> Arrivée</span>
        </p>
      )}
    </div>
  );
}

export function Clue({ card }: { card: VisualCard }) {
  const { clue, focus, graphic } = card;
  const [before, after] = focus ? clue.split(focus) : [clue];
  return (
    <div className="space-y-3 text-center">
      <p className="font-display text-lg font-semibold leading-relaxed">
        {before}{focus && <mark className="rounded bg-accent-soft text-ink underline decoration-accent decoration-2 underline-offset-4">{focus}</mark>}{after}
      </p>
      {focus && <span className="sr-only">Passage souligné : {focus}</span>}
      {graphic && <Graphic graphic={graphic} />}
    </div>
  );
}

function Explanation({ card, equivalents = [] }: { card: VisualCard; equivalents?: string[] }) {
  return (
    <div className="space-y-1 rounded-btn bg-kelp-soft p-3 text-ink">
      <strong className="font-display">{[...equivalents, card.label].join(' = ')}</strong>
      <p>{card.explanation}</p>
    </div>
  );
}

export function IllustratedLesson({ activity }: { activity: VisualCards }) {
  return (
    <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3 [overflow-wrap:anywhere]">
      {activity.cards.map((card, index) => (
        <li key={index} className="flex flex-col justify-between gap-4 rounded-card border border-line bg-raised p-3">
          <Clue card={card} />
          <Explanation card={card} />
        </li>
      ))}
    </ol>
  );
}

type Progress = { index: number; solved: boolean; version: number };

// Invalidate the bookmark when the author edits this exercise. Never store the answers.
export function versionOf(activity: VisualCards) {
  let hash = 0;
  for (const c of JSON.stringify(activity)) hash = (Math.imul(31, hash) + c.codePointAt(0)!) | 0;
  return hash;
}

export function CardPractice({ activity, instruction, workKey, onAttempt }: {
  activity: VisualCards; instruction: string; workKey?: string; onAttempt?: () => void;
}) {
  const total = activity.cards.length;
  const initial = { index: 0, solved: false, version: versionOf(activity) };
  const [progress, update] = useStudyState(workKey, 'fiches', initial, (value): value is Progress => {
    const p = value as Partial<Progress> | null;
    return p?.version === initial.version && typeof p.solved === 'boolean' &&
      typeof p.index === 'number' && Number.isInteger(p.index) && p.index >= 0 && p.index < total;
  });
  const [retry, setRetry] = useState('');
  const title = useRef<HTMLParagraphElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const { index, solved } = progress;
  const card = activity.cards[index];
  const last = index + 1 === total;
  const choices = cardChoices(activity);
  const equivalents = solved ? acceptedLabels(card, choices, instruction).filter(label => label !== card.label) : [];
  function choose(label: string) {
    onAttempt?.();
    const result = bandChoice(card, label, instruction);
    if (result === 'retry' || result === 'form') {
      setRetry(result === 'form'
        ? 'C’est la même quantité. Relis la consigne pour choisir l’écriture demandée.'
        : '« ' + label + ' » ne convient pas ici. Observe encore et essaie une autre étiquette.');
      return;
    }
    setRetry('');
    update({ ...progress, solved: true });
    requestAnimationFrame(() => next.current?.focus({ preventScroll: true }));
  }
  return (
    <div className="mx-auto max-w-xl space-y-4 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-3">
        <p tabIndex={-1} ref={title} className="font-display font-semibold">
          {solved && last ? 'Toutes les fiches sont réussies !' : 'Fiche ' + (index + 1) + ' sur ' + total}
        </p>
        <div className="flex shrink-0 gap-1" aria-hidden="true">
          {activity.cards.map((_, i) => <span key={i} className={'h-2 w-3 rounded-full ' +
            (i < index || (i === index && solved) ? 'bg-accent' : i === index ? 'border-2 border-accent' : 'bg-line')} />)}
        </div>
      </div>
      <div className="rounded-card border border-line bg-raised p-3"><Clue card={card} /></div>
      {!solved && (
        <div role="group" aria-label="Choisis une étiquette" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
          {choices.map(label => (
            <Button key={label} className="min-w-0 whitespace-normal py-2" onClick={() => choose(label)}>{label}</Button>
          ))}
        </div>
      )}
      <div role="status" aria-atomic="true" className="min-h-12">
        {solved ? <Explanation card={card} equivalents={equivalents} /> : retry &&
          <p className="text-ink-soft">{retry}</p>}
      </div>
      {solved && <Button ref={next} variant={last ? 'secondary' : 'primary'} block onClick={() => {
        update({ ...initial, index: last ? 0 : index + 1 });
        requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
      }}>{last ? 'Recommencer' : 'Fiche suivante'}</Button>}
    </div>
  );
}
