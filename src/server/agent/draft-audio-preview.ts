import { normalizeEnglishAudioWord } from "@/shared/agent/english-pronunciation";
import { isCurrentEnglishAudioClip, readEnglishAudio } from "./english-audio";
import type { LessonAudioGrant } from "./lesson-audio-grants";
import { AgentError, type Draft } from "./storage";

export function lessonAudioResponse(audio: Buffer, headers?: HeadersInit) {
  const result = new Headers(headers);
  result.set("Content-Type", "audio/mpeg");
  result.set("Content-Length", String(audio.length));
  result.set("Cache-Control", "private, no-store");
  result.set("X-Content-Type-Options", "nosniff");
  return new Response(new Uint8Array(audio), { headers: result });
}

/** The caller has already checked this parent's access to the draft's child. */
export async function draftAudioPreview(draft: Draft, version: number, clipId: string): Promise<Response> {
  if (draft.kind !== "lesson" || draft.payload.subject !== "anglais" || draft.status !== "draft")
    throw new AgentError("Prononciation indisponible pour ce cours.", 404);
  if (draft.version !== version) throw new AgentError("Le cours a changé. Actualisez la page.", 409);
  const clips = draft.pronunciation;
  const words = new Set(("pronunciation_words" in draft.payload ? draft.payload.pronunciation_words ?? [] : []).map(normalizeEnglishAudioWord));
  if (!clips?.some(clip => clip.clipId === clipId && words.has(clip.word) && isCurrentEnglishAudioClip(clip.word, clipId))) throw new AgentError("Ce mot ne figure pas dans cette version.", 404);
  return readPreview(clipId);
}

async function readPreview(clipId: string) {
  const audio = await readAvailableClip(clipId);
  if (!audio) throw new AgentError("L’enregistrement de ce mot est introuvable. Actualisez la page pour vérifier les autres.", 404);
  return lessonAudioResponse(audio);
}

function readAvailableClip(clipId: string) {
  return readEnglishAudio(clipId).catch(() => null);
}

/** L’aperçu du cours conservé utilise les seuls clips de l’autorisation parent. */
export async function retainedAudioPreview(grant: LessonAudioGrant | undefined, version: number, clipId: string) {
  if (grant?.status !== "published") throw new AgentError("Écoute indisponible pour ce cours.", 404);
  if (grant.version !== version) throw new AgentError("Le cours a changé. Actualisez la page.", 409);
  if (!grant.pronunciation.some(clip => clip.clipId === clipId)) throw new AgentError("Ce mot ne figure pas dans cette version.", 404);
  return readPreview(clipId);
}

export async function retainedPronunciationDetail(grant: LessonAudioGrant) {
  const checked = await Promise.all(grant.pronunciation.map(async clip => await readAvailableClip(clip.clipId) ? clip : null));
  return { words: grant.pronunciation.map(clip => clip.word), clips: checked.filter(clip => clip !== null) };
}
