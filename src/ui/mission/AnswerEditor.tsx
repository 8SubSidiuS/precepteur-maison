'use client';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Lightbulb, PencilLine } from 'lucide-react';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, Card } from '@/ui/kit';
import { focusRetry } from '@/ui/lecons/practiceFocus';
import { TOOL_DRAFT_MAX_CHARS } from '@/ui/outils/useToolDraft';
import { contentFingerprint } from '@/stores/backupFormat';
import { clearDraft, readDraft, stepDraftKey, writeDraft } from './stepDraft';
import { hasChoiceHole } from './text';
import { revealReview } from './revealReview';
import { DraftStatus } from './DraftStatus';
import { editableAnswer, saveAnswer } from './saveAnswer';

export function AnswerEditor({id, step, line, onClose, retry, instruction, source}: {
  source?: React.ReactNode;
  instruction?: string;
  id:string; step:MonoconsigneStep; line:string; onClose:(line?:string) => void;
  retry?: { hint: string; ai: boolean };
}) {
  const [owner] = useState(() => useFamilyStore.getState().activeProfileId);
  const [key] = useState(() => stepDraftKey(id, step.stepNumber) + '/relecture-' + contentFingerprint([line]));
  const [value,setValue] = useState(() => readDraft(key) || line.replace(/^\d+\)\s*/u, ''));
  const [failed,setFailed] = useState(false);
  const hintId = useId();
  const questionId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const revising = !!retry;
  const shortQuestion = instruction && instruction.length <= 130 && !instruction.includes('\n');
  useLayoutEffect(() => {
    if (revising) focusRetry(field.current);
  }, [revising]);
  const incomplete = hasChoiceHole(value);
  const large = JSON.stringify(value).length > TOOL_DRAFT_MAX_CHARS;
  function save() {
    const next = step.stepNumber + ') ' + value.trim();
    if (owner !== useFamilyStore.getState().activeProfileId || !saveAnswer(id, {step,line:next,draft:''}, line)) {
      setFailed(true);
      return;
    }
    clearDraft(key);
    onClose(next);
  }
  const fields = <>
    {instruction && (shortQuestion ? (
      <p id={questionId} className="whitespace-pre-wrap break-words rounded-btn bg-accent-soft p-3">{instruction}</p>
    ) : (
      <details className="edit-instruction">
        <summary onClick={revealReview} className="tap cursor-pointer py-2 font-semibold">Revoir la consigne</summary>
        <p className="whitespace-pre-wrap break-words rounded-btn bg-accent-soft p-3">{instruction}</p>
      </details>
    ))}
    {retry?.hint && <div id={hintId} className="flex items-start gap-2 rounded-btn bg-cap-soft p-3">
      <Lightbulb className="mt-1 size-5 shrink-0" aria-hidden />
      <div>
        <p className="font-medium">{retry.hint}</p>
        {retry.ai && <p className="text-sm text-ink-soft">Codex est une intelligence artificielle. Il peut se tromper.</p>}
      </div>
    </div>}
    {source}
    <label className="block font-semibold">Modifier ma réponse
      <textarea ref={field} autoFocus={!revising} aria-describedby={retry?.hint ? hintId : shortQuestion ? questionId : undefined}
        rows={line.length > 180 ? 6 : 3} value={value} onChange={event => {
          const text = event.target.value;
          setValue(text);
          setFailed(false);
          if (owner === useFamilyStore.getState().activeProfileId && JSON.stringify(text).length <= TOOL_DRAFT_MAX_CHARS)
            writeDraft(key,text);
        }}
        className="mt-2 block w-full rounded-btn border border-line bg-surface p-3 font-normal text-ink" />
    </label>
    <DraftStatus failed={failed} draftKey={key} value={value} tooLarge={large} extended={false} />
    {incomplete && <p role="status">Remplis les trous avant d’enregistrer.</p>}
    <p className="text-sm text-ink-soft">Si tu annules, tu gardes ta réponse précédente.</p>
    <div className="flex flex-wrap gap-3">
      <Button variant="primary" onClick={save} disabled={!value.trim() || large || incomplete}>{failed ? 'Réessayer l’enregistrement' : 'Garder ma modification'}</Button>
      <Button variant="ghost" onClick={() => {
        if (owner === useFamilyStore.getState().activeProfileId) clearDraft(key);
        onClose();
      }}>Annuler</Button>
    </div>
  </>;
  return revising ? <div data-retry-area="" className="space-y-2">{fields}</div>
    : <Card tone="raised" className="space-y-3">{fields}</Card>;
}

export function RereadAnswers({mission, onEdit}: {mission:SlicedHomeworkMission; onEdit:(step:MonoconsigneStep, line:string)=>void}) {
  const id = mission.missionId;
  const lines = usePrecepteurStore(s => s.completedStepsMap[id]);
  const reviews = usePrecepteurStore(s => s.answerReviews[id]);
  const items = mission.steps.filter(step => lines?.[step.stepNumber] && !reviews?.[step.stepNumber] && editableAnswer(mission, step));
  if (!items.length) return null;
  return <details className="rounded-card border border-line bg-raised px-4">
    <summary className="tap cursor-pointer py-3 font-medium">Relire mes réponses</summary>
    {items.map(step => <div key={step.stepNumber} className="space-y-2 border-t border-line py-3">
      <p className="whitespace-pre-wrap break-words">{lines[step.stepNumber]}</p>
      <Button icon={<PencilLine />} variant="secondary" onClick={() => onEdit(step,lines[step.stepNumber])}>Modifier ma réponse</Button>
    </div>)}
  </details>;
}
