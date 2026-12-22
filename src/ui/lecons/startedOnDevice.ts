import { usePrecepteurStore } from "@/stores/usePrecepteurStore";
import { readStartedLessonIds } from "@/stores/lessonProgressRecords";
import { useLessonProgress } from "./useLessonProgress";

export function lessonStartedOnDevice(lessonId: string, includeCompleted = true): boolean | undefined {
  if (!usePrecepteurStore.getState().importedLessons.some(lesson => lesson.lessonId === lessonId)) return false;
  const progress = useLessonProgress.getState();
  if (progress.resume[lessonId]) return true;
  if (progress.done[lessonId]) return includeCompleted;
  const { started, complete } = readStartedLessonIds();
  if (started.has(lessonId)) return true;
  return complete ? false : undefined;
}
