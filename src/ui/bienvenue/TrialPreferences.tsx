'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { TRIAL_LABELS, TRIAL_SKILLS, type TrialSkill } from '@/engines/learning/welcome-trials';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Sheet } from '@/ui/kit';
import { TrialExercise } from './TrialExercise';
import { trialLevel } from './trialItems';

/** Aussi accessible aux enfants qui avaient terminé la rencontre avant l'arrivée des essais, replié contextuellement en bas de Mon confort. */
export function TrialPreferences() {
  const trials = usePrecepteurStore(s => s.welcomeTrials);
  const setCue = usePrecepteurStore(s => s.setWelcomeCue);
  const record = usePrecepteurStore(s => s.recordWelcomeTrial);
  const grade = usePrecepteurStore(s => s.gradeLevel);
  const age = useProfileStore(s => s.age);
  const [open, setOpen] = useState<TrialSkill | null>(null);
  const level = trialLevel(grade, age);
  return (
    <>
      <details className="group rounded-card border border-line/70 bg-surface">
        <summary className="tap flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-card px-5 py-3 font-display text-[1.05rem] text-ink hover:bg-ink/5 [&::-webkit-details-marker]:hidden">
          <span>Les aides pour mes devoirs</span>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-ink-soft transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-line/50 px-5 py-4">
          <p className="text-[0.9rem] text-ink-soft">
            Essaie une aide. Tu peux ensuite la cocher pour la garder ou la décocher pour l’enlever.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {TRIAL_SKILLS.map(skill => {
              const trial = trials[skill];
              if (!trial) return <Button key={skill} variant="secondary" onClick={() => setOpen(skill)}>
                Essayer · {TRIAL_LABELS[skill].task}
              </Button>;
              return <label key={skill} className="tap flex min-h-12 w-full cursor-pointer items-center gap-3">
                <input type="checkbox" checked={trial.useCue} onChange={event => setCue(skill, event.target.checked)} className="size-5 shrink-0 accent-[var(--c-accent)]" />
                {TRIAL_LABELS[skill].cue}
              </label>;
            })}
          </div>
        </div>
      </details>
      {open && <Sheet open onClose={() => setOpen(null)} title={TRIAL_LABELS[open].task}>
        <TrialExercise key={open} skill={open} level={level} onSave={(outcome, useCue) => {
          record(open, level, outcome, useCue, false);
          setOpen(null);
        }} />
      </Sheet>}
    </>
  );
}
