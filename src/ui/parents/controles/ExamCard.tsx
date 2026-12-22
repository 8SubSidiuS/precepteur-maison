'use client';

import { useState } from 'react';
import { commitProgress, progressOwner } from '@/stores/commitProgress';
import { horizonContextPatch } from '@/stores/usePrecepteurStore';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { toggleHorizonStopoverCompletion } from '@/engines/daily-life/horizon-radar';
import { ChangeExamDate } from '@/ui/lecons/ExamDate';
import { skillForExam } from '@/engines/daily-life/skills';
import { ExamQuestionPicker } from './ExamQuestionPicker';
import { useSkills, PracticeBrief } from './Skills';
import { Check, Circle } from 'lucide-react';
import {
  checkedSteps, revisionPlan, findStopoverOfTheDay,
  STAGE_DAYS_BEFORE_EXAM,
  stopoverPlannedIsoDay,
  type UpcomingExamHorizonItem,
} from '@/engines/daily-life/horizon-radar';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { Card, Chip, Meter, SubjectBadge, subjectFromLabel } from '@/ui/kit';
import { ConfirmRemove } from '../ConfirmRemove';
import { daysLabel, isoDayLabel } from '../format';
import { EXAM_SOURCE_LABELS } from '../labels';
import { examPhrase, examOwnLabel } from '@/ui/lecons/subjects';
import { guillemets } from '@/ui/text';
import { escaleInstruction, escaleModality, examHeadingId, readinessNote, stageTiming } from './escale';

/**
 * Un contrôle à venir : état de préparation et trois escales cochables.
 * Les escales se font dans l’espace de l’enfant ; le parent peut les cocher si elles ont été faites autrement.
 */
export function ExamCard({ exam: original, onRemoved }: { exam: UpcomingExamHorizonItem; onRemoved?: (exam: UpcomingExamHorizonItem) => void }) {
  const exam = revisionPlan(original);
  const steps = checkedSteps(original);
  const focus = useSkills().find(s => skillForExam(exam,s));
  const owner=progressOwner();
  const [failed,setFailed]=useState<string>();
  function change(stepId?:string) {
    const saved=commitProgress(owner,state=>{
      const active=state.horizonExams.find(e=>e.examId===original.examId);
      if (!active || active.examDateIso!==original.examDateIso) return;
      if(stepId && active.microStopovers.find(s=>s.stopoverId===stepId)?.completed !==
          original.microStopovers.find(s=>s.stopoverId===stepId)?.completed) return;
      return horizonContextPatch(state,stepId
        ? state.horizonExams.map(e=>e===active ? toggleHorizonStopoverCompletion(e,stepId) : e)
        : state.horizonExams.filter(e=>e!==active));
    });
    setFailed(saved ? undefined : stepId ?? 'remove');
    if(saved && !stepId) onRemoved?.(original);
  }
  const source = EXAM_SOURCE_LABELS[exam.announcedBySource];
  const stopoverOfTheDay = findStopoverOfTheDay(exam);

  return (
    <Card as="article" tone="raised" className="space-y-3.5 p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <SubjectBadge subject={subjectFromLabel(exam.subject)} ownLabel={examOwnLabel(exam)} short className="max-w-full whitespace-normal" />
            <Chip tone="wax" wrap>
              {daysLabel(exam.daysUntilExam)}
            </Chip>
          </div>
          <h3 id={examHeadingId(exam.examId)} tabIndex={-1} className="scroll-mt-3 break-words text-[1rem] font-semibold leading-snug text-ink">{exam.topicTitleFr}</h3>
          <p className="text-[0.82rem] text-ink-soft">
            Le {isoDayLabel(exam.examDateIso)} · annoncé le {isoDayLabel(exam.announcedOnIso, 'short')}
            {source ? `, ${source}` : ''}
          </p>
        </div>
        <Chip tone="kelp" wrap>
          {exam.daysUntilExam === 0 ? 'Jour du contrôle' : exam.daysUntilExam === 1 ? 'Une révision facultative' : 'Une étape par jour'}
        </Chip>
      </header>
      <ChangeExamDate exam={original}/>

      {exam.daysUntilExam===0 ? <p>Aucune révision prévue aujourd’hui pour ce contrôle.</p> : <>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-[0.85rem]">
          <span className="text-ink-soft">Programme de révision</span>
          <span className="font-semibold text-ink">{steps.label}</span>
        </div>
        <Meter
          value={steps.percent}
          tone="kelp"
          label={`Préparation du contrôle ${examPhrase(exam,true)} : ${steps.label}, ${exam.topicTitleFr}`}
        />
        <p className="text-[0.78rem] text-ink-soft">{readinessNote()}</p>
      </div>

      {exam.daysUntilExam >= 1 && <ExamQuestionPicker exam={original}/>}
      {focus && <p className="text-sm text-ink"><strong>{focus.latest.notion}</strong> · {focus.varied ? 'Réussi sans aide sur des exemples différents' :
        !focus.latest.consultedOnly && ['hint', 'shown', 'retry'].includes(focus.latest.outcome) ? 'Essayé avec aide ou après un nouvel essai' : focus.label}</p>}
      {focus && <details className="rounded-btn bg-cap-soft px-3">
        <summary className="tap cursor-pointer py-2">{focus.varied ? 'Vérifier sur un exemple inédit' : 'Préparer un mini-contrôle'} · {focus.latest.notion}</summary>
        <div className="mb-3"><PracticeBrief skill={focus} exam/></div>
      </details>}
      <ul className="space-y-2" aria-label={`Étapes du contrôle ${examPhrase(exam,true)} : ${exam.topicTitleFr}`}>
        {exam.microStopovers.map((stopover) => (
          <li key={stopover.stopoverId}>
            <button
              type="button"
              role="checkbox"
              aria-checked={stopover.completed}
              onClick={() => change(stopover.stopoverId)}
              className={cn(
                'flex w-full cursor-pointer items-start gap-3 rounded-card border-2 p-3 text-left transition-colors',
                stopover.completed ? 'border-kelp/40 bg-kelp-soft' : 'border-line bg-surface hover:border-ink-faint'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2',
                  stopover.completed ? 'border-kelp bg-kelp text-bg' : 'border-ink-faint text-ink-soft'
                )}
              >
                {stopover.completed ? <Check className="size-3.5" strokeWidth={3} /> : <Circle className="size-2" />}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-[0.92rem] font-semibold text-ink">
                    {stageTiming(stopover)} ·{' '}
                    {/* Une escale dont le jour est passé (contrôle annoncé tard) n'affiche pas une date d'avant l'annonce : elle est « à faire ». */}
                    {/* Une étape faite en avance n'affiche pas son jour prévu : « ven. 18 déc. » se lisait comme une étape faite demain. */}
                    {stopover.completed
                      ? stopover.completedOn && isIsoDay(stopover.completedOn) ? `faite le ${isoDayLabel(stopover.completedOn, 'short')}` : 'faite'
                      : STAGE_DAYS_BEFORE_EXAM[stopover.stage] > exam.daysUntilExam
                      ? 'à faire'
                      : isoDayLabel(stopoverPlannedIsoDay(exam, stopover), 'short')}{' '}
                    ·{' '}
                    {stopover.durationMinutes} min
                    {stopoverOfTheDay?.stopoverId === stopover.stopoverId ? (
                      <>
                        {' '}
                        <span className="ml-1 text-[0.8rem] font-semibold text-accent-deep">· étape du jour</span>
                      </>
                    ) : null}
                  </span>
                  <span className="text-[0.8rem] text-ink-soft">
                    {stopover.stage === 'J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS' ? 'Défi Flash' : escaleModality(stopover.modalityBadgeFr)}
                  </span>
                </span>
                <span className="mt-0.5 block text-[0.85rem] text-ink-soft">{escaleInstruction(stopover)}</span>
              </span>
              <span className="sr-only">{stopover.completed ? 'Étape faite' : 'Étape à faire'}</span>
            </button>
            {failed===stopover.stopoverId && <p role="alert" className="rounded-btn bg-cap-soft p-2">Ce changement n’a pas été enregistré. Il n’y a peut-être plus de place sur cet appareil. Touchez l’étape pour réessayer.</p>}
          </li>
        ))}
      </ul>
      </>}
      {failed==='remove' && <p role="alert">Le contrôle n’a pas été retiré. Réessayez.</p>}
      {/* Un contrôle annoncé par erreur (mauvaise date, mauvais sujet) se retire, après confirmation. */}
      <ConfirmRemove
        label="Retirer ce contrôle"
        ariaLabel={`Retirer ce contrôle ${examPhrase(exam,true)} : ${exam.topicTitleFr}`}
        groupLabel={`Retirer le contrôle ${guillemets(exam.topicTitleFr)} ?`}
        question="Le contrôle et ses étapes de révision disparaîtront aussi de l’espace de votre enfant."
        confirmLabel="Oui, retirer ce contrôle"
        keepLabel="Garder ce contrôle"
        onConfirm={() => {
          change();
        }}
      />
    </Card>
  );
}
