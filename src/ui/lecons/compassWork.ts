import type { CompassTask } from '@/engines/lesson-visual/recipe';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { compassMaxOpening, expectedOpening } from '@/engines/lesson-visual/compass-construction';
import type { Pt } from '@/engines/geometry/vec';
import { contentFingerprint } from '@/stores/backupFormat';
import { stepDraftKey } from '@/ui/mission/stepDraft';

export interface CompassWork {
  center: Pt | null;
  opening: number;
  traced: boolean;
  stepChecked: number;
}
export const blankCompass: CompassWork = { center:null, opening:1, traced:false, stepChecked:0 };

export function compassWorkKey(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  return stepDraftKey(mission.missionId, step.stepNumber) + '/compas-' +
    contentFingerprint([String(mission.parentPreparation?.revision ?? ''), mission.rawStatementText, step.planAHighEnergy.instructionLine, JSON.stringify(step.visual)]);
}

/** La reprise repart des gestes mesurés. Une réponse écrite ne suffit jamais à fabriquer un cercle. */
export function readConstruction(value: unknown, task: CompassTask): CompassWork | undefined {
  if (typeof value !== 'string' || value.length > 300) return;
  try {
    const {center, opening, traced, stepChecked} = JSON.parse(value);
    if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y) ||
        center.x < 82 || center.x > 274 || center.y < 76 || center.y > 126 ||
        !Number.isFinite(opening) || opening < 0.5 || opening > compassMaxOpening(task) ||
        !Number.isInteger(opening * 10) || typeof traced !== 'boolean' || !Number.isInteger(stepChecked)) return;
    if (traced ? Math.abs(opening - expectedOpening(task)) > 1e-6 || stepChecked < 1 || stepChecked > 3 : stepChecked !== 0) return;
    return { center:{x:center.x, y:center.y}, opening, traced, stepChecked };
  } catch { return; }
}

export function submittedCircle(mission: SlicedHomeworkMission, step: MonoconsigneStep, drafts: Record<string,unknown>) {
  const visual = step.visual;
  if (step.visualOutput !== 'submit' || visual?.kind !== 'plane_geometry' || !visual.construction) return;
  const task = visual.construction;
  const work = readConstruction(drafts[compassWorkKey(mission,step)], task);
  if (!work?.traced || !work.center) return;
  return { center: work.center, label: task.center, radius: work.opening };
}
