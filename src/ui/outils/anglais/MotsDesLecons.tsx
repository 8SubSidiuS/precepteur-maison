'use client';

/**
 * Les mots des leçons d'anglais déjà terminées : avec leur sens, leur son s'il existe, et un bouton pour les garder.
 * Ce sont ceux de son prochain contrôle. Une leçon pas encore finie n'y est pas : ses mots sont les réponses de ses exercices.
 */

import { SPATIAL_LESSON_MAPS_6E_CATALOG } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { WordAudio } from '@/ui/lecons/EnglishPractice';
import voices from '@/ui/lecons/prononciations-catalogue';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { revealOnOpen } from '../reveal';
import { ListeDeMots, type KeepWords } from './ListeDeMots';

const CATALOGUE = Object.values(SPATIAL_LESSON_MAPS_6E_CATALOG).map((lesson) =>
  lesson.lessonId === voices.lessonId ? { ...lesson, pronunciation: voices.clips } : lesson);

export function MotsDesLecons(keep: KeepWords) {
  const imported = usePrecepteurStore((s) => s.importedLessons);
  const done = useLessonProgress((s) => s.done);
  const shelf = useLessonProgress((s) => s.shelf);
  const lessons = [...imported, ...CATALOGUE].filter((lesson) =>
    lesson.subjectBridgeColor === 'VIOLET_ANGLAIS' && lesson.syllablePuzzles?.length &&
    Object.hasOwn(done, lesson.lessonId) && shelfState(shelf, lesson.lessonId) !== 'deleted');
  if (!lessons.length) return null;

  return (
    <section aria-label="Les mots de tes leçons" className="space-y-2">
      {lessons.map((lesson) => (
        <details key={lesson.lessonId} className="child-options">
          <summary onClick={revealOnOpen}>Les mots de ta leçon : {lesson.chapterTitle}</summary>
          <ListeDeMots {...keep} words={(lesson.syllablePuzzles ?? []).map(({ fullWord, frenchMeaning }) => ({ en: fullWord, fr: frenchMeaning }))}
            listen={(en) => <WordAudio lesson={lesson} word={en} />} />
        </details>
      ))}
    </section>
  );
}
