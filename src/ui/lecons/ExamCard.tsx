'use client';

import { examTopicInfo } from '@/engines/daily-life/exam-subject';

/**
 * Un contrôle à l'horizon : trois étapes (J-3, J-2, J-1) à cocher sur le chemin qui mène au
 * « Contrôle ». On montre le temps comme un chemin et une date concrète, jamais un compte à rebours.
 * Le radar dit « étape » (« escale » est l'étape d'une leçon) et marque le contrôle par son propre signe, une feuille cochée : un drapeau
 * est une arrivée ou ce qui est fait, ailleurs (Tome 14, B-07, B-10, K5).
 */

import { ArrowRight, CalendarClock, Check, ClipboardCheck, Map as MapIcon, Mic, Zap } from 'lucide-react';
import { checkedSteps, revisionPlan } from '@/engines/daily-life/horizon-radar';
import { progressOwner } from '@/stores/commitProgress';
import { unwrittenValue } from '@/stores/storageHealth';
import { ChangeExamDate } from './ExamDate';
import { isoDayLabel } from '@/ui/parents/format';
import { examTraceKey, useExamTrace } from './examTrace';
import { ExamSession } from './ExamSession';
import { ExamPractice } from './ExamPractice';
import { skillForExam, summarizeSkills } from '@/engines/daily-life/skills';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lessonContentsLabel } from '@/shared/lesson-contents';
import type { HorizonMicroStopover, MicroStopoverStage, UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { ButtonLink, Card, Chip, Meter, SUBJECTS, SubjectBadge } from '@/ui/kit';
import { listLessons, lessonIdForExam, type PlayableLesson } from './data';
import { dayLabel, inDaysPhrase, isStopoverDue, leadingCompletedCount, lessonHref, nextStopover, plannedInDays, STAGE_LABEL, STAGE_PREVIEW, STAGE_TIMING_HINT } from './radar';
import { bridgeFromExamSubject, examPhrase, examOwnLabel } from './subjects';
import { examTopic, splitChapterTitle } from './text';

const STAGE_ICON: Record<MicroStopoverStage, ReactNode> = {
  J_MINUS_3_SPATIAL_MAP_ZERO_PEN: <MapIcon />,
  J_MINUS_2_STANDING_ORAL_PING_PONG: <Mic />,
  J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS: <Zap />,
};

/**
 * Conserver quatre colonnes seulement si chaque date peut se lire en entier.
 * « Aujourd’hui » demande près de 5 rem à lui seul. La largeur de la carte
 * et la taille de texte choisie déterminent le passage à une étape par ligne.
 */
// Les classes sont écrites en entier : Tailwind ne repère que les noms qu'il lit tels quels dans le source.
const NODE =
  'relative z-[1] flex flex-row items-center gap-2 text-left @min-[22rem]:flex-col @min-[22rem]:gap-1 @min-[22rem]:text-center';
const NODE_TEXTS = 'flex min-w-0 flex-col gap-1 @min-[22rem]:items-center';

function StopoverNode({
  exam,
  stopover,
  now,
  onToggle,
}: {
  exam: UpcomingExamHorizonItem;
  stopover: HorizonMicroStopover;
  now: Date | null;
  onToggle: (stopover: HorizonMicroStopover) => void;
}) {
  const due = isStopoverDue(exam, stopover);
  const planned = plannedInDays(exam, stopover);
  const label = STAGE_LABEL[stopover.stage];
  const when = now && planned >= 0 ? dayLabel(planned, now) : STAGE_TIMING_HINT[stopover.stage];
  return (
    <li className={NODE}>
      <button
        type="button"
        role="checkbox"
        aria-checked={stopover.completed}
        disabled={!stopover.completed && planned>0}
        aria-label={`${when}, ${label}, ${stopover.durationMinutes} minutes`}
        onClick={() => onToggle(stopover)}
        className={cn(
          'tap flex size-11 shrink-0 cursor-pointer disabled:cursor-default @min-[22rem]:size-14 items-center justify-center rounded-full border-[3px] transition-colors [&>svg]:size-6',
          stopover.completed
            ? 'border-kelp bg-kelp text-surface'
            : due
              ? 'border-accent bg-accent-soft text-ink ring-4 ring-accent/20'
              : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink'
        )}
      >
        {stopover.completed ? <Check strokeWidth={3} /> : STAGE_ICON[stopover.stage]}
      </button>
      <span className={NODE_TEXTS}>
        <span className="text-[0.88rem] font-semibold leading-none text-ink">{when}</span>
        <span className="max-w-[7.5rem] text-[0.74rem] leading-tight text-ink-soft">{label}</span>
        <span
          className={cn('text-[0.7rem] leading-none', due && !stopover.completed ? 'font-semibold text-accent-deep' : 'text-ink-faint')}
        >
          {stopover.durationMinutes} min
        </span>
      </span>
    </li>
  );
}

export function ExamCard({
  exam: original,
  collapsed,
  onDateChanged,
  now,
  onToggle,
  doneLessonIds, lessons = listLessons(),
}: {
  lessons?: PlayableLesson[];
  collapsed?: boolean;
  onDateChanged?: () => void;
  exam: UpcomingExamHorizonItem;
  now: Date | null;
  onToggle: (examId: string, stopoverId: string) => void;
  doneLessonIds?: ReadonlySet<string>;
}) {
  const exam = revisionPlan(original);
  const info = examTopicInfo(exam);
  const steps = checkedSteps(original);
  const single = exam.daysUntilExam === 1 && exam.microStopovers.length === 1;
  const play = useUiSound();
  const owner = progressOwner();
  const heading = useRef<HTMLHeadingElement>(null);
  const [caption, setCaption] = useState('');
  useEffect(()=>setCaption(''),[exam.daysUntilExam,exam.examDateIso]);
  const subject = bridgeFromExamSubject(exam.subject);
  const color = SUBJECTS[subject].color;
  const upcoming = nextStopover(exam);
  const lessonId = lessonIdForExam(exam, lessons);
  const lesson = lessonId ? lessons.find(l => l.lessonId === lessonId) ?? null : null;
  const traceKey = examTraceKey(exam.examId,exam.examDateIso,lessonId,lesson?.contentRevision,exam.revisionQuestion,info.topic);
  const [oral,,clearOral] = useExamTrace(traceKey);
  const completedOral = original.microStopovers.some(s=>s.dayOffsetLabel==='J-2' && s.completed);
  const log = usePrecepteurStore(s => s.practiceLog);
  const target = useMemo(() => summarizeSkills(log).find(s => skillForExam(exam,s)), [log, exam]);
  const lessonDone = lessonId ? Boolean(doneLessonIds?.has(lessonId)) : false;
  const lessonLabel = lessonDone ? 'Refaire la leçon' : 'Faire la leçon';
  const hasDue = exam.microStopovers.some((stopover) => isStopoverDue(exam, stopover));

  const columns = exam.microStopovers.length + 1;
  const lineFill = leadingCompletedCount(exam) * 100 / columns;
  const inset = 50 / columns + '%';

  const handleToggle = (stopover: HorizonMicroStopover) => {
    const wasCompleted = stopover.completed;
    const remaining = exam.microStopovers.filter((s) => !s.completed).length + (wasCompleted ? 1 : -1);
    const before = usePrecepteurStore.getState();
    if (owner !== progressOwner() || (owner && unwrittenValue(owner) !== null)) {
      setCaption('Ta révision n’est pas encore enregistrée. Attends un instant, puis réessaie.');
      return false;
    }
    onToggle(exam.examId, stopover.stopoverId);
    if (owner !== progressOwner()) return false;
    if (owner && unwrittenValue(owner) !== null) {
      usePrecepteurStore.setState(before,true);
      setCaption('Cette étape n’a pas pu être enregistrée. Réessaie.');
      return false;
    }
    if (wasCompleted && stopover.dayOffsetLabel==='J-2') clearOral();
    play(wasCompleted ? 'soft' : 'step');
    setCaption(
      wasCompleted
        ? `« ${STAGE_LABEL[stopover.stage]} » est à refaire.`
        : remaining === 0
          ? 'Tu as terminé la révision prévue. Tu peux souffler.'
          : `Tu as coché « ${STAGE_LABEL[stopover.stage]} ». Il reste ${remaining} étape${remaining > 1 ? 's' : ''}.`
    );
  };

  // Une séance terminée retire son bouton. Retrouver la carte qui vient
  // de changer, sans basculer au contrôle suivant.
  function finish(stopover: HorizonMicroStopover) {
    if (handleToggle(stopover) === false) return false;
    requestAnimationFrame(() => {
      const title = heading.current;
      if (!title || title.closest('[inert]')) return;
      title.focus({ preventScroll: true });
      title.scrollIntoView?.({ block: 'nearest' });
    });
    return true;
  }

  return (
    <Card as="article" tone="plain" hidden={collapsed} className={cn('flex-col gap-3 max-sm:p-3', collapsed ? 'hidden' : 'flex')} aria-label={`Contrôle ${examPhrase(exam)}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SubjectBadge subject={subject} ownLabel={examOwnLabel(exam)} />
        <div className="flex flex-wrap items-center gap-2">
          {hasDue && !single ? <Chip tone="accent">Étape du jour</Chip> : null}
          <Chip tone="wax" icon={<CalendarClock />} wrap>
            {inDaysPhrase(exam.daysUntilExam)}
            {` · ${isoDayLabel(exam.examDateIso,'short')}`}
          </Chip>
        </div>
      </div>

      {/* Le sujet est écrit par l'enfant : un mot très long, sans espace, ne doit pas élargir la carte (ni la page). */}
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 ref={heading} id={'revision-' + exam.examId} tabIndex={-1} className="scroll-mt-6 text-[1.15rem] leading-snug text-ink [overflow-wrap:anywhere]">{examTopic(exam.topicTitleFr) || exam.topicTitleFr}</h3>

        <ChangeExamDate exam={original} onSaved={onDateChanged}/>
      </div>
      {exam.daysUntilExam===0 ? <div className="space-y-2 rounded-btn bg-kelp-soft p-4">
        <p className="font-semibold">C’est le jour du contrôle. Tu peux souffler.</p>
        {now && now.getHours()<12 && <p>Si tu veux, rappelle-toi une idée du cours avec tes mots.</p>}
        <p className="text-sm">Si le contrôle est reporté, tu peux modifier la date.</p>
      </div> : single ? <>
        {steps.earlier > 0 && <p className="text-sm font-semibold text-ink">{steps.label}. {!exam.microStopovers[0].completed && 'Une dernière question si tu veux.'}</p>}
        <ExamPractice exam={{id:exam.examId,on:exam.examDateIso}} oral={completedOral ? oral : undefined} key={JSON.stringify([exam.examId,exam.examDateIso,lessonId,lesson?.contentRevision,exam.revisionQuestion, info])} selected={exam.revisionQuestion} lesson={lesson} topic={info.topic}
          subject={info.subject} step={exam.microStopovers[0]} onToggle={finish} />
        <p role="status" className="text-sm text-ink-soft empty:sr-only">{caption}</p>
      </> : <>
      {hasDue && upcoming && <ExamSession oralKey={traceKey} key={JSON.stringify([exam.examDateIso,upcoming.stopoverId,lessonId,lesson?.contentRevision,exam.revisionQuestion])}
        step={upcoming} lesson={lesson} subject={info.subject} topic={info.topic} selected={exam.revisionQuestion}
        finish={()=>finish(upcoming)}/>}
      <div className="@container relative">
        <div
          style={{ left: inset, right: inset }}
          className="pointer-events-none absolute top-[1.625rem] hidden h-1 rounded-full bg-line @min-[22rem]:block"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute top-[1.625rem] hidden h-1 rounded-full bg-kelp transition-[width] duration-500 @min-[22rem]:block"
          style={{ left: inset, width: `${lineFill}%` }}
          aria-hidden="true"
        />
        <ol className={cn("grid grid-cols-1 gap-3 @min-[22rem]:gap-1", columns === 4 ? '@min-[22rem]:grid-cols-4' : columns === 3 ? '@min-[22rem]:grid-cols-3' : '@min-[22rem]:grid-cols-2')} aria-label="Étapes de préparation">
          {exam.microStopovers.map((stopover) => (
            <StopoverNode key={stopover.stopoverId} exam={exam} stopover={stopover} now={now} onToggle={handleToggle} />
          ))}
          <li className={NODE}>
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center @min-[22rem]:size-14 justify-center rounded-2xl border-[3px] [&>svg]:size-6"
              style={{ borderColor: color, color }}
            >
              <ClipboardCheck />
            </span>
            <span className={NODE_TEXTS}>
              <span className="text-[0.88rem] font-semibold leading-none text-ink">Contrôle</span>
              <span className="text-[0.74rem] leading-tight text-ink-soft">le grand jour</span>
              <span className="text-[0.7rem] leading-none text-ink-faint">{now ? dayLabel(exam.daysUntilExam, now) : ' '}</span>
            </span>
          </li>
        </ol>
      </div>
      <p role="status" aria-live="polite" className="min-h-[1.25rem] text-[0.88rem] font-medium text-ink-soft">
        {caption}
      </p>

      <div className="space-y-1.5">
        <Meter value={steps.percent} tone="kelp" label={`Préparation du contrôle ${examPhrase(exam)}`} />
        <p className="text-[0.88rem] text-ink-soft">
          {steps.label}
        </p>
      </div>

      {target && !hasDue && upcoming && <div className="space-y-1 rounded-btn bg-kelp-soft px-4 py-3 text-ink">
        <p className="font-semibold">{target.latest.notion}</p>
        <p className="reading">{exam.daysUntilExam === 0 ? 'Un petit rappel si tu veux. Dis la règle avec tes mots, puis souffle.' :
          target.varied ? 'Tu as réussi sur plusieurs exemples. Essaie d’expliquer ta méthode en une phrase.' :
          target.needsHelp ? 'Reprends un exemple corrigé. Cache la solution et essaie juste le premier pas.' :
          'Change une donnée de ton exemple. Qu’est-ce que ça change dans ta réponse ?'}</p>
      </div>}

      {hasDue ? null : upcoming && exam.daysUntilExam > 0 ? (
        <p className="rounded-btn bg-bg/70 px-3.5 py-2.5 text-[0.9rem] leading-snug text-ink-soft">
          <strong className="font-semibold text-ink">
            Prochaine étape · {STAGE_TIMING_HINT[upcoming.stage]} · {upcoming.durationMinutes} min.
          </strong>{' '}
          {STAGE_LABEL[upcoming.stage]} : {STAGE_PREVIEW[upcoming.stage]}
        </p>
      ) : (
        <p className="rounded-btn bg-kelp-soft px-3.5 py-2.5 text-[0.9rem] text-ink">{upcoming ? 'Le contrôle est aujourd’hui. Prends un moment pour souffler.' : 'Tu as fini les étapes prévues. Tu peux souffler.'}</p>
      )}

      </>}
      {lesson && !single && exam.daysUntilExam>0 ? (
        // Un lien par contrôle, donc plusieurs « Faire la leçon » sur la page : le nom accessible dit laquelle, et commence par le texte écrit.
        <div className="space-y-2">
          <p className="text-sm text-ink-soft">Dans la leçon · {lessonContentsLabel(lesson.stopovers)}</p>
          <ButtonLink
            href={lessonHref(lesson.lessonId, exam.examId)}
            variant="soft"
            size="md"
            iconRight={<ArrowRight />}
            ariaLabel={`${lessonLabel} : ${splitChapterTitle(lesson.chapterTitle).main}`}
          >
            {lessonLabel}
          </ButtonLink>
        </div>
      ) : null}
    </Card>
  );
}
