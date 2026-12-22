'use client';

import { examDays } from '@/engines/daily-life/horizon-radar';
import { disciplineFields, sameExamTopic, type Discipline } from '@/engines/daily-life/exam-subject';
import { titleWithPart } from '@/shared/family-homework';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { examSubjectFromBridge, type ExamSubject } from '@/ui/lecons/subjects';
import { Button } from '@/ui/kit';
import { examHeadingId } from './escale';
import { isReadableExam } from '../lisible';
import { isoDayLabel } from '../format';

export type Proposal = {
  subject: ExamSubject; discipline: Discipline; topic: string; date: string; revisionLesson: import('@/engines/daily-life/exam-subject').LessonLink;
};

/** A link supplies no lesson text or authority. Require the exact version on
 * this profile. A newer receipt alone can mean an older started copy was kept. */
export function ExamProposal({ query, today, onChoose }: {
  query: URLSearchParams; today: string | null; onChoose: (proposal?: Proposal) => void;
}) {
  const id = query.get('fiche') ?? '';
  const version = Number(query.get('version'));
  const date = query.get('controle') ?? '';
  const lessonId = 'lecon-agent-' + id;
  const lesson = usePrecepteurStore(s => s.importedLessons.find(l => l.lessonId === lessonId));
  const exams = usePrecepteurStore(s => s.horizonExams);
  const receipts = usePrecepteurStore(s => s.agentReceipts);
  const removed = useLessonProgress(s => shelfState(s.shelf, lessonId) === 'deleted');
  const current = /^[a-zA-Z0-9_-]{1,68}$/.test(id) && Number.isSafeInteger(version) && version > 0 &&
    receipts[id + '@' + version + '@published'] === 'delivered' &&
    !Object.keys(receipts).some(key => {
      if (!key.startsWith(id + '@')) return false;
      const [, v, status] = key.split('@');
      return status === 'retracted' || Number(v) > version;
    });
  const eligible = lesson && current && !removed && String(lesson.contentRevision ?? 0) === query.get('revision');
  if (!today) return <p role="status">Vérification de la date…</p>;
  const proposal = eligible && examDays(today, date) ? {
    topic: titleWithPart(lesson.chapterTitle, lesson.part),
    revisionLesson: { id:lessonId, revision:lesson.contentRevision ?? 0,
      ...(lesson.part && {part:lesson.part.number, total:lesson.part.total}) },
    subject: examSubjectFromBridge(lesson.subjectBridgeColor),
    discipline: disciplineFields(lesson), date,
  } : undefined;
  const existing = proposal && exams.find(exam => isReadableExam(exam) && exam.examDateIso === date &&
    sameExamTopic(exam, { subject: proposal.subject, ...proposal.discipline, topicTitleFr: proposal.topic }));
  if (existing) return <div className="space-y-3 rounded-xl bg-raised p-4">
    <p>Un contrôle sur « {existing.topicTitleFr} » est déjà prévu le {isoDayLabel(date)} {date.slice(0, 4)}. Vous n’avez rien à ajouter.</p>
    <a className="tap font-semibold text-accent underline" href={'#' + encodeURIComponent(examHeadingId(existing.examId))}>Voir les révisions</a>
    <Button type="button" variant="secondary" onClick={() => onChoose()}>Saisir un autre contrôle</Button>
  </div>;
  return <div className="space-y-3 rounded-xl bg-raised p-4">
    {proposal ? <>
      <p className="font-semibold">{lesson?.subjectLabel} · {proposal.topic}</p>
      <p>Contrôle proposé pour le {isoDayLabel(date)} {date.slice(0, 4)}. Vérifiez que c’est le bon enfant, puis la matière, le sujet et la date.</p>
      <Button type="button" onClick={() => onChoose(proposal)}>Utiliser cette proposition</Button>
    </> : <p role="status">{!examDays(today, date)
      ? 'La date proposée est passée ou incorrecte. Vérifiez-la auprès du collège, puis saisissez le contrôle vous-même.'
      : 'La leçon de ce lien n’est pas dans l’espace de l’enfant choisi, ou elle a changé. Vérifiez que c’est le bon enfant et que cet appareil est à jour, ou demandez un nouveau lien.'}</p>}
    <Button type="button" variant="secondary" onClick={() => onChoose()}>Saisir moi-même</Button>
  </div>;
}
