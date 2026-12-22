export {
  TENSES,
  TENSE_ORDER,
  checkAnswer,
  conjugate,
  conjugateAll,
  knownInfinitives,
  resolveVerb,
  suggestVerbs,
  tableAsText,
  type AnswerCheck,
  type ConjugationRow,
  type ConjugationTable,
  type ResolveResult,
  type TenseId,
  type VerbInfo,
} from './moteur';
export type { Segment, SegmentKind } from './types';
export { verbsFromForm } from './formes';
