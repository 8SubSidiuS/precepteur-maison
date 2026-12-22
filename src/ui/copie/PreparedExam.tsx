'use client';

import { useState } from 'react';
import { recentExam, type RecentExam } from '@/engines/daily-life/horizon-radar';
import type { GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { commitProgress, progressOwner } from '@/stores/commitProgress';
import { gradedCopyPatch, usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { EXAM_SUBJECTS } from '@/ui/parents/labels';
import { SelectField } from '@/ui/parents/fields';
import { isoDayLabel } from '@/ui/parents/format';
import { isReadableExam } from '@/ui/parents/lisible';

/** Un seul exemple facultatif, sans rattacher une erreur ou une compétence à la note. */
function newExample(copy:GradedExamCopySample) {
  const title=copy.examTitleFr.trim().toLocaleLowerCase('fr');
  if (copy.subject==='Mathématiques') {
    if (/^(?:les |comparer (?:des |les )?)?fractions(?: équivalentes)?$/u.test(title)) {
      return ['Sur une bande de 6 cases égales, 4 sont coloriées. Est-ce la même chose que 2/3 ?',
        'Oui. Regroupe les cases par deux. Sur les trois groupes, deux sont coloriés. Donc 4/6 = 2/3.'];
    }
    if (/^(?:le |les )?périmètres?$/u.test(title)) {
      return ['Un carré a un côté de 7 cm. Quelle longueur de ruban faut-il pour en faire le tour ?',
        'Le tour comprend 4 côtés égaux. On additionne leurs longueurs, soit 4 × 7 cm = 28 cm.'];
    }
  }
  if (copy.subject==='Histoire-Géographie' && /^(?:la démocratie à )?athènes$/u.test(title)) {
    return ['Dans l’Athènes antique, un marchand étranger installé dans la cité pouvait-il voter à l’Assemblée ?',
      'Non. Habiter la cité ne suffisait pas. Les métèques étaient des résidents étrangers et le vote était réservé aux citoyens.'];
  }
}

export function CopyReminder({copy}:{copy:GradedExamCopySample}) {
  if (!copy.preparedExamId || copy.reviewFocus) return null;
  const example=newExample(copy);
  return <details className="rounded-btn bg-kelp-soft px-3 text-ink">
    <summary className="tap cursor-pointer py-3 font-semibold">Une idée à revoir ensemble</summary>
    {example ? <>
      <p>{example[0]}</p>
      <details className="pb-2">
        <summary className="tap cursor-pointer py-2 font-semibold">Vérifier l’explication</summary>
        <p>{example[1]}</p>
      </details>
    </> : <p className="pb-3">Choisissez ensemble une question de la copie. Cachez le corrigé. Expliquez la méthode avec un autre exemple, puis comparez avec le corrigé.</p>}
  </details>;
}

export function useCopyEntry() {
  const owner=progressOwner();
  const [failed,setFailed]=useState(false);
  const [selected,select]=useState('');
  const recent=usePrecepteurStore(s=>s.recentExams);
  const exams=usePrecepteurStore(s=>s.horizonExams);
  const copies=usePrecepteurStore(s=>s.gradedExamCopies);
  const options=[...exams.filter(e=>isReadableExam(e) && e.daysUntilExam===0).map(recentExam), ...recent]
    .filter(e=>EXAM_SUBJECTS.includes(e.subject) && !copies.some(c=>c.preparedExamId===e.id));
  const linked=options.find(e=>e.id===selected);

  function save(copy:GradedExamCopySample) {
    const ok=commitProgress(owner,state=>{
      if (selected && (!linked || linked.subject!==copy.subject || state.gradedExamCopies.some(c=>c.preparedExamId===selected))) return;
      if (linked) {
        const live=state.horizonExams.find(e=>e.examId===linked.id);
        const item=live ? recentExam(live) : state.recentExams.find(e=>e.id===linked.id);
        if (!item || item.day!==linked.day || item.subject!==linked.subject) return;
        copy={...copy,preparedExamId:item.id,preparedSteps:item.done};
      }
      return gradedCopyPatch(state,copy);
    });
    setFailed(!ok);
    if (ok) select('');
    return ok;
  }
  function picker(pick:(item?:RecentExam)=>void) {
    if (!options.length && !selected) return null;
    return <div className="space-y-2">
      <SelectField label="Quel contrôle ?" value={selected} onChange={event=>{
        const item=options.find(e=>e.id===event.target.value);
        select(item?.id ?? '');pick(item);
      }}>
        <option value="">Un contrôle qui n’est pas dans la liste</option>
        {selected && !linked && <option value={selected} disabled>Ce contrôle n’est plus dans la liste</option>}
        {options.map(e=><option key={e.id} value={e.id}>{isoDayLabel(e.day)} {e.day.slice(0,4)} · {e.subject} · {e.title}</option>)}
      </SelectField>
      {linked && <p className="text-sm break-words">{linked.title} · {linked.done===0 ? 'aucune étape cochée' : linked.done+' étape'+(linked.done>1?'s':'')+' de préparation'}. Il reste à écrire la note.</p>}
      {selected && !linked && <p role="alert">Ce contrôle a changé. Il faut en choisir un autre dans la liste.</p>}
    </div>;
  }
  return {picker,save,failed,select,setFailed,linked};
}
