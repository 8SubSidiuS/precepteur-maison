'use client';
import { DiscoveryExtra } from '@/ui/memory/Discovery';
import { ReferencedStudyDocument, StudyDocument } from '@/ui/lecons/StudyDocument';
import { EnglishPractice, practiceLines, WordAudio } from './EnglishPractice';
import { ClipboardList } from 'lucide-react';
import { ReturnLink } from '@/ui/shell/ReturnLink';
import { useState } from 'react';
import type { ImportedLesson } from '@/shared/agent/schema';
import dynamic from 'next/dynamic';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';

import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { sameChildName } from '@/stores/syncRecipients';
import { openHomework } from '@/ui/famille/homework-profile';
import { AddedDate } from '@/ui/AddedDate';
import { recentFirst, LessonListControls, orderLessons, timeOf } from './LessonListControls';
import { subjectNameOf } from '@/ui/kit/Subject';
import { progressChanged, progressRequest } from './FamilyLessonProgress';
import { FicheExtras, KeyPointBox, LessonObjective } from './FicheParts';
import { FirstStep } from '@/ui/kit/FirstStep';
import { IllustrationCours } from './IllustrationCours';
import { Button, ButtonLink, Card, PageHeader } from '@/ui/kit';
import { useFamilyCourses, type FamilyCourseIssue } from '@/ui/lecons/useFamilyLessons';
import { shelfState, useLessonProgress } from './useLessonProgress';
import { lessonChapter, partLabel } from './lessonParts';

function FamilyLessonAccess({ issue }: { issue: FamilyCourseIssue }) {
  const messages: Record<FamilyCourseIssue, string> = {
    'sign-in': 'Connecte-toi avec ton compte Précepteur pour retrouver tes leçons.',
    'family-access': 'Ce compte ne donne pas encore accès aux leçons. Demande à un parent de se connecter avec son compte. Il peut aussi toucher « Appareils de la famille » pour relier cet appareil à ton profil.',
    association: 'Cet appareil n’est pas encore relié à ton profil. Demande à un parent de toucher « Appareils de la famille » pour le relier.',
    unavailable: 'Tes leçons ne peuvent pas s’ouvrir pour le moment. Vérifie ta connexion à Internet, puis touche « Réessayer ».',
  };
  return (
    <FirstStep scene="carnet" actions={
      issue === 'unavailable' ? <Button onClick={() => window.location.reload()}>Réessayer</Button> : <>
        {issue !== 'association' && (
          <a className="family-login tap kit-action btn-thick rounded-btn bg-accent px-4 font-semibold text-on-accent"
            href="/auth/connexion?suite=%2Flecons-famille">
            {issue === 'sign-in' ? 'Se connecter à Précepteur' : 'Vérifier le compte connecté'}
          </a>
        )}
        {issue !== 'sign-in' && <ButtonLink href="/parents/reglages#appareils" variant="secondary">Appareils de la famille</ButtonLink>}
      </>
    }>
      <p className="reading" role="alert">{messages[issue]}</p>
    </FirstStep>
  );
}

const RoleLoop = dynamic(() => import('./RoleLoop').then(m => m.RoleLoop));

function FamilyRole({ lesson, canReview }: { lesson: ImportedLesson; canReview: boolean }) {
  const [active, setActive] = useState(false);
  if (canReview && active) return <RoleLoop lesson={lesson} standing={false} onDone={() => setActive(false)} />;
  return <>
    <p>{lesson.roleReversalChallenge.precepteurHesitantClaim}</p>
    <ReferencedStudyDocument sources={lesson.stopovers} title={lesson.roleReversalChallenge.supportRef} />
    {canReview && <Button onClick={() => setActive(true)}>Donner mon explication</Button>}
    <details><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Vérifier ma correction</summary>
      <p>{lesson.roleReversalChallenge.mistakeToCorrect}</p></details>
  </>;
}

function FamilyStopover({ lesson, stop, hint, workKey, canReview }: { canReview: boolean; lesson: ImportedLesson; workKey: string; stop: ImportedLesson['stopovers'][number]; hint?: string }) {
  const [tried, setTried] = useState(false);
  return <Card className="space-y-3 p-5">
    <h2 className="font-display text-xl">{stop.stopoverNumber}. {stop.title}</h2>
    {stop.visual && stop.support && <StudyDocument workKey={workKey} support={stop.support} />}
    {stop.visual && <LessonVisualExercise visual={stop.visual}
      workKey={'lecon/'+lesson.lessonId+'/'+(lesson.contentRevision ?? 0)+'/'+stop.stopoverNumber} onAttempt={() => setTried(true)}
      question={canReview ? { lessonId: lesson.lessonId, revision: lesson.contentRevision ?? 0, question: stop.stopoverNumber } : undefined} />}
    {stop.visual && !tried ? (
      <Button size="sm" variant="secondary" onClick={() => setTried(true)}>Afficher le résumé</Button>
    ) : (
      <>
        {stop.keyPoint ? <KeyPointBox text={stop.keyPoint} /> : null}
        <p className="whitespace-pre-wrap break-words">{stop.visibleSummary}</p>
        <EnglishPractice lines={practiceLines(lesson, stop)} number={stop.stopoverNumber} />
        {stop.discovery && <DiscoveryExtra item={stop.discovery}/>}
        <FicheExtras example={stop.example} memoryHook={stop.memoryHook} />
        <strong>{stop.fogQuestionPrompt}</strong>
        {!stop.visual && stop.support && <StudyDocument workKey={workKey} support={stop.support} />}
        {hint && <details><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Un indice</summary><p>{hint}</p></details>}
        <details><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Voir la réponse</summary><p>{(stop.expectedFogAnswers ?? [stop.expectedFogAnswer]).join(' · ')}</p></details>
      </>
    )}
  </Card>;
}

function FinishReading({ childKey, id, completed }: { childKey: string; id: string; completed: boolean }) {
  const [state, setState] = useState<'ready' | 'saving' | 'saved' | 'failed'>('ready');
  if (completed || state === 'saved') return <p role="status">Leçon terminée. Tu peux la retrouver pour réviser.</p>;
  async function finish() {
    setState('saving');
    try {
      const result = await progressRequest(new URLSearchParams({ child: childKey }).toString(), [id]);
      if (!result.done.has(id)) throw new Error();
      setState('saved');
      window.dispatchEvent(new Event(progressChanged));
    } catch { setState('failed'); }
  }
  return <div><Button disabled={state === 'saving'} onClick={() => void finish()}>Marquer la leçon comme terminée</Button>
    {state === 'failed' && <p role="alert">La leçon n’est pas encore marquée comme terminée. Vérifie ta connexion à Internet, puis réessaie.</p>}</div>;
}

export default function FamilyLessonsReader({ selected = '' }: { selected?: string }) {
  const response = useFamilyCourses(selected ? '?' + new URLSearchParams({id: selected}) : '');
  const [options, setOptions] = useState(recentFirst);
  // Une leçon supprimée de cet appareil (« Gérer les leçons ») n'est plus proposée ici non plus : l'ouvrir la réenregistrerait.
  const shelf = useLessonProgress(s => s.shelf);
  const courses = (response?.courses ?? []).filter(c => shelfState(shelf, c.id) !== 'deleted');
  const course = courses[0];
  const lesson = course?.lesson;
  const profile = useFamilyStore(selectActiveProfile);
  const canReview = !!course?.childKey && profile?.syncChildKey === course.childKey && !profile.demo;
  const visible = orderLessons(courses.filter(c => options.showDone || !c.completed),
    // La matière affichée : le serveur n'envoie le libellé que pour une matière sans couleur dédiée (« Technologie »).
    options.order, c => c.title, c => c.subjectBridgeColor ? subjectNameOf(c.subjectBridgeColor, c.subjectLabel) : (c.subjectLabel ?? ''),
    c => timeOf(c.createdAt), c => {
      const chapter = lessonChapter({ ...c, chapterTitle: c.title }, c.chapterId);
      return chapter && { ...chapter, key: JSON.stringify([c.childKey ?? c.child, chapter.key]) };
    });
  return <main className="family-folder mx-auto min-h-dvh max-w-3xl space-y-6 px-5 py-8" id="contenu">
    <nav className="family-folders" aria-label="Travail de la famille">
      <ReturnLink href={selected ? '/lecons-famille' : '/lecons'}>{selected ? 'Toutes les leçons de ma famille' : 'Mes leçons'}</ReturnLink>
      {!selected && <ButtonLink href="/devoirs-famille" variant="secondary" size="sm" icon={<ClipboardList aria-hidden="true" />}>Devoirs de ma famille</ButtonLink>}
    </nav>
    <PageHeader title={lesson?.chapterTitle ?? 'Leçons de ma famille'} />
    {!response ? <p role="status">Chargement des leçons…</p> : response.issue ? <FamilyLessonAccess issue={response.issue} /> :
      !selected ? <div className="space-y-3">
        {courses.length === 0 && <p>Aucune leçon pour le moment. Quand un parent en enverra une, elle s’affichera ici.</p>}
        {courses.length > 0 && <LessonListControls options={options} onChange={setOptions} defaultOrder="Ordre d’arrivée" />}
        {courses.length > 0 && !visible.length && <p>Toutes les leçons sont terminées. Coche « Afficher les leçons terminées » pour les revoir.</p>}
        {visible.map(course => <a key={course.id}
          className="block rounded-card focus-visible:outline-accent"
          aria-label={`Ouvrir la leçon ${course.title}${course.part ? `, ${partLabel(course.part)!.toLowerCase()}` : ''}`}
          aria-describedby={course.contentsLabel ? `contenu-${course.id}` : undefined}
          href={'/lecons-famille?' + new URLSearchParams({ cours: course.id })}>
          <Card className="flex flex-wrap items-center gap-4 p-5">
            {course.subjectBridgeColor && <IllustrationCours subject={course.subjectBridgeColor} lessonSubject={course.lessonSubject} coverTheme={course.cover ?? course.coverTheme} chapitre={course.title} className="max-w-48 rounded-btn" />}
            <div className="min-w-0 flex-1 basis-52 space-y-2">
              <p>{course.child}{course.part ? ` · ${partLabel(course.part)}` : ''}{course.completed ? ' · Déjà faite' : ''}</p><h2 className="text-xl font-semibold">{course.title}</h2>
              <AddedDate kind="lesson" iso={course.createdAt} />
              {course.contentsLabel && <p id={`contenu-${course.id}`} className="text-sm text-ink-soft">{course.contentsLabel}</p>}
              <span className="tap inline-flex items-center font-semibold text-accent underline">Ouvrir la leçon</span>
            </div>
          </Card>
        </a>)}
      </div> : !lesson ? <p>Cette leçon est indisponible. Touche « Toutes les leçons de ma famille » pour en choisir une autre.</p> : <>
        <AddedDate kind="lesson" iso={course.createdAt} />
        {lesson.subjectBridgeColor && <IllustrationCours subject={lesson.subjectBridgeColor} lessonSubject={lesson.lessonSubject} coverTheme={course?.cover ?? lesson.coverTheme} chapitre={lesson.chapterTitle} className="rounded-card" />}
        <a className="tap inline-flex min-h-11 items-center font-semibold text-accent underline"
          href={'/lecons/' + encodeURIComponent(lesson.lessonId) + '?depuis=lecons-famille'}
          onClick={event => {
            if (!course?.childKey || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const active = selectActiveProfile(useFamilyStore.getState());
            if (active && !active.demo && !active.syncChildKey && sameChildName(useProfileStore.getState().childName, course.child)) return;
            openHomework({ key: course.childKey, name: course.child }, { kind: 'lesson', lesson });
          }}>Faire la leçon avec ses exercices</a>
        <LessonObjective lesson={lesson} />
        <p>Parcours une escale à la fois, à ton rythme.</p>
        {lesson.stopovers.map(stop => <FamilyStopover lesson={lesson} canReview={canReview}
          key={`${profile?.id}:${lesson.lessonId}:${lesson.contentRevision ?? 0}:${stop.stopoverNumber}`}
          workKey={lesson.lessonId + "/" + stop.stopoverNumber} stop={stop} hint={lesson.fogHints?.[String(stop.stopoverNumber)]} />)}
        <Card className="space-y-3 p-5"><h2 className="text-xl font-semibold">Vrai ou piège ?</h2>
          {lesson.trueOrTrapStatements.map(q => <div key={q.id} className="space-y-2"><p>{q.statement}</p>
            <ReferencedStudyDocument sources={lesson.stopovers} title={q.supportRef} />
            <details><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Vérifier</summary>
            <p>{q.verdict === 'VRAI' ? 'Vrai.' : 'Piège.'} {q.explanation}</p></details></div>)}</Card>
        <Card className="space-y-3 p-5"><h2 className="text-xl font-semibold">Corrige cette erreur</h2>
          <FamilyRole key={`${profile?.id}:${lesson.lessonId}:${lesson.contentRevision ?? 0}`} lesson={lesson} canReview={canReview} />
        </Card>
        {lesson.syllablePuzzles.length > 0 && <Card className="space-y-3 p-5"><h2 className="text-xl font-semibold">Reconstitue les mots</h2>
          {lesson.syllablePuzzles.map(q => <div key={q.id}><p>{q.frenchMeaning}</p><WordAudio lesson={lesson} word={q.fullWord} hiddenWord /><p>{[...q.syllableBricks.slice(1), q.syllableBricks[0]].join(' · ')}</p>
          <details><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Vérifier le mot</summary><p>{q.fullWord}</p></details></div>)}</Card>}
        {course?.childKey && <FinishReading key={course.childKey + ':' + course.id} childKey={course.childKey} id={course.id} completed={Boolean(course.completed)} />}
      </>}
    {selected && <ButtonLink href="/devoirs-famille">Devoirs de ma famille</ButtonLink>}
  </main>;
}
