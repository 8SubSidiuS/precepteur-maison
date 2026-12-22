import { CoreSubjectBridgeColorSchema } from '@/ai/schemas/monoconsigne.schema';
import { checkBoard, lessonHasEnglish, type PlayableLesson } from './data';
import { currentPractice, type PracticeBookmark } from './practiceBookmark';
import type { MapBookmark, PuzzleBookmark, ResumePhase, RoleBookmark } from './useLessonProgress';

/** Une nouvelle édition peut garder le même identifiant. Le signet conserve une empreinte des escales, sans recopier leur texte. */
export function mapRevision(lesson: PlayableLesson): string {
  const source = JSON.stringify(lesson.stopovers.map(stop => [
    stop.stopoverNumber, stop.title, stop.bridgeDeckLabel, stop.visibleSummary, stop.fogHiddenKeywords, ...(stop.visual ? [stop.visual] : []), ...(stop.discovery ? [stop.discovery] : []),
  ]));
  return revisionFingerprint(lesson.lessonId, source);
}

function revisionFingerprint(lessonId: string, source: string): string {
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
  return `${lessonId}:${source.length}:${(hash >>> 0).toString(16)}`;
}

export function roleRevision(lesson: PlayableLesson): string {
  return revisionFingerprint(lesson.lessonId, JSON.stringify([
    lesson.contentRevision, lesson.stopovers, lesson.fogDistractors, lesson.fogHints, lesson.trueOrTrapStatements,
    lesson.roleReversalChallenge, lesson.roleHints,
  ]));
}

function puzzleWords(lesson: PlayableLesson) {
  return lesson.syllablePuzzles?.map(puzzle =>
    [puzzle.id, puzzle.fullWord, puzzle.frenchMeaning, puzzle.phoneticHint, puzzle.syllableBricks]) ?? [];
}

export function puzzleRevision(lesson: PlayableLesson): string {
  return revisionFingerprint(lesson.lessonId, JSON.stringify(puzzleWords(lesson)));
}

export function puzzleResumePoint(lesson: PlayableLesson, bookmark?: PuzzleBookmark): PuzzleBookmark | undefined {
  if (!bookmark) return;
  if (bookmark.revision !== puzzleRevision(lesson)) {
    // Les anciens signets incluaient la matière, qui peut être corrigée sans changer les puzzles.
    const words = puzzleWords(lesson);
    if (!CoreSubjectBridgeColorSchema.options.some(subject =>
      bookmark.revision === revisionFingerprint(lesson.lessonId, JSON.stringify([subject, words])))) return;
  }
  const puzzle = lesson.syllablePuzzles?.[bookmark.index];
  if (!puzzle) return;
  const { slots, held } = bookmark.board;
  const bricks = puzzle.syllableBricks.length;
  const occupied = [...slots, held].filter((brick): brick is number => brick !== null);
  if (slots.length !== bricks || occupied.some(brick => !Number.isSafeInteger(brick) || brick < 0 || brick >= bricks) ||
      new Set(occupied).size !== occupied.length || (bookmark.mode === 'ready' && occupied.length > 0)) return;
  const check = checkBoard(puzzle, bookmark.board, lesson.lessonId.startsWith('lecon-agent-'));
  if (check && !check.solved) return;
  return bookmark;
}

export function lessonResumePoint(
  lesson: PlayableLesson, phase?: ResumePhase, map?: MapBookmark, examId?: string, puzzleBookmark?: PuzzleBookmark,
  role?: RoleBookmark, savedPractice?: PracticeBookmark,
) {
  if (phase === 'ancrage') {
    const revision = role || savedPractice ? roleRevision(lesson) : undefined;
    const practice = currentPractice(lesson, revision, savedPractice);
    let label = 'Les défis';
    if (role && role.revision === revision) label = 'Ma correction';
    else if (practice?.step === 'fog') label = `Question ${practice.fog.found + practice.fog.shown + (practice.fog.skipped ?? 0) + 1} sur ${lesson.stopovers.length}`;
    else if (practice?.step === 'trap') label = `Affirmation ${practice.question.index + 1} sur ${lesson.trueOrTrapStatements.length}`;
    return { phase, label, examId };
  }
  if (phase === 'anglais' && lessonHasEnglish(lesson)) {
    const puzzle = puzzleResumePoint(lesson, puzzleBookmark);
    const total = lesson.syllablePuzzles?.length;
    return { phase, label: puzzle ? `Mot ${puzzle.index + 1} sur ${total}` : 'Début du vocabulaire', puzzle, examId };
  }
  if (phase === 'carte' && map && map.revision === mapRevision(lesson) &&
      map.visited.every(index => index < lesson.stopovers.length)) {
    return { phase, label: `Escale ${map.selected + 1} sur ${lesson.stopovers.length}`, map, examId };
  }
  if (phase === 'carte' && examId !== undefined) return { phase, label: 'La carte', examId };
}
