import { standaloneRecall } from '@/shared/practice-context';
import { lessonLanguage, answerLanguage, type SchoolLanguage } from '@/shared/agent/answer-language';
import type { LessonQuestion } from '@/shared/correction';
import type { MemoryAid } from '@/shared/agent/memory-aid';
import type { StudySupport } from '@/shared/agent/study-support';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { SpatialLessonStopover } from '@/engines/scaffolding-6e/spatial-lesson-map';
import type { PlayableLesson } from '@/ui/lecons/data';
import { fogQuestion } from '@/ui/lecons/text';
import { hasEtudeMission } from '@/ui/mission/EtudeMission';
import { builtInLesson, builtInMission, type Scene } from './presets';

type Document = StudySupport['content'];
type Source = Extract<Document, { type: 'diagram' | 'chart' | 'map' | 'timeline' | 'chain' | 'visual_cards' }>;
type Graph = Extract<Extract<LessonVisual, { kind: 'learning_activity' }>['activity'], { type: 'chart' }>;
export type Picture = MemoryAid['visual'] | Scene | Source | Graph | { type:'week'; every:boolean };
export type MemoryItem = { question: string; answerLanguage?:SchoolLanguage; takeaway: string; visual?: Picture; spoken?: boolean; review?: LessonQuestion; reviewSupport?: StudySupport };

function picture(source?: Document): Source | undefined {
  switch (source?.type) {
    case 'visual_cards': case 'diagram': case 'map': case 'timeline': case 'chart': case 'chain':
      return source;
  }
}

// Only replay a diagram whose solution is known to the engine. Never guess from a child's text.
function fromLesson(visual?: LessonVisual): Picture | undefined {
  if (visual?.kind === 'historical_timeline') return { type: 'timeline', events: visual.events };
  if (visual?.kind !== 'learning_activity') return;
  const a = visual.activity;
  switch (a.type) {
    case 'visual_cards': case 'diagram': case 'map': case 'chart': return a;
    case 'practice':
      if (visual.response?.type === 'order') {
        return { type: 'steps', items: visual.response.items.map((text, i) => ({ label: 'Étape ' + (i + 1), text })) };
      }
  }
}

export function lessonItem(lesson: PlayableLesson, stop: SpatialLessonStopover): MemoryItem {
  if (stop.memoryAid) return { ...stop.memoryAid, spoken: true };
  const preset = !lesson.provenance && builtInLesson(lesson.lessonId, stop.stopoverNumber);
  if (preset) return preset;
  const visual = fromLesson(stop.visual) ?? picture(stop.support?.content);
  return {
    question: fogQuestion(stop.fogQuestionPrompt),
    takeaway: stop.keyPoint || stop.visibleSummary,
    visual, spoken: Boolean(lesson.provenance),
  };
}

export function lessonItems(lesson: PlayableLesson, priority: number[] = []): MemoryItem[] {
  // Le serveur retrouve la question dans le cours autorisé par cette position,
  // même si le bilan affiche d’abord les rappels les plus utiles.
  const review = (recall: number): LessonQuestion => ({
    lessonId: lesson.lessonId, revision: lesson.contentRevision ?? 0, question: { recall },
  });
  const stops = lesson.stopovers.map((stop, i) => {
    const item = lessonItem(lesson, stop);
    const language = item.question===fogQuestion(stop.fogQuestionPrompt)
      ? lessonLanguage(stop,lesson.subjectBridgeColor)
      : answerLanguage(item.question,lesson.subjectBridgeColor==='VIOLET_ANGLAIS');
    return { ...item, ...(language && {answerLanguage:language}), review: review(i), reviewSupport: stop.support && !standaloneRecall(item.question) ? stop.support : undefined };
  });
  const others = [...lesson.trueOrTrapStatements, lesson.roleReversalChallenge]
    .flatMap((item, i) => item.memoryAid ? [{ ...item.memoryAid, spoken: true, review: review(stops.length + i) }] : []);
  const revisit = priority.flatMap(number => {
    const index = lesson.stopovers.findIndex(s => s.stopoverNumber === number);
    return index < 0 ? [] : [stops[index]];
  });
  return unique([...revisit, ...stops.filter(s => s.visual), ...others, ...stops.filter(s => !s.visual)]);
}

function unique(items: MemoryItem[]) {
  return items.filter((item, index) => items.findIndex(other => other.question === item.question &&
    other.takeaway === item.takeaway && JSON.stringify(other.visual) === JSON.stringify(item.visual)) === index);
}

export function missionItem(mission: SlicedHomeworkMission, step: MonoconsigneStep): MemoryItem | undefined {
  if (mission.homeworkMode === 'organize_only') return;
  if (hasEtudeMission(mission, step)) return builtInMission(mission.missionId, step.stepNumber);
  if (mission.aidsSource !== 'agent' || (step.stepKind === 'answer' && mission.answerMode !== 'verified_key')) return;
  if (step.memoryAid) return { ...step.memoryAid, spoken: true };

  const visual = fromLesson(step.visual) ?? picture(step.support?.content);
  if (!visual) return;
  switch (visual.type) {
    case 'visual_cards': return { question: 'Quel indice te permet de choisir la bonne étiquette ?', takeaway: '', visual };
    case 'chart': return { question: 'Comment retrouver une valeur sur le graphique ?',
      takeaway: 'Pars du repère sur l’axe horizontal. Rejoins le point ou la barre, puis lis la hauteur sur l’autre axe.', visual };
    case 'timeline': return { question: 'Quel événement arrive en premier ?',
      takeaway: 'Lis la frise de gauche à droite, du plus ancien au plus récent.', visual };
    case 'steps': case 'chain': return { question: 'Dans quel ordre les étapes se suivent-elles ?',
      takeaway: 'Explique comment chaque étape prépare la suivante.', visual };
    case 'map': return { question: 'Comment peux-tu retrouver un lieu ?',
      takeaway: 'Choisis un repère proche. Décris la position du lieu par rapport à ce repère.', visual };
    case 'diagram': return { question: 'Quel détail aide à retrouver chaque nom ?',
      takeaway: visual.description ?? 'Associe chaque nom à une forme et à sa position sur le schéma.', visual };
  }
}

export function missionItems(mission: SlicedHomeworkMission) {
  return unique(mission.steps.flatMap(step => missionItem(mission, step) ?? []));
}
