import { draftSubjectLabel, lessonColor } from './college-subjects';
import type { LessonDraft, ImportedLesson } from './schema';

// Même contenu pour la simulation, la relecture du parent et la publication.
export function mappedLesson(p: LessonDraft, key: string, direct = false,
  pronunciation: NonNullable<ImportedLesson['pronunciation']> = []): ImportedLesson {
  return {
    lessonId: key,
    chapterTitle: p.chapter_title,
    ...(p.objective ? { objective: p.objective } : {}),
    ...(p.part ? { part: { number: p.part.number, total: p.part.total } } : {}),
    ...(pronunciation.length ? { pronunciation } : {}),
    subjectBridgeColor: lessonColor(p.subject),
    ...(lessonColor(p.subject) === 'GRIS_AUTRE' ? { lessonSubject: p.subject } : {}),
    subjectLabel: draftSubjectLabel(p),
    ...(p.cover_theme ? { coverTheme: p.cover_theme } : {}),
    stopovers: p.stopovers.map((s, i) => ({
      stopoverNumber: (i + 1) as 1 | 2 | 3 | 4,
      title: s.title,
      bridgeDeckLabel: s.title,
      ...(s.support ? { support: s.support } : {}),
      ...(s.visual ? { visual: s.visual } : {}),
      ...(s.key_point ? { keyPoint: s.key_point } : {}),
      ...(s.family_prompt && { familyPrompt: s.family_prompt }),
      visibleSummary: s.summary,
      ...(s.example ? { example: s.example } : {}),
      ...(s.discovery && { discovery: s.discovery }),
      ...(s.revisits && { revisits: s.revisits }),
      ...(s.memory_hook ? { memoryHook: s.memory_hook } : {}),
      ...(s.memory_aid && { memoryAid: s.memory_aid }),
      ...(s.notion && { notion: s.notion }),
      ...(s.fog_feedback && { fogFeedback: s.fog_feedback }),
      fogHiddenKeywords: s.fog_keywords,
      ...(s.question_language && {questionLanguage:s.question_language}),
      ...(s.answer_language && {answerLanguage:s.answer_language}),
      fogQuestionPrompt: s.fog_question,
      expectedFogAnswer: typeof s.fog_answer === 'string' ? s.fog_answer : s.fog_answer[0],
      ...(Array.isArray(s.fog_answer) ? { expectedFogAnswers: [...s.fog_answer] } : {}),
    })),
    trueOrTrapStatements: p.true_or_trap.map((s, i) => ({
      id: `${key}-trap-${i}`,
      ...(s.support_ref ? { supportRef: s.support_ref } : {}),
      ...(s.memory_aid && { memoryAid: s.memory_aid }),
      ...(s.stopover_number && {stopoverNumber:s.stopover_number}),
      statement: s.statement,
      verdict: s.verdict === "true" ? "VRAI" : "PIEGE",
      explanation: s.explanation,
    })),
    roleReversalChallenge: {
      id: `${key}-role`,
      ...(p.role_reversal.support_ref ? { supportRef: p.role_reversal.support_ref } : {}),
      ...(p.role_reversal.memory_aid && { memoryAid: p.role_reversal.memory_aid }),
      precepteurHesitantClaim: p.role_reversal.wrong_claim,
      mistakeToCorrect: p.role_reversal.what_is_wrong,
      expectedCorrectionKeywords: p.role_reversal.correction_keywords,
      ...(p.role_reversal.accepted_corrections && { acceptedCorrections: p.role_reversal.accepted_corrections }),
      victoryReplyFromPrecepteur: p.role_reversal.victory_reply,
    },
    syllablePuzzles: p.syllable_puzzles.map((s, i) => ({
      id: `${key}-puzzle-${i}`,
      fullWord: s.word,
      frenchMeaning: s.meaning_fr,
      phoneticHint: s.phonetic_hint,
      syllableBricks: s.bricks,
    })),
    fogDistractors: Object.fromEntries(
      p.stopovers.map((s, i) => [String(i + 1), s.fog_distractors]),
    ),
    fogHints: Object.fromEntries(
      p.stopovers.map((s, i) => [String(i + 1), s.fog_hint]),
    ),
    roleHints: {
      hint: p.role_reversal.hint_level_2,
      reveal: p.role_reversal.reveal,
    },
    provenance: direct ? "parent_authorized_agent" : "parent_reviewed_agent",
  };
}
