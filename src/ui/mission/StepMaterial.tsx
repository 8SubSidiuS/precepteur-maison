'use client';

import { routeDrawing } from '@/engines/lesson-visual/route-drawing';
import { InlineSvgFigure } from '@/ui/lecons/InlineSvgFigure';
import { useState } from 'react';
import { BookOpen, FileQuestion } from 'lucide-react';
import type { StepMaterialReport } from '@/shared/agent/homework-material';
import { materialNames } from '@/shared/agent/material-types';
import type { RouteFigure } from '@/shared/agent/route-figure';

function RouteSketch({ figure }: { figure: RouteFigure }) {
  const { points: [a, k, b], axis, givenLeg, length, otherLength } = figure;
  const [focus, setFocus] = useState(-1);
  const legs = [a + ' → ' + k, k + ' → ' + b];
  const description = [
    `Trajet de ${a} à ${b} en passant par ${k}.`,
    !figure.direct && `${k} est sur la médiatrice${axis ? ' ' + axis : ''} de [${a}${b}].`,
    `${k}${givenLeg ? b : a} mesure ${length}.`,
    otherLength && `${k}${givenLeg ? a : b} mesure ${otherLength}.`,
    focus >= 0 && 'Portion en évidence : ' + legs[focus] + '.',
  ].filter(Boolean).join(' ');
  return <figure className="mx-auto max-w-lg rounded-card border border-line bg-raised p-3 max-[360px]:p-2">
    <figcaption className="flex flex-wrap items-baseline justify-between gap-x-2">
      <strong>Le trajet {a} → {k} → {b}</strong>
      <span className="text-sm text-ink-soft">Schéma non à l’échelle</span>
    </figcaption>
    <InlineSvgFigure svg={routeDrawing(figure, focus)} description={description} className="my-2" />
    <div role="group" aria-label="Suivre le trajet" className="flex gap-1.5 print:hidden">
      {['Tout le trajet', ...legs].map((label, i) => <button type="button" key={label} aria-label={label} aria-pressed={focus === i - 1}
        onClick={() => setFocus(i - 1)} className="min-h-11 flex-auto rounded-btn border border-line px-2 text-sm font-bold max-[420px]:px-1 text-ink aria-pressed:border-accent aria-pressed:bg-cap-soft aria-pressed:ring-1 aria-pressed:ring-accent">
        {i === 0 ? <><span className="max-[420px]:hidden">{label}</span><span className="min-[421px]:hidden">Tout</span></> : label}
      </button>)}
    </div>
  </figure>;
}

export function StepMaterial({ report, parent = false }: { report?: StepMaterialReport; parent?: boolean }) {
  if (!report) return null;
  const { figure, paper, missing, issues } = report;
  return <>
    {figure && <RouteSketch figure={figure} key={JSON.stringify(figure)} />}
    {paper && <p className="flex items-start gap-3 rounded-btn border border-line bg-raised p-3">
      <BookOpen className="mt-1 shrink-0" aria-hidden /><span><strong>Sur papier</strong><br />{paper[0].toLocaleUpperCase('fr') + paper.slice(1)}</span>
    </p>}
    {!!issues.length && <div className="flex items-start gap-3 rounded-btn border border-line bg-cap-soft p-3">
      <FileQuestion className="mt-1 shrink-0" aria-hidden />
      {parent ? <div><strong>À compléter avant l’envoi</strong>{issues.map((issue, i) => <p key={i}>{issue}</p>)}</div>
        : report.geometry_issue === 'measurements' ? <p>Les mesures ne vont pas ensemble. Demande à un adulte de vérifier l’énoncé avec toi.</p>
        : report.geometry_issue === 'scale' ? <p>La taille du dessin change selon l’écran. Demande la figure sur papier avant de mesurer avec ta règle.</p>
        : <p>Pour cette question, il te faut {missing.length ? missing.map(kind => materialNames[kind]).join(' et ') : 'le document indiqué'}.
          {' '}Si tu ne le trouves pas sur ta fiche, demande-le à un adulte. Tu n’as rien à deviner.</p>}
    </div>}
  </>;
}
