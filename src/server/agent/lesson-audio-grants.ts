import { draftSubjectLabel, lessonColor } from "@/shared/agent/college-subjects";
import { z } from "zod";
import { childKey, day, deliverySchema, MAX_LESSON_PRONUNCIATION_WORDS, text } from "@/shared/agent/schema";
import { normalizeEnglishAudioWord } from "@/shared/agent/english-pronunciation";
import { AgentError, type AgentData, type Draft } from "./storage";

const lessonAudioGrantSchema = z.object({
  draftId: text(80),
  lessonId: text(80),
  child: childKey,
  version: z.number().int().positive(),
  releaseOn: day,
  title: z.string().max(60),
  pronunciation: z.array(z.object({
    word: z.string().refine(word => normalizeEnglishAudioWord(word) === word),
    clipId: z.string().regex(/^[a-f0-9]{64}$/u),
  }).strict()).max(MAX_LESSON_PRONUNCIATION_WORDS),
  status: z.enum(["published", "retracted"]),
  retractedAt: z.number().int().nonnegative().optional(),
}).strict().superRefine((entry, ctx) => {
  if (entry.lessonId !== `lecon-agent-${entry.draftId}` ||
      entry.status === "published" && (!entry.title || !entry.pronunciation.length || entry.retractedAt !== undefined) ||
      entry.status === "retracted" && (entry.title || entry.pronunciation.length || entry.retractedAt === undefined)) {
    ctx.addIssue({ code: "custom", message: "Autorisation audio invalide." });
  }
});

export type LessonAudioGrant = z.infer<typeof lessonAudioGrantSchema>;

export function validLessonAudioGrants(value: unknown): boolean {
  const parsed = z.array(lessonAudioGrantSchema).safeParse(value);
  return parsed.success && new Set(parsed.data.map(entry => entry.draftId)).size === parsed.data.length;
}

function tombstone(grant: LessonAudioGrant, at: number): LessonAudioGrant {
  return { ...grant, status: "retracted", title: "", pronunciation: [], retractedAt: at };
}

function grantFromDelivery(draft: Draft): LessonAudioGrant | undefined {
  if (draft.kind !== "lesson" || draft.payload?.subject !== "anglais" || !draft.delivery ||
      (draft.status !== "published" && draft.status !== "retracted")) return;
  const result = deliverySchema.safeParse(draft.delivery);
  if (!result.success) return;
  const delivery = result.data;
  const lesson = delivery.lesson;
  if (delivery.id !== draft.id || delivery.child !== draft.child || delivery.version !== draft.version ||
      delivery.status !== "published" || delivery.kind !== "lesson" || lesson?.subjectBridgeColor !== "VIOLET_ANGLAIS" ||
      !lesson.pronunciation?.length) return;
  const grant = lessonAudioGrantSchema.safeParse({
    draftId: delivery.id, lessonId: lesson.lessonId, child: delivery.child, version: delivery.version,
    releaseOn: delivery.release_on, title: lesson.chapterTitle, pronunciation: lesson.pronunciation,
    status: "published",
  });
  if (!grant.success) return;
  return draft.status === "retracted" ? tombstone(grant.data, draft.updated) : grant.data;
}

function reconcileDelivery(draft: Draft, stored: LessonAudioGrant | undefined, now: number): LessonAudioGrant | undefined {
  if (!stored) return grantFromDelivery(draft);
  if (stored.status === "retracted") return stored;
  const delivery = draft.delivery;
  const clips = delivery?.lesson?.pronunciation;
  if (draft.status === "published" && draft.kind === "lesson" && draft.payload?.subject === "anglais" &&
      draft.child === stored.child && draft.version === stored.version &&
      delivery?.id === stored.draftId && delivery.status === "published" && delivery.kind === "lesson" &&
      delivery.child === stored.child && delivery.version === stored.version && delivery.release_on === stored.releaseOn &&
      delivery.lesson?.lessonId === stored.lessonId && delivery.lesson.subjectBridgeColor === "VIOLET_ANGLAIS" &&
      Array.isArray(clips) && clips.length === stored.pronunciation.length &&
      stored.pronunciation.every((clip, index) => clips[index]?.word === clip.word && clips[index]?.clipId === clip.clipId)) return stored;
  // Once seen, a contradictory delivery must not become readable when a later write purges the journal.
  const at = draft.status === "retracted" && Number.isSafeInteger(draft.updated) && draft.updated >= 0 ? draft.updated : now;
  return tombstone(stored, at);
}

export function migrateLessonAudioGrants(data: AgentData, now = Date.now()) {
  const registry = new Map(data.lessonAudio?.map(item => [item.draftId, item]));
  data.drafts = data.drafts.map(draft => {
    const grant = reconcileDelivery(draft, registry.get(draft.id), now);
    if (grant) registry.set(draft.id, grant);
    const { payload, delivery } = draft;
    const lesson = delivery?.lesson;
    // Older operator releases changed the lesson's subject and version but
    // copied English audio metadata into an otherwise valid delivery.
    if (draft.kind !== "lesson" || (draft.status !== "published" && draft.status !== "retracted") ||
        !payload || typeof payload !== "object" || !("chapter_title" in payload) || payload.subject === "anglais" ||
        !lesson || delivery.id !== draft.id || delivery.child !== draft.child || delivery.version !== draft.version ||
        lesson.subjectBridgeColor !== lessonColor(payload.subject) || lesson.subjectLabel !== draftSubjectLabel(payload) ||
        (!lesson.pronunciation && !draft.pronunciation && !("pronunciation_words" in payload)))
      return draft;
    const normalized = withoutLessonPronunciation(draft);
    if (!deliverySchema.safeParse(normalized.delivery).success) return draft;
    if (!grant) {
      // The old operator could reclassify a lesson before its English grant
      // had ever been materialized. Preserve the revocation across later imports.
      const retired = lessonAudioGrantSchema.safeParse({
        draftId: draft.id, lessonId: lesson.lessonId, child: draft.child, version: draft.version,
        releaseOn: delivery.release_on, title: "", pronunciation: [], status: "retracted",
        retractedAt: Number.isSafeInteger(draft.updated) && draft.updated >= 0 ? draft.updated : now,
      });
      if (retired.success) registry.set(draft.id, retired.data);
    }
    return normalized;
  });
  if (data.lessonAudio || registry.size) data.lessonAudio = [...registry.values()];
}

export function withoutLessonPronunciation(draft: Draft): Draft {
  if (!("chapter_title" in draft.payload) || !draft.delivery?.lesson) return draft;
  const { pronunciation_words: _words, ...payload } = draft.payload;
  const { pronunciation: _clips, ...lesson } = draft.delivery.lesson;
  const { pronunciation: _draftClips, ...rest } = draft;
  return { ...rest, payload, delivery: { ...draft.delivery, lesson } };
}

export function recordLessonAudioGrant(data: AgentData, draft: Draft) {
  if (data.lessonAudio?.some(item => item.draftId === draft.id)) return;
  const grant = grantFromDelivery(draft);
  if (grant) (data.lessonAudio ??= []).push(grant);
}

export function retractLessonAudioGrant(data: AgentData, draftId: string, version: number): LessonAudioGrant | undefined {
  const registry = data.lessonAudio;
  const grant = registry?.find(item => item.draftId === draftId);
  if (!registry || !grant) return;
  if (grant.version !== version) throw new AgentError("Cette leçon a changé. Actualisez la page, puis recommencez.", 409);
  if (grant.status === "retracted") return grant;
  const retracted = tombstone(grant, Date.now());
  registry[registry.indexOf(grant)] = retracted;
  return retracted;
}
