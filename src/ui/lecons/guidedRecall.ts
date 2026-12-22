import { afterExam } from '@/engines/daily-life/after-exam';
import { contentFingerprint } from '@/stores/backupFormat';
import { addDaysToIsoDay, isIsoDay } from '@/engines/daily-life/day-clock';
import { MAX_ECHOES_PER_EVENING, type Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { guidedCount, success, type Observation } from '@/engines/daily-life/skills';
import { echoIdOf, lessonRevisionQuestions } from '@/ui/mission-end/lesson-echoes';
import { getLesson, revisionId } from './data';

export function guidedKey(day:string, selected:string) {
  return 'revision/' + contentFingerprint([JSON.stringify([day,selected])]);
}

// Les questions non autonomes restent dans leur leçon. Aucune copie du document
// ni nouvelle réponse dans le catalogue des questions éclair.
export function guidedDue(today:string, completed:string[], local:Parameters<typeof getLesson>[1],
  log:Observation[], catalog:Echo20sFlashChallenge[], drafts:Record<string,unknown> = {},exams:Parameters<typeof afterExam>[1]=[]) {
  if (!isIsoDay(today) || !completed.length) return;
  const taken = catalog.filter(e=>e.promotedOnIso===today || e.completedStatus==='DUE_TONIGHT').length;
  const guided = guidedCount(log,today);
  const full = taken + guided >= MAX_ECHOES_PER_EVENING;
  // Seule une proposition encore libre peut céder sa place. Une réponse ou
  // une consultation de la solution utilise déjà une place du soir.
  const used = guided + catalog.filter(e=>e.promotedOnIso===today && e.completedStatus!=='DUE_TONIGHT').length;
  const pinned = catalog.filter(e=>e.completedStatus==='DUE_TONIGHT' && (!e.dueOnIso || e.hintOnIso===today)).length;
  const latest = new Map<string, Observation>();
  for (const row of log) {
    if (row.consultedOnly || row.kind==='challenge') continue;
    const key = JSON.stringify([row.source,row.contentRevision ?? 0]);
    if (!latest.has(key)) latest.set(key,row);
  }
  return completed.flatMap(id=>{
    const lesson = getLesson(id,local);
    if (!lesson) return [];
    return lessonRevisionQuestions(lesson).flatMap(q=>{
      if (!q.guidedOnly) return [];
      const source = echoIdOf(lesson,q.stopoverNumber);
      if (catalog.some(e=>e.echoId===source && e.series && (e.contentRevision ?? 0)===(lesson.contentRevision ?? 0))) return [];
      const row = latest.get(JSON.stringify([source,lesson.contentRevision ?? 0]));
      const selected = revisionId(lesson,q.stopoverNumber);
      const resume = Object.hasOwn(drafts,guidedKey(today,selected));
      if (!row || (!resume && row.kind==='review' && success(row.outcome))) return [];
      const due = afterExam(row,exams) ?? addDaysToIsoDay(row.day,success(row.outcome) ? 3 : 1);
      const reserved = resume || addDaysToIsoDay(due,2)<=today;
      const counted = resume && log.some(r=>r.day===today && r.source===source && r.guidedRecall && !r.consultedOnly);
      if (!counted && (used+pinned>=MAX_ECHOES_PER_EVENING || (full && !reserved))) return [];
      return due>today && !resume ? [] : [{lesson,selected,due,resume,reserved,
        topic:row.notion,subject:row.subject,document:!!q.lessonReview?.support || !!lesson.stopovers.find(s=>s.stopoverNumber===q.stopoverNumber)?.visual}];
    });
  }).sort((a,b)=>Number(b.resume)-Number(a.resume) || a.due.localeCompare(b.due))[0];
}
