/**
 * Ce que l'Espace Parents peut afficher d'une liste enregistrée sur l'appareil.
 *
 * À la relecture, la progression d'un enfant ne vérifie que l'identifiant de chaque élément d'une liste (`keepRecordsWithId`) :
 * un enregistrement d'une autre version, ou un fichier de sauvegarde modifié à la main, peut donc contenir un élément qui n'a
 * que son identifiant. Chaque page qui parcourait la liste lisait alors un champ absent et plantait (« Cette page n'a pas
 * pu s'afficher » : `exam.microStopovers.filter`, `edge.causalWeight * 100`, `formatNumber(undefined)`…), à chaque ouverture,
 * jusqu'à ce que le parent efface ou restaure un profil.
 *
 * Un élément auquel il manque ce que la page lit n'est pas montré (et la page dit combien le sont pas : `UnreadableNote`) :
 * le reste de la liste, et de la page, s'affiche. Fonctions pures, sans React ni navigateur.
 */

import { seriesSchema } from '@/engines/daily-life/recall-series';
import { practiceHistorySchema } from '@/engines/daily-life/practice-history';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { STAGE_DAYS_BEFORE_EXAM, type UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import type { GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import type { StudioCreationPostcard } from '@/engines/daily-life/studio-director';
import type { DivergentNuggetEntry } from '@/engines/critical-ai/double-sieve-eval';
import type { KnowledgeGraphEdge, KnowledgeGraphNode } from '@/engines/data-intelligence/knowledge-graph';
import type { ToolingGapRfcProposal } from '@/ai/schemas/why-trace.schema';
import { EDGE_LABELS, RFC_ORIGINS, RFC_STATUS } from './labels';

type Rec = Record<string, unknown>;

const isRec = (value: unknown): value is Rec => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const has = (rec: Rec, keys: readonly string[], test: (value: unknown) => boolean) => keys.every((key) => test(rec[key]));
const known = (table: object, key: unknown): boolean => isText(key) && Object.prototype.hasOwnProperty.call(table, key);
/** Une date lisible (« 2026-10-18T10:00:00.000Z », « 2026-10-18 »), jamais « Invalid Date ». */
const isDate = (value: unknown): boolean => isText(value) && !Number.isNaN(new Date(value).getTime());

const QUESTION_CATEGORIES = ['GREEN_TRUE_MASTERY', 'ORANGE_EXECUTIVE_TRAP', 'BLUE_TIME_SHORTAGE_UNATTEMPTED'] as const;
const ECHO_STAGES = ['J_PLUS_3', 'J_PLUS_10', 'J_PLUS_30'] as const;
const ECHO_STATUSES = ['DUE_TONIGHT', 'CONSOLIDATED', 'NEEDS_REANCHOR_J3', 'SCHEDULED'] as const;

/** Un contrôle du radar, avec ses trois escales. */
export function isReadableExam(value: unknown): value is UpcomingExamHorizonItem {
  if (!isRec(value)) return false;
  if (!has(value, ['examId', 'subject', 'topicTitleFr', 'announcedBySource'], isText)) return false;
  if (!isIsoDay(value.examDateIso) || !isIsoDay(value.announcedOnIso)) return false;
  if (!has(value, ['daysUntilExam', 'encodedReadinessPct'], isNum)) return false;
  if (typeof value.eveZeroMarathonGuaranteed !== 'boolean') return false;
  const stopovers = value.microStopovers;
  return (
    Array.isArray(stopovers) &&
    // Un contrôle sans aucune escale (clés renommées, réparées en liste vide) se lisait « toutes les escales sont faites » (`every` est vrai
    // sur une liste vide) : il n'est pas lisible.
    stopovers.length > 0 &&
    stopovers.every(
      (stopover) =>
        isRec(stopover) &&
        has(stopover, ['stopoverId', 'dayOffsetLabel', 'activityInstructionFr', 'modalityBadgeFr'], isText) &&
        known(STAGE_DAYS_BEFORE_EXAM, stopover.stage) &&
        has(stopover, ['durationMinutes', 'readinessContributionPct'], isNum) &&
        typeof stopover.completed === 'boolean'
    )
  );
}

/** Une copie corrigée, avec ses questions et ses mesures de copie papier. */
export function isReadableCopy(value: unknown): value is GradedExamCopySample {
  if (!isRec(value)) return false;
  if (!has(value, ['id', 'subject', 'examTitleFr', 'singleTacticalTipFr'], isText)) return false;
  if (!isDate(value.examDateIso) || !has(value, ['rawGradeOn20', 'maxScalePoints'], isNum)) return false;
  const questions = value.questionsBreakdown;
  const paper = value.paperBiometrics;
  return (
    Array.isArray(questions) &&
    questions.every(
      (question) =>
        isRec(question) &&
        has(question, ['questionId', 'questionLabelFr'], isText) &&
        has(question, ['maxPoints', 'awardedPoints'], isNum) &&
        (QUESTION_CATEGORIES as readonly unknown[]).includes(question.colorCategory)
    ) &&
    isRec(paper) &&
    has(paper, ['handwritingDegradationPct', 'strikethroughCount', 'screenMasteryP4BeforeExamPct'], isNum) &&
    typeof paper.hadWrittenPaperPracticeBeforeExam === 'boolean'
  );
}

/** Un écho de 20 secondes. */
export function isReadableEcho(value: unknown): value is Echo20sFlashChallenge {
  return (
    isRec(value) &&
    has(value, ['echoId', 'subject', 'question20sFr'], isText) &&
    (ECHO_STAGES as readonly unknown[]).includes(value.intervalStage) &&
    (ECHO_STATUSES as readonly unknown[]).includes(value.completedStatus) &&
    isNum(value.currentEbbinghausHalfLifeDays) &&
    // Les champs ajoutés avec les échos tirés des leçons : absents des échos d'avant, mais lus par la page quand ils sont là.
    (value.dueOnIso === undefined || isIsoDay(value.dueOnIso)) &&
    (value.series === undefined || seriesSchema.safeParse(value.series).success) &&
    (value.practice === undefined || practiceHistorySchema.safeParse(value.practice).success) &&
    (value.sourceTitleFr === undefined || isText(value.sourceTitleFr))
  );
}

/** Le résultat d'un écho (`echo20sResultsMap[echoId]`) : sans lui, l'écho est montré comme n'ayant pas encore de réponse. */
export function isReadableEchoResult(value: unknown): value is { isCorrect: boolean; celebrationOrReanchorMessageFr: string } {
  return isRec(value) && typeof value.isCorrect === 'boolean' && isText(value.celebrationOrReanchorMessageFr);
}

/** Une idée gardée (Forces divergentes). */
const nuggetTextFields = ['id', 'subject', 'exercisePromptSummary', 'childRawDivergentIdea', 'tamisAValidationFr', 'tamisBCollegeCodeTranslationFr'] as const;
export function isReadableNugget(value: unknown): value is Pick<DivergentNuggetEntry, typeof nuggetTextFields[number]> {
  return isRec(value) && has(value, nuggetTextFields, isText);
}

/** Une création du Studio. */
export function isReadablePostcard(value: unknown): value is StudioCreationPostcard {
  return (
    isRec(value) &&
    has(value, ['postcardId', 'workshopTitleFr', 'directorBriefFr', 'finalAssembledConceptFr', 'physicalLawValidated'], isText) &&
    isDate(value.createdAtIso)
  );
}

/** Un nœud du graphe des souvenirs (notion ou souvenir de réussite). */
export function isReadableNode(value: unknown): value is KnowledgeGraphNode {
  if (!isRec(value) || !has(value, ['nodeId', 'nodeType', 'canonicalKey', 'labelFr'], isText)) return false;
  const properties = value.properties;
  if (!isRec(properties)) return false;
  // Les champs de `properties` que les pages lisent : du texte, ou un nombre fini, ou rien (un `null` ou un nombre à la place d'un texte
  // faisait planter `localeCompare`, `trim`, `personalize`, `formatDays`).
  const optionalText = ['linkedConceptKey', 'episodeDateIso', 'childBreakthroughQuoteFr'].every(
    (key) => properties[key] === undefined || isText(properties[key])
  );
  const optionalNumber = ['ebbinghausHalfLifeDays', 'masteryPaperVerifiedPct'].every(
    (key) => properties[key] === undefined || isNum(properties[key])
  );
  return optionalText && optionalNumber && Array.isArray(value.semanticVector8d) && value.semanticVector8d.length === 8 && value.semanticVector8d.every(isNum);
}

/** Un lien du graphe des souvenirs. */
export function isReadableEdge(value: unknown): value is KnowledgeGraphEdge {
  return (
    isRec(value) &&
    has(value, ['edgeId', 'sourceNodeId', 'targetNodeId', 'descriptionFr'], isText) &&
    known(EDGE_LABELS, value.relationType) &&
    isNum(value.causalWeight)
  );
}

/** Une proposition de nouvel outil. */
export function isReadableRfc(value: unknown): value is ToolingGapRfcProposal {
  return (
    isRec(value) &&
    has(value, ['rfcId', 'titleFr', 'targetSubject6e', 'contextualDataFindingFr', 'proposedWidgetSpecFr', 'proposedWidgetName', 'gitBranchName'], isText) &&
    known(RFC_STATUS, value.status) &&
    known(RFC_ORIGINS, value.sourceOrigin)
  );
}

/** Les éléments lisibles d'une liste, et combien n'ont pas pu l'être. Une liste qui n'en est pas une compte pour zéro élément. */
export function readable<T>(items: unknown, guard: (value: unknown) => value is T): { shown: T[]; skipped: number } {
  const list = Array.isArray(items) ? (items as unknown[]) : [];
  const shown = list.filter(guard);
  return { shown, skipped: list.length - shown.length };
}
