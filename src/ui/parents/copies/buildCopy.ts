import { isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import { suggestTip, splitPoints } from '@/ui/copie/logic';
import { ENTERED_COPY_PREFIX, type GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import type { ExamSubject } from '../labels';

export { ENTERED_COPY_PREFIX };

/** Les copies manuelles ne contiennent pas de mesure de l'écriture. */
export function isEnteredByHand(copy: Pick<GradedExamCopySample, 'id'>): boolean {
  return copy.id.startsWith(ENTERED_COPY_PREFIX);
}

const clampPoints = (value: number) => (Number.isFinite(value) ? Math.max(0, Math.min(20, value)) : 0);
export const round2 = (value: number) => Number(value.toFixed(2));

/** Construit la copie à analyser à partir des trois totaux de points (vert, orange, bleu). */
export function buildCustomCopy(params: {
  subject: ExamSubject;
  title: string;
  green: number;
  orange: number;
  blue: number;
  tip: string;
  review?: boolean;
  hadPaperPractice: boolean;
  /** Le jour de la copie (`AAAA-MM-JJ`) ; sans lui, le jour de la saisie. */
  date?: string;
  now?: Date;
}): GradedExamCopySample {
  const green = round2(clampPoints(params.green));
  const orange = round2(Math.max(0, Math.min(20 - green, clampPoints(params.orange))));
  const blue = round2(Math.max(0, Math.min(20 - green - orange, clampPoints(params.blue))));
  const split = splitPoints(green, blue, orange);
  const now = params.now ?? new Date();
  const id = `${ENTERED_COPY_PREFIX}${now.getTime()}`;
  return {
    id,
    subject: params.subject,
    examTitleFr: params.title.trim(),
    // Le jour de la copie est celui que le parent a donné ; à défaut, celui de l'appareil (pas le jour UTC : après minuit, il tombait la veille).
    examDateIso: params.date !== undefined && isIsoDay(params.date) ? params.date : localIsoDay(now),
    rawGradeOn20: green,
    remainingCause: params.review && split.unplaced ? 'review' : 'unknown',
    maxScalePoints: 20,
    teacherMarginCommentFr: 'Copie ajoutée depuis l’Espace Parents : décomposition en trois couleurs.',
    questionsBreakdown: [
      { questionId: `${id}-q1`, questionLabelFr: 'Questions réussies (compris)', maxPoints: green, awardedPoints: green, colorCategory: 'GREEN_TRUE_MASTERY' },
      {
        questionId: `${id}-q2`,
        questionLabelFr: 'Questions perdues par piège de consigne (consigne double, unité)',
        maxPoints: orange,
        awardedPoints: 0,
        colorCategory: 'ORANGE_EXECUTIVE_TRAP',
        orangeExecutiveTrapPointsLost: orange,
        executiveTrapDetailFr: 'Points indiqués par la famille.',
      },
      {
        questionId: `${id}-q3`,
        questionLabelFr: 'Fin de devoir non traitée faute de temps',
        maxPoints: blue,
        awardedPoints: 0,
        colorCategory: 'BLUE_TIME_SHORTAGE_UNATTEMPTED',
        blueTimeShortagePointsUnattempted: blue,
      },
    ],
    paperBiometrics: {
      handwritingDegradationPct: 0,
      strikethroughCount: 0,
      hadWrittenPaperPracticeBeforeExam: params.hadPaperPractice,
      screenMasteryP4BeforeExamPct: 0,
    },
    singleTacticalTipFr:
      params.tip.trim() || suggestTip(params.subject === 'Mathématiques' ? 'ROUGE_MATHS' : null, split, params.review),
  };
}
