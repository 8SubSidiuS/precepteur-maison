'use client';

/**
 * Carte d'une leçon avec sa vignette, son titre et le contenu de ses escales.
 * La carte « mise en avant » porte le seul bouton principal de l'écran.
 *
 * Mise en page autour de la vignette : elle va jusqu'aux bords de la carte (comme une carte postale) et la hauteur suit son cadre
 * (`h-auto w-full`, jamais une hauteur fixée). La pastille de la matière et « Déjà faite » sont posées sur ses coins, avec leur fond
 * plein : la carte ne perd pas la ligne d'en-tête que la vignette, plus haute, lui coûterait. Sur téléphone la carte est sur une seule
 * colonne. L'action suit le titre et le point de reprise dans l'ordre de lecture.
 */

import { ArrowRight, CalendarClock, Check, GraduationCap, Languages, MapPin, NotebookText } from 'lucide-react';
import { lessonContentsLabel } from '@/shared/lesson-contents';
import { AddedDate } from '@/ui/AddedDate';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { EMBLEM_OF } from '@/ui/illustrations/lecons/emblems';
import { LessonVignette } from '@/ui/illustrations/lecons/vignette';
import { ButtonLink, Card, Chip, SUBJECTS, SubjectBadge } from '@/ui/kit';
import { lessonGradeLabel, lessonHasEnglish, type PlayableLesson } from './data';
import { ficheHref, inDaysPhrase, lessonHref } from './radar';
import { IllustrationCours } from './IllustrationCours';
import { lessonHeading } from './text';
import { partLabel, useAssignedCover } from './lessonParts';

/** Une pastille qui peut passer sur deux lignes plutôt que de dépasser de sa carte. */
const WRAPPING_CHIP = 'max-w-full whitespace-normal leading-tight';

export function LessonCard({
  lesson,
  createdAt,
  featured,
  reason,
  resumeLabel,
  doneCount,
  examInDays,
  examId,
}: {
  lesson: PlayableLesson;
  createdAt?: string;
  featured?: boolean;
  /** Pourquoi cette leçon est mise en avant (une phrase courte). */
  reason?: string;
  resumeLabel?: string;
  doneCount: number;
  /** Jours avant un contrôle lié à cette leçon (s'il y en a un). */
  examInDays?: number;
  examId?: string;
}) {
  const byAge = useByAge();
  const { main, sub } = lessonHeading(lesson);
  // Les parties d'un chapitre ont le même titre : la partie et son objectif disent laquelle est laquelle.
  const assignedCover = useAssignedCover(lesson.lessonId);
  const part = partLabel(lesson.part);
  const named = part ? `${main}, ${part.toLowerCase()}` : main;
  const subject = SUBJECTS[lesson.subjectBridgeColor];
  const escales = lesson.stopovers.length;
  const href = lessonHref(lesson.lessonId, examId);
  const grade = lessonGradeLabel(lesson);
  const again = doneCount > 0;
  const startLabel = resumeLabel ? 'Reprendre' : featured
    ? again
      ? byAge({ explorateur: 'On la refait', aventurier: 'Je la refais', pilote: 'Refaire' })
      : byAge({ explorateur: 'C’est parti !', aventurier: 'C’est parti', pilote: 'Commencer' })
    : again
      ? 'Refaire'
      : 'Commencer';

  return (
    <Card
      as="article"
      tone={featured ? 'raised' : 'plain'}
      className={cn('flex h-full flex-col gap-3.5 overflow-hidden', featured && 'border-2 border-accent/60')}
    >
      {/* La vignette déborde du padding de la carte (`-mx-5 -mt-5`) ; la carte, `overflow-hidden`, arrondit ses coins. */}
      <div className="lesson-picture relative -mx-5 -mt-5">
        {assignedCover || lesson.coverTheme || lesson.provenance || lesson.lessonId.startsWith('lecon-agent-') || lesson.subjectBridgeColor === 'GRIS_AUTRE'
          ? <IllustrationCours subject={lesson.subjectBridgeColor} lessonSubject={lesson.lessonSubject} coverTheme={lesson.coverTheme} chapitre={lesson.chapterTitle} lessonId={lesson.lessonId} />
          : <LessonVignette kind={EMBLEM_OF[lesson.subjectBridgeColor]} color={subject.color} count={escales} done={again} className="block h-auto w-full" />}
        <div className="lesson-subject absolute inset-x-3 top-3 flex flex-wrap items-start gap-2 pr-[40%]">
          <SubjectBadge subject={lesson.subjectBridgeColor} ownLabel={lesson.subjectLabel} className="shadow-soft" />
          {again ? (
            <Chip tone="kelp" icon={<Check />} className="shadow-soft">
              Déjà faite
            </Chip>
          ) : null}
        </div>
      </div>

      <div className="min-w-0 space-y-1">
        {part ? <p className="text-sm font-semibold text-accent">{part}</p> : null}
        <h3 className="text-[1.25rem] leading-snug text-ink">{main}</h3>
        {sub ? <p className="text-[0.88rem] text-ink-soft">{sub}</p> : null}
        {part && lesson.objective ? <p className="line-clamp-3 text-[0.88rem] text-ink-soft">{lesson.objective}</p> : null}
        <AddedDate kind="lesson" iso={createdAt} />
        {resumeLabel && <p className="text-sm font-semibold text-accent">{resumeLabel}</p>}
      </div>

      <div className="lesson-start space-y-2 pt-1">
        {/* Plusieurs cartes « Commencer » sur la page : le nom accessible dit laquelle, et commence par le mot écrit sur le bouton. */}
        {featured ? (
          <ButtonLink id={`fiche-lecon-${lesson.lessonId}`} href={href} variant="primary" size="xl" sound="whoosh" iconRight={<ArrowRight />} block ariaLabel={`${startLabel} : ${named}`}>
            {startLabel}
          </ButtonLink>
        ) : (
          <ButtonLink id={`fiche-lecon-${lesson.lessonId}`} href={href} variant="soft" size="md" iconRight={<ArrowRight />} block ariaLabel={`${startLabel} : ${named}`}>
            {startLabel}
          </ButtonLink>
        )}
        {/* La fiche se relit sans refaire la leçon : la veille d'un contrôle, ou pour un devoir de la même notion. */}
        <ButtonLink href={ficheHref(lesson.lessonId)} variant="ghost" size="md" icon={<NotebookText />} block ariaLabel={`Ma fiche : ${named}`}>
          Ma fiche
        </ButtonLink>
      </div>

      {/* Les pastilles passent à la ligne dans leur carte : en grande taille de texte, « Mots à reconstituer » dépasserait. */}
      <div className="flex flex-wrap gap-2">
        <Chip icon={<MapPin />} className={WRAPPING_CHIP}>
          {lessonContentsLabel(lesson.stopovers)}
        </Chip>
        {lessonHasEnglish(lesson) ? (
          <Chip icon={<Languages />} className={WRAPPING_CHIP}>
            Mots à reconstituer
          </Chip>
        ) : null}
        {grade ? <Chip icon={<GraduationCap />} className={WRAPPING_CHIP}>{grade}</Chip> : null}
        {examInDays !== undefined ? (
          <Chip tone="wax" icon={<CalendarClock />} className={WRAPPING_CHIP}>
            Contrôle {inDaysPhrase(examInDays)}
          </Chip>
        ) : null}
      </div>

      {featured && reason ? <p className="text-[0.92rem] text-ink-soft">{reason}</p> : null}

    </Card>
  );
}
