import { findStopoverOfTheDay, revisionPlan, type UpcomingExamHorizonItem } from './horizon-radar';
import { skillForExam, summarizeSkills, type Observation } from './skills';

/** L'échéance prime. À date égale, privilégier la notion à retravailler.
 * Une activité terminée suffit pour le soir, sans cocher les autres. */
export function eveningExams(exams:UpcomingExamHorizonItem[],log:Observation[],day:string,quiet:boolean) {
  const skills=summarizeSkills(log);
  const attention=(exam:UpcomingExamHorizonItem)=> {
    const skill=skills.find(s=>skillForExam(exam,s));
    return skill?.needsHelp || skill?.needsProduction ? 0 : skill?.varied ? 2 : 1;
  };
  const future=exams.filter(e=>e.daysUntilExam>0).sort((a,b)=>a.daysUntilExam-b.daysUntilExam || attention(a)-attention(b));
  const finished=!!day && exams.some(e=>e.microStopovers.some(s=>s.completed && s.completedOn===day));
  const due=future.filter(findStopoverOfTheDay);
  const next=due[0] ?? future.find(e=>revisionPlan(e).microStopovers.some(s=>!s.completed)) ?? future[0];
  return {next,finished,due:finished ? [] : due.slice(0,quiet && due[0]?.daysUntilExam!==due[1]?.daysUntilExam ? 1 : 2)};
}
