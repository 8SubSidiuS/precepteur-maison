'use client';

/**
 * « Ma fiche » d'une leçon (mode Bulle) : le cours à relire ou imprimer, sans les exercices.
 * Une leçon introuvable ou supprimée de cet appareil affiche le même message doux que la leçon elle-même.
 */

import { useParams } from 'next/navigation';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { getLesson } from '@/ui/lecons/data';
import { LessonFiche } from '@/ui/lecons/LessonFiche';
import { LessonNotFound } from '@/ui/lecons/LessonNotFound';
import { useFamilyLessonsWithDates } from '@/ui/lecons/useFamilyLessons';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { AgentContentBridge } from '@/ui/sync/AgentContentBridge';

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function FicheLeconPage() {
  const params = useParams<{ id: string }>();
  const raw = params?.id;
  const id = safeDecode(Array.isArray(raw) ? raw[0] : (raw ?? ''));
  const { lessons: imported, createdAt } = useFamilyLessonsWithDates(usePrecepteurStore(s => s.importedLessons));
  const deleted = useLessonProgress(s => shelfState(s.shelf, id) === 'deleted');
  const lesson = deleted ? null : getLesson(id, imported);
  return (
    <>
      {id.startsWith('lecon-agent-') ? <AgentContentBridge /> : null}
      {lesson ? <LessonFiche key={lesson.lessonId} lesson={lesson} createdAt={createdAt.get(id)} /> : <LessonNotFound />}
    </>
  );
}
