import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { submissionParts } from '@/ui/mission/submission';
import type { StudyMap } from '@/engines/lesson-visual/activities/schema';
import { submittedCircle } from '@/ui/lecons/compassWork';
import { formatLength } from '@/engines/geometry/measure';
import { chartReadings } from '@/engines/lesson-visual/activities/chart-reading';
import { dataTable } from '@/engines/lesson-visual/activities/data-display';
import { yearText } from '@/engines/lesson-visual/historical-date';
import { numberedPassage, studyDocumentHeading, studyDocuments, type StudyDocumentData } from '@/shared/agent/study-support';

const separate = 'Document original à joindre séparément.';
const audio = 'Enregistrement à joindre séparément.';

function rows(doc: StudyDocumentData): string[] {
  const c = doc.content;
  switch (c.type) {
    case 'chart':
    case 'data_display':
    case 'table': {
      const table = c.type === 'chart' ? chartReadings(c) : c.type === 'data_display' ? dataTable(c) : c;
      return table.rows.map(row => row.map((value, i) => table.columns[i] + ' ' + value).join('     |     '));
    }
    case 'text': {
      const numbered = numberedPassage(c);
      return [numbered?.groups.map(group => group.map(line => line.number + '   ' + line.text).join('\n')).join('\n\n') ?? c.passage];
    }
    case 'timeline': return [
      ...(c.periods ?? []).map(period => yearText(period.start) + ' – ' + yearText(period.end) + ' · ' + period.label),
      ...c.events.map(event => yearText(event.year) + ' · ' + event.label),
    ];
    case 'chain': return [c.arrow_meaning, c.start, ...c.links.map(link => link.label + ' → ' + link.to)];
    case 'image': return [c.description, separate];
    case 'listening':
    case 'recorded_listening': return [audio];
    default: return [separate];
  }
}

/** Seulement les sources de la consigne, sans corrigé, aide ni exemple résolu. */
export function homeworkDocuments(mission: SlicedHomeworkMission, drafts: Record<string,unknown> = {}) {
  const parts = submissionParts(mission,drafts);
  const documents: {title:string; sketch?:StudyMap; lines:string[]; separate:boolean; circle?:ReturnType<typeof submittedCircle>; missing?: number}[] = [];
  const seen = new Set<string>();
  for (const step of mission.steps) {
    for (const doc of step.support ? studyDocuments(step.support) : []) {
      if (doc.content.type === 'map' && doc.content.sketch_output === 'practice') continue;
      const part = parts.find(p => p.kind === 'map' && p.step === step && p.doc === doc);
      const key = JSON.stringify(doc) + (part ? step.stepNumber : '');
      if (seen.has(key)) continue;
      seen.add(key);
      const sketch = part?.kind === 'map' && part.attached ? part.sketch : undefined;
      const data = sketch ? ['Mon croquis · ' + sketch.legend] : part?.paper ? ['Croquis sur papier à joindre.',separate] : rows(doc);
      const lines = [doc.context, ...data, ...(doc.glossary ?? []).map(g => g.term + ' · ' + g.meaning),
        ...(doc.source ? ['Source · ' + doc.source] : []), ...Object.values(doc.attribution ?? {}).filter((v): v is string => !!v)];
      documents.push({title:studyDocumentHeading(doc), ...(sketch && {sketch:sketch.figure}), lines, separate:data.includes(separate) || data.includes(audio)});
    }
    if (!step.visual || step.visualOutput === 'practice') continue;
    const compass = step.visual.kind === 'plane_geometry' && step.visual.construction;
    if (step.visualOutput === 'submit') {
      const circle = submittedCircle(mission, step, drafts);
      const title = 'Construction de l’étape ' + step.stepNumber;
      const paper = parts.some(p=>p.kind === 'figure' && p.step === step && p.paper);
      documents.push(paper && !circle ? {title, lines:['Cercle sur papier à joindre.'],separate:true} : circle ? {title, circle, lines:['Centre ' + circle.label + ' · Rayon ' + formatLength(circle.radius)], separate:false}
        : {title, missing:step.stepNumber, lines:['Cercle à terminer ou à joindre sur papier.'], separate:true});
    } else if (step.visualOutput === 'paper') {
      documents.push({title:'Dessin sur papier de l’étape ' + step.stepNumber, lines:['Feuille à joindre séparément.'], separate:true});
    } else if (!compass) documents.push({title:'Illustration de l’étape ' + step.stepNumber, lines:[separate], separate:true});
  }
  return documents;
}
