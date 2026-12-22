'use client';

import { commitProgress, progressOwner } from '@/stores/commitProgress';
import { Button } from '@/ui/kit';
import { useMemo, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import type { UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { examQuestion } from '@/ui/lecons/ExamPractice';
import { titleWithPart } from '@/shared/family-homework';
import { listLessons, lessonIdForExam, lessonMatchesExam, revisionId } from '@/ui/lecons/data';
import { examTopicInfo } from '@/engines/daily-life/exam-subject';
import { ExamDiscipline } from '@/ui/lecons/ExamDiscipline';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { useFamilyLessons } from '@/ui/lecons/useFamilyLessons';
import { lessonRevisionQuestions } from '@/ui/mission-end/lesson-echoes';

function Options({exam}: {exam: UpcomingExamHorizonItem}) {
  const local = useFamilyLessons(usePrecepteurStore(s => s.importedLessons));
  const shelf = useLessonProgress(s => s.shelf);
  const log = usePrecepteurStore(s => s.practiceLog);
  const lessons = useMemo(() => listLessons(local).filter(l => !shelfState(shelf,l.lessonId) &&
    lessonMatchesExam(l,exam)), [local,shelf,exam]);
  const options = useMemo(() => lessons.flatMap(l => lessonRevisionQuestions(l).map(q => ({
    id: revisionId(l,q.stopoverNumber), title:titleWithPart(l.chapterTitle,l.part), text:q.question + (q.answers.filter(a=>a.isCorrect).length > 1 ? ' (plusieurs réponses)' : ''),
  }))),[lessons]);
  const owner = progressOwner();
  const [attempt, setAttempt] = useState<{before: UpcomingExamHorizonItem; next: UpcomingExamHorizonItem}>();
  // Une modification ailleurs ne doit jamais être écrasée par une ancienne tentative.
  const pending = attempt?.before === exam ? attempt.next : undefined;
  const selected = exam.revisionQuestion ?? '';
  function save(next: UpcomingExamHorizonItem) {
    const saved = commitProgress(owner, state => {
      if (!state.horizonExams.includes(exam)) return;
      return {horizonExams:state.horizonExams.map(item=>item === exam ? next : item)};
    });
    setAttempt(saved ? undefined : {before:exam,next});
  }
  const expired = selected && selected !== 'paper' && !options.some(o => o.id === selected);
  const course = lessons.find(l => l.lessonId === lessonIdForExam(exam,lessons));
  const offer = course && examQuestion(course, examTopicInfo(exam).topic,log,selected || undefined);
  return <div className="space-y-2 pb-3 text-sm">
    {exam.subject === 'Autre matière' && <ExamDiscipline value={{
      lessonSubject: examTopicInfo(exam).lessonSubject ?? exam.lessonSubject, subjectLabel: exam.subjectLabel,
    }} onChange={choice => {
      const {lessonSubject: _id, subjectLabel: _label, revisionLesson: _link, revisionQuestion, ...rest} = exam;
      save({...rest, topicTitleFr:examTopicInfo(exam).topic, ...choice,
        ...(revisionQuestion === 'paper' && {revisionQuestion})});
    }}/>}
    <label className="block font-medium">Question de la veille
      <select value={selected} className="tap mt-1 block w-full min-w-0 max-w-full rounded-btn border border-line bg-surface px-2"
        onChange={event => {
          const value = event.currentTarget.value;
          const updated = {...exam};
          if (value) updated.revisionQuestion = value;
          else delete updated.revisionQuestion;
          save(updated);
        }}>
        <option value="">Choix automatique</option>
        <option value="paper">Cahier uniquement</option>
        {expired && <option value={selected} disabled>Question indisponible</option>}
        {options.map(o => <option key={o.id} value={o.id}>{o.text} · {o.title}</option>)}
      </select>
    </label>
    {pending && <div role="alert" className="space-y-2 rounded-btn bg-cap-soft p-3">
      <p className="font-semibold">Votre choix n’a pas été enregistré</p>
      <p>L’ancien choix reste en place. Vous aviez choisi « {pending.revisionQuestion === 'paper' ? 'Cahier uniquement' :
        options.find(o=>o.id===pending.revisionQuestion)?.text ?? pending.subjectLabel ?? 'Choix automatique'} ».</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={()=>save(pending)}>Réessayer ce choix</Button>
        <Button size="sm" variant="ghost" onClick={()=>setAttempt(undefined)}>Annuler</Button>
      </div>
    </div>}
    <div role="status" className="space-y-1 break-words">{offer ? <>
      <p className="font-semibold">{offer.question.question}</p>
      <p>Notion travaillée · {offer.notion}</p>
      {selected && course && !examQuestion(course, examTopicInfo(exam).topic,log) &&
        <p>Vous avez choisi cette question vous-même. Vérifiez qu’elle correspond bien au contrôle.</p>}
    </> : <p>{expired || (!selected && exam.revisionLesson && !course)
      ? 'La fiche choisie a changé ou n’est plus disponible. Choisissez une autre question. ' : ''}La révision se fera avec le cahier.</p>}</div>
  </div>;
}

export function ExamQuestionPicker({exam}: {exam: UpcomingExamHorizonItem}) {
  const [open,setOpen] = useState(false);
  return <details onToggle={event=>setOpen(event.currentTarget.open)} className="min-w-0 max-w-full rounded-btn bg-bg px-3">
    <summary className="tap cursor-pointer py-3 text-sm font-medium">Vérifier ou choisir la question de la veille</summary>
    {open && <Options key={JSON.stringify([progressOwner(),exam.examId])} exam={exam}/>}
  </details>;
}
