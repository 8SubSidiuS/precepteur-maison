'use client';

import { CircleCheck, Hourglass, ListChecks, Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';
import { analyzeGradedExamCopy, type GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { CopyReminder } from '@/ui/copie/PreparedExam';
import { CopyPractice } from '@/ui/copie/CopyPractice';
import { copyDate } from '@/ui/copie/copyArchive';
import { Card, Chip } from '@/ui/kit';
import { Callout, KeyValue, Section, Subhead } from '../blocks';
import { formatPoints, plainText } from '../format';
import { isEnteredByHand } from './buildCopy';
import { parentSentence } from './parentSentence';
import { de, que } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

/** Les libellés des copies saisies par l'enfant s'adressent à lui (« tu ») ; le parent lit des mots neutres. */
const CHILD_COPY_LABELS: Record<string, string> = {
  'Points gagnés sur ta copie': 'Points gagnés sur la copie',
  'Ce que tu avais compris': 'Ce qui était compris',
  'Questions que tu n’as pas eu le temps de faire': 'Questions laissées faute de temps',
};

const CATEGORY = {
  GREEN_TRUE_MASTERY: { label: 'Compris', tone: 'kelp' as const },
  ORANGE_EXECUTIVE_TRAP: { label: 'Piège de consigne', tone: 'wax' as const },
  BLUE_TIME_SHORTAGE_UNATTEMPTED: { label: 'Manque de temps', tone: 'sea' as const },
};

function ColorBlock({
  tone,
  icon,
  title,
  points,
  detail,
}: {
  tone: 'kelp' | 'wax' | 'sea';
  icon: ReactNode;
  title: string;
  points: number;
  detail: string;
}) {
  return (
    <Card tone={tone} className="space-y-1.5 p-4">
      <p className="flex items-center gap-2 text-[0.9rem] font-semibold text-ink">
        <span aria-hidden="true" className="[&>svg]:size-[1.1rem]">
          {icon}
        </span>
        {title}
      </p>
      <p className="font-display text-[1.6rem] leading-none text-ink">
        {formatPoints(points)} <span className="text-[0.9rem] font-medium">{points >= 2 ? 'points' : 'point'}</span>
      </p>
      <p className="text-[0.82rem] text-ink-soft">{detail}</p>
    </Card>
  );
}

/**
 * Débriefing d’une copie corrigée en trois couleurs. Le premier chiffre est la part des points obtenus sur les questions traitées
 * (une mesure : aucun « crédit » n’est ajouté pour les pièges de consigne), jamais la note brute : celle-ci n’apparaît qu’en dernière
 * ligne, avec son contexte.
 */
export function CopyDebrief({ copy }: { copy: GradedExamCopySample }) {
  const childName = useChildLabel();
  const debrief = analyzeGradedExamCopy(copy);
  const biometrics = copy.paperBiometrics;
  const byHand = isEnteredByHand(copy);
  // Les points non perdus au temps sont les questions traitées : aucune (copie blanche), et « 0 % des points obtenus sur les
  // questions traitées » serait une moyenne sur zéro question.
  const anyAttempted = debrief.canMeasureAttempts;
  const { remainingPoints, legacyAllocation } = debrief;
  const remainingLabel = copy.remainingCause === 'review' ? 'Notion à revoir' : 'À comprendre ensemble';
  // Une ligne sans point en jeu (« Fin de devoir non traitée faute de temps · 0/0 ») affirme un événement qui n'a pas eu lieu.
  const questions = copy.questionsBreakdown.filter((question) => question.maxPoints > 0 && !(legacyAllocation && question.colorCategory === 'ORANGE_EXECUTIVE_TRAP'));

  return (
    <div className="space-y-5">
      <Card tone="kelp" className="space-y-2 p-5">
        <p className="text-sm text-ink-soft">{copy.subject} · {copyDate(copy.examDateIso)}</p>
        <h2 className="break-words text-[1.25rem] leading-snug text-ink">{copy.examTitleFr}</h2>
        {copy.preparedExamId && typeof copy.preparedSteps==='number' && <p className="text-sm">
          Préparation · {copy.preparedSteps===0 ? 'aucune étape cochée' :
            copy.preparedSteps===1 ? '1 étape cochée' : copy.preparedSteps+' étapes cochées'}
        </p>}
        <p className="font-display text-[2.4rem] leading-none text-ink">{anyAttempted ? `${debrief.realMasteryOnAttemptedPct} %` : remainingPoints ? formatPoints(debrief.rawGradeOn20) + ' / 20' : '—'}</p>
        <p className="text-[1rem] font-medium text-ink">
          {anyAttempted ? 'des points obtenus sur les questions traitées' : remainingPoints ? 'Note enregistrée' : 'Aucune question traitée : rien à mesurer'}
        </p>
        {/* Une mesure, pas une estimation : les points obtenus, sur les points des questions que le temps a laissé traiter. */}
        {anyAttempted ? (
          <p className="text-[0.85rem] text-ink-soft">
            {formatPoints(debrief.greenTrueMasteryPoints)} sur {formatPoints(debrief.attemptedPointsDenominator)} points
            {debrief.blueTimeShortagePointsUnattempted > 0 ? `, sans compter ${formatPoints(debrief.blueTimeShortagePointsUnattempted)} ${debrief.blueTimeShortagePointsUnattempted >= 2 ? 'points laissés blancs' : 'point laissé blanc'} faute de temps` : ''}.
          </p>
        ) : null}
        <p className="reading text-[0.9rem] text-ink-soft">
          Ce que vous pouvez dire à {childName} : «{' '}
          {remainingPoints || (byHand && debrief.rawGradeOn20 < 20 && anyAttempted) ? 'Choisissons une question et regardons la correction ensemble.' : parentSentence({
            timePoints: debrief.blueTimeShortagePointsUnattempted,
            trapPoints: debrief.orangeExecutiveTrapPointsLost,
            understoodPoints: debrief.greenTrueMasteryPoints,
          })}{' '}
          »
        </p>
      </Card>

      <Section
        title="Où sont passés les points ?"
        lead="Trois couleurs pour séparer ce qui est compris de ce qui s’est perdu en route."
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <ColorBlock
            tone="kelp"
            icon={<CircleCheck />}
            title="Compris"
            points={debrief.greenTrueMasteryPoints}
            detail="Points acquis sur les questions traitées."
          />
          <ColorBlock
            tone="wax"
            icon={<ListChecks />}
            title="Pièges de consigne"
            points={debrief.orangeExecutiveTrapPointsLost}
            detail="Consigne double, unité non convertie ou erreur de recopie."
          />
          <ColorBlock
            tone="sea"
            icon={<Hourglass />}
            title="Manque de temps"
            points={debrief.blueTimeShortagePointsUnattempted}
            detail="Fin de contrôle laissée blanche à la sonnerie."
          />
        </div>

        {remainingPoints > 0 && <p className="rounded-btn bg-bg-deep p-3 font-semibold">{remainingLabel} · {formatPoints(remainingPoints)} {remainingPoints >= 2 ? 'points' : 'point'}</p>}
        <CopyReminder copy={copy}/>
        {remainingPoints > 0 && copy.remainingCause && <CopyPractice parent copy={copy} remaining={remainingPoints} key={copy.id}/>}
        {legacyAllocation && <p className="text-sm text-ink-soft">Cette copie a été saisie avec une ancienne version de Précepteur. Sa note a pu être arrondie, et le nombre de points perdus par piège de consigne n’est pas sûr.</p>}
        <Subhead>{byHand ? 'Détail des points déclarés' : 'Question par question'}</Subhead>
        <ul className="space-y-2">
          {questions.map((question) => {
            const category = CATEGORY[question.colorCategory];
            return (
              <li key={question.questionId} className="rounded-card border border-line/70 bg-raised p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-[0.9rem] text-ink">{plainText(CHILD_COPY_LABELS[question.questionLabelFr] ?? question.questionLabelFr, childName)}</p>
                  {/* Sur un petit écran (320 px, texte à 125 %), la pastille et le score passent l'un sous l'autre au lieu d'élargir la page. */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone={category.tone} wrap>
                      {category.label}
                    </Chip>
                    <span className="text-[0.85rem] font-semibold tabular-nums text-ink">
                      {formatPoints(question.awardedPoints)}/{formatPoints(question.maxPoints)}
                    </span>
                  </div>
                </div>
                {question.executiveTrapDetailFr ? (
                  <p className="mt-1.5 text-[0.82rem] text-ink-soft">{plainText(question.executiveTrapDetailFr, childName)}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Section>

      <Card tone="wax" className="flex gap-3 p-4">
        <Lightbulb aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-hint" />
        {/* `min-w-0` : un enfant d'une ligne flex ne passe sous la largeur de son plus long mot que s'il peut rétrécir. */}
        <div className="min-w-0 space-y-1">
          <p className="break-words text-[0.82rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">
            Astuce {que(childName)} verra pour le prochain contrôle
          </p>
          <p className="text-[1rem] font-medium leading-snug text-ink">{plainText(debrief.singleTacticalTipChildFr, childName)}</p>
        </div>
      </Card>

      <Section
        title="De l’écran au papier"
        lead="Un enfant peut réussir à l’écran, puis moins bien sur une copie écrite à la main, en temps limité. C’est fréquent, et cela se travaille."
      >
        {byHand ? (
          <>
            <dl className="rounded-card border border-line/70 bg-raised px-3.5 py-1">
              <KeyValue label="Exercice écrit sur cahier avant le contrôle">
                {biometrics.hadWrittenPaperPracticeBeforeExam ? 'Oui' : 'Non'}
              </KeyValue>
            </dl>
            {/* Une copie dont seuls les points ont été reportés n'a ni maîtrise sur écran, ni écriture, ni ratures mesurées : le
                moteur en met quand même par défaut (90 %, 42 %, 6 ratures), et les montrer ici les ferait lire comme des mesures. */}
            <Callout tone="info">
              <p>
                De cette copie, Précepteur ne connaît que les points saisis plus haut. Il ne sait rien de l’écriture {de(childName)} le
                jour du contrôle, et ne compare donc pas la copie avec son travail à l’écran.
              </p>
            </Callout>
          </>
        ) : (
          <>
            <dl className="rounded-card border border-line/70 bg-raised px-3.5 py-1">
              <KeyValue label="Réussite à l’écran avant le contrôle">{biometrics.screenMasteryP4BeforeExamPct} %</KeyValue>
              <KeyValue label="Réussite sur papier, comparée à l’écran">
                {debrief.paperTransferRatioTau < 0.75 ? 'nettement plus basse' : debrief.paperTransferRatioTau < 0.95 ? 'un peu plus basse' : 'aussi bonne'}
              </KeyValue>
              <KeyValue label="Écriture à la main">
                {biometrics.handwritingDegradationPct > 0 ? 'moins lisible vers la fin de la copie' : 'lisible jusqu’à la fin de la copie'}
              </KeyValue>
              <KeyValue label="Exercice écrit sur cahier avant le contrôle">
                {biometrics.hadWrittenPaperPracticeBeforeExam ? 'Oui' : 'Non'}
              </KeyValue>
            </dl>
            <Callout tone={debrief.isScreenToPaperIllusionDetected ? 'care' : 'info'}>
              <p>{plainText(debrief.parentBiometricAndTransferDiagnosisFr, childName)}</p>
            </Callout>
          </>
        )}
        <p className="text-[0.82rem] text-ink-soft">
          Note du collège, pour mémoire : {formatPoints(debrief.rawGradeOn20)} / 20, calculée sur toutes les questions, y compris celles qui n’ont pas pu être traitées.
        </p>
      </Section>
    </div>
  );
}
