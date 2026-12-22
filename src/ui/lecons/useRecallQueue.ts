import type { useEveningPlan } from '@/ui/piko/plan';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { firstDueEcho } from '@/engines/daily-life/practice-history';
import { guidedCount } from '@/engines/daily-life/skills';
import { MAX_ECHOES_PER_EVENING } from '@/engines/daily-life/echo-scheduler';
import { useLessonProgress, shelfState } from './useLessonProgress';
import { guidedDue } from './guidedRecall';

// Même file à l’accueil et dans les devoirs. La réservation n'écrit rien
// dans le journal et ne remplace jamais une question déjà ouverte.
export function useRecallQueue(plan:ReturnType<typeof useEveningPlan>, skipped?:string[]) {
  const catalog=usePrecepteurStore(s=>s.echo20sCatalog);
  const results=usePrecepteurStore(s=>s.echo20sResultsMap);
  const log=usePrecepteurStore(s=>s.practiceLog);
  const drafts=useToolDraftStore(s=>s.drafts);
  const exams=usePrecepteurStore(s=>s.horizonExams);
  const shelf=useLessonProgress(s=>s.shelf);
  const reviewed=log.flatMap(row=>{
    const id=row.postExam && row.source.match(/^echo-(lecon-.+)-e\d+$/u)?.[1];
    return id && !shelfState(shelf,id) ? [id] : [];
  });
  const eligible=[...new Set([...plan.completed,...reviewed])];
  const candidate=plan.loaded ? guidedDue(plan.day,eligible,plan.local,log,catalog,drafts,exams) : undefined;
  const spent=guidedCount(log,plan.day)+catalog.filter(e=>e.promotedOnIso===plan.day &&
    (e.completedStatus!=='DUE_TONIGHT' || !!results[e.echoId])).length;
  const waiting=firstDueEcho(catalog,results,skipped);
  const guided=!waiting || candidate?.reserved ? candidate : undefined;
  const remaining=MAX_ECHOES_PER_EVENING-spent;
  const echo=remaining>(guided?.reserved ? 1 : 0) ? waiting : undefined;
  return {guided,echo,spent,eligible};
}
