import { examTopic } from '@/ui/lecons/text';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { addDaysToIsoDay, frenchDayMonth, isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import { revisionPlan, stopoverPlannedIsoDay } from '@/engines/daily-life/horizon-radar';
import type { useEveningPlan } from '@/ui/piko/plan';
import { STAGE_LABEL } from '@/ui/lecons/radar';
import { missionShortTitle } from '@/ui/missions';
import { isReadableExam } from '../lisible';

export function WeekAhead({ plan }: { plan: ReturnType<typeof useEveningPlan> }) {
  const exams = usePrecepteurStore(s => s.horizonExams);
  if (!plan.now) return null;
  const today = localIsoDay(plan.now);
  const end = addDaysToIsoDay(today, 6);
  const days = new Map<string,string[]>();
  const load=new Map<string,number>();
  function add(day: string | undefined, text: string) {
    if (!isIsoDay(day) || day < today || day > end) return;
    days.set(day, [...(days.get(day) ?? []), text]);
  }
  for (const item of plan.adjusted) if (isIsoDay(item.decision)) {
    add(item.decision, 'Prévu ensemble · ' + item.title);
    if (item.decision > today) add(item.due, 'À rendre · ' + item.title);
  }
  for (const item of plan.missing) add(item.dueOnIso, 'À rendre · ' + item.title);
  for (const {mission} of plan.upcoming) add(mission.releaseOnIso, 'Disponible · ' + missionShortTitle(mission));
  for (const {mission} of [...plan.pending, ...plan.upcoming]) add(mission.dueOnIso, 'À rendre · ' + missionShortTitle(mission));
  for (const exam of exams.filter(isReadableExam)) {
    add(exam.examDateIso, 'Contrôle · ' + (examTopic(exam.topicTitleFr) || exam.topicTitleFr));
    for (const step of revisionPlan(exam).microStopovers) {
      if (!step.completed) {
        const date=stopoverPlannedIsoDay(exam,step);
        add(date,(examTopic(exam.topicTitleFr) || exam.topicTitleFr)+' · '+STAGE_LABEL[step.stage]+' ('+step.durationMinutes+' min)');
        load.set(date,(load.get(date) ?? 0)+step.durationMinutes);
      }
    }
  }
  // Une date d’apparition ne remplace jamais une échéance.
  const unknown = [...plan.pending, ...plan.upcoming].filter(({mission}) =>
    mission.aidsSource === 'agent' && !mission.observatory && !mission.dueOnIso &&
    mission.dueStatus !== 'none' && (!mission.releaseOnIso || mission.releaseOnIso <= end));
  if (!days.size && !unknown.length) return null;
  return <details className="rounded-btn bg-bg/70 px-4">
    <summary className="tap cursor-pointer py-3 font-semibold">Les 7 prochains jours</summary>
    <dl className="divide-y divide-line">
      {[...days].sort(([a],[b]) => a.localeCompare(b)).map(([day, items]) =>
        <div key={day} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[9rem_1fr]">
          <dt className="text-sm font-semibold text-ink-soft">{day === today ? 'Aujourd’hui' : frenchDayMonth(day)}</dt>
          <dd className="space-y-1 break-words">
            {!!load.get(day) && <p className="font-semibold text-kelp">Révisions facultatives · {load.get(day)} min au total{load.get(day)!>5 && ' · une activité peut suffire'}</p>}
            {items.map((text,i) => <p key={i}>{text}</p>)}</dd>
        </div>)}
    </dl>
    {!!unknown.length && <div className="space-y-1 py-3">
      <p className="font-semibold">Date de rendu à préciser si le professeur en a donné une</p>
      <ul className="list-disc pl-5">
        {unknown.map(({mission}) => <li key={mission.missionId}>{missionShortTitle(mission)}</li>)}
      </ul>
    </div>}
  </details>;
}
