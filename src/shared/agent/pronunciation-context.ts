import { normalizeEnglishAudioWord } from "./english-pronunciation";
import type { LessonDraft } from "./schema";

// Common examples only. A listed spelling is a prompt to listen, not a pronunciation assessment.
const previewHints = new Map([
  ["read", "Au présent, « read » rime avec « need ». Au passé, il rime avec « bed ». Comparez avec la phrase du cours."],
  ["lead", "Le verbe « guider » et le nom du métal ne se prononcent pas de la même façon."],
  ["wind", "En anglais britannique, « wind » rime avec « sinned » quand il veut dire « vent ». Il rime avec « find » quand il veut dire « enrouler »."],
  ["tear", "Une larme et le verbe « déchirer » ne se prononcent pas de la même façon."],
  ["bow", "Un arc et le verbe « s’incliner » ne se prononcent pas de la même façon."],
  ["live", "Le verbe « vivre » et l’adjectif « en direct » ne se prononcent pas de la même façon."],
]);

export function englishAudioPreviewHint(excerpt: string): string | undefined {
  const words = normalizeEnglishAudioWord(excerpt)?.toLowerCase().split(" ");
  if (!words) return;
  const hints = [...new Set(words)].flatMap(word => {
    const hint = previewHints.get(word);
    return hint ? [words.length === 1 ? hint : `« ${word} » : ${hint}`] : [];
  });
  return hints.length ? hints.join(" ") : undefined;
}

type LessonContext = Pick<LessonDraft, "stopovers" | "syllable_puzzles">;

/** Find complete, contiguous matches. Offsets refer to the original UTF-16 string. */
export function englishPronunciationSpans(summary: string, excerpt: string): { start: number; end: number }[] {
  const normalized = normalizeEnglishAudioWord(excerpt);
  if (!normalized) return [];
  const words = normalized.split(" ");
  const tokens = Array.from(summary.matchAll(/[\p{L}\p{M}\p{N}]+(?:['‘’‐‑-][\p{L}\p{M}\p{N}]+)*/gu), match => ({
    start: match.index,
    end: match.index + match[0].length,
    word: normalizeEnglishAudioWord(match[0]),
  }));
  const spans = [];
  for (let first = 0; first + words.length <= tokens.length; first++) {
    const matches = words.every((word, offset) => {
      const index = first + offset;
      const token = tokens[index];
      return token.word === word && (offset === 0 || /^[ \u00a0\u202f]+$/u.test(summary.slice(tokens[index - 1].end, token.start)));
    });
    if (matches) spans.push({ start: tokens[first].start, end: tokens[first + words.length - 1].end });
  }
  return spans;
}

/** Source excerpts for the parent reader. Preserve the original text inside every sentence. */
export function englishPronunciationSentences(summary: string, word: string): string[] {
  const segments = typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(summary), sentence => sentence.segment)
    : [summary];
  return segments.filter(sentence => englishPronunciationSpans(sentence, word).length > 0).map(sentence => sentence.trim());
}

export function lessonPronunciationContexts(lesson: LessonContext, words: string[]) {
  const stopovers = lesson.stopovers.map((stop, index) => ({
    number: index + 1,
    title: stop.title,
    summary: stop.summary,
  }));
  const puzzles = lesson.syllable_puzzles.map((puzzle, index) => ({
    number: index + 1,
    meaning_fr: puzzle.meaning_fr,
    word: normalizeEnglishAudioWord(puzzle.word),
  }));
  return words.map(word => {
    const hint = englishAudioPreviewHint(word);
    return {
      word,
      stopovers: stopovers.filter(stop => englishPronunciationSpans(stop.summary, word).length > 0).map(({ number, title }) => ({ number, title })),
      puzzles: puzzles.filter(puzzle => puzzle.word === word).map(({ number, meaning_fr }) => ({ number, meaning_fr })),
      ...(hint ? { preview_hint: hint } : {}),
    };
  });
}
