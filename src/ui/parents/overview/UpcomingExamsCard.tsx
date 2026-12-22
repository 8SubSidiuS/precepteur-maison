'use client';

import Link from 'next/link';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { checkedSteps, revisionPlan, findStopoverOfTheDay, stopoverPlannedIsoDay } from '@/engines/daily-life/horizon-radar';
import { ChangeExamDate } from '@/ui/lecons/ExamDate';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink, Chip, Meter, SubjectBadge, subjectFromLabel } from '@/ui/kit';
import { useReturnToCard } from '@/ui/hooks';
import { examOwnLabel } from '@/ui/lecons/subjects';
import { EmptyState, Section, UnreadableNote } from '../blocks';
import { examHeadingId } from '../controles/escale';
import { daysLabel, isoDayLabel, plural } from '../format';
import { isReadableExam, readable } from '../lisible';

function keepOverviewLink(id: string) {
  window.history.replaceState(null, '', '#' + encodeURIComponent(id));
}

/** Les trois prochains contrôles et l’avancement de leur préparation. */
export function UpcomingExamsCard() {
  useReturnToCard('apercu-controle-');
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const { shown, skipped } = readable(horizonExams, isReadableExam);
  const upcoming = [...shown].sort((a, b) => a.daysUntilExam - b.daysUntilExam).slice(0, 3);
  // Ce que le parent veut savoir le soir : y a-t-il quelque chose à réviser ? (tous les contrôles, pas seulement les trois affichés)
  const tonight = shown.map(findStopoverOfTheDay).filter((stopover) => stopover !== undefined);
  const minutes = tonight.reduce((total, stopover) => total + stopover.durationMinutes, 0);
  const lead =
    upcoming.length === 0
      ? 'Aucun contrôle n’est annoncé.'
      : tonight.length === 0
        ? 'Aucune révision prévue ce soir.'
        : `Ce soir : ${tonight.length} ${plural(tonight.length, 'révision facultative', 'révisions facultatives')}, ${minutes} min${tonight.length > 1 ? ' en tout' : ''}.`;

  return (
    <Section
      title="Contrôles à venir"
      lead={lead}
      action={
        <ButtonLink id="apercu-controle-liste" onNavigate={() => keepOverviewLink('apercu-controle-liste')}
          href={upcoming.length ? '/parents/controles#controles-annonces' : '/parents/controles#annoncer'} variant="secondary" size="sm">
          {upcoming.length ? 'Tous les contrôles' : 'Annoncer un contrôle'}
        </ButtonLink>
      }
    >
      {upcoming.length === 0 ? (
        <EmptyState>Donnez la date d’un contrôle : Précepteur prévoit de courtes révisions les jours d’avant.</EmptyState>
      ) : (
        // Trois colonnes selon la largeur du bloc (conteneur, en rem), pas celle de la fenêtre : sur une tablette de 1 024 px, texte à
        // 125 % et style 6-8 ans, la barre latérale prend 446 px et trois cartes de 170 px ne contiennent pas leurs pastilles.
        <div className="@container">
          <ul className="grid grid-cols-1 gap-2.5 @min-[40rem]:grid-cols-3">
          {upcoming.map((original) => {
            const exam = revisionPlan(original);
            const headingId = examHeadingId(exam.examId);
            const linkId = `apercu-controle-fiche-${exam.examId}`;
            const next = exam.microStopovers.find((s) => !s.completed);
            // « J-3 » est relatif au jour du contrôle : pour un contrôle demain, il désignait un jour déjà passé. On dit le jour (ou
            // « aujourd'hui » pour une escale arrivée ou en retard, sans reproche), comme la page des contrôles.
            const due = next !== undefined && findStopoverOfTheDay(exam)?.stopoverId === next.stopoverId;
            return (
              <li key={exam.examId} className="flex flex-col gap-2 rounded-card border border-line/70 bg-raised p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SubjectBadge subject={subjectFromLabel(exam.subject)} ownLabel={examOwnLabel(exam)} short className="max-w-full whitespace-normal" />
                  <Chip tone="wax" icon={<CalendarClock aria-hidden="true" />} wrap>
                    <span>{daysLabel(exam.daysUntilExam)}</span> · <time dateTime={exam.examDateIso}>{isoDayLabel(exam.examDateIso,'short')}</time>
                  </Chip>
                </div>
                <Link id={linkId} onNavigate={() => keepOverviewLink(linkId)} href={`/parents/controles#${encodeURIComponent(headingId)}`}
                  className="tap flex items-center justify-between gap-2 rounded-btn text-[0.95rem] font-semibold leading-snug text-ink hover:text-accent">
                  <span className="min-w-0 break-words underline decoration-line underline-offset-4">{exam.topicTitleFr}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-accent" />
                </Link>
                <ChangeExamDate exam={original}/>
                {exam.daysUntilExam===0 ? <p className="text-sm">Jour du contrôle · aucune révision prévue.</p> : <>
                <Meter value={checkedSteps(original).percent} tone="kelp" label={checkedSteps(original).label} />
                <p className="text-[0.82rem] text-ink-soft">
                  {checkedSteps(original).label}
                  {next
                    ? ` · prochaine étape ${due ? 'à faire aujourd’hui' : `le ${isoDayLabel(stopoverPlannedIsoDay(exam, next), 'short')}`}, ${next.durationMinutes} min`
                    : ' · toutes les étapes sont faites'}
                </p>
                </>}
              </li>
            );
          })}
          </ul>
        </div>
      )}
      <UnreadableNote count={skipped} />
    </Section>
  );
}
