'use client';

/**
 * « Contrôles à venir » — le radar d'horizon (D10) côté enfant.
 * Un coup d'œil sur l'horizon, puis un chemin d'étapes par contrôle. Le ton : « tu as de l'avance »,
 * jamais « il te reste ». Les contrôles sont triés du plus proche au plus lointain.
 * Le radar dit « étape » : « escale » est l'étape d'une leçon, dessinée en île sur sa carte (Tome 14, B-10, K5).
 */

import { isoDayLabel } from '@/ui/parents/format';
import { revisionPlan, type UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { Button, Card } from '@/ui/kit';
import type { PlayableLesson } from './data';
import { ExamCard } from './ExamCard';
import { ExamSheet } from './ExamSheet';
import { HorizonStrip } from './HorizonStrip';
import { examTopicInfo } from '@/engines/daily-life/exam-subject';
import { sortExamsByDate } from './radar';

export function HorizonRadar({ doneLessonIds, lessons }: { doneLessonIds: ReadonlySet<string>; lessons?: PlayableLesson[] }) {
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const toggleHorizonStopover = usePrecepteurStore((s) => s.toggleHorizonStopover);
  const { maxChoices } = useAgeUi();
  const byAge = useByAge();
  const [now, setNow] = useState<Date | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [justAdded, setJustAdded] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  // Lors d'une arrivée depuis Ma base ou d'un rechargement, le profil peut se charger après le fragment.
  useEffect(() => {
    if (window.location.hash !== '#controles-titre') return;
    const frame = requestAnimationFrame(() => {
      if (window.location.hash !== '#controles-titre') return;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const [selected, select] = useState('');
  const routed = useRef('');
  // Ne pas rouvrir le contrôle de l’URL quand une coche modifie la liste.
  const visit = useCallback((examId: string) => {
    select(examId);
    setCalendar(false);
    if (sortExamsByDate(horizonExams).findIndex(e => e.examId === examId) >= maxChoices) setShowAll(true);
    requestAnimationFrame(() => {
      const area = document.getElementById('revision-' + examId);
      area?.focus({ preventScroll: true });
      area?.scrollIntoView?.({ block: 'start' });
    });
  }, [horizonExams, maxChoices]);
  useEffect(() => {
    function followLink() {
      const hash = window.location.hash;
      if (!hash.startsWith('#revision-')) { routed.current = ''; return; }
      if (hash === routed.current) return;
      const match = horizonExams.find(e => '#revision-' + encodeURIComponent(e.examId) === hash);
      if (!match) return;
      routed.current = hash;
      visit(match.examId);
    }
    followLink();
    window.addEventListener('hashchange', followLink);
    return () => window.removeEventListener('hashchange', followLink);
  }, [horizonExams, visit]);

  // « Maintenant » suit les contrôles : quand l'application recompte les jours (à minuit, au retour sur l'onglet), les dates
  // affichées (« lun. 19 ») se recalent aussi, au lieu de rester sur le jour d'ouverture de la page.
  useEffect(() => setNow(new Date()), [horizonExams]);

  // Identités stables : le Sheet du kit refocalise son panneau si `onClose` change pendant la saisie.
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const handleAdded = useCallback((exam: UpcomingExamHorizonItem) => {
    setShowAll(true);
    select(exam.examId);
    setCalendar(false);
    setJustAdded(exam.daysUntilExam === 1 ? 'C’est noté ! Si tu veux, une seule révision de 5 min suffit pour ce soir.' :
      'C’est noté ! J’ai préparé ' + revisionPlan(exam).microStopovers.length + ' petites étapes pour ce contrôle.');
  }, []);

  const exams = sortExamsByDate(horizonExams);
  const visible = showAll ? exams : exams.slice(0, maxChoices);
  const hidden = exams.length - visible.length;

  // Un calendrier chargé garde les autres matières et leurs dates visibles.
  // Une séance mise en pause reste montée quand on consulte un autre contrôle.
  const compact = exams.length > 2;
  const current = visible.find(exam => exam.examId === selected) ?? visible[0];

  return (
    <section aria-labelledby="controles-titre" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="controles-titre" ref={heading} tabIndex={-1} className="scroll-mt-2 text-[1.5rem] text-ink">
          Contrôles à venir
        </h2>
        <div className="flex max-w-full flex-wrap items-center gap-2 max-sm:gap-1">
          {exams.length > 0 && <Button variant="ghost" size="sm" className="max-sm:px-0"
            iconRight={<ChevronDown aria-hidden className={calendar ? 'rotate-180' : ''} />}
            aria-expanded={calendar} aria-controls="calendrier-controles" onClick={() => setCalendar(!calendar)}>
            Mon calendrier
          </Button>}
          <Button variant="secondary" size="sm" className="max-sm:px-2" icon={exams.length ? undefined : <Plus />} onClick={() => setSheetOpen(true)}>
            {exams.length ? <>Ajouter<span className="max-sm:sr-only"> un contrôle</span></> :
              byAge({ explorateur: 'J’ai un contrôle', aventurier: 'J’ai un contrôle', pilote: 'Ajouter un contrôle' })}
          </Button>
        </div>
      </div>
      {exams.length === 0 && <p className="reading text-ink-soft">
        Indique la date de ton contrôle pour savoir quand réviser.
      </p>}

      <p role="status" aria-live="polite" className="empty:hidden text-[0.92rem] font-medium text-ink-soft">
        {justAdded}
      </p>

      {exams.length > 0 && (
        <>
          <div id="calendrier-controles" hidden={!calendar}>
            {calendar && <Card tone="plain" className="space-y-2.5 p-3 sm:p-4">
              <ul aria-label="Aller à un contrôle" className="divide-y divide-line">
                {exams.map(e => <li key={e.examId}>
                  <button type="button" className="tap flex w-full flex-wrap items-baseline gap-x-3 py-2 text-left [overflow-wrap:anywhere]"
                    onClick={() => visit(e.examId)}>
                    <span className="text-sm text-ink-soft">{isoDayLabel(e.examDateIso, 'short')}</span>
                    <span className="font-semibold underline underline-offset-4">{e.subject} · {e.topicTitleFr}</span>
                  </button>
                </li>)}
              </ul>
              <HorizonStrip exams={exams.map(revisionPlan)} />
              <ul aria-label="Repères de la frise des contrôles" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-[0.78rem] text-ink-soft">
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-dashed border-accent bg-accent-soft" />
                  <span>Étape du jour</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-line bg-raised" />
                  <span>Étape à venir</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block size-3 rounded-full bg-kelp" />
                  <span>Étape faite</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block h-3.5 w-2.5 rounded-[2px] border border-ink-soft bg-raised" />
                  <span>Jour du contrôle</span>
                </li>
              </ul>
            </Card>}
          </div>
          {/* `grid-cols-1` : sans lui, la colonne se règle sur la largeur minimale de la carte la plus large (un texte qui ne passe pas à la ligne) et élargit toute la page. */}
          <div className={visible.length === 1 ? 'mx-auto grid max-w-3xl grid-cols-1' :
            compact ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-2'}>
            {visible.map(exam => {
              const collapsed = compact && current !== exam;
              const info = examTopicInfo(exam);
              return <Fragment key={exam.examId}>
                {collapsed && <button type="button" onClick={() => visit(exam.examId)}
                  className="tap flex items-center gap-3 rounded-btn border border-line bg-surface px-4 py-3 text-left hover:bg-cap-soft">
                  <span className="sr-only">Ouvrir le contrôle</span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 [overflow-wrap:anywhere]">
                    <span className="text-sm text-ink-soft">{isoDayLabel(exam.examDateIso, 'short')}</span>
                    <span className="font-semibold">{info.subject} · {info.topic || exam.topicTitleFr}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0" aria-hidden />
                </button>}
                <ExamCard lessons={lessons} collapsed={collapsed} exam={exam} now={now}
                  onDateChanged={() => { select(exam.examId); setShowAll(true); setJustAdded(''); }}
                  onToggle={toggleHorizonStopover} doneLessonIds={doneLessonIds} />
              </Fragment>;
            })}
          </div>
          {hidden > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>
              Voir {hidden} autre{hidden > 1 ? 's' : ''} contrôle{hidden > 1 ? 's' : ''}
            </Button>
          ) : null}
        </>
      )}

      <ExamSheet open={sheetOpen} onClose={closeSheet} onAdded={handleAdded} />
    </section>
  );
}
