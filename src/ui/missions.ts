'use client';

import { daysBetweenIsoDays, frenchDayMonth, isIsoDay } from '@/engines/daily-life/day-clock';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { doneStepCount, requiresMissionFlash } from '@/stores/soute';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { stepDraftEvidence } from './mission/stepDraft';
import { useStampBook } from '@/ui/carnet/useStampBook';

export interface MissionProgress {
  done: number;
  total: number;
  /** Toutes les étapes sont faites (le Défi Flash peut rester à passer). */
  stepsFinished: boolean;
  flashPassed: boolean;
  /** Mission complètement bouclée (étapes + Défi Flash). */
  finished: boolean;
  started: boolean;
}

export function missionProgress(
  mission: SlicedHomeworkMission,
  completedStepsMap: Record<string, Record<number, string>>,
  flashValidationPassedMap: Record<string, boolean>
): MissionProgress {
  // Mêmes règles que le store (retrait d'un devoir, tri des missions bouclées) : `stores/soute.ts`.
  const done = doneStepCount(mission, completedStepsMap);
  const total = mission.steps.length;
  const stepsFinished = done >= total;
  const flashPassed = !requiresMissionFlash(mission) || Boolean(flashValidationPassedMap[mission.missionId]);
  return {
    done,
    total,
    stepsFinished,
    flashPassed,
    finished: stepsFinished && flashPassed,
    started: done > 0,
  };
}

/** Missions avec leur progression, dans l'ordre de la soute. */
export function useMissionsWithProgress() {
  const missions = usePrecepteurStore((s) => s.ferryHoldMissions);
  const completedStepsMap = usePrecepteurStore((s) => s.completedStepsMap);
  const flashMap = usePrecepteurStore((s) => s.flashValidationPassedMap);
  const drafts = useToolDraftStore(s => s.drafts);
  return missions.map((mission) => {
    const progress = missionProgress(mission, completedStepsMap, flashMap);
    if (!progress.finished && stepDraftEvidence(drafts, mission.missionId)) progress.started = true;
    return { mission, progress };
  });
}

/** Une échéance proche prime sur la reprise. À égalité on préserve le travail en cours. */
export function dueHint(due: string | undefined, today: string) {
  if (!isIsoDay(due) || !isIsoDay(today)) return undefined;
  const delta = daysBetweenIsoDays(today, due);
  const day = frenchDayMonth(due);
  return { urgent: delta <= 1, label: delta < 0 ? 'C’était pour le ' + day :
    delta === 0 ? 'Pour aujourd’hui · ' + day : delta === 1 ? 'Pour demain · ' + day : 'Pour le ' + day };
}

export function assignmentOrder(a: { due?: string; started?: boolean }, b: { due?: string; started?: boolean }, today: string) {
  const ad = a.due || '9999-12-31', bd = b.due || '9999-12-31';
  if (today && ((a.due && daysBetweenIsoDays(today, a.due) <= 1) || (b.due && daysBetweenIsoDays(today, b.due) <= 1))) {
    return ad.localeCompare(bd) || Number(!!b.started) - Number(!!a.started);
  }
  return Number(!!b.started) - Number(!!a.started) || ad.localeCompare(bd);
}

export function byDueDate(a: { mission: { dueOnIso?: string } }, b: { mission: { dueOnIso?: string } }) {
  return (a.mission.dueOnIso || '9999-12-31').localeCompare(b.mission.dueOnIso || '9999-12-31');
}

export function pickNextMission<T extends { mission: { missionId: string; dueOnIso?: string }; progress: MissionProgress }>(
  missions: readonly T[],
  exceptId?: string,
  today = ''
): T | undefined {
  const remaining = missions.filter((m) => !m.progress.finished && m.mission.missionId !== exceptId);
  const priority = (m: T) => ({ due: m.mission.dueOnIso, started: m.progress.started });
  return remaining.sort((a, b) => assignmentOrder(priority(a), priority(b), today))[0];
}

/** Sur la route du soir : les missions à faire, et juste derrière les dernières bouclées (pas tout l'historique de la soute). */
export const RECENT_DONE_ON_ROUTE = 3;

/**
 * Les missions de la route du soir, DANS L'ORDRE DE LA ROUTE (de gauche à droite) : les dernières bouclées d'abord (la soute range le
 * plus récent en premier), puis la mission ouverte (celle que le pion va rejoindre), puis celles qui suivent. Une mission bouclée
 * dans le désordre (choisie dans la soute avant les autres) se retrouve ainsi derrière le pion, jamais devant lui. La soute, elle, garde
 * toutes les missions, anciennes comprises.
 */
export function missionsOnEveningRoute<T extends { mission: { missionId: string; dueOnIso?: string }; progress: MissionProgress }>(
  missions: readonly T[],
  next: T | undefined,
  recentDone = RECENT_DONE_ON_ROUTE
): T[] {
  const done = missions.filter((m) => m.progress.finished).slice(0, recentDone);
  const toDo = missions.filter((m) => !m.progress.finished);
  const opened = next ? toDo.filter((m) => m.mission.missionId === next.mission.missionId) : [];
  const after = toDo.filter((m) => !opened.includes(m)).sort(byDueDate);
  return [...done, ...opened, ...after];
}

/**
 * Les étapes de la mission ouverte, en mots neutres : « 3 étapes », puis « 3 étapes · 1 faite » dès qu'elle est commencée. Jamais le nom d'une
 * étape de l'univers (prise, phare…) : sous la route du soir, les repères dessinés sont les missions, pas leurs étapes.
 */
export function stepsLine(progress: Pick<MissionProgress, 'total' | 'done' | 'started'>): string {
  const total = `${progress.total} ${progress.total > 1 ? 'étapes' : 'étape'}`;
  if (!progress.started) return total;
  if (!progress.done) return progress.total === 1 ? 'Brouillon en cours' : `${total} · Brouillon en cours`;
  return `${total} · ${progress.done} ${progress.done > 1 ? 'faites' : 'faite'}`;
}

/**
 * Combien de missions l'enfant a bouclées depuis le début. La soute ne garde que les plus récentes (voir
 * `MAX_FINISHED_MISSIONS_KEPT`) ; les plus anciennes en sont parties, mais leur tampon `mission:…` reste à vie
 * dans le carnet : le compteur ne redescend donc jamais. `finishedInHold` : celles qu'on voit encore dans la soute.
 */
export function finishedMissionCount(finishedInHold: number, stampIds: Iterable<string>): number {
  let stamped = 0;
  for (const id of stampIds) if (id.startsWith('mission:')) stamped += 1;
  return Math.max(finishedInHold, stamped);
}

/** Le même compteur, relu en direct (« Mes exploits », « Mon espace »). */
export function useFinishedMissionCount(): number {
  const missions = useMissionsWithProgress();
  const stampIds = useStampBook((s) => s.stamps);
  return finishedMissionCount(
    missions.filter((m) => m.progress.finished).length,
    Object.keys(stampIds)
  );
}

export { missionShortTitle } from './mission/title';
