import { addDaysToIsoDay, isIsoDay } from './day-clock';
import type { Echo20sFlashChallenge } from './echo-scheduler';
import type { Observation } from './skills';

type Calendar = readonly {examId:string;examDateIso:string}[];
// Conserver la dernière date connue, même après la sortie du radar.
export function alignExamDates(log:Observation[],exams:Calendar) {
  let result=log;
  for (const [i,row] of log.entries()) {
    const link=row.postExam;
    if (!link) continue;
    const on=exams.find(e=>e.examId===link.id)?.examDateIso;
    if (!on || on===link.on || !isIsoDay(on)) continue;
    if (result===log) result=log.slice();
    result[i]={...row,postExam:{id:link.id,on}};
  }
  return result;
}

export function afterExam(row:Observation, exams:Calendar) {
  if (!row.postExam) return;
  const on=exams.find(e=>e.examId===row.postExam!.id)?.examDateIso ?? row.postExam.on;
  return isIsoDay(on) ? addDaysToIsoDay(on,1) : undefined;
}

// Un identifiant par escale. Réutiliser la série, sa position et ses exemples.
// Ne déplacer ni un essai ouvert avec indice ni une séance postérieure au contrôle.
export function planAfterExam(catalog:Echo20sFlashChallenge[],log:Observation[],exams:Calendar) {
  if (!log.some(r=>r.postExam)) return catalog;
  let result=catalog;
  for (const [i,e] of catalog.entries()) {
    if (!e.sourceLessonId) continue;
    const row=log.find(r=>r.source===e.echoId && !r.consultedOnly && (r.contentRevision??0)===(e.contentRevision??0));
    if (!row?.postExam || (e.completedStatus!=='DUE_TONIGHT' && e.promotedOnIso && e.promotedOnIso>row.day) ||
        (e.completedStatus==='DUE_TONIGHT' && e.hintOnIso && e.hintOnIso===e.promotedOnIso)) continue;
    const next=afterExam(row,exams);
    if (!next || (next===e.dueOnIso && e.completedStatus!=='CONSOLIDATED')) continue;
    if (result===catalog) result=catalog.slice();
    const {hintOnIso:_,...item}=e;
    result[i]={...item,completedStatus:'SCHEDULED',dueOnIso:next};
  }
  return result;
}
