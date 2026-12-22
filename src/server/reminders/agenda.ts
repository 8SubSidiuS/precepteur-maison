import { z } from 'zod';
import { SlicedHomeworkMissionSchema } from '@/ai/schemas/monoconsigne.schema';
import { importedLessonSchema } from '@/shared/agent/schema';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import {
  findStopoverOfTheDay,
  refreshHorizonExamForDay,
  type UpcomingExamHorizonItem,
} from '@/engines/daily-life/horizon-radar';
import { familyChallengeFor } from '@/shared/familyChallenge';
import { DAY, paris, type SchoolTask, type Challenge, type Tip } from '@/shared/reminders';
import { effectiveHomeworkDecision } from '@/stores/missionContinuity';
import { doneStepCount, requiresMissionFlash } from '@/stores/soute';
import { sanitizeShelf, shelfState } from '@/stores/lessonShelf';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { hash } from '@/server/agent/storage';
import { readSharedChildState } from '@/server/famille/child-state';
import { homeworkCatalogue } from '@/server/famille/homework';
import { completedLessons } from '@/server/famille/lesson-completions';

const flags = z.record(z.string(), z.unknown());
const progress = z.object({
  ferryHoldMissions: z.array(SlicedHomeworkMissionSchema).default([]),
  completedStepsMap: z.record(z.string(), z.record(z.string(), z.string())).default({}),
  flashValidationPassedMap: z.record(z.string(), z.boolean()).default({}),
  homeworkDecisions: z.record(z.string(), z.string()).default({}),
  importedLessons: z.array(importedLessonSchema).default([]),
  agentReceipts: flags.default({}),
  horizonExams: z
    .array(
      z
        .object({
          examId: z.string(),
          examDateIso: z.string(),
          topicTitleFr: z.string(),
          microStopovers: z.array(z.object({ stage: z.string(), completed: z.boolean() }).passthrough()),
        })
        .passthrough(),
    )
    .default([]),
});
type Catalogue = Awaited<ReturnType<typeof homeworkCatalogue>>;
export type Agenda = {
  reliable: boolean;
  tasks: SchoolTask[];
  tips: Map<string, (Tip & { summary?: string })[]>;
  challenges: Challenge[];
};
export function emptyAgenda(): Agenda {
  return { reliable: false, tasks: [], tips: new Map(), challenges: [] };
}
const record = (raw?: string) => (raw ? flags.parse(JSON.parse(raw).state) : {});
const token = (...parts: unknown[]) => hash(JSON.stringify(parts)).slice(0, 32);
export function project(data: Record<string, string>, rows: Catalogue, day: string, finished: string[]): Agenda {
  const keys = CHILD_STORAGE_KEYS;
  const state = progress.parse(record(data[keys.progression]));
  const lessons = record(data[keys.lecons]);
  const shelf = sanitizeShelf(lessons.shelf);
  if (lessons.shelf && Object.keys(flags.parse(lessons.shelf)).length !== Object.keys(shelf).length)
    throw Error('Classement incohérent');
  const done = new Set([...finished, ...Object.keys(flags.parse(lessons.done ?? {}))]);
  const stamps = flags.parse(record(data[keys.carnet]).stamps ?? {});
  const drafts = Object.keys(flags.parse(record(data[keys.outils]).drafts ?? {}));
  const resumed = flags.parse(lessons.resume ?? {});
  const maps = flags.parse(lessons.maps ?? {});
  const agenda: Agenda = { ...emptyAgenda(), reliable: !!data[keys.progression] };
  const missions = new Map(
    state.ferryHoldMissions.filter((m) => !m.missionId.startsWith('mission_agent_')).map((m) => [m.missionId, m]),
  );
  const courses = new Map(
    state.importedLessons.filter((l) => !l.lessonId.startsWith('lecon-agent-')).map((l) => [l.lessonId, l]),
  );
  for (const [id, { item, content }] of rows) {
    if (!content || item.status !== 'published' || (item.release && item.release > day)) continue;
    if (item.completed) {
      missions.delete(id);
      courses.delete(id);
      continue;
    }
    if (content.kind === 'lesson') courses.set(id, content.lesson);
    else {
      const wasDelivered =
        item.deliveryVersion &&
        state.agentReceipts[id.slice('mission_agent_'.length) + '@' + item.deliveryVersion + '@published'] ===
          'delivered';
      if (wasDelivered && !state.ferryHoldMissions.some((m) => m.missionId === id)) continue;
      missions.set(id, content.mission);
    }
  }
  for (const [id, m] of missions) {
    if (m.releaseOnIso && m.releaseOnIso > day) continue;
    const steps = state.completedStepsMap[id] ?? {};
    const doneCount = doneStepCount(m, state.completedStepsMap);
    const complete =
      doneCount >= m.steps.length && (!requiresMissionFlash(m) || state.flashValidationPassedMap[id]);
    if (complete || Object.hasOwn(stamps, 'mission:' + id)) {
      if (complete && m.prideMoment60s) {
        const challenge = familyChallengeFor(m);
        agenda.challenges.push({
          question: challenge.trapQuestionForParent,
          answer: challenge.secretAnswerKey,
          token: token('challenge', id, challenge.trapQuestionForParent, challenge.secretAnswerKey),
        });
      }
      continue;
    }
    const choice = effectiveHomeworkDecision(state.homeworkDecisions[id], m.dueOnIso, day);
    const planned = isIsoDay(choice) ? choice : undefined;
    const effectiveDate = planned ?? m.dueOnIso;
    if (choice === 'handed-in' || (planned && planned > day) || (effectiveDate && effectiveDate < day)) continue;
    const step = m.steps.find((s) => !Object.hasOwn(steps, s.stepNumber));
    const prompt = step?.familyPrompt;
    const key = token(
      'mission',
      id,
      rows.get(id)?.item.deliveryVersion,
      m.createdAtUtc,
      m.dueOnIso,
      m.rawStatementText,
    );
    agenda.tasks.push({
      kind: 'mission',
      id,
      title: m.title,
      due: m.dueOnIso,
      planned,
      token: key,
      started: doneCount > 0 || drafts.some((k) => k.startsWith('devoir/' + id + '/')),
      step: step?.stepNumber,
      prompt: step
        ? {
            ...prompt,
            first_action: prompt?.first_action ?? step.planAHighEnergy.instructionLine,
            materials:
              prompt?.materials ??
              (step.visualOutput === 'paper' ? 'Prépare une feuille et un crayon.' : undefined),
          }
        : undefined,
    });
    agenda.tips.set(
      id,
      m.steps.flatMap((s) =>
        [...new Set([s.planAHighEnergy.instructionLine, s.planBBivouac.instructionLine])].map((line) => ({
          title: m.title,
          step: s.stepNumber,
          line,
          question:
            s.parentReviewedHints?.[0] ||
            s.familyPrompt?.parent_question ||
            s.hintLadder?.[0] ||
            'Qu’est-ce qu’on te demande de trouver ?',
        })),
      ),
    );
  }
  for (const [id, l] of courses) {
    if (done.has(id) || shelfState(shelf, id)) continue;
    const selected = z.object({ selected: z.number().int().nonnegative() }).safeParse(maps[id]);
    const stop = l.stopovers[selected.success ? selected.data.selected : 0];
    const reading = !resumed[id] || resumed[id] === 'carte';
    agenda.tasks.push({
      id,
      kind: 'lesson',
      title: l.chapterTitle,
      token: token('lesson', id, l.contentRevision, l.chapterTitle),
      started: !!resumed[id] || selected.success,
      step: reading ? stop?.stopoverNumber : undefined,
      prompt: reading ? stop?.familyPrompt : undefined,
    });
    agenda.tips.set(
      id,
      l.stopovers.map((s) => ({
        title: l.chapterTitle,
        line: s.title,
        summary: s.visibleSummary,
        step: s.stopoverNumber,
        question: s.familyPrompt?.parent_question ?? 'Quelle partie aimerais-tu qu’on relise ensemble ?',
      })),
    );
  }
  if (!state.horizonExams.some((e) => e.microStopovers.some((s) => s.completed && s.completedOn === day))) {
    for (const entry of state.horizonExams) {
      if (!isIsoDay(entry.examDateIso) || entry.examDateIso <= day) continue;
      const exam = refreshHorizonExamForDay(entry as unknown as UpcomingExamHorizonItem, day);
      const stop = findStopoverOfTheDay(exam);
      if (stop)
        agenda.tasks.push({
          kind: 'exam',
          id: exam.examId,
          title: exam.topicTitleFr,
          due: exam.examDateIso,
          token: token('exam', exam.examId, exam.examDateIso, stop.stage),
        });
    }
  }
  return agenda;
}
export async function readAgenda(child: string, now: number, forHelp = false): Promise<Agenda> {
  try {
    return await synchronizedAgenda(child, now, forHelp);
  } catch {
    // Une ancienne sauvegarde illisible ne doit ni générer d’alerte, ni interdire un appel à l’aide.
    return emptyAgenda();
  }
}
async function synchronizedAgenda(child: string, now: number, forHelp: boolean): Promise<Agenda> {
  const stored = await readSharedChildState(child, 'unpacked');
  const age = now - Date.parse(stored?.updatedAtUtc ?? '');
  const backup = age >= 0 && age < 2 * DAY ? stored?.backup : undefined;
  if (!backup && !forHelp) return emptyAgenda();
  // Une consigne publiée peut encore expliquer la demande, sans prétendre connaître l’avancement.
  const rows = await homeworkCatalogue(child, 'child', false);
  return project(backup?.data ?? {}, rows, paris(now).day, completedLessons(child));
}
