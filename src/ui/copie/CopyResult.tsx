'use client';

/**
 * Le débriefing d'une copie, du point de vue d'un enfant déçu par sa note.
 * La note sur 20 reste le repère. Une piste concrète accompagne les observations de l’enfant.
 * Une seule astuce, à garder. Ton chaleureux, jamais de reproche.
 */

import { ArrowLeft, Bookmark, BookmarkCheck, Lightbulb } from 'lucide-react';
import { useMemo } from 'react';
import { analyzeGradedExamCopy, type GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { useProfileStore } from '@/stores/useProfileStore';
import { useByAge } from '@/ui/age';
import { Button, Card, CompanionSays, Eyebrow, SubjectBadge } from '@/ui/kit';
import { bridgeFromExamSubject, ownSubjectName } from '@/ui/lecons/subjects';
import { copyDate } from './copyArchive';
import { clampPoints, colorParts, formatPoints, lostLabel, masteryLines, MAX_POINTS, pointsLabel, pointsWord, readableCopyTip, shortCopyTitle } from './logic';
import { CopyReminder } from './PreparedExam';
import { CopyPractice } from './CopyPractice';
import { useKeptTips } from './useKeptTips';
import { BAR_PATTERN, COLOR_META, ThreeColorRing, type ColorId } from './visuals';

function LegendRow({ id, points }: { id: ColorId; points: number }) {
  const meta = COLOR_META[id];
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl text-ink [&>svg]:size-5"
        style={{ background: meta.soft, boxShadow: `inset 0 0 0 2.5px ${meta.color}` }}
      >
        {meta.icon}
      </span>
      <div className="min-w-0">
        <p className="font-semibold leading-tight text-ink">
          <span aria-hidden="true" className="me-1.5 inline-block h-3 w-6 rounded-sm border border-ink/30"
            style={{ backgroundColor: meta.color, backgroundImage: BAR_PATTERN[id], backgroundSize: id === 'bleu' ? '6px 6px' : undefined }} />
          {meta.label} <span className="font-normal text-ink-soft">· {id === 'vert' ? pointsLabel(points) : lostLabel(points)}</span>
        </p>
      </div>
    </li>
  );
}

export function CopyResult({ copy, onBack }: { copy: GradedExamCopySample; onBack: () => void }) {
  const byAge = useByAge();
  const childName = useProfileStore((s) => s.childName);
  const analysis = useMemo(() => analyzeGradedExamCopy(copy), [copy]);
  const kept = useKeptTips((s) => Boolean(s.tips[copy.id]));
  const keepTip = useKeptTips((s) => s.keep);
  const releaseTip = useKeptTips((s) => s.release);

  const subject = bridgeFromExamSubject(copy.subject);
  const pct = analysis.realMasteryOnAttemptedPct;
  const parts = colorParts(analysis);
  const green = analysis.greenTrueMasteryPoints;
  const orange = analysis.orangeExecutiveTrapPointsLost;
  const blue = analysis.blueTimeShortagePointsUnattempted;

  const intro = byAge({
    explorateur: `${childName}, une note ne dit pas tout ! Regardons ce que tu avais vraiment compris.`,
    aventurier: `${childName}, une note ne dit pas tout. Regardons ensemble ce que tu avais vraiment compris.`,
    pilote: 'Une note ne mesure pas tout. Voici ce que ta copie montre vraiment.',
  });
  // Le prénom est propre à l'enfant : il n'est jamais enregistré. L'énoncé audio commence après le prénom (texte affiché
  // inchangé), et la suite est lue par la voix enregistrée.
  const speechIntro = byAge({
    explorateur: 'Une note ne dit pas tout ! Regardons ce que tu avais vraiment compris.',
    aventurier: 'Une note ne dit pas tout. Regardons ensemble ce que tu avais vraiment compris.',
    pilote: 'Une note ne mesure pas tout. Voici ce que ta copie montre vraiment.',
  });

  // « Sur ce que tu as eu le temps d'écrire » seulement s'il manque des points faute de temps.
  const { remainingPoints, legacyAllocation, canMeasureAttempts } = analysis;
  const remainingLabel = copy.remainingCause === 'review' ? 'Notion à revoir' : 'À comprendre ensemble';
  const mastery = byAge(masteryLines(pct, blue));
  const nextStep = remainingPoints > 0
    ? copy.remainingCause === 'review' ? 'Retrouve dans ta leçon un exemple qui ressemble à la question.' : 'Choisis une question et compare ta réponse avec la correction.'
    : blue > 0 ? 'Reprends une question que tu n’as pas eu le temps de faire.'
      : orange > 0 ? 'Relis la consigne et repère le détail oublié.' : 'Choisis une question à refaire.';

  // 100 % des questions traitées peut aussi vouloir dire 14/20 et 6 points non traités.
  const fullMark = copy.rawGradeOn20 === MAX_POINTS && green === MAX_POINTS && !legacyAllocation;
  const congratulations = 'Bravo, tu as réussi !';

  // L'anneau représente toujours la note sur 20, même si les questions traitées sont toutes justes.
  const ringLabel = [
    `Répartition de la copie. Note de ${formatPoints(copy.rawGradeOn20)} sur 20.`,
    orange > 0 ? `Détails oubliés, ${pointsWord(orange)}.` : '',
    blue > 0 ? `Manque de temps, ${pointsWord(blue)}.` : '',
    remainingPoints ? `${remainingLabel}, ${pointsWord(remainingPoints)}.` : '',
  ].filter(Boolean).join(' ');

  const tipText = readableCopyTip(analysis.singleTacticalTipChildFr);
  const toggleTip = () => {
    if (kept) releaseTip(copy.id);
    else keepTip({ copyId: copy.id, subject, title: shortCopyTitle(copy.examTitleFr), text: tipText });
  };

  const tip = (
    <Card tone="wax" className="space-y-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-raised text-hint [&>svg]:size-5">
          <Lightbulb />
        </span>
        <div className="space-y-1">
          {!fullMark && <Eyebrow>Une astuce pour la prochaine fois</Eyebrow>}
          <p className="reading text-[1.1rem] font-medium leading-relaxed text-ink">{tipText}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-[0.92rem] text-ink-soft">
          {kept ? 'Astuce gardée. Tu la retrouveras sur l’écran « Mes copies ».' : ''}
        </p>
        <Button
          variant={kept ? 'soft' : 'primary'}
          size="lg"
          icon={kept ? <BookmarkCheck /> : <Bookmark />}
          onClick={toggleTip}
        >
          {kept ? 'Astuce gardée' : 'Je garde l’astuce'}
        </Button>
      </div>
    </Card>
  );

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack}>
        Mes copies
      </Button>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          <SubjectBadge subject={subject} ownLabel={ownSubjectName(copy.subject, copy.examTitleFr)} />
          <span>{copyDate(copy.examDateIso)}</span>
        </div>
        <h2 className="break-words text-[1.5rem] leading-snug text-ink">{shortCopyTitle(copy.examTitleFr) || copy.examTitleFr}</h2>
      </header>

      {fullMark ? (
        <CompanionSays mood="fier" text={congratulations} scene="moment">
          <span className="block font-display text-2xl">20 sur 20</span>
          {congratulations}
        </CompanionSays>
      ) : (
        <>
          <CompanionSays mood="soutien" text={speechIntro}>
            {childName.trim() ? intro : speechIntro}
          </CompanionSays>

          <Card tone="raised" className="space-y-6">
            <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[auto_1fr]">
              <div className="space-y-2.5 text-center">
                <ThreeColorRing
                  parts={parts}
                  centerValue={formatPoints(copy.rawGradeOn20)}
                  centerLabel="points sur 20"
                  ariaLabel={ringLabel}
                />
              </div>
              <div className="min-w-0 space-y-3">
                <Eyebrow>Pour progresser</Eyebrow>
                <p className="reading font-display text-xl text-ink">{nextStep}</p>
                <ul className="space-y-2" aria-label="Les points de ta copie">
                  <LegendRow id="vert" points={green} />
                  {blue > 0 && <LegendRow id="bleu" points={blue} />}
                  {orange > 0 && <LegendRow id="orange" points={orange} />}
                  {remainingPoints > 0 && <li className="rounded-btn bg-bg-deep px-3 py-2">{remainingLabel} · {lostLabel(remainingPoints)}</li>}
                </ul>
                {legacyAllocation && <p className="text-sm text-ink-soft">Sur cette ancienne copie, certains points ont pu être arrondis ou regroupés.</p>}
                {canMeasureAttempts && (
                  <details className="child-options">
                    <summary>{blue > 0 ? 'Et sur les questions que j’ai faites ?' : 'Voir ma note en pourcentage'}</summary>
                    {blue > 0 && <p>Les questions que tu as faites valaient {pointsWord(clampPoints(MAX_POINTS - blue))} au total. Ta note sur 20 ne change pas.</p>}
                    <p>{mastery}</p>
                  </details>
                )}
              </div>
            </div>
          </Card>
        </>
      )}

      <CopyReminder copy={copy}/>
      {remainingPoints > 0 && copy.remainingCause && <CopyPractice copy={copy} remaining={remainingPoints} key={copy.id} />}
      {fullMark ? (
        <details className="child-options">
          <summary>Une astuce pour la prochaine fois</summary>
          {tip}
        </details>
      ) : tip}

      <details className="group rounded-card border border-line/70 bg-surface px-5 py-3">
        <summary className="tap flex min-h-11 cursor-pointer select-none items-center font-medium text-ink-soft marker:text-ink-faint group-open:mb-3 group-open:text-ink">
          {copy.remainingCause || legacyAllocation ? 'Voir le détail des points' : 'Voir question par question'}
        </summary>
        <ul className="space-y-3">
          {copy.questionsBreakdown
            .filter((question) => question.maxPoints > 0 && !(legacyAllocation && question.colorCategory === 'ORANGE_EXECUTIVE_TRAP'))
            .map((question) => {
              const color: ColorId =
                question.colorCategory === 'GREEN_TRUE_MASTERY' ? 'vert' : question.colorCategory === 'ORANGE_EXECUTIVE_TRAP' ? 'orange' : 'bleu';
              const meta = COLOR_META[color];
              return (
                <li key={question.questionId} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg [&>svg]:size-4"
                    style={{ background: meta.soft, boxShadow: `inset 0 0 0 2px ${meta.color}` }}
                  >
                    {meta.icon}
                  </span>
                  <div className="min-w-0 text-[0.92rem]">
                    <p className="text-ink">
                      <span className="font-semibold">{meta.label} · </span>
                      {question.questionLabelFr.replace(/\s*`/g, '')}{' '}
                      <span className="whitespace-nowrap font-semibold">
                        · {formatPoints(question.awardedPoints)} / {formatPoints(question.maxPoints)}
                      </span>
                    </p>
                    {question.executiveTrapDetailFr ? <p className="text-ink-soft">{question.executiveTrapDetailFr}</p> : null}
                  </div>
                </li>
              );
            })}
          {remainingPoints > 0 && <li>{remainingLabel} · {lostLabel(remainingPoints)}</li>}
        </ul>
      </details>
    </div>
  );
}
