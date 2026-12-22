import { recomputePreparation, type UpcomingExamHorizonItem, type HorizonMicroStopover } from '@/engines/daily-life/horizon-radar';
import { isRecord } from './persistedShape';

// Une version ancienne de la synchronisation a pu juxtaposer plusieurs copies.
// À l'intérieur d'un même instantané seulement, réunir les coches déjà obtenues.
// Entre deux instantanés c'est la fusion à trois voies qui respecte un décochage.
function validExam(value: unknown): value is UpcomingExamHorizonItem {
  return isRecord(value) && typeof value.examId === 'string' && Array.isArray(value.microStopovers) &&
    value.microStopovers.every(s => isRecord(s) && typeof s.stopoverId === 'string' && typeof s.completed === 'boolean');
}
export function normalizeExams(state: Record<string, unknown>) {
  const exams = state.horizonExams;
  if (!Array.isArray(exams)) return state;
  const groups = new Map<string, Map<string, HorizonMicroStopover>>();
  const ordered: unknown[] = [];
  for (const exam of exams) {
    if (!validExam(exam)) { ordered.push(exam); continue; }
    let steps = groups.get(exam.examId);
    if (!steps) {
      steps = new Map();
      groups.set(exam.examId, steps);
      ordered.push(exam);
    }
    for (const step of exam.microStopovers) {
      if (!steps.get(step.stopoverId)?.completed) steps.set(step.stopoverId, step);
    }
  }
  const horizonExams = ordered.map(item => {
    if (!validExam(item)) return item;
    const combined = { ...item, microStopovers: [...groups.get(item.examId)!.values()] };
    // Les très anciennes entrées sans compteur sont datées à l’ouverture du radar.
    return Number.isFinite(item.daysUntilExam) ? recomputePreparation(combined) : combined;
  });
  return { ...state, horizonExams };
}
