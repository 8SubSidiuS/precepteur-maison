import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { studyDocuments, studyDocumentHeading } from '@/shared/agent/study-support';
import { contentFingerprint } from '@/stores/backupFormat';
import { compassWorkKey, submittedCircle } from '@/ui/lecons/compassWork';
import { printableSketch, sketchPart } from '@/ui/lecons/sketchWork';
import { stepDraftKey } from './stepDraft';

/** Les pièces à rendre sont indépendantes des réussites et du temps libre. */
export function submissionParts(mission: SlicedHomeworkMission, drafts: Record<string,unknown>) {
  if (mission.homeworkMode === 'organize_only') return [];
  return mission.steps.flatMap(step => {
    const n = step.stepNumber;
    const workKey = stepDraftKey(mission.missionId,n);
    const circles = [];
    if (step.visualOutput === 'submit' || step.visualOutput === 'paper') {
      const key = compassWorkKey(mission,step) + '/papier';
      const circle = submittedCircle(mission,step,drafts);
      const paper = drafts[key] === 'papier';
      circles.push({kind:'figure' as const, step, key, workKey, paper, circle,
        required:true, missing:!paper && !circle, title:step.visualOutput === 'paper' ? 'Dessin' : 'Cercle'});
    }
    const maps = (step.support ? studyDocuments(step.support) : []).flatMap(doc => {
      const map = doc.content;
      if (map.type !== 'map' || !map.compose_legend || map.sketch_output === 'practice') return [];
      const part = sketchPart(map);
      const key = workKey + '/carte-' + contentFingerprint([mission.rawStatementText,'croquis/',JSON.stringify(map)]);
      const sketch = printableSketch(map,drafts['support/' + workKey + '/' + part]);
      const signature = sketch && contentFingerprint([JSON.stringify(sketch)]);
      const attached = !!signature && drafts[key] === signature;
      const paper = drafts[key] === 'papier';
      const required = !!map.sketch_output;
      return [{kind:'map' as const, step, key, workKey, paper, required, map, doc, signature, attached,
        sketch, missing:required && !attached && !paper, title:'Croquis · ' + studyDocumentHeading(doc)}];
    });
    return [...circles,...maps];
  });
}
export type SubmissionPart = ReturnType<typeof submissionParts>[number];
export function missingWork(mission:SlicedHomeworkMission, drafts:Record<string,unknown>) {
  const parts = submissionParts(mission,drafts).filter(p => p.missing);
  return parts.length === 0 ? undefined : parts.length > 1 ? parts.length + ' dessins à joindre' :
    (parts[0].kind === 'map' ? 'Croquis' : parts[0].title) + ' à joindre';
}
