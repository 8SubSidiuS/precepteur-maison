/** Classement commun à « Mes leçons » et au cartable synchronisé lu par le MCP. */
import { isRecord } from './persistedShape';

/** Une leçon rangée : archivée (récupérable) ou supprimée de cet appareil (définitif), et le jour du geste (AAAA-MM-JJ). */
export interface ShelvedLesson {
  state: 'archived' | 'deleted';
  day: string;
}

/** L'état rangé d'une leçon : seulement une entrée propre de `shelf` (un identifiant comme `toString` n'en est pas une). */
export function shelfState(shelf: Record<string, ShelvedLesson>, lessonId: string): ShelvedLesson['state'] | undefined {
  return Object.hasOwn(shelf, lessonId) ? shelf[lessonId].state : undefined;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeShelf(value: unknown): Record<string, ShelvedLesson> {
  const clean: Record<string, ShelvedLesson> = {};
  if (!isRecord(value)) return clean;
  for (const [id, entry] of Object.entries(value)) {
    if (!id || !isRecord(entry)) continue;
    const { state, day } = entry;
    if ((state !== 'archived' && state !== 'deleted') || typeof day !== 'string' || !DAY.test(day)) continue;
    clean[id] = { state, day };
  }
  return clean;
}

export type LessonDoneRecords = Record<string, { count: number; lastDay: string }>;

/** Ne garde que les leçons faites bien formées (ce qui vient du disque peut être abîmé : « Mes leçons » ne doit pas planter). */
export function sanitizeDone(value: unknown): LessonDoneRecords {
  const clean: LessonDoneRecords = {};
  if (!isRecord(value)) return clean;
  for (const [lessonId, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue;
    const { count, lastDay } = entry;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) continue;
    if (typeof lastDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lastDay)) continue;
    clean[lessonId] = { count, lastDay };
  }
  return clean;
}

export function lessonBucket(shelf: Record<string, ShelvedLesson>, done: ReadonlySet<string>, lessonId: string) {
  // Ranger une leçon ne lui fait pas perdre sa progression. Elle ne compte que dans les archives.
  return shelfState(shelf, lessonId) ?? (done.has(lessonId) ? 'completed' : 'active');
}

export function classifyLessons<T extends { lessonId: string }>(
  lessons: readonly T[], shelf: Record<string, ShelvedLesson>, done: ReadonlySet<string>,
) {
  const seen = new Set<string>();
  const entries = [];
  const counts = { active: 0, completed: 0, archived: 0, total: 0 };
  for (const lesson of lessons) {
    if (seen.has(lesson.lessonId)) continue;
    seen.add(lesson.lessonId);
    const status = lessonBucket(shelf, done, lesson.lessonId);
    if (status === 'deleted') continue;
    counts[status]++;
    counts.total++;
    entries.push({ lesson, status });
  }
  return { entries, counts };
}
