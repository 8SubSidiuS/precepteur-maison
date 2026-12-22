'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { visualExercise } from './visualResults';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { deliveredMaterial } from '@/shared/agent/homework-material';
import { StepMaterial } from './StepMaterial';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import { stepDraftKey } from './stepDraft';
import { cleanInstruction } from './text';
import { revealOpenReview } from './revealReview';

export function ExerciseSource({ step, mission, onOpen, compact }: { compact?: boolean; onOpen?: () => void; step: SlicedHomeworkMission['steps'][number]; mission: SlicedHomeworkMission }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (open && panel.current) revealOpenReview(panel.current);
  }, [open]);
  const material = deliveredMaterial(mission, step);
  const document = !!material?.figure || !!material?.paper || !!step.support || (!!step.visual && !visualExercise(step) && step.visualOutput !== 'submit');
  const statement = mission.rawStatementText?.trim();
  const repeated = statement === cleanInstruction(step.planAHighEnergy.instructionLine);
  if (compact && !document) return null;
  if (!document && (!statement || repeated)) return null;
  const workKey = stepDraftKey(mission.missionId, step.stepNumber);
  return <details ref={panel} className="scroll-mt-24 text-sm" onToggle={event => {
    setOpen(event.currentTarget.open);
    if (event.currentTarget.open) onOpen?.();
  }}>
    <summary className="tap cursor-pointer py-2 font-semibold text-ink-soft">{compact ? (material?.figure ? 'Revoir le trajet' : 'Revoir le document') : document ? 'Revoir l’énoncé et le document' : 'Revoir l’énoncé'}</summary>
    {open && <div className="mt-2 space-y-3">
      {!compact && statement && !repeated && <p className="whitespace-pre-wrap">{statement}</p>}
      <StepMaterial report={material} />
      {step.support && <StudyDocument instruction={step.planAHighEnergy.instructionLine} workKey={workKey} support={step.support} />}
      {step.visual && !visualExercise(step) && step.visualOutput !== 'submit' && <LessonVisualExercise visual={step.visual} workKey={workKey} />}
    </div>}
  </details>;
}
