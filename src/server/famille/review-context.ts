import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import { studyDocuments, studyDocumentHeading, documentLines, numberedPassage, type StudyDocumentData, type StudySupport } from '@/shared/agent/study-support';
import type { ImportedLesson } from '@/shared/agent/schema';
import type { CorrectionPair, LessonReviewTarget } from '@/shared/correction';
import { verifiedHere } from '@/shared/homeworkAnswer';
import { identifies } from '@/shared/privateText';

/**
 * Ce que la fiche publiée contient pour juger une réponse, mis en texte pour Codex. Tout vient de la
 * publication validée, jamais du navigateur. Un champ qui nomme un membre de la famille est écarté.
 */
export type ReviewContext = Omit<CorrectionPair, 'instruction' | 'answer' | 'intent' | 'previous' | 'remark'>;

const limits = { subject: 40, statement: 1200, support: 3000, criteria: 900, reference: 600 };

function bounded(fields: ReviewContext, names: string[]): ReviewContext {
  return Object.fromEntries(Object.entries(fields).flatMap(([key, value]) => {
    const text = value?.trim();
    if (!text || identifies(text, names)) return [];
    const max = limits[key as keyof typeof limits];
    return [[key, text.length <= max ? text : text.slice(0, max - 12).replace(/\s+\S*$/u, '') + ' […coupé]']];
  }));
}

const degrees = (value: number, positive: string, negative: string) =>
  Math.abs(Math.round(value * 10) / 10) + '° ' + (value >= 0 ? positive : negative);

function documentText(doc: StudyDocumentData): string {
  const c = doc.content;
  const heading = studyDocumentHeading(doc) + '. ' + doc.context;
  if (c.type === 'table') return [heading, ...(c.double_entry ? [c.double_entry.column_axis + ' / ' + c.double_entry.value_label] : []),
    c.columns.join(' | '), ...c.rows.map(row => row.join(' | '))].join('\n');
  if (c.type === 'text') {
    const numbered = numberedPassage(c);
    return [heading, numbered ? numbered.groups.flatMap(group => group.map(line => line.number + '. ' + line.text)).join('\n') : c.passage,
      ...(doc.glossary ?? []).map(entry => entry.term + ' : ' + entry.meaning)].join('\n');
  }
  const lines = [...new Set(documentLines(doc))].join('\n');
  // Les étiquettes seules ne disent pas où sont les lieux : la question porte souvent là-dessus.
  if (c.type === 'map') return [lines, ...c.places.map(place =>
    place.label + ' : ' + degrees(place.lat, 'nord', 'sud') + ', ' + degrees(place.lon, 'est', 'ouest'))].join('\n');
  if (c.type === 'image' || c.type === 'diagram' || c.type === 'cube_net')
    return 'Document non transmis : une image. En voici la description.\n' + lines;
  return lines;
}

export function supportText(support?: StudySupport) {
  return support && studyDocuments(support).map(documentText).join('\n\n');
}

function visualText(visual?: LessonVisual) {
  if (!visual) return;
  if (visual.kind !== 'learning_activity') return 'Document non transmis : une figure interactive (' + visual.kind.replaceAll('_', ' ') + ').';
  // Les données de l'activité, sans sa clé de correction, qui passe par reference.
  return 'Activité affichée, en données : ' + visual.instruction + '\n' + JSON.stringify(visual.activity);
}

const joined = (...parts: (string | undefined)[]) => parts.filter(Boolean).join('\n\n') || undefined;

export function stepReviewContext(mission: SlicedHomeworkMission, step: MonoconsigneStep, names: string[]) {
  const plan = step.planAHighEnergy;
  const statement = mission.rawStatementText?.trim();
  return bounded({
    subject: mission.subjectLabel,
    statement: statement && !plan.instructionLine.includes(statement) ? statement : undefined,
    support: joined(supportText(step.support), visualText(step.visual)),
    criteria: [...new Set([...(step.reviewCriteria ?? []), step.selfCheck].filter(Boolean))].join('\n'),
    reference: verifiedHere(mission, step)
      ? [...new Set([plan.expectedUserCompletion, ...plan.acceptableSynonyms])].filter(Boolean).join(' / ') : undefined,
  }, names);
}

export function lessonReviewContext(target: LessonReviewTarget, lesson: ImportedLesson | undefined, names: string[]) {
  if (!lesson) return {};
  const { question } = target;
  const subject = lesson.subjectLabel;
  if (question === 'role') {
    const role = lesson.roleReversalChallenge;
    const stop = lesson.stopovers.find(s => s.support?.title === role.supportRef);
    return bounded({ subject, support: supportText(stop?.support),
      reference: [role.mistakeToCorrect, ...(role.acceptedCorrections ?? [])].join(' / ') }, names);
  }
  if (typeof question === 'object' && 'recall' in question && question.recall >= lesson.stopovers.length) {
    const challenge = [...lesson.trueOrTrapStatements, lesson.roleReversalChallenge][question.recall - lesson.stopovers.length];
    return bounded({ subject, reference: challenge?.memoryAid?.takeaway }, names);
  }
  const stop = typeof question === 'object' && 'recall' in question ? lesson.stopovers[question.recall]
    : lesson.stopovers.find(s => s.stopoverNumber === (typeof question === 'object' ? question.oral : question));
  if (!stop) return {};
  const visual = typeof question === 'number' ? stop.visual : undefined;
  const task = visual?.kind === 'learning_activity' ? visual.response : undefined;
  const expected = task?.type === 'short_text' ? task.accepted.join(task.match === 'keywords' ? ' + ' : ' / ')
    : task?.type === 'number' ? task.value + ' ' + (task.unit ?? '') : undefined;
  const recalled = typeof question === 'object' && 'recall' in question && stop.memoryAid ? stop.memoryAid.takeaway : undefined;
  return bounded({
    subject,
    statement: joined('Leçon : ' + stop.visibleSummary, stop.keyPoint),
    support: joined(supportText(stop.support), visualText(stop.visual)),
    reference: expected ?? recalled ?? [stop.expectedFogAnswer, ...(stop.expectedFogAnswers ?? [])].join(' / '),
  }, names);
}
