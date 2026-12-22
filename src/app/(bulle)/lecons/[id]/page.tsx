'use client';

/**
 * Leçon active « zéro stylo » (mode Bulle). L'identifiant de la route est la clé du catalogue ;
 * une leçon introuvable affiche un message doux, jamais une page d'erreur.
 */

import { useEffect } from 'react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useFamilyLessonsWithDates } from '@/ui/lecons/useFamilyLessons';
import { LessonCovers } from '@/ui/lecons/lessonParts';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { workReturn } from '@/ui/famille/homework-navigation';
import { useParams, useSearchParams } from 'next/navigation';
import { getLesson } from '@/ui/lecons/data';
import { LessonNotFound } from '@/ui/lecons/LessonNotFound';
import { LessonPlayer } from '@/ui/lecons/LessonPlayer';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { AgentContentBridge } from '@/ui/sync/AgentContentBridge';

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function LeconActivePage() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const targetExamId = search.get('controle') || undefined;
  const raw = params?.id;
  const id = safeDecode(Array.isArray(raw) ? raw[0] : (raw ?? ''));
  const returnTo = workReturn(search, id);
  const { lessons: imported, covers } = useFamilyLessonsWithDates(usePrecepteurStore(s => s.importedLessons));
  // Une leçon supprimée de cet appareil (« Gérer les leçons ») ne s'ouvre plus, même par son adresse, et n'y est pas réenregistrée.
  const deleted = useLessonProgress(s => shelfState(s.shelf, id) === 'deleted');
  const lesson = deleted ? null : getLesson(id, imported);
  const opened = deleted ? undefined : imported.find(item => item.lessonId === id);
  const profile = useFamilyStore(selectActiveProfile);
  useEffect(() => {
    if (!opened || !profile?.syncChildKey || profile.demo || selectActiveProfile(useFamilyStore.getState())?.id !== profile.id) return;
    const current = usePrecepteurStore.getState().importedLessons;
    const prior = current.find(item => item.lessonId === id);
    if (!prior || (prior.contentRevision ?? 0) < (opened.contentRevision ?? 0))
      usePrecepteurStore.setState({ importedLessons: prior ? current.map(item => item === prior ? opened : item) : [...current, opened] });
  }, [id, opened, profile]);
  return (
    <LessonCovers value={covers}>
      {id.startsWith('lecon-agent-') ? <AgentContentBridge /> : null}
      {lesson ? <LessonPlayer key={lesson.lessonId} lesson={lesson} targetExamId={targetExamId} returnTo={returnTo} /> : <LessonNotFound returnTo={returnTo} />}
    </LessonCovers>
  );
}
