/**
 * Règles pures du radar d'horizon côté enfant (D10) : quelle étape est « du jour », quelle
 * leçon est la plus urgente, comment dire la date sans chronomètre.
 */

import { revisionPlan } from '@/engines/daily-life/horizon-radar';
import type {
  HorizonMicroStopover,
  MicroStopoverStage,
  UpcomingExamHorizonItem,
} from '@/engines/daily-life/horizon-radar';
import { lessonIdForExam, type PlayableLesson } from './data';

export { STAGE_LABEL } from '@/engines/daily-life/horizon-radar';

/** Traduction concrète de « J-3 / J-2 / J-1 » pour un enfant (repère temporel immédiat). */
export const STAGE_TIMING_HINT: Record<MicroStopoverStage, string> = {
  J_MINUS_3_SPATIAL_MAP_ZERO_PEN: '3 jours avant',
  J_MINUS_2_STANDING_ORAL_PING_PONG: '2 jours avant',
  J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS: 'la veille',
};

/** Ce qu'on fera à cette étape, et où : avant le jour prévu, la carte du contrôle ne montre encore aucun bouton. */
export const STAGE_PREVIEW: Record<MicroStopoverStage, string> = {
  J_MINUS_3_SPATIAL_MAP_ZERO_PEN: 'une carte avec l’idée du cours. Ce jour-là, un bouton l’ouvrira ici.',
  J_MINUS_2_STANDING_ORAL_PING_PONG: 'tu réponds à voix haute ou dans ta tête. Ce jour-là, un bouton l’ouvrira ici.',
  J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS: 'des questions rapides pour vérifier ce que tu as retenu, sans regarder la leçon. Ce jour-là, un bouton l’ouvrira ici.',
};

/** Les étapes J-3 et J-2 sont exactement ce que fait une leçon zéro stylo. */
const LESSON_STAGES: MicroStopoverStage[] = [
  'J_MINUS_3_SPATIAL_MAP_ZERO_PEN',
  'J_MINUS_2_STANDING_ORAL_PING_PONG',
];

/** 3, 2 ou 1 (le « J-3 » de l'étape). */
export function stopoverOffset(stopover: HorizonMicroStopover): number {
  const match = /J-(\d+)/.exec(stopover.dayOffsetLabel);
  return match ? Number(match[1]) : 1;
}

/** Dans combien de jours l'étape est prévue (≤ 0 : à faire dès maintenant, sans reproche). */
export function plannedInDays(exam: UpcomingExamHorizonItem, stopover: HorizonMicroStopover): number {
  return exam.daysUntilExam - stopoverOffset(stopover);
}

export function isStopoverDue(exam: UpcomingExamHorizonItem, stopover: HorizonMicroStopover): boolean {
  return exam.daysUntilExam>0 && !stopover.completed && plannedInDays(exam, stopover) === 0;
}

export function nextStopover(exam: UpcomingExamHorizonItem): HorizonMicroStopover | undefined {
  return revisionPlan(exam).microStopovers.find((stopover) => !stopover.completed);
}

/** Étapes qu'une leçon zéro stylo permet de cocher pour ce contrôle. */
export function stopoversCoveredByLesson(exam: UpcomingExamHorizonItem): HorizonMicroStopover[] {
  return revisionPlan(exam).microStopovers.filter((stopover) => !stopover.completed && LESSON_STAGES.includes(stopover.stage));
}

/** « Ma fiche » : le cours de la leçon, à relire ou imprimer sans refaire les exercices. */
export function ficheHref(lessonId: string): string {
  return `/lecons/${encodeURIComponent(lessonId)}/fiche`;
}

export function lessonHref(lessonId: string, examId?: string): string {
  const path = `/lecons/${encodeURIComponent(lessonId)}`;
  return examId ? `${path}?controle=${encodeURIComponent(examId)}` : path;
}

/** Combien d'étapes franchies d'affilée depuis le départ : jusqu'où le chemin est « tracé » sur la carte. */
export function leadingCompletedCount(exam: UpcomingExamHorizonItem): number {
  let count = 0;
  for (const stopover of exam.microStopovers) {
    if (!stopover.completed) break;
    count += 1;
  }
  return count;
}

/**
 * Les rangées où se posent les bouées de la bande du radar (B-12, K10 : autant de coches dessinées que d'étapes faites). Deux étapes qui
 * tombent le même jour, ou à moins de `ecart` l'une de l'autre sur la règle des jours, ne se superposent jamais : la seconde descend d'une
 * rangée (0 = sur la ligne d'horizon, 1 = dessous…). La plus utile d'abord : l'étape du jour (`due`), puis celles à faire, puis les faites ;
 * à égalité, la plus proche d'aujourd'hui. Les `obstacles` (les îles) ne laissent aucune bouée sur la première rangée à leur pied.
 * Renvoie la rangée de chaque élément, dans l'ordre reçu.
 */
export function rangsDesBouees(
  items: ReadonlyArray<{ x: number; etat: 'due' | 'todo' | 'done' }>,
  ecart: number,
  /** Des obstacles sur la première rangée (les îles des contrôles, posées sur la ligne d'horizon) : `x` leur centre, `ecart` la distance à garder. */
  obstacles: ReadonlyArray<{ x: number; ecart: number }> = []
): number[] {
  const priorite = { due: 0, todo: 1, done: 2 } as const;
  const ordre = items.map((_, i) => i).sort((a, b) => priorite[items[a].etat] - priorite[items[b].etat] || items[a].x - items[b].x || a - b);
  const rangs: number[] = new Array(items.length).fill(0);
  const posees: number[][] = [];
  for (const i of ordre) {
    let rang = 0;
    while (
      posees[rang]?.some((x) => Math.abs(x - items[i].x) < ecart) ||
      (rang === 0 && obstacles.some((obstacle) => Math.abs(obstacle.x - items[i].x) < obstacle.ecart))
    ) {
      rang += 1;
    }
    (posees[rang] ??= []).push(items[i].x);
    rangs[i] = rang;
  }
  return rangs;
}

export function sortExamsByDate(exams: UpcomingExamHorizonItem[]): UpcomingExamHorizonItem[] {
  return [...exams].sort((a, b) => a.daysUntilExam - b.daysUntilExam);
}

export type FocusReason =
  | { kind: 'due-stopover'; exam: UpcomingExamHorizonItem; stopover: HorizonMicroStopover }
  | { kind: 'exam-soon'; exam: UpcomingExamHorizonItem; stopover: HorizonMicroStopover }
  | { kind: 'not-done' }
  | { kind: 'again' };

export interface LessonFocus {
  lessonId: string;
  reason: FocusReason;
}

/**
 * La leçon à mettre en avant (le seul bouton principal de l'écran) :
 * 1) celle d'une étape de radar due, 2) celle du contrôle le plus proche, 3) une leçon pas encore faite.
 *
 * « Étape du jour » ne vaut que pour une étape que la leçon fait vraiment avancer (J-3, J-2) : le défi éclair
 * de J-1 a son propre chemin, la leçon ne le coche pas. Ce contrôle-là reste proposé comme « contrôle proche ».
 */
export function pickFocusLesson(
  exams: UpcomingExamHorizonItem[],
  lessonIds: string[],
  doneIds: ReadonlySet<string>,
  lessons: readonly PlayableLesson[] = [],
): LessonFocus | null {
  if (lessonIds.length === 0) return null;
  const sorted = sortExamsByDate(exams);
  const candidates = sorted
    .map((exam) => ({
      exam,
      lessonId: lessonIdForExam(exam, lessons),
      stopover: nextStopover(exam),
      covered: stopoversCoveredByLesson(exam).at(0),
    }))
    .filter(
      (item): item is {
        exam: UpcomingExamHorizonItem;
        lessonId: string;
        stopover: HorizonMicroStopover;
        covered: HorizonMicroStopover | undefined;
      } => Boolean(item.lessonId && item.stopover && lessonIds.includes(item.lessonId))
    );
  const due = candidates.find((item) => item.covered && isStopoverDue(item.exam, item.covered));
  if (due && due.covered) {
    return { lessonId: due.lessonId, reason: { kind: 'due-stopover', exam: due.exam, stopover: due.covered } };
  }
  const soon = candidates[0];
  if (soon) {
    return {
      lessonId: soon.lessonId,
      reason: { kind: 'exam-soon', exam: soon.exam, stopover: soon.covered ?? soon.stopover },
    };
  }
  const fresh = lessonIds.find((id) => !doneIds.has(id));
  if (fresh) return { lessonId: fresh, reason: { kind: 'not-done' } };
  return { lessonId: lessonIds[0], reason: { kind: 'again' } };
}

/** « Aujourd'hui », « Demain », puis « jeu. 22 » : une date concrète vaut mieux qu'un « J-3 ». */
export function dayLabel(inDays: number, now: Date): string {
  if (inDays <= 0) return 'Aujourd’hui';
  if (inDays === 1) return 'Demain';
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + inDays);
  return date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
}

/** « dans 3 jours », « demain », « aujourd'hui ». */
export function inDaysPhrase(days: number): string {
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  return `dans ${days} jours`;
}
