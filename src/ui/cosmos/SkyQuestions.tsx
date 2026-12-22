'use client';

import { useState } from 'react';
import { useObservatoryNavigate } from './ObservatoryNavigation';
import type { ObservatoireEntryOrigin } from './entryOrigin';
import { earthExperiment, earthObservationHref, modelHref, type EarthExperiment } from './modelTopics';
import { QuestionPainting } from './QuestionPainting';
import { skyQuestionIds, skyQuestions } from './questionCatalogue';

interface Props {
  origin: ObservatoireEntryOrigin;
  current?: string;
  earth?: { instant: number; city: string };
  earthHref?: (view: EarthExperiment) => string;
  onEarthView?: (view: EarthExperiment) => void;
}

export function SkyQuestions({ origin, current, earth, earthHref, onEarthView }: Props) {
  const navigate = useObservatoryNavigate();
  const [expanded, setExpanded] = useState(false);
  const questions = skyQuestionIds.filter(id => id !== 'lunation-2026-05' && (id !== 'ciel-local' || current !== id));
  function link(id: keyof typeof skyQuestions) {
    const question = skyQuestions[id];
    const view = earthExperiment(id);
    const onEarth = id === 'crepuscule' || view !== null;
    let href = modelHref(origin, id);
    if (onEarth && earthHref) href = earthHref(view);
    else if (onEarth && earth) href = earthObservationHref(origin, earth.instant, earth.city, undefined, { zoom: 0, limb: 0, sky: false, view });
    return <a key={id} className="tap min-h-11" href={href} aria-current={current === id ? 'page' : undefined}
      onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        if (onEarth && onEarthView) {
          event.preventDefault();
          onEarthView(view);
        } else if (navigate) {
          event.preventDefault();
          navigate(new URL(event.currentTarget.href));
        }
      }}>
      <QuestionPainting subject={id} />
      <span>{question.label}{'date' in question && <small className="mt-1 block font-normal text-ink-soft">{question.date}</small>}</span>
    </a>;
  }
  return <nav id="activite-questions-du-ciel" tabIndex={-1} aria-label="Les questions du ciel" className="sky-questions cosmos-anchor">
    <h2>Les questions du ciel</h2>
    <div className="sky-question-grid">{questions.slice(0, 6).map(link)}</div>
    <details onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary className="tap min-h-11 flex items-center">{expanded ? 'Replier les autres questions' : `Voir les ${questions.length - 6} autres questions`}</summary>
      {expanded && <div className="sky-question-grid">{questions.slice(6).map(link)}</div>}
    </details>
  </nav>;
}
