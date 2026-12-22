import { extraSubjects, type Discipline } from '@/engines/daily-life/exam-subject';
import { MAX_DRAFT_SUBJECT_NAME_LENGTH, needsSubjectName, subjectLabels, type LessonSubject } from '@/shared/agent/college-subjects';

export function needsName(d: Discipline) {
  return !!d.lessonSubject && needsSubjectName(d.lessonSubject) && !d.subjectLabel?.trim();
}

export function ExamDiscipline({value,onChange}: {value: Discipline; onChange: (choice: Discipline) => void}) {
  const box = 'tap mt-1 block w-full min-w-0 max-w-full rounded-btn border border-line bg-surface px-2';
  return <div className="min-w-0 space-y-2">
    <label className="block text-sm font-medium">Préciser la matière
      <select className={box} value={value.lessonSubject ?? ''} onChange={event => {
        const id = event.currentTarget.value as LessonSubject;
        onChange(id ? { lessonSubject:id } : {});
      }}>
        <option value="">À préciser</option>
        {extraSubjects.map(id => <option key={id} value={id}>{subjectLabels[id]}</option>)}
      </select>
    </label>
    {value.lessonSubject && needsSubjectName(value.lessonSubject) &&
      <label className="block text-sm font-medium">Nom de la matière, comme dans la leçon
        <input required className={box} value={value.subjectLabel ?? ''} maxLength={MAX_DRAFT_SUBJECT_NAME_LENGTH}
          onChange={event => onChange({lessonSubject:value.lessonSubject, subjectLabel:event.currentTarget.value})}/>
      </label>}
  </div>;
}
