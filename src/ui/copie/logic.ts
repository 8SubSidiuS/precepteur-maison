/**
 * Règles pures de « Ma copie corrigée » côté enfant (D6).
 * L'enfant décrit sa copie avec des mots simples ; on en tire la répartition en 3 couleurs que le
 * moteur `analyzeGradedExamCopy` sait analyser, et une seule astuce tactique.
 */

import type { ExamDebriefingAnalysis, GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { examSubjectFromBridge, untitledExamTitle } from '@/ui/lecons/subjects';

export const MAX_POINTS = 20;
export const POINT_STEP = 0.5;

/** Arrondit au centième et reste dans [min, max]. */
export function clampPoints(value: number, min = 0, max = MAX_POINTS): number {
  if (!Number.isFinite(value)) return min;
  return Number(Math.min(max, Math.max(min, value)).toFixed(2));
}

/** « 9,5 » (virgule française, sans zéros inutiles). */
export function formatPoints(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace('.', ',');
}

/** « 9,5 points » / « 1 point » : en toutes lettres, pour les lecteurs d'écran (« 9.5 » se lit « 9 mai »). */
export function pointsWord(value: number): string {
  return `${formatPoints(value)} point${Math.abs(value) >= 2 ? 's' : ''}`;
}

/** « 9,5 pts » / « 1 pt ». */
export function pointsLabel(value: number): string {
  return `${formatPoints(value)} pt${Math.abs(value) >= 2 ? 's' : ''}`;
}

/** « 4,5 pts perdus » / « 1 pt perdu » : sans ce mot, rien ne distingue les points perdus des points obtenus. */
export function lostLabel(value: number): string {
  return `${pointsLabel(value)} perdu${Math.abs(value) >= 2 ? 's' : ''}`;
}

/** Lit une note tapée à la française (« 9,5 », « 12.25 »). Retourne null si ce n'est pas une note valide. */
export function parseGrade(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!normalized || !/^\d{1,2}(\.\d{0,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 && value <= MAX_POINTS ? value : null;
}

export interface CopyDraft {
  subject: SubjectBridgeColor;
  title: string;
  /** Note sur 20 : ce que la copie a rapporté (= « compris »). */
  grade: number;
  /** Points de questions non traitées faute de temps (bleu). */
  blue: number;
  /** Points perdus par étourderie (orange). */
  orange: number;
  /** A-t-il fait au moins un exercice sur cahier avant le contrôle ? */
  paperPractice: boolean;
  review?: boolean;
}

export interface CopySplit {
  green: number;
  orange: number;
  blue: number;
  /** Points restant à expliquer. */
  unplaced: number;
}

/** Répartition cohérente : le vert est la note, le bleu et l'orange se partagent les points perdus. */
export function splitPoints(grade: number, blue: number, orange: number): CopySplit {
  const green = clampPoints(grade);
  const lost = MAX_POINTS - green;
  const safeBlue = clampPoints(blue, 0, lost);
  const safeOrange = clampPoints(orange, 0, lost - safeBlue);
  return { green, orange: safeOrange, blue: safeBlue, unplaced: clampPoints(lost - safeBlue - safeOrange) };
}

/** Texte de l'unique astuce, choisi selon ce qui a coûté le plus de points (1 seul geste concret, verbe d'action dès le début). */
export function suggestTip(subject: SubjectBridgeColor | null, split: CopySplit, review = false): string {
  const trapPoints = split.orange;
  if (review && split.unplaced > Math.max(split.blue, trapPoints))
    return 'Choisis une question à revoir. Essaie de la refaire en cachant la correction.';
  if (split.unplaced > 0 && !trapPoints && !split.blue)
    return 'Choisis une question et compare ton essai avec la correction. Où est la première différence ?';
  if (trapPoints === 0 && split.blue === 0) {
    return 'Ta méthode est déjà très solide : garde-la et relis ta copie une fois au calme avant de la rendre.';
  }
  if (split.blue > trapPoints) {
    return 'Au début du contrôle, repère les questions que tu connais le mieux. Fais-les en premier : tu auras le temps de les finir.';
  }
  if (subject === 'ROUGE_MATHS') {
    return 'Avant de calculer, entoure toutes les unités au fluo pour ne jamais mélanger des cm et des m.';
  }
  return 'Quand tu vois le mot « ET » dans une consigne, il y a souvent deux choses à faire. Trace un trait entre les deux. Coche chaque partie quand elle est faite.';
}

/** Raccourcit et ramène à 1 geste clair les astuces longues du catalogue pour une lecture fluide. */
export function readableCopyTip(tip: string): string {
  if (/écris le résultat du calcul en 3 secondes dans la marge/iu.test(tip)) {
    return 'Dès que tu trouves un résultat au brouillon, écris-le dans la marge de ta copie. Rédige ta phrase ensuite. Si la sonnerie retentit, ton résultat est déjà écrit.';
  }
  if (/trace un trait vertical/iu.test(tip)) {
    return 'Quand tu vois le mot « ET » dans une consigne, il y a souvent deux choses à faire. Trace un trait entre les deux. Coche chaque partie quand elle est faite.';
  }
  return tip.replace(/`/g, '');
}

/** La copie au format du moteur, à partir de ce que l'enfant a dit. */
export function buildCopy(draft: CopyDraft, options: { id: string; dateIso: string }): GradedExamCopySample {
  const split = splitPoints(draft.grade, draft.blue, draft.orange);
  const label = examSubjectFromBridge(draft.subject);
  const title = draft.title.trim() || untitledExamTitle(draft.subject, label);
  return {
    id: options.id,
    subject: label,
    examTitleFr: title,
    examDateIso: options.dateIso,
    rawGradeOn20: split.green,
    remainingCause: draft.review && split.unplaced ? 'review' : 'unknown',
    maxScalePoints: MAX_POINTS,
    teacherMarginCommentFr:
      'Note saisie par l’enfant. Les précisions sur les points sont facultatives.',
    questionsBreakdown: [
      {
        questionId: `${options.id}-vert`,
        questionLabelFr: 'Points gagnés sur ta copie',
        maxPoints: split.green,
        awardedPoints: split.green,
        colorCategory: 'GREEN_TRUE_MASTERY',
      },
      {
        questionId: `${options.id}-orange`,
        questionLabelFr: 'Détails oubliés en lisant ou en recopiant',
        maxPoints: split.orange,
        awardedPoints: 0,
        colorCategory: 'ORANGE_EXECUTIVE_TRAP',
        orangeExecutiveTrapPointsLost: split.orange,
        executiveTrapDetailFr: 'Points signalés sur une consigne, une unité ou une recopie.',
      },
      {
        questionId: `${options.id}-bleu`,
        questionLabelFr: 'Questions que tu n’as pas eu le temps de faire',
        maxPoints: split.blue,
        awardedPoints: 0,
        colorCategory: 'BLUE_TIME_SHORTAGE_UNATTEMPTED',
        blueTimeShortagePointsUnattempted: split.blue,
      },
    ],
    // Le format historique exige ces nombres. Aucune mesure dans une saisie manuelle.
    paperBiometrics: {
      handwritingDegradationPct: 0,
      strikethroughCount: 0,
      hadWrittenPaperPracticeBeforeExam: draft.paperPractice,
      screenMasteryP4BeforeExamPct: 0,
    },
    singleTacticalTipFr: suggestTip(draft.subject, split, draft.review),
  };
}

/** « 14 oct. » à partir d'une date AAAA-MM-JJ (sans surprise de fuseau). */
export function shortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return '';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/** Titre de contrôle plus court : « Contrôle n°2 — Périmètres… (6e) » → « Périmètres… ». */
export function shortCopyTitle(title: string): string {
  return title
    .replace(/\s*\(\s*6e\s*\)\s*$/iu, '')
    .replace(/^(?:contr[oô]le|[ée]valuation)\s*(?:n°\s*\d+\s*)?[—–:-]\s*/iu, '')
    .trim();
}

/** Les trois couleurs de la copie, dans l'ordre d'affichage (vert, orange, bleu). */
export function colorParts(analysis: Pick<ExamDebriefingAnalysis, 'greenTrueMasteryPoints' | 'orangeExecutiveTrapPointsLost' | 'blueTimeShortagePointsUnattempted'>) {
  return [
    { id: 'vert' as const, points: analysis.greenTrueMasteryPoints },
    { id: 'orange' as const, points: analysis.orangeExecutiveTrapPointsLost },
    { id: 'bleu' as const, points: analysis.blueTimeShortagePointsUnattempted },
  ];
}

/** Une phrase en trois variantes d'âge (à passer à `useByAge()`). */
export interface AgeLines {
  explorateur: string;
  aventurier: string;
  pilote: string;
}

/**
 * La phrase des points obtenus sur ce qui a été traité. C'est une mesure (points obtenus ÷ points des questions traitées), pas
 * une estimation de ce que l'élève « maîtrise » : on dit « des points », jamais « tu avais compris X % ».
 * « Sur ce que tu as eu le temps d'écrire » n'est vrai que s'il y a des points perdus faute de temps : sinon, toute
 * la copie a été traitée, et le score porte sur toute la copie. Dire l'inverse ferait croire à l'enfant qu'il a
 * manqué de temps alors que ce n'est pas le cas.
 */
export function masteryLines(pct: number, timeLostPoints: number): AgeLines {
  if (pct === 0) {
    const line = 'Cette fois, ça n’a pas payé. Voyons par où recommencer, calmement.';
    return { explorateur: line, aventurier: line, pilote: line };
  }
  if (timeLostPoints > 0) {
    return {
      explorateur: `Tu as eu ${pct} % des points sur ce que tu as pu écrire !`,
      aventurier: `Sur ce que tu as eu le temps d’écrire, tu as obtenu ${pct} % des points.`,
      pilote: `Sur les questions traitées, tu as obtenu ${pct} % des points.`,
    };
  }
  return {
    explorateur: `Tu as eu ${pct} % des points de ta copie !`,
    aventurier: `Sur l’ensemble de ta copie, tu as obtenu ${pct} % des points.`,
    pilote: `Sur l’ensemble de la copie, tu as obtenu ${pct} % des points.`,
  };
}
