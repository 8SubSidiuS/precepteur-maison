import { sameExamTopic } from '@/engines/daily-life/exam-subject';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { examDays, refreshHorizonExamForDay, type UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { commitProgress, progressOwner } from './commitProgress';
import { horizonContextPatch, prepareHorizonExam, type PrecepteurStoreState } from './usePrecepteurStore';

type Owner = ReturnType<typeof progressOwner>;
type Announcement = Parameters<PrecepteurStoreState['addHorizonExam']>[0] & {examDateIso:string};

export function announceExam(owner:Owner, params:Announcement, choice?:UpcomingExamHorizonItem|'new') {
  const today = localIsoDay(new Date());
  if (!examDays(today,params.examDateIso)) return;
  let result:ReturnType<typeof prepareHorizonExam> | undefined;
  const saved = commitProgress(owner,state=>{
    const matches=state.horizonExams.filter(e=>sameExamTopic(e,params));
    if (!choice && matches.length) return;
    if (choice && choice!=='new' && !matches.some(e=>e.examId===choice.examId && e.examDateIso===choice.examDateIso)) return;
    result = prepareHorizonExam(state,params,today,choice && choice!=='new' ? choice.examId : null);
    return result.patch;
  });
  return saved ? result : undefined;
}

export function changeExamDate(owner:Owner, original:UpcomingExamHorizonItem, date:string) {
  const today = localIsoDay(new Date());
  if (!examDays(today,date)) return false;
  return commitProgress(owner,state=>{
    // Repartir des trois étapes en mémoire, même si la veille une seule était affichée.
    const current = state.horizonExams.find(e=>e.examId===original.examId);
    if (!current || current.examDateIso!==original.examDateIso) return;
    const updated = refreshHorizonExamForDay({...current,examDateIso:date},today);
    return horizonContextPatch(state,state.horizonExams.map(e=>e===current ? updated : e));
  });
}
