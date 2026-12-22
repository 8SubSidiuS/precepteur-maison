import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { ImportedLesson } from '@/shared/agent/schema';

export type FamilyChild = { key: string; name: string };
export type HomeworkContent = { kind: 'mission'; mission: SlicedHomeworkMission } | { kind: 'lesson'; lesson: ImportedLesson };
export type HomeworkItem = {
  child: string; id: string; title: string; kind: HomeworkContent['kind']; status: 'draft' | 'published';
  /** Version effectivement distribuée par le MCP, pour rapprocher le cartable de l’accusé de réception. */
  deliveryVersion?: number;
  completed?: boolean; publishedDirectly?: boolean; reviewedBy?: string; reviewHref?: string; recovered?: boolean; release?: string; dueOnIso?: string;
  /** Les parties d'un chapitre restent dans leur ordre de lecture, même si la dernière est la plus récente. */
  chapter?: { key: string; part: number };
  /** Date de création (ISO). Absente pour une leçon récupérée sans date. */
  created?: string;
};
export type FamilyDirectory = { role: 'responsible' | 'parent' | 'child' | 'unlinked' | 'local'; children: FamilyChild[] };
export const homeworkId = (content: HomeworkContent) => content.kind === 'lesson' ? content.lesson.lessonId : content.mission.missionId;
/** Le titre d'une leçon, suivi de sa partie quand son chapitre est découpé : sinon ses parties portent le même titre. */
export const titleWithPart = (title: string, part?: { number: number; total: number }) =>
  part ? `${title} — partie ${part.number} sur ${part.total}` : title;
export const homeworkTitle = (content: HomeworkContent) =>
  content.kind === 'lesson' ? titleWithPart(content.lesson.chapterTitle, content.lesson.part) : content.mission.title;
