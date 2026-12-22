import {
  deliverySchema,
  type AgentDelivery,
  type ImportedLesson,
} from "@/shared/agent/schema";
import type { SlicedHomeworkMission } from "@/ai/schemas/monoconsigne.schema";
import type { StartedLessonEvidence } from "./lessonProgressRecords";
export type AgentReceipt = "delivered" | "retracted" | "kept_started";
export type AgentContentState = {
  importedLessons: ImportedLesson[];
  agentReceipts: Record<string, AgentReceipt>;
  ferryHoldMissions: SlicedHomeworkMission[];
  activeMissionId: string;
  completedStepsMap: Record<string, Record<number, string>>;
  childDraftTracesMap: Record<string, Record<number, string>>;
  flashValidationPassedMap?: Record<string, boolean>;
};
export const receiptKey = (e: AgentDelivery) =>
  `${e.id}@${e.version}@${e.status}`;

export function isUsableAgentReceipt(key: string, status: unknown): status is AgentReceipt {
  if (status !== 'delivered' && status !== 'retracted' && status !== 'kept_started') return false;
  const parts = /@([^@]*)@(published|retracted)$/u.exec(key);
  // Les anciennes clés sans version n'affirment aucun état de publication.
  if (!parts) return true;
  const [, version, action] = parts;
  if (!/^[1-9]\d*$/u.test(version) || !Number.isSafeInteger(Number(version))) return false;
  return action === 'published' ? status === 'delivered' : status !== 'delivered';
}

/** Un retrait confirmé reste terminal, même si une ancienne action « Annuler » garde le devoir en mémoire. */
export function isAgentMissionRetracted(missionId: string, receipts: AgentContentState['agentReceipts']): boolean {
  if (!missionId.startsWith('mission_agent_')) return false;
  const prefix = `${missionId.slice('mission_agent_'.length)}@`;
  return Object.entries(receipts).some(([key, status]) =>
    status === 'retracted' && key.startsWith(prefix) && /^[1-9]\d*@retracted$/u.test(key.slice(prefix.length))
  );
}

export function restoredWithdrawalKeys(state: AgentContentState): string[] {
  const ids = new Set<string>();
  const missionPrefix = 'mission_agent_', lessonPrefix = 'lecon-agent-';
  for (const { missionId } of state.ferryHoldMissions) {
    if (missionId.startsWith(missionPrefix)) ids.add(missionId.slice(missionPrefix.length));
  }
  for (const { lessonId } of state.importedLessons) {
    if (lessonId.startsWith(lessonPrefix)) ids.add(lessonId.slice(lessonPrefix.length));
  }
  if (ids.size === 0) return [];
  return Object.entries(state.agentReceipts).flatMap(([key, status]) => {
    if (status !== 'retracted') return [];
    const match = /^(.+)@[1-9]\d*@retracted$/u.exec(key);
    return match && ids.has(match[1]) ? [key] : [];
  });
}

export function hasMissionProgress(state: AgentContentState, missionId: string): boolean {
  return state.activeMissionId === missionId ||
    state.flashValidationPassedMap?.[missionId] === true ||
    Object.keys(state.completedStepsMap[missionId] ?? {}).length > 0 ||
    Object.values(state.childDraftTracesMap[missionId] ?? {}).some(Boolean);
}

/** Older clients could persist a replayed lesson after recording its withdrawal. */
export function reconcileWithdrawnLessons(
  lessons: ImportedLesson[],
  receipts: AgentContentState['agentReceipts'],
  evidence: StartedLessonEvidence,
): Pick<AgentContentState, 'importedLessons' | 'agentReceipts'> {
  const latest = new Map<string, { key: string; version: number; status: AgentReceipt }>();
  for (const [key, status] of Object.entries(receipts)) {
    const match = /^(.+)@([1-9]\d*)@(published|retracted)$/u.exec(key);
    if (!match) continue;
    const [, id, versionText, action] = match;
    if (action === 'published' && status !== 'delivered') continue;
    if (action === 'retracted' && status === 'delivered') continue;
    const version = Number(versionText);
    if (!Number.isSafeInteger(version)) continue;
    const prior = latest.get(id);
    if (!prior || version > prior.version || (version === prior.version && action === 'retracted')) {
      latest.set(id, { key, version, status });
    }
  }
  const prefix = 'lecon-agent-';
  let agentReceipts = receipts;
  const importedLessons = lessons.filter(lesson => {
    if (!lesson.lessonId.startsWith(prefix)) return true;
    const receipt = latest.get(lesson.lessonId.slice(prefix.length));
    if (receipt?.status !== 'retracted') return true;
    if (!evidence.started.has(lesson.lessonId)) return !evidence.complete;
    if (agentReceipts === receipts) agentReceipts = { ...receipts };
    agentReceipts[receipt.key] = 'kept_started';
    return true;
  });
  return { importedLessons, agentReceipts };
}

/** Pure import by server ID. A replay never reintroduces a manually removed or started item. */
export function applyAgentDelivery(
  state: AgentContentState,
  raw: unknown,
  lessonStarted = false,
  missionStarted = false,
): { patch: Partial<AgentContentState>; receipt: AgentReceipt } {
  const e = deliverySchema.parse(raw);
  const key = receiptKey(e);
  if (e.status === "published") {
    const prefix = `${e.id}@`;
    const withdrawal = Object.entries(state.agentReceipts).find(([key]) => {
      if (!key.startsWith(prefix)) return false;
      const match = /^([1-9]\d*)@retracted$/u.exec(key.slice(prefix.length));
      return match !== null && Number(match[1]) >= e.version;
    });
    // A classification correction can advance the version before withdrawal.
    // A late publication must not restore that same course under an older version.
    if (withdrawal) return { patch: {}, receipt: withdrawal[1] };
  }
  const previous = state.agentReceipts[key];
  const missionId = `mission_agent_${e.id}`;
  const lessonId = `lecon-agent-${e.id}`;
  const missionPresent = e.kind === "mission" && state.ferryHoldMissions.some(mission => mission.missionId === missionId);
  if (previous) {
    const refreshPublication = previous === "delivered" && e.kind === "lesson" && e.status === "published";
    // A restored profile can contain both the content and its withdrawal receipt.
    const retryWithdrawal = previous === "retracted" && e.status === "retracted" &&
      (e.kind === "lesson" ? state.importedLessons.some(lesson => lesson.lessonId === lessonId) : missionPresent);
    if (!refreshPublication && !retryWithdrawal) return { patch: {}, receipt: previous };
  }
  const started =
    e.kind === "lesson"
      ? lessonStarted
      : missionPresent && (missionStarted || hasMissionProgress(state, missionId));
  const receipt: AgentReceipt =
    e.status === "published"
      ? "delivered"
      : started
        ? "kept_started"
        : "retracted";
  const patch: Partial<AgentContentState> = previous === receipt ? {} : {
    agentReceipts: { ...state.agentReceipts, [key]: receipt },
  };
  if (e.status === "published") {
    if (
      e.kind === "mission" &&
      e.mission &&
      !state.ferryHoldMissions.some((m) => m.missionId === e.mission!.missionId)
    )
      patch.ferryHoldMissions = [...state.ferryHoldMissions, e.mission];
    if (e.kind === "lesson" && e.lesson) {
      const publishedVersions = Object.keys(state.agentReceipts).flatMap(key => {
        if (!key.startsWith(`${e.id}@`)) return [];
        const match = key.slice(e.id.length + 1).match(/^([1-9]\d*)@published$/u);
        return match ? [Number(match[1])] : [];
      });
      const latest = Math.max(0, ...publishedVersions);
      const existing = state.importedLessons.find(l => l.lessonId === e.lesson!.lessonId);
      if (existing && !started && e.version >= latest && (e.lesson.contentRevision ?? 0) > (existing.contentRevision ?? 0)) {
        patch.importedLessons = state.importedLessons.map(l => l === existing ? e.lesson! : l);
      } else if (existing && e.version >= latest && (
        existing.subjectBridgeColor !== e.lesson.subjectBridgeColor || existing.subjectLabel !== e.lesson.subjectLabel ||
        existing.lessonSubject !== e.lesson.lessonSubject || existing.coverTheme !== e.lesson.coverTheme ||
        !samePronunciation(existing.pronunciation, e.lesson.pronunciation)
      )) {
        // An offline device can miss a subject change and its associated removal of audio.
        patch.importedLessons = state.importedLessons.map(l => l !== existing ? l : {
          ...l, subjectBridgeColor: e.lesson!.subjectBridgeColor, subjectLabel: e.lesson!.subjectLabel,
          lessonSubject: e.lesson!.lessonSubject, coverTheme: e.lesson!.coverTheme, pronunciation: e.lesson!.pronunciation,
        });
      } else if (!existing && !publishedVersions.length) {
        // A later metadata correction never restores a course removed locally.
        patch.importedLessons = [...state.importedLessons, e.lesson];
      }
    }
  } else if (!started) {
    patch.ferryHoldMissions = state.ferryHoldMissions.filter(
      (m) => m.missionId !== missionId,
    );
    patch.importedLessons = state.importedLessons.filter(
      (l) => l.lessonId !== lessonId,
    );
  }
  return { patch, receipt };
}

function samePronunciation(left: ImportedLesson["pronunciation"], right: ImportedLesson["pronunciation"]): boolean {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every((clip, index) => clip.word === right[index].word && clip.clipId === right[index].clipId);
}
