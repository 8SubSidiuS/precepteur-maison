'use client';

/**
 * Garder les résultats à portée de main. Une réponse libre enregistrée peut encore être fausse.
 * L'enfant n'a jamais à les retenir de tête (mémoire de travail libérée).
 */

import { ChevronDown } from 'lucide-react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { Eyebrow } from '@/ui/kit';
import { completedMedium } from './visualResults';
import { parseFinding } from './text';

export function Findings({
  mission,
  completed,
  beforeStepNumber,
}: {
  mission: SlicedHomeworkMission;
  completed: Record<number, string>;
  /** On n'épingle que les étapes qui précèdent celle-ci. */
  beforeStepNumber: number;
}) {
  const items = mission.steps
    .filter((step) => step.stepNumber < beforeStepNumber && completed[step.stepNumber])
    .filter((step) => mission.aidsSource !== 'agent' || !completedMedium(step, completed[step.stepNumber]))
    .map((step) => ({
      step,
      ...(mission.aidsSource === 'agent'
        ? { label: completed[step.stepNumber].replace(/^\s*\d+\s*(?:\)\s*|\.\s+)/u, '').trim(), value: null }
        : parseFinding(completed[step.stepNumber])),
    }));
  if (items.length === 0) return null;

  const heading = items.length === 1 ? 'Ma réponse précédente' : 'Mes réponses précédentes';
  if (mission.aidsSource === 'agent') {
    const answers = (
      <ol className="space-y-1.5">
        {items.map(({ step, label }) => (
          <li key={step.stepNumber} className="flex items-baseline gap-2">
            <span className="min-w-6 rounded-full bg-cap-soft text-center text-sm font-semibold">{step.stepNumber}</span>
            <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{label}</span>
          </li>
        ))}
      </ol>
    );
    // Une seule réponse brève peut rester sous les yeux. Avec deux phrases
    // ou plus, ne pas faire relire les essais avant chaque nouvelle consigne.
    return items.length > 1 || items[0].label.length > 48 || items[0].label.includes('\n') ? (
      <details key={beforeStepNumber} className="child-options relative z-10">
        <summary>{items.length === 1 ? heading : `${heading} (${items.length})`}</summary>
        {answers}
      </details>
    ) : (
      <section aria-label={heading} className="relative z-10 space-y-1 text-[0.94rem]">
        <Eyebrow>{heading}</Eyebrow>
        {answers}
      </section>
    );
  }

  // Ne pas avoir à retenir le dernier résultat pour continuer. Les calculs
  // complets restent disponibles sans déduire une valeur des réponses libres.
  const last = items[items.length - 1];
  const result = last.value && last.value.length <= 20 ? last.value : null;
  return (
    <details key={beforeStepNumber} className="group relative z-10 rounded-btn bg-kelp-soft px-3 text-ink">
      <summary className="tap flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
        <span>{heading}</span>
        {result && <strong className="min-w-0 [overflow-wrap:anywhere]">
          {items.length > 1 && <span className="font-normal">Étape {last.step.stepNumber} · </span>}{result}
        </strong>}
        <ChevronDown className="ml-auto size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ol className="space-y-2 pb-3 text-[0.94rem]">
        {items.map(({ step }) => (
          <li key={step.stepNumber} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {completed[step.stepNumber]}
          </li>
        ))}
      </ol>
    </details>
  );
}
