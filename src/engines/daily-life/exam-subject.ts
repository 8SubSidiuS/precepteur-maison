import { collegeSubjects, lessonColor, MAX_DRAFT_SUBJECT_NAME_LENGTH, needsSubjectName, subjectLabels, type LessonSubject } from '@/shared/agent/college-subjects';

export type Discipline = { lessonSubject?: LessonSubject; subjectLabel?: string };
export type LessonLink = { id: string; revision: number; part?: number; total?: number };
export type ExamTopic = Discipline & { revisionLesson?: LessonLink; subject: string; topicTitleFr: string; revisionQuestion?: string };
export const extraSubjects = collegeSubjects.filter(s => lessonColor(s) === 'GRIS_AUTRE');
const key = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/’/g, "'").replace(/\s+/gu, ' ');

export function disciplineFields(input: Discipline): Discipline {
  const id = input.lessonSubject;
  if (!id || !extraSubjects.includes(id)) return {};
  if (!needsSubjectName(id)) return {lessonSubject:id};
  const name = typeof input.subjectLabel === 'string' ? input.subjectLabel.trim() : '';
  return name && name.length <= MAX_DRAFT_SUBJECT_NAME_LENGTH ? {lessonSubject:id,subjectLabel:name} : {};
}

// Les anciens contrôles n'ont qu'une couleur. Seul un préfixe explicite est sûr.
// Ne pas deviner la langue à partir d'un mot du chapitre.
export function examTopicInfo(exam: ExamTopic) {
  const fallback = { subject: exam.subject, topic: exam.topicTitleFr, lessonSubject: undefined };
  if (exam.subject !== 'Autre matière') return fallback;
  const prefix = exam.topicTitleFr.match(/^\s*([^:·]+)\s*[:·]\s*(.+)$/u);
  const name = prefix && key(prefix[1]);
  const inferred = extraSubjects.find(id => !needsSubjectName(id) &&
    (key(subjectLabels[id]) === name || (id === 'education_musicale' && name === 'musique')));
  const explicit = disciplineFields(exam);
  const id = exam.lessonSubject ? explicit.lessonSubject : inferred;
  if (!id) return fallback;
  const subject = explicit.subjectLabel ?? subjectLabels[id];
  const topic = prefix && (name === key(subject) || id === inferred) ? prefix[2] : exam.topicTitleFr;
  return {subject,topic,lessonSubject:id};
}

export function sameExamTopic(a: ExamTopic, b: ExamTopic) {
  const x = examTopicInfo(a), y = examTopicInfo(b);
  return a.subject === b.subject && x.lessonSubject === y.lessonSubject &&
    key(x.subject) === key(y.subject) && key(x.topic) === key(y.topic);
}

export function matchesDiscipline(exam: ExamTopic, lesson: Discipline) {
  const info = examTopicInfo(exam);
  return !!info.lessonSubject && info.lessonSubject === lesson.lessonSubject &&
    (!needsSubjectName(info.lessonSubject) || key(info.subject) === key(lesson.subjectLabel ?? ''));
}
