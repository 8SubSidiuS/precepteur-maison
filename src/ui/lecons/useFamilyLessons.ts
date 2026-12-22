'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ImportedLesson } from '@/shared/agent/schema';
import { isIsoDateTime } from '@/stores/backupFormat';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { shelfState, useLessonProgress } from './useLessonProgress';
import { lessonStartedOnDevice } from './startedOnDevice';
import { progressChanged, useActiveLessonRecipient } from './FamilyLessonProgress';
import { isSiteSignInRequired } from '@/ui/lib/siteGate';
import { coversOf } from '@/shared/lesson-covers';

export interface FamilyCourse {
  id: string;
  title: string;
  contentsLabel?: string;
  subjectBridgeColor?: ImportedLesson['subjectBridgeColor'];
  lessonSubject?: ImportedLesson['lessonSubject'];
  coverTheme?: string;
  subjectLabel?: string;
  child: string;
  childKey?: string;
  completed?: boolean;
  /** Date de création de la leçon sur le serveur (ISO), pour le tri « Derniers ajouts ». */
  createdAt?: string;
  /** Partie d'un chapitre découpé, et couverture attribuée parmi ses parties : à côté de la leçon, comme createdAt. */
  part?: ImportedLesson['part'];
  chapterId?: string;
  cover?: string;
  lesson?: ImportedLesson;
}

export type FamilyCourseIssue = 'sign-in' | 'association' | 'family-access' | 'unavailable';

function courseIssue(res: Response, status?: string): FamilyCourseIssue {
  if (isSiteSignInRequired(res) || status === 'SITE_IDENTITY_REQUIRED') return 'sign-in';
  if (status === 'NOT_PAIRED') return 'association';
  if (res.status === 403 && (status === 'FAMILY_ACCESS_REQUIRED' || !status)) return 'family-access';
  return 'unavailable';
}

export function useFamilyCourses(query: string | null) {
  const [response, setResponse] = useState<{query: string; courses: FamilyCourse[]; issue?: FamilyCourseIssue} | null>(null);
  useEffect(() => {
    if (query === null) return;
    let active = true;
    let pending: AbortController | undefined;
    async function load() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const res = await fetch('/api/famille/lecons' + query, { cache: 'no-store', signal: controller.signal });
        const json = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
        if (active && !controller.signal.aborted) {
          setResponse(res.ok && Array.isArray(json?.lessons)
            ? { query: query!, courses: json.lessons }
            : { query: query!, courses: [], issue: courseIssue(res, json?.status) });
        }
      } catch {
        if (active && !controller.signal.aborted) setResponse({query: query!, courses: [], issue: 'unavailable'});
      }
    }
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    const visibility = () => {
      if (document.visibilityState === 'hidden') { pending?.abort(); setResponse(null); }
      else refresh();
    };
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener(progressChanged, refresh);
    document.addEventListener('visibilitychange', visibility);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      active = false; pending?.abort(); window.clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener(progressChanged, refresh);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [query]);
  return response && response.query === query ? response : null;
}

export function useFamilyLessons(local: ImportedLesson[]) {
  return useFamilyLessonsWithDates(local).lessons;
}

/**
 * Les leçons de l'appareil complétées par celles de la famille, avec la date de création que le serveur connaît pour chacune.
 * Hors ligne, une leçon importée conserve la dernière date connue du profil, indépendamment de ses révisions.
 */
export function useFamilyLessonsWithDates(local: ImportedLesson[]): { lessons: ImportedLesson[]; chapterIds: ReadonlyMap<string, string>; createdAt: ReadonlyMap<string, string>; covers: ReadonlyMap<string, string> } {
  const result = useLessonsAndDates(local);
  return { ...result, covers: coversOf(result.lessons) };
}
function useLessonsAndDates(local: ImportedLesson[]): { lessons: ImportedLesson[]; chapterIds: ReadonlyMap<string, string>; createdAt: ReadonlyMap<string, string> } {
  const recipient = useActiveLessonRecipient();
  const response = useFamilyCourses(recipient ? '?' + recipient.query : null);
  const courses = response && !response.issue ? response.courses : null;
  const profileId = useFamilyStore(s => s.activeProfileId);
  const known = useLessonProgress(s => s.createdAt);
  const createdAt = useMemo(() => {
    const dates = new Map(Object.entries(known));
    for (const course of courses ?? []) {
      if (isIsoDateTime(course.createdAt)) dates.set(course.id, course.createdAt);
    }
    return dates;
  }, [known, courses]);
  useEffect(() => {
    if (!courses || !profileId || useFamilyStore.getState().activeProfileId !== profileId) return;
    // Ne jamais écrire dans une leçon (format strict), ni dater une fiche à sa première ouverture.
    const { shelf, createdAt: saved } = useLessonProgress.getState();
    const imported = new Set(local.map(lesson => lesson.lessonId));
    const changes = courses.flatMap(({ id, createdAt }) =>
      imported.has(id) && shelfState(shelf, id) !== 'deleted' && isIsoDateTime(createdAt) && saved[id] !== createdAt
        ? [[id, createdAt] as const] : []);
    if (changes.length) useLessonProgress.setState({ createdAt: { ...saved, ...Object.fromEntries(changes) } });
  }, [profileId, local, courses]);
  const chapterIds = useMemo(() => new Map((courses ?? []).flatMap(course =>
    course.chapterId ? [[course.id, course.chapterId] as const] : [])), [courses]);
  if (!courses) return { lessons: local, createdAt, chapterIds };
  // Recalculé à chaque rendu, comme avant : une leçon commencée entre-temps sur l'appareil garde sa version.
  const updates = new Map(courses.map(c => [c.id, c.lesson]));
  const refreshed = local.map(lesson => {
    const next = updates.get(lesson.lessonId);
    return next && (next.contentRevision ?? 0) > (lesson.contentRevision ?? 0) &&
      lessonStartedOnDevice(lesson.lessonId, false) === false ? next : lesson;
  });
  const ids = new Set(local.map(lesson => lesson.lessonId));
  return { lessons: [...courses.flatMap(c => c.lesson && !ids.has(c.id) ? [c.lesson] : []), ...refreshed], createdAt, chapterIds };
}
