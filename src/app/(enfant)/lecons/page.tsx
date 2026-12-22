'use client';

/**
 * « Mes leçons » — des leçons de 10 minutes, zéro stylo, et le radar des contrôles à venir.
 * Un seul bouton principal : la leçon de l'étape du jour, sinon celle du contrôle le plus proche.
 * « Gérer les leçons » archive, ressort ou supprime des leçons après le code parent (`LessonShelf`) : une leçon archivée ou supprimée
 * n'est ni dans la liste, ni dans le choix rapide, ni mise en avant.
 */

import { ChevronDown, Radar, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFamilyLessonsWithDates } from '@/ui/lecons/useFamilyLessons';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { PageHeader } from '@/ui/kit';
import { lessonIdForExam, listLessons } from '@/ui/lecons/data';
import { HorizonRadar } from '@/ui/lecons/HorizonRadar';
import { LessonCard } from '@/ui/lecons/LessonCard';
import { LessonExplanations } from '@/ui/mission-end/ExplanationShelf';
import { LessonPicker } from '@/ui/lecons/LessonPicker';
import { LessonShelf } from '@/ui/lecons/LessonShelf';
import { useReturnToCard } from '@/ui/hooks';
import { pickFocusLesson, sortExamsByDate, type FocusReason } from '@/ui/lecons/radar';
import { deSubject } from '@/ui/lecons/subjects';
import { classifyLessons } from '@/stores/lessonShelf';
import { useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { examTopic, lessonHeading } from '@/ui/lecons/text';
import { lessonResumePoint } from '@/ui/lecons/resumePoint';

import { CompletedLessonsToggle, defaultLessonList, LessonListControls, orderLessons, timeOf } from '@/ui/lecons/LessonListControls';
import { LessonCovers, lessonChapter } from '@/ui/lecons/lessonParts';
import { subjectNameOf } from '@/ui/kit/Subject';
import { useCompletedOnServer } from '@/ui/lecons/FamilyLessonProgress';

function reasonText(reason: FocusReason): string | undefined {
  switch (reason.kind) {
    case 'due-stopover':
      return `Aujourd’hui, révise pour ton contrôle « ${examTopic(reason.exam.topicTitleFr)} ».`;
    case 'exam-soon':
      return `Cette leçon t’aide à préparer ton contrôle ${deSubject(reason.exam.subject)}.`;
    default:
      return undefined;
  }
}

export default function MesLeconsPage() {
  const byAge = useByAge();
  useReturnToCard('fiche-lecon-');
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const done = useLessonProgress((s) => s.done);
  const resume = useLessonProgress((s) => s.resume);
  const maps = useLessonProgress((s) => s.maps);
  const puzzles = useLessonProgress((s) => s.puzzles);
  const practice = useLessonProgress(s => s.practice);
  const roles = useLessonProgress((s) => s.roles);
  const resumeExamIds = useLessonProgress((s) => s.resumeExamIds);
  const shelf = useLessonProgress((s) => s.shelf);

  const { lessons: importedLessons, createdAt, chapterIds, covers } = useFamilyLessonsWithDates(usePrecepteurStore(s => s.importedLessons));
  const serverDone = useCompletedOnServer();
  const [options, setOptions] = useState(defaultLessonList);
  const [filters, setFilters] = useState(false);
  const doneIds = useMemo(() => new Set([...Object.keys(done), ...serverDone]), [done, serverDone]);
  const { lessons, archivedLessons, activeLessons, counts } = useMemo(() => {
    const { entries, counts } = classifyLessons(listLessons(importedLessons), shelf, doneIds);
    return {
      lessons: entries.filter(e => e.status !== 'archived').map(e => e.lesson),
      archivedLessons: entries.filter(e => e.status === 'archived').map(e => e.lesson),
      activeLessons: entries.filter(e => e.status === 'active').map(e => e.lesson),
      counts,
    };
  }, [importedLessons, shelf, doneIds]);
  const filtered = options.showDone ? lessons : activeLessons;
  // À priorité égale, proposer le chapitre le plus récent, tout en gardant ses parties dans l'ordre.
  const visible = useMemo(() => orderLessons(filtered, options.order === 'default' ? 'created' : options.order,
    l => lessonHeading(l).main, l => subjectNameOf(l.subjectBridgeColor, l.subjectLabel),
    l => timeOf(createdAt.get(l.lessonId)), l => lessonChapter(l, chapterIds.get(l.lessonId))), [filtered, createdAt, chapterIds, options.order]);
  const resumePoints = useMemo(() => new Map(lessons.map(lesson => [
    lesson.lessonId, lessonResumePoint(lesson, resume[lesson.lessonId], maps[lesson.lessonId], resumeExamIds[lesson.lessonId], puzzles[lesson.lessonId], roles[lesson.lessonId], practice[lesson.lessonId]),
  ])), [lessons, resume, maps, resumeExamIds, puzzles, roles, practice]);
  // Même périmètre que lessonPlan. Une leçon libre entre dans la soirée
  // quand elle a été commencée, et reste accessible dans tous les cas.
  const planned = new Set([...importedLessons.map(l => l.lessonId), ...Object.keys(resume), ...Object.keys(maps)]);
  const discover = new Set(activeLessons.filter(l => !planned.has(l.lessonId)).map(l => l.lessonId));
  const todo = counts.active - discover.size;
  const focus = useMemo(
    () =>
      pickFocusLesson(
        horizonExams,
        visible.map((lesson) => lesson.lessonId),
        doneIds, lessons
      ),
    [horizonExams, visible, doneIds, lessons]
  );
  const focusReason = focus?.reason;
  const priorityExam = focusReason?.kind === 'due-stopover' || focusReason?.kind === 'exam-soon' ? focusReason.exam : undefined;
  const featuredId = priorityExam ? focus?.lessonId : visible.find(lesson => resumePoints.get(lesson.lessonId))?.lessonId ??
    visible.find(lesson => planned.has(lesson.lessonId) && !doneIds.has(lesson.lessonId))?.lessonId;
  function priority(id: string) {
    if (id === featuredId) return 0;
    return resumePoints.get(id) ? 1 : discover.has(id) ? 3 : 2;
  }
  const orderedLessons = options.order === 'default'
    ? [...visible].sort((a, b) => priority(a.lessonId) - priority(b.lessonId))
    : visible;

  // Pour chaque leçon, le contrôle le plus proche qui s'y rattache.
  const examDaysByLesson = useMemo(() => {
    const map = new Map<string, number>();
    for (const exam of sortExamsByDate(horizonExams)) {
      const lessonId = lessonIdForExam(exam, lessons);
      if (lessonId && !map.has(lessonId)) map.set(lessonId, exam.daysUntilExam);
    }
    return map;
  }, [horizonExams, lessons]);

  function examFor(id: string) {
    return resumePoints.get(id)?.examId ?? (featuredId === id ? priorityExam?.examId : undefined);
  }

  function statusFor(id: string) {
    const point = resumePoints.get(id);
    return point ? `Reprendre · ${point.label}` : doneIds.has(id) ? 'Déjà faite' : discover.has(id) ? 'À découvrir' : 'À faire';
  }

  const showSpotlight = options.order === 'default' && orderedLessons.length > 0 && orderedLessons[0].lessonId === featuredId;
  const spotlightLesson = showSpotlight ? orderedLessons[0] : undefined;
  const gridLessons = showSpotlight ? orderedLessons.slice(1) : orderedLessons;

  function renderLessonCard(lesson: (typeof orderedLessons)[number]) {
    const isFocus = featuredId === lesson.lessonId;
    const point = resumePoints.get(lesson.lessonId);
    const focusExam = isFocus ? priorityExam : undefined;
    const resumedExam = point?.examId === undefined ? undefined : horizonExams.find(exam =>
      exam.examId === point.examId && lessonIdForExam(exam, lessons) === lesson.lessonId);
    return (
      <LessonCard
        key={lesson.lessonId}
        lesson={lesson}
        createdAt={createdAt.get(lesson.lessonId)}
        featured={isFocus}
        reason={isFocus && focus?.lessonId === lesson.lessonId && focusReason && point?.examId === undefined && (focusExam || !point) ? reasonText(focusReason) : undefined}
        resumeLabel={point?.label}
        doneCount={done[lesson.lessonId]?.count ?? Number(serverDone.has(lesson.lessonId))}
        examId={examFor(lesson.lessonId)}
        examInDays={point?.examId !== undefined ? resumedExam?.daysUntilExam : focusExam?.daysUntilExam ?? examDaysByLesson.get(lesson.lessonId)}
      />
    );
  }

  return (
    <LessonCovers value={covers}>
    <div className="lesson-library space-y-4 sm:space-y-6">
      <PageHeader
        title={byAge({ explorateur: 'Mes leçons', aventurier: 'Mes leçons', pilote: 'Leçons' })}
        action={
          <div className="lesson-shortcuts flex flex-wrap items-center gap-2">
            {orderedLessons.length > 0 && <LessonPicker createdAt={createdAt} lessons={orderedLessons} statusFor={statusFor} examFor={examFor} />}
            <a
              href="#controles-titre"
              className="tap only:col-span-full inline-flex min-h-11 items-center gap-1.5 rounded-btn px-2.5 text-sm font-semibold text-ink-soft underline decoration-line underline-offset-4 hover:bg-ink/5 hover:text-ink"
            >
              <Radar size={18} aria-hidden="true" /> Voir mes contrôles
            </a>
          </div>
        }
      />

      <section aria-labelledby="lecons-titre" className="space-y-4">
        <h2 id="lecons-titre" className="sr-only">
          Les leçons
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-btn bg-surface px-2 text-sm">
          <span className="px-2 py-2 font-semibold">{todo ? todo + ' à faire' : 'Aucune leçon à faire'}</span>
          {discover.size > 0 && <span className="px-2 py-2 text-ink-soft">{discover.size === 1 ? '1 leçon à découvrir' : discover.size + ' leçons à découvrir'}</span>}
          {counts.completed > 0 && <CompletedLessonsToggle count={counts.completed} checked={options.showDone} onChange={showDone => setOptions({ ...options, showDone })} />}
          <button type="button" className="tap flex min-h-11 items-center gap-2 rounded-btn px-2 py-2 text-left text-sm font-medium"
            aria-controls="lesson-filters" aria-expanded={filters} onClick={() => setFilters(!filters)}>
            <SlidersHorizontal aria-hidden className="size-4 shrink-0" />
            <span>
              Trier et ranger
              {options.order === 'created' && ' · derniers ajouts'}
              {options.order === 'subject' && ' · par matière'}
              {options.order === 'title' && ' · de A à Z'}
            </span>
            <ChevronDown aria-hidden className={'size-4 shrink-0 ' + (filters ? 'rotate-180' : '')} />
          </button>
          <LessonShelf createdAt={createdAt} lessons={lessons} archived={archivedLessons} statusFor={statusFor} showManage={filters} />
        </div>
        <div id="lesson-filters" className={(filters ? 'flex ' : 'hidden ')+
          'flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-btn border border-line/60 bg-surface/70 px-3 py-1'}>
          <LessonListControls options={options} onChange={setOptions} doneToggle={false} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
            <a className="tap inline-flex min-h-11 items-center rounded-btn px-1.5 font-medium text-ink-soft underline decoration-line underline-offset-4 hover:text-ink" href="/lecons-famille">
              Leçons de ma famille
            </a>
            <a className="tap inline-flex min-h-11 items-center rounded-btn px-1.5 font-medium text-ink-soft underline decoration-line underline-offset-4 hover:text-ink" href="/devoirs-famille">
              Devoirs de ma famille
            </a>
          </div>
        </div>

        {!orderedLessons.length && lessons.length > 0 && (
          <p>Pour réviser, coche « Afficher les leçons terminées ».</p>
        )}
        {!lessons.length && archivedLessons.length > 0 && (
          <p>Toutes tes leçons sont rangées dans « Leçons archivées ».</p>
        )}

        {spotlightLesson ? (
          <div className="lesson-spotlight">
            {renderLessonCard(spotlightLesson)}
          </div>
        ) : null}

        <LessonExplanations lessons={lessons} />

        {gridLessons.length > 0 ? (
          <div className="lesson-shelf grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {gridLessons.map(renderLessonCard)}
          </div>
        ) : null}
      </section>

      <HorizonRadar lessons={lessons} doneLessonIds={doneIds} />
    </div>
    </LessonCovers>
  );
}
