'use client';

import { MemoryBook } from '@/ui/memory/MemoryPanel';
import { lessonItems } from '@/ui/memory/items';

import { PikoInvitation } from '@/ui/piko/PikoInvitation';

/**
 * Fin de leçon : le tampon, une célébration courte, ce qu'on a fait (jamais une note),
 * et — si la leçon prépare un contrôle — la proposition de cocher l'étape du radar.
 *
 * Tome 14 (B-03, B-10, B-11) : la fin dit ce que la carte d'escales a montré (toutes ses escales visitées : leur nombre est celui des îles) ;
 * « escale » est une étape de leçon, le radar dit « étape » ; « radar » ne désigne que la bande des contrôles (le jeu vrai ou piège se dit
 * « trier des affirmations »).
 */

import type { WorkReturn } from '@/ui/famille/homework-navigation';
import { Check, Radar } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useByAge } from '@/ui/age';
import { stopRepeatedClick } from '@/ui/bienvenue/clicks';
import { Button, ButtonLink, Card, Celebrate } from '@/ui/kit';
import { emitMascot } from '@/ui/mascotte/contract';
import { scheduleLessonEchoes } from '@/ui/mission-end/lesson-echoes';
import type { AncrageStats } from './AncrageStage';
import { lessonIdForExam, type PlayableLesson } from './data';
import { StageHeading } from './parts';
import { ficheHref, sortExamsByDate, STAGE_LABEL, stopoversCoveredByLesson } from './radar';
import { deSubject } from './subjects';
import { examTopic } from './text';
import { useLessonProgress } from './useLessonProgress';

export interface LessonResult {
  /** Absent si l'enfant a repris la leçon directement au temps 3. */
  ancrage: AncrageStats | null;
  /** Mots reconstitués (0 si la leçon n'a pas de temps 3). */
  words: number;
  resumedReview?: AncrageStats['fog']['review'];
}

export function fogRecap(fog: AncrageStats['fog']) {
  const count = (n: number, single: string, several: string) => n > 0 ? n + ' ' + (n === 1 ? single : several) : null;
  const detail = fog.review ?? [];
  const independent = detail.filter(item => item.reason === 'independent').length;
  const assisted = detail.filter(item => item.reason === 'hint').length;
  const retried = detail.filter(item => item.reason === 'retry').length;
  return [
    count(independent, 'réponse trouvée sans aide', 'réponses trouvées sans aide'),
    count(assisted, 'réponse trouvée avec un indice', 'réponses trouvées avec un indice'),
    count(retried, 'réponse trouvée après un nouvel essai', 'réponses trouvées après un nouvel essai'),
    count(fog.found - independent - assisted - retried, 'réponse trouvée', 'réponses trouvées'),
    count(fog.shown, 'réponse relue avec la solution', 'réponses relues avec la solution'),
  ].filter(Boolean).join(' · ');
}

function Recap({ lesson, result }: { lesson: PlayableLesson; result: LessonResult }) {
  const companionName = useProfileStore((s) => s.companion.name);
  const { ancrage, words } = result;
  const lines = [
    ancrage?.fog ? fogRecap(ancrage.fog)
      : result.resumedReview?.length ? fogRecap({found: result.resumedReview.filter(r=>r.reason !== 'shown').length,
          shown:result.resumedReview.filter(r=>r.reason === 'shown').length,review:result.resumedReview})
      : `Tu as repris la leçon là où tu en étais.`,
    ancrage ? `Tu as trié ${ancrage.trap.total} affirmation${ancrage.trap.total > 1 ? 's' : ''} : vrai ou piège.` : null,
    ancrage?.roleProgress === 'hint' ? 'Tu as utilisé un indice et tu as réussi à corriger la phrase.' :
    ancrage?.roleProgress === 'model' ? 'Tu as repris la phrase avec un exemple et tu as réussi.' :
    ancrage?.corrected ? `Tu as joué le prof et corrigé ${companionName} : bien vu !` : null,
    words > 0 ? `Tu as reconstitué ${words} mot${words > 1 ? 's' : ''}${lesson.subjectBridgeColor === 'VIOLET_ANGLAIS' ? ' d’anglais' : ' de vocabulaire'}.` : null,
  ].filter((line): line is string => Boolean(line));
  return (
    <ul className="space-y-2.5" aria-label="Ce que tu as fait">
      {lines.map((line) => (
        <li key={line} className="flex items-start gap-3 text-ink">
          <span aria-hidden="true" className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-kelp text-surface">
            <Check className="size-4" strokeWidth={3} />
          </span>
          {line}
        </li>
      ))}
    </ul>
  );
}

export function LessonEnd({ lesson, result, targetExamId, returnTo }: { lesson: PlayableLesson; result: LessonResult; targetExamId?: string; returnTo?: WorkReturn }) {
  const byAge = useByAge();
  const review = result.ancrage?.fog?.review ?? result.resumedReview;
  const markDone = useLessonProgress((s) => s.markDone);
  const recordWorkedSession = useProfileStore((s) => s.recordWorkedSession);
  const imported = usePrecepteurStore(s => s.importedLessons);
  const shelf = useLessonProgress(s => s.shelf);
  const available = [...imported.filter(l => !shelf[l.lessonId] && l.lessonId !== lesson.lessonId), lesson];
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const toggleHorizonStopover = usePrecepteurStore((s) => s.toggleHorizonStopover);
  const [celebrating, setCelebrating] = useState(true);
  const [checkedCount, setCheckedCount] = useState(0);
  // Sans contrôle choisi à l'entrée, retenir à l'arrivée le plus proche qui a encore une étape de leçon à cocher.
  // Ce choix reste le même une fois les étapes cochées.
  const [examId] = useState<string | null>(() => {
    if (targetExamId !== undefined) return targetExamId;
    const matching = sortExamsByDate(usePrecepteurStore.getState().horizonExams).filter(
      (item) => lessonIdForExam(item, available) === lesson.lessonId
    );
    return (matching.find((item) => stopoversCoveredByLesson(item).length > 0) ?? matching[0])?.examId ?? null;
  });
  const recorded = useRef(false);
  const stopCelebrating = useCallback(() => setCelebrating(false), []);

  // Une seule fois : la leçon est faite, la soirée compte comme travaillée (sans minute « libérée »).
  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    markDone(lesson.lessonId);
    recordWorkedSession({ freedMinutes: 0 });
    // Jusqu'à 2 questions de la leçon reviendront en « question éclair » dès demain si une aide a été utile.
    scheduleLessonEchoes(lesson, new Date(), review);
    // Leçon terminée : la mascotte fête, dans la même foulée (une seule fois).
    emitMascot('fete');
  }, [lesson, markDone, recordWorkedSession, review]);

  // L'étape du radar que cette leçon permet de cocher.
  const exam = horizonExams.find((item) => item.examId === examId && lessonIdForExam(item, available) === lesson.lessonId);
  const covered = exam ? stopoversCoveredByLesson(exam) : [];
  const proposal = exam && (covered.length > 0 || checkedCount > 0) ? exam : null;

  const checkStopovers = () => {
    if (!exam) return;
    for (const stopover of covered) toggleHorizonStopover(exam.examId, stopover.stopoverId);
    setCheckedCount(covered.length);
  };

  const sawSolution = review?.some(r => r.reason === 'shown') || !!result.ancrage?.fog?.shown;
  const cheer = byAge({ explorateur: 'Super, tu as fini !', aventurier: 'Leçon terminée !', pilote: 'Terminé.' });

  return (
    <div className="space-y-5">
      <Celebrate show={celebrating} message={cheer} onDone={stopCelebrating} />
      <StageHeading compact
        eyebrow="Leçon terminée"
        title={sawSolution
          ? (lesson.stopovers.length > 1 ? `Tu as terminé les ${lesson.stopovers.length} escales !` : 'Tu as terminé ton escale !')
          : lesson.stopovers.length > 1 ? `Les ${lesson.stopovers.length} escales sont validées !` : 'L’escale est validée !'}
      />

      <MemoryBook key={lesson.lessonId} items={lessonItems(lesson, review?.filter(r => r.reason !== 'independent').map(r => r.stop))} />
      <details className="rounded-card border border-line bg-raised px-4">
        <summary className="tap cursor-pointer py-3 font-semibold">Mes activités terminées</summary>
        <div className="space-y-3 pb-4">
          <Recap lesson={lesson} result={result} />
          {sawSolution && <p className="rounded-btn bg-kelp-soft p-3">
            Demain, essaie de retrouver de mémoire une réponse que tu as relue aujourd’hui.
          </p>}
        </div>
      </details>

      {proposal ? (
        <Card tone="sea" className="space-y-3">
          <div className="flex items-start gap-3">
            <Radar className="mt-0.5 size-6 shrink-0 text-cap" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-ink [overflow-wrap:anywhere]">
                Ton contrôle {deSubject(proposal.subject)} : « {examTopic(proposal.topicTitleFr)} »
              </p>
              <p role="status" aria-live="polite" className="reading text-[0.98rem] text-ink-soft">
                {checkedCount > 0
                  ? `Tu as coché ${checkedCount} étape${checkedCount > 1 ? 's' : ''} de révision.`
                  : `Cette leçon compte pour ${covered.map((s) => '« ' + STAGE_LABEL[s.stage] + ' »').join(' et ')}. Veux-tu cocher ${covered.length > 1 ? 'ces étapes de révision' : 'cette étape de révision'} ?`}
              </p>
            </div>
          </div>
        </Card>
      ) : null}

      <PikoInvitation gameOnly={!!proposal && checkedCount === 0} />
      {/* « Cocher mes étapes » laisse sa place à « Retour à mes leçons » : le second clic d'un double clic ne doit pas
          emmener l'enfant ailleurs avant qu'il ait lu « C'est coché ». */}
      <div className="flex flex-wrap items-center justify-end gap-3" onClickCapture={stopRepeatedClick}>
        <ButtonLink href="/" variant="ghost" size="md">
          Accueil
        </ButtonLink>
        <ButtonLink href={ficheHref(lesson.lessonId)} variant="ghost" size="md">
          Revoir ma fiche
        </ButtonLink>
        {proposal && checkedCount === 0 ? (
          <>
            <ButtonLink href={returnTo?.href ?? `/lecons#fiche-lecon-${lesson.lessonId}`} variant="secondary" size="lg">
              Plus tard
            </ButtonLink>
            <Button variant="primary" size="xl" icon={<Check />} onClick={checkStopovers}>
              Cocher {covered.length > 1 ? 'mes étapes' : 'mon étape'}
            </Button>
          </>
        ) : (
          <ButtonLink href={returnTo?.href ?? `/lecons#fiche-lecon-${lesson.lessonId}`} variant="primary" size="xl">
            {returnTo ? `Retour · ${returnTo.label}` : 'Retour à mes leçons'}
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
