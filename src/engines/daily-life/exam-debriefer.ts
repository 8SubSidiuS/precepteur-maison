/**
 * Jalon 6 — Le « Sas de Débriefing de Copie Corrigée », Biométrie Papier
 * & Ratio de Transfert Écran -> Papier ($\tau_{\text{transfert}}$)
 * (Tome 5 Décision D6 & Tome 7 §1.2 / §3.2)
 *
 * Règles métier :
 * 1. Décomposition bienveillante en 3 Couleurs d'une note décevante du collège :
 *    - 🟢 Points de Vraie Compréhension (questions traitées et réussies)
 *    - 🟠 Points perdus par « Piège Exécutif » (2e moitié de consigne double oubliée,
 *      unité non convertie, étourderie de recopie)
 *    - 🔵 Points non traités par « Manque de Temps à l'Écrit » (fin de copie blanche)
 * 2. Calcul du « Score de Maîtrise Réelle hors pénalité de temps » :
 *    $$\text{Maîtrise Réelle (/20)} = 20 \times \frac{\text{Points Verts}}{\text{Barème Total} - \text{Points Bleus (Manque de Temps)}}$$
 * 3. Biométrie de la Copie Papier & Ratio de Transfert $\tau_{\text{transfert}}$ :
 *    $$\tau_{\text{transfert}} = \frac{\text{Score Réel Copie Papier (\%)}}{\text{Maîtrise Écran Palier 4 (\%)}}$$
 *    Si $\tau_{\text{transfert}} < 0,75$ alors qu'aucun exercice n'avait été écrit sur cahier papier,
 *    active la règle d'ancrage manuscrit (1 exercice papier en fin de Palier 4).
 * 4. Conversion en « 1 Seule Astuce Tactique » actionnable pour le prochain contrôle.
 */

export interface GradedExamQuestionItem {
  questionId: string;
  questionLabelFr: string;
  maxPoints: number;
  awardedPoints: number;
  colorCategory:
    | 'GREEN_TRUE_MASTERY'
    | 'ORANGE_EXECUTIVE_TRAP'
    | 'BLUE_TIME_SHORTAGE_UNATTEMPTED';
  executiveTrapDetailFr?: string;
  /** Optionnel : ventilation explicite des points perdus par piège exécutif (si question mixte) */
  orangeExecutiveTrapPointsLost?: number;
  /** Optionnel : ventilation explicite des points non traités par manque de temps (si question mixte) */
  blueTimeShortagePointsUnattempted?: number;
}

export interface PaperBiometricsSample {
  /** Dégradation de la régularité/lisibilité manuscrite entre début et fin de copie (%) */
  handwritingDegradationPct: number;
  /** Nombre de ratures ou surcharges denses détectées */
  strikethroughCount: number;
  /** Avait-elle réalisé au moins 1 exercice sur vrai cahier papier lors de la préparation ? */
  hadWrittenPaperPracticeBeforeExam: boolean;
  /** Maîtrise mesurée sur écran au Palier 4 avant le contrôle (%) */
  screenMasteryP4BeforeExamPct: number;
}

export const ENTERED_COPY_PREFIX = 'copy-custom-';

export interface GradedExamCopySample {
  preparedExamId?: string;
  preparedSteps?: number;
  /** Absent des anciennes copies dont le reliquat était confondu avec les pièges. */
  remainingCause?: 'unknown' | 'review';
  /** Un objectif de révision choisi en famille. Ne modifie jamais la note. */
  reviewFocus?: { revision: string; points: number };
  id: string;
  /** « Autre matière » : l’espagnol, les arts plastiques, la musique, l’EPS. */
  subject: 'Mathématiques' | 'Français' | 'Histoire-Géographie' | 'SVT' | 'Anglais' | 'Physique-chimie' | 'Autre matière';
  examTitleFr: string;
  examDateIso: string;
  rawGradeOn20: number;
  maxScalePoints: number;
  teacherMarginCommentFr: string;
  questionsBreakdown: GradedExamQuestionItem[];
  paperBiometrics: PaperBiometricsSample;
  singleTacticalTipFr: string;
}

export interface ExamDebriefingAnalysis {
  remainingPoints: number;
  legacyAllocation: boolean;
  canMeasureAttempts: boolean;
  copyId: string;
  subject: string;
  examTitleFr: string;
  rawGradeOn20: number;
  /** 🟢 Points acquis prouvant la compréhension */
  greenTrueMasteryPoints: number;
  /** 🟠 Points perdus par piège exécutif (consigne double, unité, recopie) */
  orangeExecutiveTrapPointsLost: number;
  /** 🔵 Points laissés blancs faute de temps d'écriture en fin de contrôle */
  blueTimeShortagePointsUnattempted: number;
  /** Points sur lesquels l’enfant a réellement eu le temps d'écrire */
  attemptedPointsDenominator: number;
  /**
   * Part des points obtenus sur les points des questions réellement traitées (points obtenus ÷ `attemptedPointsDenominator`) : une
   * mesure, rien n'y est ajouté. Le nom date d'avant ; ce n'est pas une estimation de ce que l'élève « maîtrise ».
   */
  realMasteryOnAttemptedPct: number;
  /** Cette part ramenée sur 20 (la note qu'il aurait eue sans les points laissés blancs faute de temps) */
  realMasteryEquivalentOn20: number;
  /** Ratio de transfert Écran -> Papier ($\tau_{\text{transfert}}$) */
  paperTransferRatioTau: number;
  /** Alerte si illusion de maîtrise écran -> papier ($\tau < 0.75$ sans pratique cahier) */
  isScreenToPaperIllusionDetected: boolean;
  /** Message de vérité déculpabilisant pour l’enfant (Tome 5 D6) */
  deculpabilizingTruthMessageChildFr: string;
  /** 1 seule astuce tactique concrète pour le prochain contrôle */
  singleTacticalTipChildFr: string;
  /** Diagnostic Glass-Box pour le Parent */
  parentBiometricAndTransferDiagnosisFr: string;
}



/** « 6 points », « 4,5 points », « 1 point ». */
const frPoints = (points: number): string => `${String(points).replace('.', ',')} point${points >= 2 ? 's' : ''}`;

/**
 * Analyse complète d'une copie corrigée en 3 Couleurs (Tome 5 D6 & Tome 7 §3.2).
 */
export function analyzeGradedExamCopy(
  copy: GradedExamCopySample
): ExamDebriefingAnalysis {
  const safeNonNeg = (val: unknown, fallback = 0): number =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0, val) : fallback;

  let greenTrueMasteryPoints = 0;
  let orangeExecutiveTrapPointsLost = 0;
  let blueTimeShortagePointsUnattempted = 0;
  const safeMaxScale =
    Number.isFinite(copy.maxScalePoints) && copy.maxScalePoints > 0
      ? copy.maxScalePoints
      : 20;
  const safeGradeOn20 = Math.min(20, safeNonNeg(copy.rawGradeOn20, 0));

  if (copy.questionsBreakdown.length === 0) {
    const scaledGreen = (safeGradeOn20 / 20) * safeMaxScale;
    greenTrueMasteryPoints = Math.min(safeMaxScale, Number(scaledGreen.toFixed(2)));
  } else {
    for (const q of copy.questionsBreakdown) {
      const qAwarded = safeNonNeg(q.awardedPoints, 0);
      const qMax = Math.max(qAwarded, safeNonNeg(q.maxPoints, 0));
      greenTrueMasteryPoints += qAwarded;
      const lost = Math.max(0, qMax - qAwarded);

      if (
        q.orangeExecutiveTrapPointsLost !== undefined ||
        q.blueTimeShortagePointsUnattempted !== undefined
      ) {
        const qOrange = Math.min(lost, safeNonNeg(q.orangeExecutiveTrapPointsLost, 0));
        const qBlue = Math.min(
          Math.max(0, lost - qOrange),
          safeNonNeg(q.blueTimeShortagePointsUnattempted, 0)
        );
        orangeExecutiveTrapPointsLost += qOrange;
        blueTimeShortagePointsUnattempted += qBlue;
      } else if (q.colorCategory === 'BLUE_TIME_SHORTAGE_UNATTEMPTED') {
        blueTimeShortagePointsUnattempted += lost;
      } else if (q.colorCategory === 'ORANGE_EXECUTIVE_TRAP') {
        orangeExecutiveTrapPointsLost += lost;
      }
    }
  }

  greenTrueMasteryPoints = Number(
    Math.min(safeMaxScale, Math.max(0, greenTrueMasteryPoints)).toFixed(2)
  );
  blueTimeShortagePointsUnattempted = Number(
    Math.min(
      Math.max(0, safeMaxScale - greenTrueMasteryPoints),
      blueTimeShortagePointsUnattempted
    ).toFixed(2)
  );
  // L'ancien formulaire ajoutait automatiquement le reliquat à l'orange.
  // Impossible de séparer cette part des pièges déclarés après coup.
  const entered = copy.id.startsWith(ENTERED_COPY_PREFIX) || copy.remainingCause !== undefined;
  const legacyAllocation = entered && copy.remainingCause !== 'unknown' && copy.remainingCause !== 'review';
  const rest = Math.max(0, safeMaxScale - greenTrueMasteryPoints - blueTimeShortagePointsUnattempted);
  orangeExecutiveTrapPointsLost = legacyAllocation ? 0 : Number(Math.min(rest, orangeExecutiveTrapPointsLost).toFixed(2));
  const remainingPoints = Number(Math.max(0, rest - orangeExecutiveTrapPointsLost).toFixed(2));

  // Points sur lesquels l'élève a eu le temps d'écrire : le total moins les points laissés blancs faute de temps.
  const attemptedPointsDenominator = Number(
    Math.max(0, safeMaxScale - blueTimeShortagePointsUnattempted).toFixed(2)
  );

  // Ce qui est MESURÉ : les points obtenus, sur les points des questions traitées. Aucun « crédit conceptuel » n'est ajouté pour les
  // points perdus sur un piège de consigne (le moteur en comptait la moitié, au plus, à raison de 53 % de ces points : un coefficient
  // écrit d'avance, qu'aucune copie n'a jamais mesuré). Le piège de consigne reste dit tel quel, en points, dans la couleur orange.
  const canMeasureAttempts = attemptedPointsDenominator > 0 && (remainingPoints === 0 || copy.remainingCause === 'review');
  const realMasteryOnAttemptedPct =
    attemptedPointsDenominator > 0
      ? Math.round((Math.min(attemptedPointsDenominator, greenTrueMasteryPoints) / attemptedPointsDenominator) * 100)
      : 0;
  const realMasteryEquivalentOn20 = Number(
    ((realMasteryOnAttemptedPct / 100) * 20).toFixed(1)
  );

  const safeScreenMasteryPct = Math.min(
    100,
    safeNonNeg(copy.paperBiometrics?.screenMasteryP4BeforeExamPct, 0)
  );
  const safeHandwritingDegradationPct = Math.min(
    100,
    safeNonNeg(copy.paperBiometrics?.handwritingDegradationPct, 0)
  );
  const rawPaperPct = (safeGradeOn20 / 20) * 100;
  const paperTransferRatioTau =
    safeScreenMasteryPct > 0
      ? Number((rawPaperPct / safeScreenMasteryPct).toFixed(2))
      : 1;

  const isScreenToPaperIllusionDetected =
    !entered && safeScreenMasteryPct > 0 &&
    paperTransferRatioTau < 0.75 &&
    !copy.paperBiometrics?.hadWrittenPaperPracticeBeforeExam;

  const deculpabilizingTruthMessageChildFr = `Regarde ce que dit vraiment ta feuille : il y est écrit ${safeGradeOn20
    .toString()
    .replace('.', ',')} / 20, mais sur les questions que tu as eu le temps de traiter, tu as obtenu ${realMasteryOnAttemptedPct} % des points (équivalent ${realMasteryEquivalentOn20
    .toString()
    .replace('.', ',')} / 20). Les points qui manquent viennent du manque de temps (${blueTimeShortagePointsUnattempted
    .toString()
    .replace('.', ',')} pts bleus) et de pièges de consigne (${orangeExecutiveTrapPointsLost
    .toString()
    .replace('.', ',')} pts orange).`;

  // Dit en mots, sans pourcentage ni nombre de ratures : un chiffre dur sur l’écriture d’un enfant n’aide pas à agir.
  const harderToReadFr = safeHandwritingDegradationPct > 0 ? ' Vers la fin de la copie, l’écriture est devenue moins lisible.' : '';

  const parentBiometricAndTransferDiagnosisFr = isScreenToPaperIllusionDetected
    ? `Les exercices sur écran étaient bien mieux réussis que la copie. Écrire à la main a sans doute pris du temps.${harderToReadFr ? `${harderToReadFr} La main fatiguait sans doute.` : ''} Avant le prochain contrôle, prévoyez un exercice complet sur le cahier.`
    : paperTransferRatioTau < 0.75
      ? `La copie est moins réussie que les exercices sur écran, même après un entraînement sur le cahier. Sur les questions traitées, ${realMasteryOnAttemptedPct} % des points sont obtenus. Le manque de temps a coûté ${frPoints(blueTimeShortagePointsUnattempted)} et les pièges de consigne ${frPoints(orangeExecutiveTrapPointsLost)}.`
      : copy.paperBiometrics?.hadWrittenPaperPracticeBeforeExam
        ? `Ce qui était réussi sur écran l’est aussi sur la copie. Un exercice avait été fait sur le cahier avant le contrôle.${harderToReadFr}`
        : `Ce qui était réussi sur écran l’est aussi sur la copie.${harderToReadFr}`;

  return {
    remainingPoints,
    legacyAllocation,
    canMeasureAttempts,
    copyId: copy.id,
    subject: copy.subject,
    examTitleFr: copy.examTitleFr,
    rawGradeOn20: safeGradeOn20,
    greenTrueMasteryPoints,
    orangeExecutiveTrapPointsLost,
    blueTimeShortagePointsUnattempted,
    attemptedPointsDenominator,
    realMasteryOnAttemptedPct,
    realMasteryEquivalentOn20,
    paperTransferRatioTau,
    isScreenToPaperIllusionDetected,
    deculpabilizingTruthMessageChildFr: !canMeasureAttempts || entered
      ? 'Sur ta feuille, tu as obtenu ' + String(safeGradeOn20).replace('.', ',') + ' sur 20. Regardons une question ensemble.'
      : deculpabilizingTruthMessageChildFr,
    singleTacticalTipChildFr: legacyAllocation && remainingPoints > 0
      ? 'Choisis une question et compare ton essai avec la correction.'
      : copy.singleTacticalTipFr,
    parentBiometricAndTransferDiagnosisFr: entered ? 'Aucune mesure de l’écriture sur cette copie.' : parentBiometricAndTransferDiagnosisFr,
  };
}
