import { cn } from '@/ui/cn';
import type { RouteStep } from '@/ui/kit';

export type MissionPhase = 'intro' | 'steps' | 'flash' | 'output' | 'arrival';

export function MissionTimeline({ phase, stepIndex, steps, hasFlash, hasOutput }: {
  phase: MissionPhase;
  stepIndex: number;
  steps: Array<RouteStep & { action: string }>;
  hasFlash: boolean;
  hasOutput: boolean;
}) {
  const plan: Array<{ id: string; label: string; completed?: boolean }> = [
    { id: 'intro', label: 'Présentation du devoir' },
    ...steps.map((step, index) => ({
      id: `step-${index}`,
      label: `Étape ${index + 1} sur ${steps.length}${step.action ? ` : ${step.action}` : ''}`,
      completed: step.status === 'done',
    })),
    ...(hasFlash ? [{ id: 'flash', label: 'Défi Flash' }] : []),
    ...(hasOutput ? [{ id: 'output', label: 'Correction du devoir' }] : []),
    { id: 'arrival', label: 'Fin du devoir' },
  ];
  const currentId = phase === 'steps' ? `step-${stepIndex}` : phase;
  const currentIndex = plan.findIndex((entry) => entry.id === currentId);

  return (
    <details open={phase === 'intro'} className="mb-4 rounded-card border border-line bg-surface px-3">
      <summary className="min-h-11 cursor-pointer py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-accent">
        Déroulé du devoir <span className="font-normal text-ink-soft">· {plan[currentIndex]?.label}</span>
      </summary>
      <ol role="list" aria-label="Déroulé du devoir" className="space-y-1 border-t border-line py-2.5 text-sm">
        {plan.map(({ id, label, completed }, index) => (
          <li key={id} aria-current={index === currentIndex ? 'step' : undefined}
            className={cn('break-words', index === currentIndex ? 'font-semibold text-ink' : 'text-ink-soft')}>
            {label} <span className="text-ink-soft">· {index === currentIndex ? 'maintenant' : (completed ?? index < currentIndex) ? 'fait' : 'à venir'}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
