import { retainSchoolRule } from './school-rule';
import {imageGrants,type ImageGrant} from './image-grants';
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { readSyncConfig } from "@/server/sync/config";
import { writeFileAtomically } from "@/server/sync/atomic";
import { migrateLessonAudioGrants, validLessonAudioGrants, type LessonAudioGrant } from "./lesson-audio-grants";
import type {
  AgentProfile,
  AgentDelivery,
  MissionDraft,
  ObservatoryMission,
  LessonDraft,
  ImportedLesson,
} from "@/shared/agent/schema";

export const secret = () => randomBytes(32).toString("base64url");
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
export const id = (prefix: string) =>
  `${prefix}-${randomBytes(12).toString("hex")}`;
export const DAY = 86400000;
export const SOURCE_TTL = 14 * DAY;
export function draftExpiresAt(d: Draft) {
  const expiry = d.updated + (d.status === 'draft' ? 14 : d.status === 'discarded' ? 7 : 365) * DAY;
  return d.delivery
    ? Math.min(expiry, Math.max(d.updated, Date.parse(`${d.delivery.release_on}T12:00:00Z`)) + 30 * DAY)
    : expiry;
}
export class AgentError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export type Transcription = {
  id: string;
  child: string;
  created: number;
  revision: number;
  data: import("zod").infer<
    typeof import("@/shared/agent/schema").transcriptionSchema
  >;
  confirmed: string[];
  /** Only the originating connector can resume an unfinished school document. */
  resumeFor?: string;
  usedForDraft?: true;
};
export type Draft = {
  id: string;
  child: string;
  kind: "mission" | "lesson";
  version: number;
  status: "draft" | "published" | "discarded" | "retracted";
  created: number;
  updated: number;
  answerTests?: { step:number; expect:string; outcome:string }[];
  payload: MissionDraft | ObservatoryMission | LessonDraft;
  practiceRotation?: number;
  schoolRule?: 'source' | 'instruction' | 'clarify';
  schoolEvidence?: { image: number; segment: string };
  revisionOf?: { draft_id: string; version: number };
  appliedTo?: { draft_id: string; version: number };
  /** Preserved across revisions. Older publications may have no known first send. */
  firstPublishedAt?: number;
  /** Most recent in-place correction. Labels only, never the older text. */
  lastRevision?: { from_version: number; sections: string[]; release_changed: boolean };
  feedback?: import('@/shared/agent/draft-feedback').DraftFeedback;
  feedbackBaseline?: Record<string, string>;
  delivery?: AgentDelivery;
  pronunciation?: NonNullable<ImportedLesson["pronunciation"]>;
  review?: {
    correctionPolicy?: "allowed" | "unknown";
    reviewedBy?: string;
    direct?: true;
    school_ai_policy: "allowed" | "forbidden" | "unknown";
    verified_steps: number[];
    at: number;
  };
  receipts: Record<
    string,
    { status: "delivered" | "retracted" | "kept_started"; at: number }
  >;
};
export type AgentData = {
  version: 1;
  profiles: AgentProfile[];
  correctionClaims?: { key:string; at:number }[];
  directLessonChildren?: Record<string, string>; // Child key → registration date. Reused keys require new consent.
  lessonCorrectionChildren?: Record<string, string>; // Independent of direct publication. Applies at publication only.
  paperCorrectionChildren?: Record<string, string>;
  missionCorrectionChildren?: Record<string, string>; // A lesson grant never authorizes homework.
  directMissionChildren?: Record<string, string>; // Same consent, given apart for homework: lessons never imply it.
  lessonAudio?: LessonAudioGrant[];
  studyImages?: ImageGrant[];
  transcriptions: Transcription[];
  drafts: Draft[];
  requests: Record<
    string,
    { fingerprint: string; result: unknown; created: number; child?: string }
  >;
};
declare global {
  var __precepteurAgentQueues: Map<string, Promise<unknown>> | undefined;
}
const queues = (globalThis.__precepteurAgentQueues ??= new Map<
  string,
  Promise<unknown>
>());
/** JSON maps must not be coerced to empty records while pruning persisted data. */
export function isStorageRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function agentDataFile() {
  const config = readSyncConfig();
  if (!config.enabled || !config.code)
    throw new AgentError(
      "Le partage entre les appareils de la famille n’est pas activé. Demandez à la personne qui a installé Précepteur de l’activer.",
      503,
    );
  return path.join(config.dataDir, "agent", `${hash(config.code)}.json`);
}

/** L'écriture par renommage change l'inode. Permet de détecter un retrait pendant
 * un long traitement, sans relire tous les cours à chaque extrait. */
export async function agentDataRevision() {
  try {
    const file = await stat(agentDataFile(), { bigint: true });
    return `${file.ino}-${file.mtimeNs}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** One process, one durable file per family. An atomic publish writes draft + delivery together. Fail closed on corrupt data. */
export async function transaction<T>(
  run: (data: AgentData) => Promise<T> | T,
  options: { write?: boolean } = {},
): Promise<T> {
  const file = agentDataFile();
  const task = (queues.get(file) ?? Promise.resolve()).then(async () => {
    let data: AgentData;
    try {
      data = JSON.parse(await readFile(file, "utf8"));
      if (
        data.version !== 1 ||
        !Array.isArray(data.drafts) ||
        !Array.isArray(data.profiles) ||
        !Array.isArray(data.transcriptions) ||
        !isStorageRecord(data.requests) ||
        (data.directLessonChildren !== undefined && (!isStorageRecord(data.directLessonChildren) ||
          !Object.values(data.directLessonChildren).every(value => typeof value === "string"))) ||
        (data.lessonCorrectionChildren !== undefined && (!isStorageRecord(data.lessonCorrectionChildren) ||
          !Object.values(data.lessonCorrectionChildren).every(value => typeof value === "string"))) ||
        (data.paperCorrectionChildren !== undefined && (!isStorageRecord(data.paperCorrectionChildren) ||
          !Object.values(data.paperCorrectionChildren).every(value => typeof value === "string"))) ||
        (data.missionCorrectionChildren !== undefined && (!isStorageRecord(data.missionCorrectionChildren) ||
          !Object.values(data.missionCorrectionChildren).every(value => typeof value === "string"))) ||
        (data.directMissionChildren !== undefined && (!isStorageRecord(data.directMissionChildren) ||
          !Object.values(data.directMissionChildren).every(value => typeof value === "string"))) ||
        (data.lessonAudio !== undefined && !validLessonAudioGrants(data.lessonAudio)) ||
        (data.studyImages !== undefined && !imageGrants.safeParse(data.studyImages).success)
      )
        throw new Error("Invalid agent storage");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw new AgentError(
          "Précepteur n’arrive pas à lire les données liées à Claude. Rien n’a été modifié. Réessayez dans un instant.",
          503,
        );
      data = {
        version: 1,
        profiles: [],
        transcriptions: [],
        drafts: [],
        requests: {},
      };
    }
    // Migrate before applying journal retention: the lesson may still exist on the child's device.
    migrateLessonAudioGrants(data);
    const now = Date.now();
    if (data.correctionClaims) data.correctionClaims = data.correctionClaims.filter(c => c.at > now - 7 * DAY).slice(-600);
    // Anciennes fiches : retenir la règle avant que la transcription ne disparaisse.
    const sources = new Map(data.transcriptions.map(t => [t.id, t]));
    for (const draft of data.drafts) {
      const id = draft.payload?.transcription_id;
      if ((!draft.schoolRule || draft.schoolRule === 'clarify') && draft.payload && (id || draft.status === 'published')) {
        const wasConditional = draft.schoolRule === 'clarify';
        retainSchoolRule(draft, id ? sources.get(id) : undefined);
        // Une ancienne autorisation automatique ne tranche pas une restriction retrouvée.
        if (!wasConditional && draft.schoolRule === 'clarify' && draft.review?.school_ai_policy === 'unknown' &&
            draft.review.correctionPolicy === 'allowed') delete draft.review.correctionPolicy;
      }
    }
    data.transcriptions = data.transcriptions.filter(
      (t) => t.created > now - SOURCE_TTL,
    );
    // Use the same deadline for the parent handoff and server retention.
    data.drafts = data.drafts.filter(d => draftExpiresAt(d) > now);
    const transcriptionIds = new Set(data.transcriptions.map((t) => t.id));
    const liveDrafts = new Map(data.drafts.map(d => [d.id, d]));
    for (const [requestId, request] of Object.entries(data.requests)) {
      const result = request.result as { transcription_id?: unknown; draft_id?: unknown; version?: unknown; status?: unknown } | null;
      if (typeof result?.transcription_id === "string" && !transcriptionIds.has(result.transcription_id)) {
        delete data.requests[requestId];
      } else if (request.created <= now - 14 * DAY) {
        const draft = typeof result?.draft_id === "string" ? liveDrafts.get(result.draft_id) : undefined;
        if (!draft) delete data.requests[requestId];
        else if (result && (result.version !== draft.version || result.status !== draft.status)) {
          // An old UUID still identifies the same live assignment. A conflict needs no former exercise text.
          request.result = { draft_id: draft.id, version: result.version, status: result.status };
        }
      }
    }
    const result = await run(data);
    if (options.write !== false) {
      const json = JSON.stringify(data);
      if (Buffer.byteLength(json) > 8 * 1024 * 1024)
        throw new AgentError(
          "Il n’y a plus de place pour les données liées à Claude. Dans « Connecter Claude », dans l’Espace Parents, téléchargez-les, puis effacez celles d’un enfant.",
          429,
        );
      await writeFileAtomically(file, json);
    }
    return result;
  });
  const tail = task.catch(() => undefined);
  queues.set(file, tail);
  void tail.finally(() => {
    if (queues.get(file) === tail) queues.delete(file);
  });
  return task;
}
export function once<T>(
  data: AgentData,
  requestId: string,
  input: unknown,
  run: () => T,
  options: { cache?: boolean; legacyInputs?: () => unknown[] } = {},
): T {
  // A validation-only call neither consumes nor depends on the idempotency quota.
  if (options.cache === false) return run();
  const fingerprint = hash(JSON.stringify(input));
  const previous = data.requests[requestId];
  if (previous) {
    if (previous.fingerprint !== fingerprint &&
        !options.legacyInputs?.().some(value => hash(JSON.stringify(value)) === previous.fingerprint))
      throw new AgentError(
        "request_id déjà utilisé avec un autre contenu. Utilisez un nouvel UUID.",
      );
    const result = previous.result as { draft_id?: unknown; version?: unknown; status?: unknown } | null;
    if (result && typeof result.draft_id === "string") {
      const draft = data.drafts.find(d => d.id === result.draft_id);
      if (!draft)
        throw new AgentError(
          "Ce brouillon a été effacé ou a expiré. Utilisez un nouvel UUID request_id pour préparer un nouveau contenu.",
          410,
        );
      if (draft.version !== result.version || draft.status !== result.status) throw existingDraftConflict(draft);
    }
    return previous.result as T;
  }
  // Older stores may have pruned the cache while the published draft still carries its request UUID.
  const existing = data.drafts.find(d => d.payload.request_id === requestId);
  if (existing) throw existingDraftConflict(existing);
  if (Object.keys(data.requests).length >= 5000)
    throw new AgentError(
      "Trop de demandes récentes. Réessayez plus tard.",
      429,
    );
  const result = run();
  data.requests[requestId] = {
    fingerprint,
    result,
    created: Date.now(),
    child: (input as { child?: string })?.child,
  };
  return result;
}

function existingDraftConflict(draft: Draft) {
  return new AgentError(
    `La demande a déjà été enregistrée. Le brouillon ${draft.id} est maintenant en version ${draft.version}, statut ${draft.status}. Consultez list_drafts avec ce draft_id.`,
    409,
  );
}
