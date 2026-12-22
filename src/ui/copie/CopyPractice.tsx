'use client';
import { useMemo, useState } from 'react';
import { Button } from '@/ui/kit';
import type { GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { activeChildStorageKey, refreshProgressBeforeDelivery } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { unwrittenValue } from '@/stores/storageHealth';
import { lessonRevisionQuestions } from '@/ui/mission-end/lesson-echoes';
import { listLessons, revisionId } from '@/ui/lecons/data';
import { useFamilyLessons } from '@/ui/lecons/useFamilyLessons';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { examSubjectFromBridge } from '@/ui/lecons/subjects';
import { ExamPractice } from '@/ui/lecons/ExamPractice';
import { formatPoints, parseGrade, pointsWord } from './logic';

/** Le parent choisit une question déjà relue. Aucune correspondance automatique par note ou titre. */
export function CopyPractice({copy, remaining, parent=false}:{
  copy:GradedExamCopySample; remaining:number; parent?:boolean;
}) {
  const local = useFamilyLessons(usePrecepteurStore(s=>s.importedLessons));
  const owner = useFamilyStore(s=>s.activeProfileId);
  const shelf = useLessonProgress(s=>s.shelf);
  const options = useMemo(()=>listLessons(local).filter(l=>!shelfState(shelf,l.lessonId) &&
    examSubjectFromBridge(l.subjectBridgeColor)===copy.subject).flatMap(lesson=>
    lessonRevisionQuestions(lesson).map(q=>({
      lesson, id:revisionId(lesson,q.stopoverNumber), question:q.question,
      title:lesson.stopovers.find(stop=>stop.stopoverNumber===q.stopoverNumber)?.notion || lesson.chapterTitle,
    }))),[local,shelf,copy.subject]);
  const focus = copy.reviewFocus;
  const chosen = focus && Number.isFinite(focus.points) && focus.points > 0 && focus.points <= remaining
    ? options.find(o=>o.id===focus.revision) : undefined;
  const [selected,setSelected] = useState(chosen?.id ?? '');
  const [value,setValue] = useState(formatPoints(chosen && focus ? focus.points : remaining));
  const [message,setMessage] = useState('');
  const [done,setDone] = useState(false);
  const points = parseGrade(value);
  const selection = options.find(o=>o.id===selected);
  const valid = points !== null && points > 0 && points <= remaining && !!selection;

  function save(remove=false) {
    const key = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
    const failed = () => setMessage('La révision n’a pas été enregistrée. Fermez cette copie, rouvrez-la, puis réessayez.');
    if (!parent || !key || owner !== useFamilyStore.getState().activeProfileId ||
        (!remove && !valid) || !refreshProgressBeforeDelivery()) return failed();
    const before = usePrecepteurStore.getState();
    if (!before.gradedExamCopies.includes(copy)) return failed();
    const next = {...copy};
    if (remove) delete next.reviewFocus;
    else next.reviewFocus = {points:points!,revision:selected};
    usePrecepteurStore.setState({gradedExamCopies:before.gradedExamCopies.map(c=>c===copy ? next : c)});
    if (key !== activeChildStorageKey(CHILD_STORAGE_KEYS.progression)) return failed();
    if (unwrittenValue(key) !== null) {
      usePrecepteurStore.setState({gradedExamCopies:before.gradedExamCopies});
      return failed();
    }
    setMessage(remove ? 'Révision retirée. La note reste inchangée.' : 'Révision proposée dans la copie de l’enfant.');
  }
  if (!parent) {
    if (!chosen) return <p className="text-sm text-ink-soft">Tu veux refaire une question ? Choisis-la avec un adulte, dans l’Espace Parents, page « Copies corrigées ».</p>;
    return <div className="space-y-3 rounded-card border border-kelp/30 bg-kelp-soft p-4">
      <h3 className="font-semibold">{chosen.title}</h3>
      {focus && <p className="text-sm">Cette question concerne {pointsWord(focus.points)}.
        {focus.points < remaining && ' Il reste '+pointsWord(remaining-focus.points)+' à comprendre ensemble.'}</p>}
      {done ? <p role="status">Tu as repris cette question. Ta note reste la même.</p> :
        <ExamPractice key={chosen.id} lesson={chosen.lesson} topic={chosen.title}
          subject={copy.subject} selected={chosen.id} onFinish={()=>setDone(true)}/>}
    </div>;
  }
  return <div className="space-y-2 rounded-btn border border-line p-3">
    {chosen && focus && <p className="font-semibold break-words">Révision choisie · {chosen.title} · {pointsWord(focus.points)}
      {focus.points < remaining && <span className="block text-sm font-normal">Autres points à discuter · {pointsWord(remaining-focus.points)}</span>}</p>}
    {focus && !chosen && <p>Cette question n’est plus disponible. Vous pouvez en choisir une autre.</p>}
    <details>
      <summary className="tap cursor-pointer py-3 font-semibold">{focus ? 'Modifier la révision' : 'Choisir une révision ensemble'}</summary>
      <div className="space-y-3">
        <p className="text-sm">Comparez la copie et le corrigé, puis choisissez une seule question à retravailler. La note reste inchangée.</p>
        {options.length > 0 && <>
          <label className="block">Question de la leçon
            <select className="tap mt-1 block w-full min-w-0 max-w-full rounded-btn border border-line bg-surface px-2" value={selected}
              onChange={e=>{setSelected(e.target.value);setMessage('')}}>
              <option value="">Choisir une question</option>
              {options.map(o=><option key={o.id} value={o.id}>{o.lesson.subjectLabel} · {o.title} · {o.question}</option>)}
            </select>
          </label>
          {selection && <p aria-live="polite" className="break-words rounded-btn bg-bg p-3">{selection.question}</p>}
          <label className="block">Points perdus à cette question ({formatPoints(remaining)} au plus)
            <input className="tap mt-1 block w-28 rounded-btn border border-line bg-surface px-2" inputMode="decimal" value={value}
              onChange={e=>{setValue(e.target.value);setMessage('')}}/>
          </label>
          <Button size="sm" disabled={!valid} onClick={()=>save()}>Proposer la révision</Button>
        </>}
        {focus && <Button variant="ghost" size="sm" onClick={()=>save(true)}>Retirer la révision</Button>}
        <details><summary className="tap cursor-pointer py-2">Préparer un autre exercice avec Claude</summary>
          <p className="text-sm">Complétez ce texte, puis copiez-le dans une conversation avec Claude. Précepteur n’envoie rien tout seul.</p>
          <p className="mt-2 select-text rounded-btn bg-bg p-3">Avec le connecteur Précepteur, prépare un brouillon en {copy.subject} sur [notion à préciser]. Présente un exemple illustré, puis une question différente à essayer seul. Ajoute trois indices progressifs et une correction qui explique la méthode. Simule les réponses et donne-moi le lien de relecture, sans publier.</p>
        </details>
      </div>
    </details>
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}
