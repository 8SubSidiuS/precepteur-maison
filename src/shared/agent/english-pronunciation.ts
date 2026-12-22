/** Words and excerpts share the same cache key scheme. Keep case for acronyms. */
export const ENGLISH_AUDIO_MAX_WORD_LENGTH = 40;
export const ENGLISH_AUDIO_WORD_PATTERN = /^[A-Za-z]+(?:['‘’‐‑-][A-Za-z]+)*(?: [A-Za-z]+(?:['‘’‐‑-][A-Za-z]+)*)*$/u;

export function normalizeEnglishAudioWord(input: unknown): string | null {
  if (typeof input !== "string" || input.length > ENGLISH_AUDIO_MAX_WORD_LENGTH || !ENGLISH_AUDIO_WORD_PATTERN.test(input))
    return null;
  return input.replace(/[‘’]/gu, "'").replace(/[‐‑]/gu, "-");
}
