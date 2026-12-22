'use client';

import { useState } from 'react';
import { TRIAL_LABELS, type TrialSkill } from '@/engines/learning/welcome-trials';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { StepScreen } from './MeetingFrame';
import type { NavProps } from './StepsCompanion';
import { TrialExercise } from './TrialExercise';
import { trialLevel } from './trialItems';

export function TrialStep({ skill, next, back }: NavProps & { skill: TrialSkill }) {
  const saved = usePrecepteurStore(s => s.welcomeTrials[skill]);
  const grade = usePrecepteurStore(s => s.gradeLevel);
  const age = useProfileStore(s => s.age);
  const record = usePrecepteurStore(s => s.recordWelcomeTrial);
  const level = trialLevel(grade, age);
  const [answered, setAnswered] = useState(false);
  const speech = answered ? undefined : saved
    ? 'Tu as déjà essayé cet exemple.'
    : 'Ce n’est pas un contrôle : essaie tranquillement, prends un indice si tu veux, ou passe.';
  return <StepScreen title={TRIAL_LABELS[skill].task} speech={speech} speechText={speech} onBack={back}
    primary={saved ? { label: 'Continuer', onClick: next } : undefined}
    onSkip={saved || answered ? undefined : next} skipLabel="Passer cet essai">
    {!saved && <TrialExercise skill={skill} level={level} onAnswered={() => setAnswered(true)} onSave={(outcome, useCue) => {
      record(skill, level, outcome, useCue, false);
      next();
    }} />}
  </StepScreen>;
}
