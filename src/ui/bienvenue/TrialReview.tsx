'use client';

import { useState } from 'react';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { reviewDue, TRIAL_LABELS, TRIAL_SKILLS, type TrialSkill } from '@/engines/learning/welcome-trials';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button, Card, Sheet } from '@/ui/kit';
import { TrialExercise } from './TrialExercise';

export function TrialReview({ now }: { now: Date | null }) {
  const trials = usePrecepteurStore(s => s.welcomeTrials);
  const record = usePrecepteurStore(s => s.recordWelcomeTrial);
  const decline = usePrecepteurStore(s => s.declineWelcomeReview);
  const [open, setOpen] = useState<TrialSkill | null>(null);
  const today = now && localIsoDay(now);
  const skill = TRIAL_SKILLS.find(key => {
    const trial = trials[key];
    return today && trial && reviewDue(trial, today);
  });
  const trial = skill && trials[skill];
  if (!skill || !trial) return null;
  return (
    <Card tone="plain" as="section" aria-label="Reprendre un essai de la rencontre" className="space-y-3">
      <h2 className="font-display text-xl">{TRIAL_LABELS[skill].task}</h2>
      <p>La dernière fois, tu as utilisé un indice. Tu veux réessayer avec un autre exemple ?</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setOpen(skill)}>Essayer un nouvel exemple</Button>
        <Button variant="ghost" onClick={() => { decline(skill); setOpen(null); }}>Ne plus proposer cet essai</Button>
      </div>
      <Sheet open={open === skill} onClose={() => setOpen(null)} title={TRIAL_LABELS[skill].task}>
        {open === skill && <TrialExercise key={skill} skill={skill} level={trial.level} review onSave={(outcome, useCue) => {
          record(skill, trial.level, outcome, useCue, true);
          setOpen(null);
        }} />}
      </Sheet>
    </Card>
  );
}
