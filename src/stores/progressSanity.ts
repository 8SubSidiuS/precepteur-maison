import { seriesSchema } from '@/engines/daily-life/recall-series';
/**
 * Relecture de la progression d'un enfant : ce que `keepSameShape` (le genre de chaque champ) ne voit pas. Une liste d'objets
 * contenant `null`, un nombre ou un objet vide (un fichier modifié, une autre version) a le bon genre, mais l'écran qui la
 * parcourt lit `élément.id` et plante, à chaque ouverture, jusqu'à « Effacer les données » ; un génome ou une boîte à outils
 * `{}` fait planter le laboratoire de l'Espace Parents ; un palier d'autonomie de 1 000 000 000 aussi.
 *
 * Module PUR (aucune dépendance au navigateur ni à React) : `usePrecepteurStore` l'applique dans son `merge`.
 */

import { normalizeExams } from './syncExams';
import { normalizePractice } from './syncPractice';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { practiceHistorySchema } from '@/engines/daily-life/practice-history';
import { feedbackSchema } from '@/shared/agent/practice';
import { memoryAidSchema } from '@/shared/agent/memory-aid';
import { studySupportSchema } from '@/shared/agent/study-support';
import { isRecord, keepRecordsWithId, repairToTemplate } from './persistedShape';

/** Listes d'objets de la progression : le champ, et la clé qui identifie chaque élément (un texte, sauf mention). */
export const LISTS_WITH_ID: ReadonlyArray<readonly [field: string, idKey: string]> = [
  ['cartableFiles', 'id'],
  ['divergentNuggetsArchive', 'id'],
  ['studioPostcards', 'postcardId'],
  ['knowledgeGraphNodes', 'nodeId'],
  ['knowledgeGraphEdges', 'edgeId'],
  ['gradedExamCopies', 'id'],
  ['recentExams', 'id'],
  ['horizonExams', 'examId'],
  ['echo20sCatalog', 'echoId'],
  ['compiledJitWidgets', 'widgetId'],
  ['toolingGapRfcs', 'rfcId'],
];

/**
 * Ce que les écrans de l'enfant lisent sans précaution dans les listes qu'ils parcourent (le carnet, l'accueil, les leçons, le
 * cartable, les micro-outils, le Hors-piste) : un élément qui n'a que son identifiant (un fichier modifié, une autre version)
 * faisait planter TOUT l'espace de l'enfant, puisque le carnet est monté par la porte de l'enfant. On n'exige que des champs
 * présents depuis la création de chaque liste : un élément enregistré par une version plus ancienne n'est jamais écarté.
 * (L'Espace Parents, plus exigeant, écarte à l'affichage seulement : `src/ui/parents/lisible.ts`.)
 */
const CORE_FIELDS: Readonly<Record<string, { texts?: readonly string[]; records?: readonly string[]; lists?: readonly string[] }>> = {
  cartableFiles: { texts: ['displayLabel', 'subjectBridgeColor', 'createdAt'] },
  divergentNuggetsArchive: { texts: ['exercisePromptSummary', 'childRawDivergentIdea', 'capturedAtIso'] },
  studioPostcards: { texts: ['workshopId', 'workshopTitleFr', 'directorBriefFr', 'selectedSketchId', 'createdAtIso'] },
  recentExams: { texts: ['subject','title','day'] },
  horizonExams: { texts: ['subject', 'topicTitleFr', 'examDateIso'], lists: ['microStopovers'] },
  // La question éclair lit l'énoncé, le palier, le statut et la liste des réponses sans précaution.
  echo20sCatalog: { texts: ['subject', 'question20sFr', 'intervalStage', 'completedStatus'], lists: ['options'] },
  compiledJitWidgets: { records: ['dsl'] },
};

function hasCoreFields(item: Record<string, unknown>, core: (typeof CORE_FIELDS)[string]): boolean {
  return (
    (core.texts ?? []).every((key) => typeof item[key] === 'string') &&
    (core.records ?? []).every((key) => isRecord(item[key])) &&
    (core.lists ?? []).every((key) => Array.isArray(item[key]))
  );
}

/** Les escales d'un contrôle sont parcourues une à une par le radar : une escale sans identifiant est retirée, le contrôle reste. */
function repairExamStopovers(exam: Record<string, unknown>): Record<string, unknown> {
  return { ...exam, microStopovers: keepRecordsWithId(exam.microStopovers, 'stopoverId', []) };
}

/** Une réponse possible d'une question éclair, telle que l'écran de la question la lit. */
function isEchoOption(value: unknown): boolean {
  return isRecord(value) && typeof value.id === 'string' && typeof value.labelFr === 'string' && typeof value.isCorrect === 'boolean';
}

/**
 * Une question éclair relue. Un écho enregistré avant les dates de rappel (`dueOnIso`, `promotedOnIso`) ou les leçons d'origine
 * n'en a pas : il reste tel quel et son statut décide seul, comme avant. Ce qui est écrit mais abîmé (une date qui n'en est pas une,
 * un nombre qui n'en est pas un, une réponse sans texte) est retiré ou remis à sa valeur de départ ; une question qui garde moins de
 * deux réponses est écartée, personne ne peut y répondre.
 */
function repairEcho(echo: Record<string, unknown>): Record<string, unknown> | null {
  const options = Array.isArray(echo.options) ? echo.options.filter(isEchoOption) : [];
  if (options.length < 2) return null;
  const next: Record<string, unknown> = { ...echo, options: options.map(o => {
    if (!isRecord(o) || o.feedback === undefined || feedbackSchema.safeParse(o.feedback).success) return o;
    const { feedback: _bad, ...valid } = o;
    return valid;
  }) };
  if (next.choicesSeen!==true) delete next.choicesSeen;
  if ('series' in next && (!seriesSchema.safeParse(next.series).success ||
      !['J_PLUS_3','J_PLUS_10','J_PLUS_30'].includes(String(next.intervalStage)))) delete next.series;
  if (!next.series || next.completedStatus !== 'DUE_TONIGHT' || !isIsoDay(next.hintOnIso) || next.hintOnIso !== next.promotedOnIso)
    delete next.hintOnIso;
  if (next.completedStatus !== 'SCHEDULED' || !isIsoDay(next.solutionOnIso) ||
      next.solutionOnIso !== next.promotedOnIso || !isIsoDay(next.dueOnIso) || next.dueOnIso <= next.solutionOnIso ||
      !(next.sourceLessonId || next.sourceMissionId)) delete next.solutionOnIso;
  if ('practice' in next && !practiceHistorySchema.safeParse(next.practice).success) delete next.practice;
  for (const key of ['dueOnIso', 'promotedOnIso']) if (key in next && !isIsoDay(next[key])) delete next[key];
  for (const key of ['sourceLessonId', 'sourceTitleFr', 'sourceMissionId']) if (key in next && typeof next[key] !== 'string') delete next[key];
  for (const key of ['questionLanguage','answerLanguage']) {
    if (next[key]!=='fr' && next[key]!=='en') delete next[key];
  }
  if ('lessonReview' in next) {
    const review = next.lessonReview;
    if (isRecord(review) && 'memoryAid' in review && !memoryAidSchema.safeParse(review.memoryAid).success) {
      const { memoryAid: _invalid, ...valid } = review;
      next.lessonReview = valid;
    }
    if (!isRecord(review) || typeof review.summary !== 'string' || !review.summary.trim() ||
        (review.support !== undefined && !studySupportSchema.safeParse(review.support).success)) delete next.lessonReview;
  }
  for (const key of ['currentEbbinghausHalfLifeDays', 'daysSinceInitialLearning']) {
    const value = next[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) next[key] = 3;
  }
  return next;
}

/** Objets à la forme fixe, réparés champ par champ contre leur valeur de départ. */
export const FIXED_SHAPE_OBJECTS = ['activeGenome', 'multiProfileToolkit', 'universal6DVector', 'criticalSensorsInput'] as const;

/** Paliers d'autonomie : de 1 à 4 (un tableau de textes est indexé par le palier). */
export const TIER_FIELDS = ['baselineAutonomyTier', 'activeAutonomyTier'] as const;

function isTier(value: unknown): boolean {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/** Le rapport du dernier rêve, tel que le laboratoire le lit ; sinon rien (`null`, comme avant le premier rêve). */
function sanitizeDreamReport(value: unknown): unknown {
  if (
    isRecord(value) &&
    typeof value.runTimestampIso === 'string' &&
    typeof value.replayedTurnsCount === 'number' &&
    typeof value.averagePepsScore === 'number' &&
    isRecord(value.nextDayForgePlan) &&
    Array.isArray(value.pepsEvaluations) &&
    Array.isArray(value.generatedWhyTraces)
  ) {
    return value;
  }
  return null;
}

/**
 * Une version du génome telle que la liste des versions la lit : les champs qui manquent reçoivent une valeur neutre, la
 * photo du génome est réparée contre le génome en cours. Un élément sans numéro de version ou sans photo est écarté.
 */
function sanitizeGenomeHistory(list: unknown, genome: object): unknown[] {
  const record = { version: 1, timestamp: '', author: 'INITIAL_SEED', commitTitle: '', diffSummary: [], pepsGainPct: 0, whyTraceParent: '', whyTraceChild: '' };
  return keepRecordsWithId<Record<string, unknown>>(list, 'version', [], 'number')
    .filter((item) => isRecord(item.genomeSnapshot))
    .map((item) => ({ ...repairToTemplate(item, record), genomeSnapshot: repairToTemplate(item.genomeSnapshot, genome) }));
}

/**
 * Corrige `saved` (les champs relus, déjà du bon genre) en place. `current` : l'état en mémoire, dont les valeurs de départ
 * servent de modèle. Ce qui ne passe pas est retiré de `saved`, le champ garde alors sa valeur de départ.
 */
export function sanitizePersistedProgress(saved: Record<string, unknown>, current: Record<string, unknown>): void {
  for (const [field, idKey] of LISTS_WITH_ID) {
    if (!(field in saved)) continue;
    const kept = keepRecordsWithId<Record<string, unknown>>(saved[field], idKey, (current[field] as Record<string, unknown>[]) ?? []);
    const core = CORE_FIELDS[field];
    const complete = core ? kept.filter((item) => hasCoreFields(item, core)) : kept;
    saved[field] =
      field === 'horizonExams'
        ? complete.map(repairExamStopovers)
        : field === 'echo20sCatalog'
          ? complete.flatMap((echo) => {
              const repaired = repairEcho(echo);
              return repaired ? [repaired] : [];
            })
          : complete;
  }
  if (Array.isArray(saved.recentExams)) saved.recentExams=saved.recentExams.filter(e=>isIsoDay(e.day) && Number.isInteger(e.done) && e.done>=0 && e.done<=3).slice(0,40);
  if (Array.isArray(saved.horizonExams)) saved.horizonExams = normalizeExams(saved).horizonExams;
  normalizePractice(saved);
  for (const field of FIXED_SHAPE_OBJECTS) {
    if (isRecord(saved[field]) && isRecord(current[field])) saved[field] = repairToTemplate(saved[field], current[field]);
    else delete saved[field];
  }
  for (const field of TIER_FIELDS) {
    if (field in saved && !isTier(saved[field])) delete saved[field];
  }
  if ('genomeHistory' in saved) {
    saved.genomeHistory = isRecord(current.activeGenome) ? sanitizeGenomeHistory(saved.genomeHistory, current.activeGenome) : [];
  }
  if ('lastNightlyDreamReport' in saved) saved.lastNightlyDreamReport = sanitizeDreamReport(saved.lastNightlyDreamReport);
}
