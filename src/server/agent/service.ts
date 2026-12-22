import { checkCalculation } from '@/engines/numbers/calculation-check';
import { requestsHint } from '@/shared/agent/document-check';
import { deliveryQuery, deliveryReport } from './delivery-report';
import { expandSectionEdit, sectionEdit } from './section-edit';
import { clearFeedback, refreshFeedback } from './draft-feedback';
import { examPlanQuery, planExam } from './exam-planner';
import { compareContent, compareDrafts, comparePair, comparisonQuery } from './comparison';
import { draftSearch, editGuidance, similarPublications } from './draft-lookup';
import { resumeDocument, resumeQuery, transcriptionChecks } from './pending-documents';
import { answerPolicy, answerConflicts, contradictsCalculation, withoutAccents } from '@/shared/agent/answer-policy';
import { reviewMissionMaterials } from '@/shared/agent/homework-material';
import { withEngineVariant } from '@/shared/agent/engine-variant';
import { conflictingDimensions } from '@/shared/practice-context';
import { dueStatus, practicePlan } from '@/shared/agent/practice-plan';
import { draftReview } from '@/shared/agent/draft-review';
import { familyChallenge } from '@/shared/familyChallenge';
import { declaredChapterId, publishedLessonId } from './released-lesson';
import { safeShort } from '@/shared/agent/geometry-data';
import { retainSchoolRule, schoolPolicy } from './school-rule';
import { draftCorrectionDefault } from './correction-policy';
import { paperTask } from '@/shared/paper';
import { canReview } from '@/shared/homeworkAnswer';
import {
  childOverview, dateFr, draftTitle, handoff, lastActivity, listMissions, missionsQuery, overviewQuery,
  publicationQuery, publicationRights, requestQuery, revisionTarget, scheduleQuery,
} from './handoff';
import { firstPublication } from './publication-info';
import { lessonLibrary, visibleDrafts } from './lesson-library';
import { finalQuestion } from './final-question';
import {updateImageGrant} from './image-grants';
import { imageIds, loadStudyImage } from './study-images';
import { quantityProbes } from "@/engines/numbers/verified-quantity";
import { matchesVerifiedMissionAnswer } from "@/engines/scaffolding-6e/monoconsigne-slicer";
import { canonicalUnit, dimensionOf } from '@/engines/numbers/statement';
import { checkVisualAnswers, contextReview } from "./context-review";
import { agentInstructionVerb } from '@/shared/agent/mission-instruction';
import { signedHistoricalDates } from "@/engines/lesson-visual/historical-date";
import { symbolExerciseAdvice } from "./reading-review";
import { isTablePlaceholder } from "@/shared/agent/study-table";
import { documentLines, findStudySupport, studyDocuments, supportLines, workedExampleLines } from "@/shared/agent/study-support";
import { lessonIssues } from '@/shared/agent/question-integrity';
import { mappedLesson } from "@/shared/agent/mapped-lesson";
import { draftSubjectLabel, lessonColor } from "@/shared/agent/college-subjects";
import { chapterCovers } from "@/shared/lesson-covers";
import { z } from "zod";
import { authoringGuides, guideRequestSchema, observatoryExperiments, SUBJECT_DESCRIPTIONS } from "./authoring-guide";
import { galaxyStatement, generateObservatoryMission, legacyObservatoryInputs } from "./observatory";
import { getFamilyRegistry } from "@/server/sync/family";
import { readSyncConfig } from "@/server/sync/config";
import { practicePreview } from './practice-preview';
import { scheduleContentVoices } from "./content-voice";
import { addDaysToIsoDay, localIsoDay } from "@/engines/daily-life/day-clock";
import { otherSubjectNamedIn } from "@/engines/scaffolding-6e/other-subjects";
import {
  normalizeAgentLessonAnswer,
  usesStrictAgentNotation,
  matchAgentLessonCorrection,
  reviewedCorrectionText,
  agentPuzzleReconstructsWord,
} from "@/shared/agent/notation";
import { lessonAnswerValues } from "@/shared/agent/lesson-answers";
import { escaleFicheText, ficheMentions, type FicheStopover } from "@/shared/agent/lesson-fiche";
import { agentFogSegments, findAgentFogKeywordSpans, FOG_BLANK } from "@/shared/agent/fog";
import type { SlicedHomeworkMission } from "@/ai/schemas/monoconsigne.schema";
import {
  SUBJECT_LABELS,
  WRITING_RULES,
  text,
  transcriptionSchema,
  confirmationSchema,
  missionDraftSchema,
  observatoryDraftRequestSchema,
  observatoryMissionSchema,
  type ObservatoryMission,
  lessonDraftSchema, publishLessonSchema, publishMissionSchema,
  generateLessonPronunciationSchema,
  listDraftsSchema,
  listLessonsSchema,
  listSubjectsSchema,
  lessonSubject,
  missionSubject,
  subject,
  discardDraftSchema,
  type MissionDraft,
  type LessonDraft,
  type ImportedLesson,
} from "@/shared/agent/schema";
import {
  AgentError,
  transaction,
  SOURCE_TTL,
  hash,
  once,
  id,
  isStorageRecord,
  type AgentData,
  type Draft,
} from "./storage";
import { agentFamilyGeneration, withAgentLifecycle } from "./lifecycle";
import { normalizeEnglishAudioWord } from "@/shared/agent/english-pronunciation";
import { englishAudioGeneration, ensureEnglishAudio, EnglishAudioError, isCurrentEnglishAudioClip, readEnglishAudio, type EnglishAudioErrorCode } from "./english-audio";
import { recordLessonAudioGrant, retractLessonAudioGrant } from "./lesson-audio-grants";
import { lessonPronunciationContexts } from "@/shared/agent/pronunciation-context";

const words = (s: string) => s.trim().split(/\s+/u).filter(Boolean).length;
export const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[−﹣－]/gu, "-")
    .replace(/[‘’ʼ']/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
function whole(text: string, term: string) {
  const escaped = normalize(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    !!escaped &&
    new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(
      normalize(text),
    )
  );
}
/** Match family names across accents/case, including alternative readings and later confirmations. */
function redactNames(value: string, names: string[]) {
  let result = value.normalize("NFD");
  for (const name of names.filter((n) => n.length >= 2)) {
    const pattern = Array.from(name.normalize("NFD").replace(/\p{M}/gu, ""))
      .map((char) =>
        /\s/u.test(char)
          ? "\\s+"
          : /['‘’ʼ]/u.test(char)
          ? "['‘’ʼ]\\p{M}*"
          : `${char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\p{M}*`,
      )
      .join("");
    result = result.replace(
      new RegExp(`(?<![\\p{L}\\p{M}])${pattern}(?![\\p{L}\\p{M}])`, "giu"),
      "[nom]",
    );
  }
  return result.normalize("NFC");
}
function normalizeNumberText(value: string, preserveOperators = false) {
  return (
    value
      .normalize("NFC")
      .replace(/[−﹣－]/gu, "-")
      .replace(/(?<=\d)[ \u00a0\u202f]+(?=\d{3}(?!\d))/gu, "")
      .replace(/([+-])[ \t\u00a0\u202f]+(?=\d)/gu, "$1")
      // A binary subtraction is not a negative datum: « 12 - 5 » may become « soustrais 5 à 12 ».
      .replace(
        /(?<=[\p{N})\]])[ \t\u00a0\u202f]*([+-])[ \t\u00a0\u202f]*(?=\d)/gu,
        preserveOperators ? " $1 " : " ",
      )
  );
}
function numericTokens(value: string) {
  return (
    normalizeNumberText(value)
      // Keep attached powers, indices, factorials and angle/time primes: 2⁴ ≠ 2, 5! ≠ 5.
      .match(/[+-]?\s*\p{N}+(?:[.,]\p{N}+)?(?:[⁺⁻⁽⁾₊₋₍₎]\p{N}*)*[′″‴⁗!]*/gu)
      ?.map((n) =>
        n.replace(/\s/gu, "").replace(",", ".").replace(/^\+/, ""),
      ) ?? []
  );
}
/** Ignore glyph-only marks in comparisons; keep semantic joiners and emoji tags. */
function withoutComparisonGlyphMarks(value: string) {
  return value
    .replace(/\p{M}/gu, (mark) =>
      /\p{Default_Ignorable_Code_Point}/u.test(mark) ? "" : mark,
    )
    .replace(/([0-9#*])\u20e3/gu, "$1");
}
function canonicalDataText(value: string, preserveNotation: boolean) {
  return (
    normalizeNumberText(withoutComparisonGlyphMarks(value), true)
      // A unary positive sign does not change a private numeric answer (+40 = 40).
      // Keep negative values and attached identifier/operator fragments distinct.
      .replace(/(?<![\p{L}\p{M}\p{N}.+\-])\+(?=\p{N})/gu, "")
      // Fold lexical accents, but retain case to compare each shown occurrence with source data.
      .normalize("NFD")
      .replace(/\p{M}/gu, preserveNotation ? "$&" : "")
      .replace(/[‘’ʼ']/gu, preserveNotation ? "'" : " ")
      .replace(/\s+/gu, " ")
      .trim()
      .replace(/(?<=\d),(?=\d)/gu, ".")
      .replace(/(?<=\d)(?=\p{L})/gu, " ")
  );
}
/** Source data keeps accents, powers and case: mW and MW describe different quantities. */
function canonicalSourceDataText(value: string) {
  return normalizeNumberText(withoutComparisonGlyphMarks(value), true)
    .replace(/[‘’ʼ']/gu, "'")
    .replace(/(?<=\d),(?=\d)/gu, ".")
    .replace(/(?<=\d)(?=\p{L})/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
/** Keep the exact spelling behind a lexical match, including its combining accents. */
function indexedDataComparison(value: string, preserveNotation: boolean) {
  const strict = canonicalDataText(value, true);
  if (preserveNotation)
    return { strict, shown: strict, range: (start: number, length: number) => ({ start, end: start + length }) };
  let shown = "";
  let starts: number[] = [];
  let ends: number[] = [];
  for (const match of strict.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const part = match[0].replace(/\p{M}/gu, "");
    shown += part;
    for (let i = 0; i < part.length; i++) {
      starts.push(match.index);
      ends.push(match.index + match[0].length);
    }
  }
  const replace = (pattern: RegExp, replacement: string) => {
    let next = "", cursor = 0;
    const nextStarts: number[] = [], nextEnds: number[] = [];
    for (const match of shown.matchAll(pattern)) {
      next += shown.slice(cursor, match.index) + replacement;
      nextStarts.push(...starts.slice(cursor, match.index));
      nextEnds.push(...ends.slice(cursor, match.index));
      const start = starts[match.index] ?? strict.length;
      const end = match[0].length ? ends[match.index + match[0].length - 1] : start;
      for (let i = 0; i < replacement.length; i++) {
        nextStarts.push(start);
        nextEnds.push(end);
      }
      cursor = match.index + match[0].length;
    }
    next += shown.slice(cursor);
    nextStarts.push(...starts.slice(cursor));
    nextEnds.push(...ends.slice(cursor));
    shown = next;
    starts = nextStarts;
    ends = nextEnds;
  };
  // Removing a mark may join spaces or expose a decimal/unit boundary. Mirror canonicalDataText.
  replace(/'/gu, " ");
  replace(/\s+/gu, " ");
  replace(/^\s+|\s+$/gu, "");
  replace(/(?<=\d),(?=\d)/gu, ".");
  replace(/(?<=\d)(?=\p{L})/gu, " ");
  return {
    strict,
    shown,
    range: (start: number, length: number) => ({ start: starts[start], end: ends[start + length - 1] }),
  };
}
/** A datum cannot be a substring of another number, signed value or marked identifier (x̄ ≠ x, x′ ≠ x). */
function* matchingData(value: string, term: string, ignoreCase = false) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return;
  const numericStart = /^[+-]?\p{N}/u.test(term);
  const numericEnd = /\p{N}$/u.test(term);
  // Private detection is conservative for lexical punctuation; source identifiers stay exact.
  const factorial = numericEnd || /!$/u.test(term) || (!ignoreCase && /^\p{L}\p{M}*$/u.test(term));
  const notationApostrophe = numericStart || /^(?:\p{L}\p{M}*){1,2}'*$/u.test(term) || /'$/u.test(term);
  for (const match of value.matchAll(new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}′″‴⁗${numericStart ? "+.\\-" : ""}])${escaped}(?![\\p{L}\\p{M}\\p{N}′″‴⁗${factorial ? "!" : ""}]${numericEnd ? "|[.,]\\d" : ""})`,
    ignoreCase ? "giu" : "gu",
  ))) {
    if (!ignoreCase && notationApostrophe) {
      const prefix = value.slice(0, match.index);
      const beforeRun = prefix.match(/'+$/u)?.[0].length ?? 0;
      // In d'or, d'1 m or s'il, the apostrophe belongs to the preceding lexical elision.
      const before = beforeRun === 1 && /[\p{L}\p{M}]'$/u.test(prefix) ? 0 : beforeRun;
      const after = value.slice(match.index + match[0].length).match(/^'+/u)?.[0].length ?? 0;
      // Only one apostrophe on each side quotes this complete datum: 'x'' quotes x', not x.
      if ((before || after) && (before !== 1 || after !== 1)) continue;
    }
    yield match;
  }
}
function containsData(value: string, term: string) {
  return !matchingData(value, term).next().done;
}
export function leaksAnswer(
  value: string,
  forms: MissionDraft["steps"][number]["answer_forms"],
  data: string[],
  synonyms: string[] = [],
) {
  const comparisons = new Map<boolean, ReturnType<typeof indexedDataComparison>>();
  const strict = canonicalDataText(value, true);
  const publicSpans: Array<{ start: number; end: number }> = [];
  for (const datum of new Set(data.map((datum) => canonicalDataText(datum, true)))) {
    for (const match of matchingData(strict, datum))
      publicSpans.push({ start: match.index, end: match.index + match[0].length });
  }
  const shownLeaks = (term: string, notation: boolean) => {
    let comparison = comparisons.get(notation);
    if (!comparison) {
      comparison = indexedDataComparison(value, notation);
      comparisons.set(notation, comparison);
    }
    // Case-insensitive detection stays conservative for lexical keys (PARIS / Paris).
    // A complete public datum must occur here and cover this private match (x! does not exempt x).
    const { shown, range } = comparison;
    for (const match of matchingData(shown, term, true)) {
      const actual = range(match.index, match[0].length);
      if (!publicSpans.some((span) => span.start <= actual.start && span.end >= actual.end)) return true;
    }
    return false;
  };
  return (
    synonyms.some((s) => {
      const notation = usesStrictAgentNotation(s, true);
      return shownLeaks(canonicalDataText(s, notation), notation);
    }) ||
    forms.some((f) => {
      const notation = usesStrictAgentNotation(f.value, true);
      const answer = canonicalDataText(f.value, notation);
      const unit = canonicalDataText(f.unit, notation);
      const form = `${answer}${unit ? ` ${unit}` : ""}`;
      return shownLeaks(form, notation) || shownLeaks(answer, notation);
    })
  );
}
export async function familyChildren() {
  const members = await getFamilyRegistry(readSyncConfig().dataDir).list();
  return members.length
    ? members
    : [
        {
          key: "default",
          name: "Enfant",
          placeholder: true,
          createdAtUtc: new Date().toISOString(),
        },
      ];
}
function familyNames(family: Array<{ name: string; placeholder?: boolean }>) {
  return family.filter((c) => !c.placeholder).map((c) => c.name);
}
export async function knownChild(child: string) {
  const family = await familyChildren();
  if (!family.some((c) => c.key === child))
    throw new AgentError(
      "Enfant inconnu. Appelez list_children et choisissez sa clé.",
    );
  return family;
}
function source(data: AgentData, child: string, transcriptionId: string) {
  const t = data.transcriptions.find(
    (t) => t.id === transcriptionId && t.child === child,
  );
  if (!t)
    throw new AgentError(
      "Transcription absente, expirée ou destinée à un autre enfant. Enregistrez-la à nouveau.",
    );
  if (t.data.segments.some((s) => s.status !== "sure"))
    throw new AgentError(
      "Confirmez tous les segments douteux ou illisibles avant de créer ou envoyer le brouillon.",
    );
  return t;
}
function isObservatoryMission(payload: Draft["payload"]): payload is ObservatoryMission {
  return "observatory" in payload;
}

function previewDraft(d: Draft) {
  if (isObservatoryMission(d.payload)) return {};
  return 'stopovers' in d.payload ? { lesson: mapLesson(d, true) }
    : { mission: mapMission(d, false, d.payload.homework_mode === 'organize_only', true) };
}

const draftFicheStopover = (stop: LessonDraft["stopovers"][number]): FicheStopover => ({
  title: stop.title, keyPoint: stop.key_point, visibleSummary: stop.summary, example: stop.example, memoryHook: stop.memory_hook,
});

/** La fiche : l'objectif, la phrase « À retenir » de chaque escale et la couverture du cours source. */
function checkLessonFiche(lesson: LessonDraft, keyPointWords: number, creating: boolean) {
  if (creating && !lesson.objective)
    throw new AgentError("objective : écrivez en une phrase ce que l’enfant saura dire ou faire à la fin de la leçon. Elle s’affiche en tête de sa fiche.");
  if (lesson.objective && words(lesson.objective) > 20)
    throw new AgentError("objective : 20 mots au plus.");
  lesson.stopovers.forEach((stop, i) => {
    if (creating && !stop.key_point)
      throw new AgentError(`stopovers[${i}].key_point : ajoutez la phrase « À retenir » de l’escale, la définition, la règle ou la date exacte que le contrôle attend.`);
    if (stop.key_point && words(stop.key_point) > keyPointWords)
      throw new AgentError(`stopovers[${i}].key_point : ${keyPointWords} mots au plus pour l’âge indiqué dans le profil.`);
    if (stop.example && words(stop.example) > 30)
      throw new AgentError(`stopovers[${i}].example : 30 mots au plus.`);
    if (stop.memory_hook && words(stop.memory_hook) > 25)
      throw new AgentError(`stopovers[${i}].memory_hook : 25 mots au plus.`);
  });
  if (lesson.part && lesson.part.number > lesson.part.total)
    throw new AgentError("part : le numéro de la partie dépasse le nombre de parties.");
  if (creating && lesson.transcription_id && !lesson.coverage?.length)
    throw new AgentError("coverage : listez tout ce que le cours source demande de savoir (mots, dates, noms, définitions), chacun avec l’escale qui le reprend.");
  lesson.coverage?.forEach((entry, i) => {
    const stop = lesson.stopovers[entry.stopover - 1];
    if (!stop) throw new AgentError(`coverage[${i}] : la leçon n’a pas d’escale ${entry.stopover}.`);
    if (!ficheMentions(escaleFicheText(draftFicheStopover(stop)), entry.item))
      throw new AgentError(`coverage[${i}] : « ${entry.item} » ne figure pas dans l’escale ${entry.stopover}. Reprenez-le mot pour mot dans son titre, key_point, summary, example ou memory_hook.`);
  });
}

/** Les lignes du cours source qu'aucun élément de coverage ne reprend : à relire pour ne rien oublier. */
function coverageReview(lesson: LessonDraft, sourceLines: string[]) {
  const items = lesson.coverage?.map(entry => entry.item) ?? [];
  const uncovered = sourceLines
    .map(line => line.trim())
    .filter(line => (line.match(/\p{L}/gu)?.length ?? 0) >= 3 && !items.some(item => ficheMentions(line, item)));
  return {
    items: items.length,
    uncovered_source_lines: uncovered.slice(0, 30),
    ...(uncovered.length > 30 ? { more_uncovered_lines: uncovered.length - 30 } : {}),
  };
}

/** Seules les assertions directes liant une grandeur à son unité ont un verdict déterministe. */
function checkLessonMeasurements(lesson: LessonDraft) {
  const quantityWithUnit = /^(?:la|une|le|un) (masse|volume) (?:se mesure|s['’]exprime|est mesurée?) en (.+)$/iu;
  const instrumentWithUnit = /^(?:la|une|le|un) (?:balance|éprouvette(?: graduée)?) (?:mesure|donne|indique) (?:la|une|le|un) (masse|volume) en (.+)$/iu;
  const check = (text: string, path: string) => {
    for (const sentence of text.split(/[.!](?:\s+|$)/u)) {
      const assertion = sentence.trim();
      const match = quantityWithUnit.exec(assertion) ?? instrumentWithUnit.exec(assertion);
      if (!match) continue;
      const [, quantity, unit] = match;
      const dimension = dimensionOf(canonicalUnit(unit));
      const mass = quantity.toLowerCase() === 'masse';
      if (!dimension || (mass ? dimension === 'masse' : ['volume', 'contenance'].includes(dimension))) continue;
      const example = mass ? 'une masse. Utilisez par exemple le gramme (g)' : 'un volume. Utilisez par exemple le millilitre (mL)';
      throw new AgentError(`${path} : « ${unit} » ne convient pas pour ${example}.`);
    }
  };
  lesson.stopovers.forEach((entry, i) => check(entry.summary, `stopovers[${i}].summary`));
  check(lesson.role_reversal.what_is_wrong, 'role_reversal.what_is_wrong');
  check(lesson.role_reversal.reveal, 'role_reversal.reveal');
  lesson.role_reversal.accepted_corrections?.forEach((entry, i) => check(entry, `role_reversal.accepted_corrections[${i}]`));
  lesson.true_or_trap.forEach((entry, i) => {
    const path = `true_or_trap[${i}]`;
    if (entry.verdict === 'true') check(entry.statement, path + '.statement');
    check(entry.explanation, path + '.explanation');
  });
}

function validate(
  data: AgentData,
  kind: "mission" | "lesson",
  payload: Draft["payload"],
  names: string[],
  /** À la création seulement : un brouillon d'avant la fiche reste publiable sans elle. */
  creating = false,
) {
  if (!("observatory" in payload)) {
    const pages = "steps" in payload ? payload.steps : payload.stopovers;
    const prefix = "steps" in payload ? "steps" : "stopovers";
    const errors = pages.flatMap((page, i) => checkVisualAnswers(page).map(issue =>
      prefix + "[" + i + "]." + issue.path + " · " + issue.message));
    if (errors.length) throw new AgentError(errors.join("\n"));
  }
  const sourceLines = "observatory" in payload
    ? [payload.statement_for_child]
    : payload.transcription_id
      ? source(data, payload.child, payload.transcription_id).data.segments.map(segment => segment.text)
      : [];
  // Canonicalize each cell/line separately, then join: separate « 100 » / « 200 » are not 100200.
  const canonicalSourceText = sourceLines
    .map(canonicalSourceDataText)
    .join(" ");
  if (
    payload.release_on &&
    payload.release_on > addDaysToIsoDay(localIsoDay(new Date()), 28)
  )
    throw new AgentError(
      "La disponibilité doit être prévue dans les 28 prochains jours.",
    );
  const profile = data.profiles.find((p) => p.child === payload.child);
  if (profile && !profile.subjects.includes(payload.subject))
    throw new AgentError(
      "Cette matière n’est pas autorisée dans le profil partagé. Modifiez le profil ou préparez un autre brouillon.",
    );
  const rules = WRITING_RULES[profile?.age_band ?? "aventurier"];
  const scan = (v: unknown): void => {
    if (typeof v === "string") {
      if (v) {
        const parsed = text(6000).safeParse(v);
        if (!parsed.success)
          throw new AgentError(parsed.error.issues[0].message);
      }
      // Observatory text comes entirely from the engine. A child named Sol can still drop a ball « au sol ».
      if (!("observatory" in payload) && names.some((n) => n.length >= 2 && whole(v, n)))
        throw new AgentError(
          "Le texte contient un prénom de la famille. Il faut retirer les prénoms avant de créer ou d’envoyer cette fiche.",
        );
    } else if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === "object") Object.values(v).forEach(scan);
  };
  // Technical identifiers deliberately excluded from content checks.
  const { request_id, child, transcription_id, replaces_draft_id, ...content } =
    payload;
  scan(content);
  const checkWords = (v: string, max: number, field: string) => {
    if (words(v) > max)
      throw new AgentError(`${field} : ${max} mots au plus pour l’âge indiqué dans le profil.`);
  };
  if (kind === "mission") {
    const m = payload as MissionDraft | ObservatoryMission;
    const original = m.source_mode === "original";
    if (!original) {
      const readNumbers = new Set(sourceLines.flatMap(numericTokens));
      const hasNewNumber = (line: string) => numericTokens(line).some(n => !readNumbers.has(n));
      const documents = m.steps.flatMap(step => step.support ? studyDocuments(step.support) : []);
      const newData = documents.some(doc => {
        // A printed identifier belongs to the source, but is not a measurement for an answer.
        if (doc.reference && hasNewNumber(doc.reference)) return true;
        if (doc.content.type !== 'timeline') return documentLines(doc).some(hasNewNumber);
        const sourceNumbers = new Set(sourceLines.flatMap(line => numericTokens(signedHistoricalDates(line))));
        return documentLines(doc).some(line => numericTokens(signedHistoricalDates(line)).some(n => !sourceNumbers.has(n)));
      });
      if (hasNewNumber(m.statement_for_child) || newData)
        throw new AgentError("L’énoncé contient un nombre ou un signe absent de la transcription confirmée.");
    }
    if (m.steps.length > rules.max_steps)
      throw new AgentError(
        `Ce devoir a trop d’étapes : ${rules.max_steps} au plus pour l’âge indiqué dans le profil.`,
      );
    const allData = m.steps.flatMap((s) => s.data_tokens);
    // Page/exercise numbers are references, while the remaining label is still child-visible text.
    const referenceText = m.exercise_reference.replace(
      /\b(?:ex(?:ercice)?s?|p(?:age)?|q(?:uestion)?s?)\.?\s*(?:\d+|[a-z])(?:\s*[-–,]\s*\d+)*/giu,
      "",
    );
    const allShown = [
      m.title,
      m.statement_for_child,
      referenceText,
      ...m.steps.flatMap((s) => [
        s.instruction,
        s.instruction_short,
        s.starter,
        s.starter_bivouac,
        ...s.bricks,
        ...s.hints,
        s.self_check,
        ...(s.review_criteria ?? []),
        s.notebook_line_model,
        s.answer_forms[0]?.unit ?? "",
      ]),
    ];
    m.steps.forEach((s, i) => {
      const support = s.support ?? findStudySupport(m.steps, s.support_ref);
      if (m.subject === 'maths' && !support && !s.visual &&
          [s.instruction, s.instruction_short].some(line => conflictingDimensions(m.statement_for_child, line)))
        throw new AgentError('Étape ' + (i + 1) + ' · Les dimensions du rectangle diffèrent de l’énoncé. Reprendre les mêmes longueurs et unités.');
      const shownSources = [m.statement_for_child, ...(support ? supportLines(support) : [])].map(canonicalSourceDataText);
      checkWords(
        s.instruction,
        rules.instruction_words,
        `steps[${i}].instruction`,
      );
      checkWords(
        s.instruction_short,
        rules.short_instruction_words,
        `steps[${i}].instruction_short`,
      );
      s.hints.forEach((h) =>
        checkWords(h, rules.hint_words, `steps[${i}].hints`),
      );
      if (s.bricks.length > rules.max_choices)
        throw new AgentError(
          `steps[${i}].bricks : ${rules.max_choices} choix au plus.`,
        );
      if (s.kind === "answer" && !s.answer_forms.length)
        throw new AgentError(
          `steps[${i}] : ajoutez la réponse attendue (answer_forms).`,
        );
      if (
        s.data_tokens.some(
          (d) =>
            !shownSources.some(line => containsData(line, canonicalSourceDataText(d))) ||
            (!original && !containsData(canonicalSourceText, canonicalSourceDataText(d))),
        )
      )
        throw new AgentError(
          `steps[${i}].data_tokens : chaque donnée doit figurer dans l’énoncé ou le support de cette étape${original ? "" : " et dans la transcription confirmée"}.`,
        );
      if (
        allShown.some((v) =>
          leaksAnswer(v, s.answer_forms, allData, s.answer_synonyms),
        )
      )
        throw new AgentError(
          `steps[${i}] : une aide contient la réponse. Remplacez-la par une question de méthode.`,
        );
      for (const doc of support ? studyDocuments(support) : []) {
        const entry = doc.glossary?.find(({ term, meaning }) =>
          [term, meaning].some(line => leaksAnswer(line, s.answer_forms, s.data_tokens, s.answer_synonyms)));
        if (entry) {
          const advice = doc.content.type === "table" && isTablePlaceholder(entry.term)
            ? symbolExerciseAdvice : "Expliquez le mot avec un autre exemple.";
          throw new AgentError(`steps[${i}].${s.support_ref ? "support_ref" : "support"} : le lexique donne la réponse. ${advice}`);
        }
      }
      const solved = support && studyDocuments(support).find(doc => doc.worked_example && workedExampleLines(doc.worked_example)
        .some(line => leaksAnswer(line, s.answer_forms, [], s.answer_synonyms)));
      if (solved) {
        throw new AgentError(`steps[${i}].${s.support_ref ? "support_ref" : "support"} : dans « ${solved.title} », l’exemple résolu (worked_example) contient une réponse de cette étape. Choisissez d’autres données et un autre résultat.`);
      }
      if (support?.comparison && Object.values(support.comparison).some(prompt => leaksAnswer(prompt, s.answer_forms, [], s.answer_synonyms))) {
        throw new AgentError(`steps[${i}].${s.support_ref ? "support_ref" : "support"} : l’aide pour croiser les documents donne la réponse. Indiquez où chercher chaque indice.`);
      }
      if (m.homework_mode === "organize_only" && s.kind !== "check")
        throw new AgentError(
          "organize_only : utilisez uniquement des étapes check sans aide sur le fond.",
        );
    });
  } else {
    const l = payload as LessonDraft;
    if (l.pronunciation_words) {
      const requested = pronunciationWords(l);
      if (requested.length !== l.pronunciation_words.length || new Set(requested).size !== requested.length)
        throw new AgentError("Indiquez des mots ou extraits anglais distincts pour la prononciation.");
      if (lessonPronunciationContexts(l, requested).some(item => !item.stopovers.length && !item.puzzles.length))
        throw new AgentError("Chaque extrait à prononcer doit figurer d’un seul tenant et avec la même casse dans le résumé d’une escale, ou être le mot entier du puzzle de vocabulaire.");
    }
    if (l.stopovers.length > rules.max_stopovers)
      throw new AgentError(
        `Cette leçon a trop d’escales : ${rules.max_stopovers} au plus pour l’âge indiqué dans le profil.`,
      );
    const trueCount = l.true_or_trap.filter((s) => s.verdict === "true").length;
    if (trueCount < 2 || trueCount > 3)
      throw new AgentError(
        "Les cinq affirmations doivent comporter au moins deux vrais et deux pièges.",
      );
    checkLessonMeasurements(l);
    checkLessonFiche(l, rules.key_point_words, creating);
    const issue=lessonIssues(mappedLesson(l,'preview'))[0];
    if (issue) throw new AgentError(issue.field+' · '+issue.message);
    for (const [i,s] of l.stopovers.entries()) {
      if (s.fog_evidence && ![s.summary,s.key_point,s.example].some(t=>t?.includes(s.fog_evidence!)))
        throw new AgentError('stopovers['+i+'].fog_evidence · Citer un passage exact du résumé, de la règle ou de l’exemple.');
    }
    l.stopovers.forEach((s, i) => {
      checkWords(s.summary, rules.summary_words, `stopovers[${i}].summary`);
      checkWords(s.fog_question, 18, `stopovers[${i}].fog_question`);
      checkWords(s.fog_hint, rules.hint_words, `stopovers[${i}].fog_hint`);
      const answers = typeof s.fog_answer === 'string' ? [s.fog_answer] : s.fog_answer;
      if (s.fog_distractors.length + answers.length > rules.max_choices)
        throw new AgentError(
          `stopovers[${i}].fog_distractors : ${rules.max_choices} choix au plus, bonnes réponses comprises.`,
        );
      const maths = l.subject === "maths" || l.subject === "svt" || l.subject === "physique_chimie";
      if (
        s.fog_keywords.some(
          (k) => !findAgentFogKeywordSpans(s.summary, [k], maths).length,
        )
      )
        throw new AgentError(
          `stopovers[${i}] : chaque mot masqué doit être un mot entier du résumé.`,
        );
      const notation = answers.some(answer => usesStrictAgentNotation(answer, maths));
      const choices = [...answers, ...s.fog_distractors].map((choice) =>
        normalizeAgentLessonAnswer(choice, notation, maths),
      );
      if (new Set(choices).size !== choices.length)
        throw new AgentError(
          `stopovers[${i}] : la bonne réponse et les autres choix doivent être différents.`,
        );
    });
    const verdicts = new Map<string, "true" | "trap">();
    l.true_or_trap.forEach((s) => {
      checkWords(s.statement, 22, "true_or_trap.statement");
      checkWords(s.explanation, 40, "true_or_trap.explanation");
      // Identical claims cannot teach opposite verdicts; preserve case, accents and notation.
      const statement = s.statement
        .normalize("NFC")
        .replace(/\s+/gu, " ")
        .trim();
      const previousVerdict = verdicts.get(statement);
      if (previousVerdict && previousVerdict !== s.verdict)
        throw new AgentError(
          "Une même affirmation ne peut pas avoir deux verdicts opposés.",
        );
      verdicts.set(statement, s.verdict);
    });
    if (l.mode === "vocabulary" && !l.syllable_puzzles.length)
      throw new AgentError("Une leçon de vocabulaire a besoin d’au moins un mot à reconstruire (syllable_puzzles).");
    if (l.syllable_puzzles.length > rules.max_puzzles)
      throw new AgentError(
        `Cette leçon a trop de mots à reconstruire (syllable_puzzles) : ${rules.max_puzzles} au plus pour l’âge indiqué dans le profil.`,
      );
    checkWords(
      l.role_reversal.hint_level_2,
      rules.hint_words,
      "role_reversal.hint_level_2",
    );
    if (
      l.role_reversal.correction_keywords.some((k) =>
        matchAgentLessonCorrection(
          l.role_reversal.wrong_claim,
          k,
          l.subject === "maths" || l.subject === "svt" || l.subject === "physique_chimie",
        ),
      )
    )
      throw new AgentError(
        "role_reversal : la phrase fausse contient déjà un des mots attendus dans la correction (correction_keywords). Choisissez d’autres mots.",
      );
    const role = l.role_reversal;
    const claim = reviewedCorrectionText(role.wrong_claim);
    if ([role.what_is_wrong, role.reveal, ...(role.accepted_corrections ?? [])].some(form => reviewedCorrectionText(form) === claim))
      throw new AgentError("role_reversal : la correction répète la phrase fausse. Écrivez la phrase juste.");
    l.syllable_puzzles.forEach((p, i) => {
      if (p.bricks.length > rules.max_choices)
        throw new AgentError(
          `syllable_puzzles[${i}].bricks : ${rules.max_choices} choix au plus.`,
        );
      if (!agentPuzzleReconstructsWord(p.word, p.bricks))
        throw new AgentError(
          `syllable_puzzles[${i}] : les morceaux (bricks), mis bout à bout, doivent former exactement le mot.`,
        );
    });
  }
  return rules;
}
type PronunciationClips = NonNullable<ImportedLesson["pronunciation"]>;
type AgentPhase = <T>(run: () => Promise<T>) => Promise<T>;

function pronunciationWords(payload: Draft["payload"]): string[] {
  return "pronunciation_words" in payload && payload.subject === "anglais"
    ? (payload.pronunciation_words ?? []).map(normalizeEnglishAudioWord).filter(word => word !== null)
    : [];
}

function pronunciationContextFields(payload: Draft["payload"]) {
  const words = pronunciationWords(payload);
  return words.length && "stopovers" in payload
    ? { pronunciation_context: lessonPronunciationContexts(payload, words) }
    : {};
}

function currentPronunciation(draft: Draft, payload = draft.payload): PronunciationClips {
  if (!Array.isArray(draft.pronunciation)) return [];
  return pronunciationWords(payload).flatMap(word => {
    const clip = draft.pronunciation?.find(entry => entry?.word === word && typeof entry.clipId === "string" &&
      /^[a-f0-9]{64}$/u.test(entry.clipId) && (draft.status !== "draft" || isCurrentEnglishAudioClip(word, entry.clipId)));
    return clip ? [{ word, clipId: clip.clipId }] : [];
  });
}

function pronunciationStatus(draft: Draft) {
  const words = pronunciationWords(draft.payload);
  if (!words.length) return undefined;
  const clips = currentPronunciation(draft);
  const ready = clips.map(clip => clip.word);
  return { ready, remaining: words.filter(word => !ready.includes(word)) };
}

function deliveredClips(draft: Draft): PronunciationClips {
  return draft.delivery?.lesson?.pronunciation ?? [];
}

export async function locallyAvailablePronunciation(draft: Draft, generated: PronunciationClips = []): Promise<PronunciationClips> {
  const current = draft.status === "published" ? deliveredClips(draft) : currentPronunciation(draft);
  const clips = await Promise.all(pronunciationWords(draft.payload).map(async word => {
    const candidates = new Set([...current, ...generated].filter(clip => clip.word === word).map(clip => clip.clipId));
    for (const clipId of candidates) {
      // Publication and reconciliation are read-only against the audio cache.
      if (await readEnglishAudio(clipId).catch(() => null)) return { word, clipId };
    }
    return null;
  }));
  return clips.filter(clip => clip !== null);
}

function pronunciationNextAction(failed: { reason: string }[], retryAfterSeconds: number) {
  if (failed.some(item => item.reason === "settings_changed")) return {
    next_action: "restore_original_voice",
    message: "Rétablissez les réglages de la voix d’origine ou restaurez les fichiers depuis la sauvegarde avant une autre tentative.",
  };
  if (failed.some(item => item.reason === "quota")) return {
    next_action: "check_with_parent",
    message: "Le compte du service vocal manque de crédits. Signalez-le au parent et reprenez après rétablissement des crédits.",
  };
  if (failed.some(item => item.reason === "configuration")) return {
    next_action: "check_with_parent",
    message: "Le service vocal a refusé la clé ou ses autorisations. La configuration du serveur doit être vérifiée avant une nouvelle tentative.",
  };
  if (failed.some(item => item.reason === "disabled")) return {
    next_action: "check_with_parent",
    message: "La génération vocale est désactivée. Attendez que le parent confirme qu’elle est rétablie avant de relancer.",
  };
  return {
    next_action: "retry_remaining",
    retry_after_seconds: retryAfterSeconds,
    message: failed.some(item => item.reason === "rate_limited")
      ? `Le service vocal est temporairement limité. Attendez au moins ${retryAfterSeconds} secondes, puis relisez la version courante et reprenez la demande déjà autorisée. Si la limite persiste, espacez davantage les tentatives ou signalez l’attente.`
      : `Après une attente d’au moins ${retryAfterSeconds} secondes, relisez la version courante et reprenez la demande déjà autorisée. Si l’incident persiste, signalez l’attente sans relancer en boucle.`,
  };
}

async function generateLessonPronunciation(input: unknown, phase: AgentPhase, signal?: AbortSignal) {
  const p = generateLessonPronunciationSchema.parse(input);
  const repair = p.repair_published === true;
  const authorizedSource = async (data: AgentData) => {
    const draft = data.drafts.find(item => item.id === p.draft_id);
    if (repair) {
      const grant = data.lessonAudio?.find(item => item.draftId === p.draft_id);
      if (!grant) throw new AgentError("Ce cours ne possède pas de droit d’écoute conservé.", 404);
      if (grant.status !== "published") throw new AgentError("Le parent a retiré l’écoute de ce cours.", 409);
      if (grant.version !== p.expected_version) throw new AgentError("Le cours n’est plus disponible sous cette version.", 409);
      await knownChild(grant.child);
      const profile = data.profiles.find(item => item.child === grant.child);
      if (profile && !profile.subjects.includes("anglais"))
        throw new AgentError("L’anglais n’est plus autorisé dans le profil partagé.", 403);
      // The durable grant is authoritative after the transcription and the full journal entry expire.
      return { mode: "repair" as const, grant, draft };
    }

    if (!draft) throw new AgentError("Brouillon introuvable.", 404);
    if (draft.status !== "draft" || draft.version !== p.expected_version)
      throw new AgentError("Ce brouillon a changé ou a été envoyé. Relisez son état et sa version avec list_drafts.", 409);
    if (draft.kind !== "lesson" || draft.payload.subject !== "anglais" || !pronunciationWords(draft.payload).length)
      throw new AgentError("Ajoutez des mots à prononcer au brouillon d’une leçon d’anglais.");
    const family = await knownChild(draft.child);
    validate(data, "lesson", lessonDraftSchema.parse(draft.payload), familyNames(family));
    return { mode: "draft" as const, draft };
  };
  const initial = await phase(async () => ({
    generation: agentFamilyGeneration(),
    source: await transaction(authorizedSource, { write: false }),
    audioGeneration: await englishAudioGeneration(),
  }));
  const stillSameFamily = () => {
    if (agentFamilyGeneration() !== initial.generation)
      throw new AgentError("La famille a changé. Relisez les brouillons disponibles.", 409);
  };
  const recheckSource = async (data: AgentData) => {
    const source = await authorizedSource(data);
    if (source.mode === "repair" && initial.source.mode === "repair") {
      const { grant } = source;
      const before = initial.source.grant;
      if (grant.child !== before.child || grant.lessonId !== before.lessonId ||
          grant.releaseOn !== before.releaseOn || grant.pronunciation.length !== before.pronunciation.length ||
          grant.pronunciation.some((clip, index) => clip.word !== before.pronunciation[index].word ||
            clip.clipId !== before.pronunciation[index].clipId))
        throw new AgentError("Le droit d’écoute de ce cours a changé.", 409);
    }
    return source;
  };
  const current = initial.source.mode === "repair" ? initial.source.grant.pronunciation : currentPronunciation(initial.source.draft);
  const targets = initial.source.mode === "repair" ? current : pronunciationWords(initial.source.draft.payload).map(word => ({
    word, clipId: current.find(clip => clip.word === word)?.clipId,
  }));
  let providerBlocked: EnglishAudioErrorCode | undefined;
  let retryAfterSeconds = 30;
  const startProviderRequest = (start: () => Promise<Buffer>) => phase(async () => {
    stillSameFamily();
    await transaction(recheckSource, { write: false });
    // Check after the audio cache and its lock, so cached words remain usable after a provider error that applies to the whole request.
    if (providerBlocked) throw new EnglishAudioError(providerBlocked);
    // Release the lifecycle lock after dispatch, while the provider's response is still pending.
    signal?.throwIfAborted();
    return { response: start() };
  });
  const generated: PronunciationClips = [];
  const failures: { word: string; reason: string }[] = [];
  for (let index = 0; index < targets.length; index += 2) {
    if (signal?.aborted) break;
    const pending = await Promise.all(targets.slice(index, index + 2).map(async target => {
      try {
        return !target.clipId || !await readEnglishAudio(target.clipId) ? target : null;
      } catch {
        failures.push({ word: target.word, reason: "unavailable" });
        return null;
      }
    }));
    // A cache lookup can yield to a profile change or a revocation. Recheck before sending any words.
    if (pending.some(word => word !== null)) await phase(async () => {
      stillSameFamily();
      await transaction(recheckSource, { write: false });
    });
    // The provider receives the selected word alone. Never include the lesson, child profile or source document.
    await Promise.all(pending.filter(target => target !== null).map(async ({ word, clipId: expectedClipId }) => {
      try {
        if (repair && !expectedClipId) throw new EnglishAudioError("unavailable");
        const clipId = await ensureEnglishAudio(word, initial.audioGeneration,
          repair ? expectedClipId : undefined, startProviderRequest);
        if (!repair) generated.push({ word, clipId });
      } catch (error) {
        const reason = error instanceof EnglishAudioError ? error.code : "unavailable";
        if (error instanceof EnglishAudioError && error.retryAfterSeconds !== undefined)
          retryAfterSeconds = Math.max(retryAfterSeconds, error.retryAfterSeconds);
        if (reason === "quota" || reason === "rate_limited" || reason === "configuration") providerBlocked ??= reason;
        failures.push({ word, reason });
      }
    }));
  }
  // Attach any completed clips even if the client left during the provider call.
  const state = await phase(async () => {
    stillSameFamily();
    return transaction(async data => {
      const source = await recheckSource(data);
      if (source.mode === "repair") {
        const { grant, draft } = source;
        const clips = grant.pronunciation;
        const availability = await Promise.all(clips.map(clip => readEnglishAudio(clip.clipId).catch(() => null)));
        const pronunciation = {
          ready: clips.filter((_, index) => availability[index]).map(clip => clip.word),
          remaining: clips.filter((_, index) => !availability[index]).map(clip => clip.word),
        };
        const failed = pronunciation.remaining.map(word => failures.find(item => item.word === word) ?? { word, reason: "unavailable" });
        return {
          ...(draft ? result(draft) : {
            draft_id: grant.draftId, version: grant.version, status: "published", kind: "lesson",
            title: grant.title, child: grant.child, release_on: grant.releaseOn,
          }),
          pronunciation, failed,
          ...(failed.length ? pronunciationNextAction(failed, retryAfterSeconds) : {
            next_action: "done",
            message: "Les mots anglais de la leçon envoyée peuvent de nouveau être écoutés. Rien d’autre n’a changé dans cette leçon.",
          }),
        };
      }
      const { draft } = source;
      draft.pronunciation = await locallyAvailablePronunciation(draft, generated);
      const pronunciation = pronunciationStatus(draft)!;
      const savedRequest = data.requests[draft.payload.request_id];
      if (isStorageRecord(savedRequest?.result) && savedRequest.result.version === draft.version)
        savedRequest.result = { ...savedRequest.result, pronunciation };
      const failed = pronunciation.remaining.map(word => failures.find(item => item.word === word) ?? { word, reason: "unavailable" });
      const { message, ...action } = failed.length ? pronunciationNextAction(failed, retryAfterSeconds) : {
        next_action: "parent_review",
        message: "Tous les mots demandés peuvent être lus. Le parent peut relire, vérifier l’écoute puis envoyer la leçon.",
      };
      return {
        ...result(draft),
        ...pronunciationContextFields(draft.payload),
        pronunciation,
        failed,
        ...action,
        message: failed.length
          ? `Le parent peut relire le texte et préécouter les mots prêts. L’envoi reste bloqué tant que des mots demandés manquent. ${message}`
          : message,
      };
    }, { write: !repair });
  });
  if (signal?.aborted)
    throw new AgentError("La demande de prononciation a été interrompue. Les sons déjà prêts restent disponibles.", 499);
  return state;
}

function draftSubjectResult(payload: Draft["payload"]) {
  return {
    subject: payload.subject,
    subject_label: draftSubjectLabel(payload),
    ...(payload.subject_name && { subject_name: payload.subject_name }),
  };
}

function result(d: Draft, saved = true, pronunciationAccess?: "revoked") {
  const integrity = 'stopovers' in d.payload ? lessonIssues(mappedLesson(d.payload,'review')) :
    'steps' in d.payload ? [...draftConflicts(d.payload),...reviewMissionMaterials(d.payload).steps.filter(s=>s.issues.length)] : [];
  const pronunciation = saved && !pronunciationAccess && (d.status === "draft" || d.status === "published")
    ? pronunciationStatus(d)
    : undefined;
  return {
    ...(saved
      ? {
          draft_id: d.id,
          version: d.version,
          ...(d.answerTests?.length && {answer_test_results:d.answerTests}),
          status: d.status,
          review_url: `${agentOrigin()}/parents/a-valider/${d.id}`,
          created_at: new Date(d.created).toISOString(),
          receipts: Object.values(d.receipts).map((r) => ({
            status: r.status,
            at: new Date(r.at).toISOString(),
          })),
        }
      : {}),
    ...(integrity.length && {integrity_review:integrity}),
    ...(d.schoolRule && { school_restriction: { policy: d.schoolRule === 'clarify' ? 'conditional' : 'forbidden',
      origin: d.schoolRule, ...d.schoolEvidence } }),
    ...(d.appliedTo ? { applied_to: d.appliedTo } : {}),
    ...(d.revisionOf ? { revision_of: d.revisionOf } : {}),
    ...(d.delivery?.lesson ? { lesson_id: d.delivery.lesson.lessonId } : {}),
    kind: d.kind,
    ...draftSubjectResult(d.payload),
    ...(pronunciation ? { pronunciation } : {}),
    ...(pronunciationAccess ? { pronunciation_access: pronunciationAccess } : {}),
    ...(d.delivery?.release_on || d.payload.release_on ? { release_on: d.delivery?.release_on ?? d.payload.release_on } : {}),
    ...(d.kind === 'mission' && {due_status:dueStatus("due_on" in d.payload ? d.payload.due_on : undefined)}),
    ...("due_on" in d.payload && d.payload.due_on ? { due_on: d.payload.due_on } : {}),
    ...("observatory" in d.payload ? { observatory: d.payload.observatory } : {}),
    title: "title" in d.payload ? d.payload.title : d.payload.chapter_title,
    child: d.child,
  };
}

async function resultWithAvailablePronunciation(data: AgentData, draft: Draft) {
  const revoked = draft.status === "published" && data.lessonAudio?.some(grant =>
    grant.draftId === draft.id && grant.status === "retracted");
  if (revoked) return { ...result(draft, true, "revoked"), ...handoff(draft) };
  const pronunciation = draft.status === "published" || draft.status === "draft"
    ? await locallyAvailablePronunciation(draft)
    : [];
  return { ...result({ ...draft, pronunciation }), ...handoff(draft) };
}

export function transitionDraft(data: AgentData, draft: Draft, version: number, status: "discarded" | "retracted") {
  if (draft.version !== version)
    throw new AgentError("Ce contenu a changé. Rechargez et relisez la nouvelle version.", 409);
  if (draft.status === status) return;
  if (status === "discarded" && draft.status !== "draft")
    throw new AgentError("Un contenu envoyé se retire seulement depuis Précepteur.", 409);
  if (status === "retracted") {
    if (draft.status !== "published" || !draft.delivery)
      throw new AgentError("Ce contenu ne peut plus être retiré.", 409);
    // A classification correction can retire audio under the preceding version.
    // The course withdrawal is fenced by its own current version above.
    if (data.lessonAudio?.some(grant => grant.draftId === draft.id && grant.status === "published"))
      retractLessonAudioGrant(data, draft.id, draft.version);
  }
  clearFeedback(draft);
  draft.status = status;
  updateImageGrant(data,draft);
  draft.updated = Date.now();
}

/** Où le parent autorise Claude à publier seul : absent si l'origine du site n'est pas configurée. */
function publicationSettingsUrl() {
  try {
    return `${agentOrigin()}/parents/reglages/agent`;
  } catch {
    return undefined;
  }
}
export function agentOrigin() {
  const value = process.env.PRECEPTEUR_AGENT_ORIGIN;
  if (!value)
    throw new AgentError(
      "La connexion avec Claude n’est pas encore réglée sur le serveur : l’adresse du site (son origine HTTPS) manque. Demandez à la personne qui a installé Précepteur.",
      503,
    );
  const url = URL.canParse(value) ? new URL(value) : null;
  if (
    !url || url.origin !== value ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && url.hostname === "localhost"))
  )
    throw new AgentError("Origine du connecteur invalide. PRECEPTEUR_AGENT_ORIGIN attend l’origine exacte du site, par exemple https://famille.exemple.fr. Précepteur ajoute /mcp.", 503);
  return url.origin;
}
export function configuredMcpOrigin() {
  const origin = agentOrigin();
  if (!readSyncConfig().enabled)
    throw new AgentError("Activez la synchronisation familiale pour utiliser le connecteur.", 503);
  return origin;
}
export const GUIDE = authoringGuides.overview.text;

function draftConflicts(p: MissionDraft) {
  return p.steps.flatMap((step,i) => answerConflicts(p, step).map(message => ({step:i+1,message})));
}
function previewMissionAnswers(draft: Draft, checks: NonNullable<MissionDraft['answer_checks']>) {
  const mission = mapMission(draft, true, false);
  const conflicts = draftConflicts(draft.payload as MissionDraft);
  // Le test d'une variante reste utile si elle est refusée. Une clé de
  // calcul fausse ne doit en revanche jamais annoncer « recognized ».
  const blocked = new Set(mission.steps.filter(step=>mission.subjectBridgeColor==='ROUGE_MATHS' &&
    contradictsCalculation(mission.rawStatementText ?? '',step.planAHighEnergy.instructionLine,
      step.verifiedResults ?? [step.planAHighEnergy.expectedUserCompletion])).map(s=>s.stepNumber));
  return {
    key_mode: 'after_parent_verification',
    direct_checks: checks.map(({step,answer})=>{
      const s=mission.steps[step-1];
      const prompt=s.planAHighEnergy.instructionLine;
      const calculation=mission.subjectBridgeColor==='ROUGE_MATHS' && s.stepKind==='answer' && !s.answerUnit &&
        s.answerPolicy==='meaning' && checkCalculation(prompt,answer);
      return {step,outcome:calculation ? calculation.status : requestsHint(prompt,answer) ? 'hint' : 'see_practice_preview'};
    }),
    conflicts,
    spelling_trials: mission.steps.flatMap(step => {
      const expected = step.planAHighEnergy.expectedUserCompletion;
      const answer = withoutAccents(expected);
      if (step.answerPolicy !== 'spelling' || answer === expected) return [];
      return [{step:step.stepNumber, answer, outcome:matchesVerifiedMissionAnswer(step,mission.subjectBridgeColor,answer) ? 'recognized' : 'unrecognized'}];
    }),
    quantity_trials: mission.steps.flatMap(step => step.stepKind !== 'answer' || blocked.has(step.stepNumber) ? [] :
      quantityProbes(step.planAHighEnergy.expectedUserCompletion, step.answerUnit ?? '').map(answer => ({
        step: step.stepNumber, answer,
        outcome: matchesVerifiedMissionAnswer(step, mission.subjectBridgeColor, answer) ? 'recognized' : 'unrecognized',
      }))),
    checks: checks.map(check => {
      const step = mission.steps[check.step - 1];
      let outcome: typeof check.expect = 'self_review';
      if (step.stepKind === 'answer' && !blocked.has(check.step)) {
        outcome = matchesVerifiedMissionAnswer(step, mission.subjectBridgeColor, check.answer) ? 'recognized' : 'unrecognized';
      }
      return { ...check, outcome, matches_expectation: outcome === check.expect };
    }),
  };
}

function previewLessonRecall(lesson: LessonDraft) {
  const science = ['maths', 'svt', 'physique_chimie'].includes(lesson.subject);
  return lesson.stopovers.map((stop, index) => {
    const hidden = findAgentFogKeywordSpans(stop.summary, stop.fog_keywords, science);
    const answers = lessonAnswerValues(stop.fog_answer);
    const visible = answers.filter(answer => findAgentFogKeywordSpans(stop.summary, [answer], science)
      .some(span => hidden.every(mask => mask.end <= span.start || mask.start >= span.end)));
    return {
      stopover: index + 1,
      question: stop.fog_question,
      masked_summary: agentFogSegments(stop.summary, hidden).map(part => part.keyword ? FOG_BLANK : part.text).join(''),
      hint: stop.fog_hint,
      answers_visible_in_summary: visible,
    };
  });
}

function previewRoleReversal(lesson: LessonDraft) {
  const role = lesson.role_reversal;
  const linked = findStudySupport(lesson.stopovers, role.support_ref);
  return {
    wrong_claim: role.wrong_claim,
    hint: role.hint_level_2,
    linked_support: linked ?? null,
    available_supports: lesson.stopovers.flatMap((stop, i) => stop.support
      ? [{ stopover: i + 1, title: stop.support.title, context: stop.support.context, type: stop.support.content.type }]
      : []),
    model_correction: role.reveal,
  };
}

function missionPreview(m: SlicedHomeworkMission, sent: boolean) {
  const organize = m.homeworkMode === 'organize_only';
  return {
    kind: 'mission', homework_mode: m.homeworkMode, answer_mode: m.answerMode,
    steps: m.steps.map(step => step.planAHighEnergy.instructionLine),
    notice: organize ? 'L’enfant reçoit l’énoncé et trois étapes d’organisation, sans aide ni correction.'
      : (sent ? m.answerMode === 'verified_key' ? 'Un parent a vérifié les réponses attendues.' : m.steps.some(s=>s.verifiedHere) ? 'Certaines réponses sont vérifiées sur l’appareil. Consulter le détail par étape.' : 'Les réponses attendues n’ont pas été vérifiées par un parent.'
        : 'Avec un envoi direct, aucun parent ne vérifie les réponses attendues.') + ' La correction avec Codex se règle à part.',
  };
}

// A stored authoring payload can contain a different exercise than the one
// authorized for delivery. Only use the published package to describe the latter.
function publishedPreview(d: Draft) {
  const v = d.delivery;
  if (d.status !== 'published' || v?.status !== 'published' || v.version !== d.version ||
      v.kind !== d.kind || v.child !== d.child || v.id !== d.id) return;
  if (d.kind === 'mission' && v.mission) return missionPreview(v.mission, true);
  if (d.kind === 'lesson' && v.lesson) return { kind: 'lesson', stopovers: v.lesson.stopovers.map(s => s.title) };
}

export async function listDrafts(input: unknown, shareStatus: boolean) {
  const p = listDraftsSchema.parse(input);
  const matchesQuery = draftSearch(p.query);
  return transaction(async (data) => {
    // Anchor in insertion order before filtering: publishing the last draft on a page must not skip the next one.
    const end = p.cursor ? data.drafts.findIndex(d => d.id === p.cursor) : data.drafts.length;
    if (end < 0) throw new AgentError("Cette page de brouillons a expiré. Recommencez la liste sans cursor.");
    const today = localIsoDay(new Date());
    const candidates = data.drafts.slice(0, end).filter(d =>
      (!d.appliedTo || p.draft_id === d.id) && (!p.kind || d.kind === p.kind) && (!p.child || d.child === p.child) &&
      (!p.status || d.status === p.status) && (!p.draft_id || d.id === p.draft_id) &&
      (!p.subject || p.subject === d.payload.subject) &&
      (!p.change_request || (d.status === 'draft' && d.feedback?.state === p.change_request)) &&
      (!p.updated_since || localIsoDay(new Date(lastActivity(d, today))) >= p.updated_since) && matchesQuery(d));
    const matches = await visibleDrafts(data.drafts, candidates, shareStatus);
    const page = matches.slice(-p.limit).reverse();
    // Check only the returned page, with at most one lesson's clips open at a time.
    const drafts = [];
    for (const { draft: d, shelfStatus } of page) {
      drafts.push({
        ...await resultWithAvailablePronunciation(data, d),
        ...(d.revisionOf && d.status === 'draft' && !d.payload.release_on && { release_on: revisionTarget(data.drafts, d)?.delivery?.release_on }),
        ...(shelfStatus && { shelf_status: shelfStatus }),
        ...(p.query && 'exercise_reference' in d.payload && { exercise_reference: d.payload.exercise_reference }),
        ...(p.draft_id ? {
          edit_guidance: editGuidance(d, !!d.payload.transcription_id && !data.transcriptions.some(t =>
            t.child === d.child && t.id === d.payload.transcription_id)),
          child_preview: publishedPreview(d),
          payload: d.payload,
          ...(d.status === "draft" ? pronunciationContextFields(d.payload) : {}),
        } : {}),
      });
    }
    return {
      drafts,
      ...(p.updated_since && {
        updated_since: p.updated_since, today,
        scope: 'Dernier état des fiches modifiées ou ayant reçu un accusé depuis cette date, par ordre de création. last_activity_kind distingue le dernier enregistrement de la fiche ou de ses réglages (record), un accusé (receipt) ou les deux au même instant (both). Ce bilan ne retrace ni les versions successives ni les consultations.',
        ...(!p.cursor && { total: matches.length }),
      }),
      ...(shareStatus && page.some(({ draft }) => draft.kind === 'lesson') && {
        lesson_library: 'Utiliser list_lessons pour compter les leçons de l’enfant, y compris les leçons intégrées. Cette liste est un historique de publication.',
      }),
      ...(matches.length > p.limit ? { next_cursor: page[page.length - 1].draft.id } : {}),
    };
  }, { write: false });
}

// A lost response must not cause another write. Resolve the original request to the
// current state, never to the cached body (it may describe an older revision).
async function requestStatus(q: z.infer<typeof requestQuery>, documentScope?: string) {
  await knownChild(q.child);
  return transaction(async data => {
    const unknown = {
      status: 'unknown', child: q.child,
      parent_summary: 'Aucun résultat consultable pour cette demande. Cela ne prouve pas un échec.',
      next_action: 'Relire list_drafts avant toute nouvelle création. Une simulation ne laisse aucune trace.',
    };
    const entry = data.requests[q.request_id];
    if (!entry || entry.child !== q.child || !isStorageRecord(entry.result)) return unknown;
    const saved = entry.result;
    if (typeof saved.transcription_id === 'string') {
      const t = data.transcriptions.find(t => t.child === q.child && t.id === saved.transcription_id);
      if (!t || (t.resumeFor && t.resumeFor !== documentScope)) return unknown;
      const current = transcriptionResult(t);
      return {
        status: 'recorded', child: q.child, kind: 'transcription', ...current,
        parent_summary: current.blocking ? 'Des passages restent à confirmer avant de préparer la fiche.' : 'La transcription est complète.',
        next_action: current.blocking ? 'Poser les questions restantes au parent avant confirm_transcription.' : 'Réutiliser transcription_id.',
      };
    }
    const draft = data.drafts.find(d => d.id === saved.draft_id && d.child === q.child);
    if (!draft || !(await visibleDrafts(data.drafts, [draft], false)).length) return unknown;
    // A replacement is closed internally as discarded. Its actual outcome and
    // the link to hand back to the parent belong to the surviving publication.
    const ref = draft.appliedTo;
    const live = ref ? data.drafts.find(d => d.id === ref.draft_id && d.child === draft.child &&
      d.kind === 'lesson' && d.version >= ref.version) : draft;
    if (!live || (ref && !(await visibleDrafts(data.drafts, [live], false)).length)) return unknown;
    return {
      status: 'recorded', child: q.child, kind: draft.kind, recorded_version: saved.version,
      ...(ref && { applied_to: ref, recorded_draft_id: draft.id }),
      current: await resultWithAvailablePronunciation(data, live),
      read: { tool: 'list_drafts', arguments: { child: live.child, draft_id: live.id } },
      next_action: ref ? 'La révision a été intégrée. Relire la fiche actuelle, qui peut avoir changé depuis. Ne pas la renvoyer.'
        : 'Ne pas recréer le contenu. Utiliser list_drafts pour relire la version actuelle.',
    };
  }, { write: false });
}

/** Change calendar fields only. Regenerating a whole draft would drop answer trials
 * (only their verdicts are stored) and could replace supports or pronunciation. */
async function rescheduleDraft(q: z.infer<typeof scheduleQuery>) {
  await knownChild(q.child);
  return transaction(async data => {
    const d = data.drafts.find(d => d.id === q.draft_id && d.child === q.child);
    if (!d || !(await visibleDrafts(data.drafts, [d], false)).length)
      throw new AgentError('Brouillon introuvable ou expiré. Relire list_drafts.', 404);
    const change = once(data, q.request_id, q, () => {
      if (d.status !== 'draft') throw new AgentError('Seul un brouillon non envoyé peut changer de dates.', 409);
      if (d.version !== q.expected_version) throw new AgentError('Le brouillon a changé. Relire list_drafts avant de changer ses dates.', 409);
      if (q.due_on !== undefined && d.kind !== 'mission') throw new AgentError('Seul un devoir peut avoir une échéance.');
      const today = localIsoDay(new Date());
      const target = d.revisionOf && publishedSource(data, d.child, d.revisionOf);
      const initialDue = 'due_on' in d.payload ? d.payload.due_on : undefined;
      const before = { ...(d.kind === 'mission' && {due_status:dueStatus(initialDue)}), release_on: d.payload.release_on ?? null, due_on: 'due_on' in d.payload ? d.payload.due_on ?? null : null };
      const after = {
        release_on: q.release_on === undefined ? before.release_on : q.release_on,
        due_on: q.due_on === undefined ? before.due_on : q.due_on,
        ...(d.kind === 'mission' && {due_status:dueStatus(q.due_on === undefined ? initialDue : q.due_on)}),
      };
      if (q.release_on && (q.release_on < today || q.release_on > addDaysToIsoDay(today, 28)))
        throw new AgentError('Choisissez aujourd’hui ou un des 28 prochains jours pour la disponibilité.');
      const release = after.release_on ?? target?.delivery?.release_on ?? today;
      if (target && release > today && release !== target.delivery?.release_on)
        throw new AgentError('Pour une mise à jour, gardez la date de disponibilité de la leçon ou choisissez aujourd’hui.');
      if (after.due_on && (after.due_on < today || after.due_on < release))
        throw new AgentError('La date à rendre ne peut pas être avant aujourd’hui, ni avant la date de disponibilité.');
      const clarifiedDate = q.due_on === null && 'steps' in d.payload && d.payload.due_on === undefined;
      const changed = clarifiedDate || before.release_on !== after.release_on || before.due_on !== after.due_on;
      if (changed && !q.dry_run) {
        if (after.release_on) d.payload.release_on = after.release_on;
        else delete d.payload.release_on;
        if ('steps' in d.payload && q.due_on !== undefined) d.payload.due_on = q.due_on;
        d.version++;
        d.updated = Date.now();
      }
      return { draft_id: d.id, version: d.version, status: d.status, before, after, changed,
        scheduled_for: after.release_on ?? target?.delivery?.release_on ?? null };
    }, { cache: !q.dry_run });
    const label = q.dry_run ? 'rien n’est encore changé.'
      : change.changed ? 'dates du brouillon changées. Rien n’est envoyé.' : 'ces dates étaient déjà enregistrées. Rien n’est envoyé.';
    const dates = (change.scheduled_for ? ' Visible par l’enfant à partir du ' + dateFr(change.scheduled_for) + '.' : ' Visible par l’enfant dès l’envoi.') +
      (d.kind === 'mission' ? (change.after.due_on ? ' À rendre le ' + dateFr(change.after.due_on) + '.' : change.after.due_status === 'none' ? ' Sans échéance.' : ' Date de rendu inconnue.') : '');
    return {
      ...change, child: d.child, review_url: agentOrigin() + '/parents/a-valider/' + encodeURIComponent(d.id),
      title: draftTitle(d),
      dry_run: !!q.dry_run, saved: !q.dry_run && change.changed,
      parent_summary: '« ' + draftTitle(d) + ' » : ' + label + (q.dry_run ? ' Dates proposées :' : '') + dates,
      next_action: 'Relire la disponibilité et l’échéance. Vérifier avec check_publication avant tout envoi.',
    };
  }, { write: !q.dry_run });
}

async function checkPublication(q: z.infer<typeof publicationQuery>) {
  const family = await knownChild(q.child);
  const member = family.find(c => c.key === q.child)!;
  return transaction(async data => {
    const d = data.drafts.find(d => d.child === q.child && d.id === q.draft_id);
    if (!d || !(await visibleDrafts(data.drafts, [d], false)).length)
      throw new AgentError('Brouillon introuvable ou expiré. Relire list_drafts.', 404);
    const rights = publicationRights(data, member);
    const direct = !d.feedback && (d.kind === 'lesson' ? rights.direct_lesson_publication : rights.direct_mission_publication);
    const current = await resultWithAvailablePronunciation(data, d);
    const restriction = schoolPolicy(d, q.school_ai_policy ?? 'unknown') === 'forbidden';
    const origin = d.schoolRule === 'source' ? 'Le document d’origine' : 'La consigne';
    const ruleNotice = restriction ? origin + ' interdit l’IA. Aucune réponse ne sera transmise pour correction.'
      : d.schoolRule === 'clarify' ? 'Règlement à préciser avec un parent. La correction automatique est suspendue.' : '';
    const context = { current, direct_authorized: direct, read_only: true,
      ...(ruleNotice && { correction_notice: ruleNotice }) };
    const read = { tool: 'list_drafts', arguments: { child: d.child, draft_id: d.id } };
    if (d.version !== q.expected_version)
      return { ...context, status: 'stale', next: read, parent_summary: 'La fiche a changé. Relisez la version actuelle avant de décider.' };
    if (d.status !== 'draft')
      return { ...context, status: 'not_a_draft', parent_summary: current.parent_summary, next: {
        ...read, arguments: { child: d.child, draft_id: d.appliedTo?.draft_id ?? d.id },
      } };
    if (d.feedback?.state === 'requested')
      return { ...context, status: 'changes_requested', parent_summary: current.parent_summary, next: read };
    try {
      const policy = schoolPolicy(d, q.school_ai_policy ?? 'unknown');
      const { releaseOn, mission, target } = await validatePublication(data, d, family, policy, new Set());
      const organize = mission && (policy === 'forbidden' || mission.homework_mode === 'organize_only');
      const warnings = mission && !organize && !isObservatoryMission(d.payload)
        ? [...new Set([
          ...draftConflicts(mission).map(c => 'Étape ' + c.step + ' · ' + c.message),
          ...(d.answerTests ?? []).filter(t => t.expect !== t.outcome).map(t => 'Étape ' + t.step + ' · Une réponse d’essai n’est pas corrigée comme prévu.'),
        ])] : [];
      const similar = await similarPublications(data.drafts, d, agentOrigin());
      const comparison = target && comparePair(data.drafts, target, d);
      // Direct publication does not certify an answer key. Use the same mapping
      // as delivery, including the three organization-only steps.
      const sample = mission && mapMission(d, false, !!organize, true);
      const course = 'stopovers' in d.payload ? mapLesson(d,true) : undefined;
      const plan = !isObservatoryMission(d.payload) ? practicePlan(d.payload, sample ?? undefined, !!organize, course) : undefined;
      const simulation = plan && !organize ? await practicePreview({mission:sample ?? undefined,lesson:course}, d, data.drafts, previewDraft) : undefined;
      const childPreview = sample ? missionPreview(sample, false) : {
        kind: d.kind, replaces_existing: !!target,
        stopovers: 'stopovers' in d.payload ? d.payload.stopovers.map(s => s.title) : [],
        notice: target ? 'Cette version remplacera la leçon déjà envoyée. Si l’enfant l’a déjà commencée, son appareil peut garder l’ancien texte.' : 'Une nouvelle leçon sera ajoutée.',
      };
      const action = direct && !warnings.length && !similar.count ? {
        tool: d.kind === 'lesson' ? 'publish_lesson' : 'publish_mission',
        arguments: { child: d.child, draft_id: d.id, expected_version: d.version,
          ...(policy === 'forbidden' && { school_ai_policy: policy }) },
      } : { review_url: current.review_url };
      const outcome = childPreview.notice + ' ' + (comparison ? comparison.parent_summary + ' ' : '') +
        (releaseOn > localIsoDay(new Date()) ? 'Visible par l’enfant à partir du ' + dateFr(releaseOn) + '. ' : '') +
        (similar.count ? 'Un contenu du même titre existe déjà. Comparez les fiches avant tout nouvel envoi. ' : '') +
        (warnings.length ? 'Une réponse attendue est à vérifier avant de décider de l’envoi.'
          : similar.count ? '' : direct ? 'L’envoi direct est autorisé si vous le demandez.' : 'Ouvrez la fiche pour la relire et décider de l’envoi.');
      return {
        ...context, status: warnings.length ? 'review_answers' : similar.count ? 'compare_existing' : direct ? 'ready' : 'parent_review',
        ...(similar.count && { similar_publications: similar }), warnings, release_on: releaseOn,
        ...(plan && { practice_plan: plan }), ...(simulation && {practice_preview:{...simulation, review_url:current.review_url}}),
        delivery_mode: organize ? 'organize_only' : d.kind, child_preview: childPreview,
        ...(comparison && { comparison }), next: action,
        parent_summary: [ruleNotice, current.parent_summary, outcome.trim(), plan?.summary, simulation?.summary].filter(Boolean).join(' '),
        notice: 'Contrôles techniques uniquement. La justesse des réponses reste à vérifier. Aucune publication pendant ce contrôle.',
      };
    } catch (error) {
      if (!(error instanceof AgentError || error instanceof z.ZodError)) throw error;
      const reason = error instanceof AgentError ? error.message : 'Cette fiche contient une partie que Précepteur ne peut plus lire. Demandez à Claude de la corriger.';
      return { ...context, status: 'blocked', reason, next: read, parent_summary: current.parent_summary + ' ' + reason };
    }
  }, { write: false });
}

export async function executeTool(name: string, input: unknown, phase: AgentPhase = withAgentLifecycle, signal?: AbortSignal, documentScope?: string) {
  if (name === "publish_lesson" || name === "publish_mission") {
    const p = (name === "publish_lesson" ? publishLessonSchema : publishMissionSchema).parse(input);
    // The agent cannot certify an answer key or grant consent. It can report a prohibition.
    const policy = 'school_ai_policy' in p && p.school_ai_policy === 'forbidden' ? 'forbidden' : 'unknown';
    return deliverDraft({ draft_id: p.draft_id, version: p.expected_version, verified_steps: [], school_ai_policy: policy },
      { kind: "direct", child: p.child, content: name === "publish_lesson" ? "lesson" : "mission" });
  }
  if (name === "generate_lesson_pronunciation") return generateLessonPronunciation(input, phase, signal);
  if (name === "get_authoring_guide") {
    const { kind = "overview" } = guideRequestSchema.parse(input ?? {});
    return {
      version: "1",
      rules_markdown: authoringGuides[kind].text,
      supported_kinds: ["mission", "lesson"],
      exam_planning: { tool: "plan_exam_revision", saved: false, existing_exam_status: "unknown", confirmation: "Seul le parent peut vérifier si le contrôle est déjà inscrit avant de confirmer dans Précepteur." },
      unsupported_kinds: [
        "copy_debrief",
        "widget",
        "evening_plan",
        "hors_piste",
      ],
      observatory: {
        tool: "create_observatory_draft",
        experiments: observatoryExperiments,
      },
      a2a: "disabled",
    };
  }
  if (name === "list_children") {
    const family = await familyChildren();
    const settings = publicationSettingsUrl();
    return transaction((data) => ({
      ...(settings && { publication_settings_url: settings }),
      children: family.map((c) => {
        const p = data.profiles.find((p) => p.child === c.key);
        return {
          child: c.key,
          display_name: c.name,
          age_band: p?.age_band ?? "aventurier",
          grade: p?.grade ?? "",
          subjects: p?.subjects ?? subject.options,
          passions: p?.passions ?? [],
          profile_shared: !!p,
          ...publicationRights(data, c),
          writing_rules: WRITING_RULES[p?.age_band ?? "aventurier"],
        };
      }),
    }), { write: false });
  }
  if (name === 'get_child_overview') {
    const { child } = overviewQuery.parse(input);
    const family = await knownChild(child);
    const member = family.find(c => c.key === child)!;
    return transaction(data => childOverview(data, member, agentOrigin(), documentScope), { write: false });
  }
  if (name === 'check_delivery') {
    const query = deliveryQuery.parse(input);
    await knownChild(query.child);
    return deliveryReport(query, agentOrigin());
  }
  if (name === 'list_missions') {
    const query = missionsQuery.parse(input);
    await knownChild(query.child);
    return transaction(data => listMissions(data, query, agentOrigin()), { write: false });
  }
  if (name === 'reschedule_draft') return rescheduleDraft(scheduleQuery.parse(input));
  if (name === 'check_publication') return checkPublication(publicationQuery.parse(input));
  if (name === 'plan_exam_revision') {
    const query = examPlanQuery.parse(input);
    await knownChild(query.child);
    return transaction(data => planExam(data.drafts, query, agentOrigin()), { write: false });
  }
  if (name === 'compare_drafts') {
    const query = comparisonQuery.parse(input);
    await knownChild(query.child);
    return transaction(data => compareDrafts(data.drafts, query, agentOrigin()), { write: false });
  }
  if (name === 'get_request_status') return requestStatus(requestQuery.parse(input), documentScope);
  if (name === 'resume_transcription') {
    const query = resumeQuery.parse(input);
    const names = familyNames(await knownChild(query.child));
    return transaction(data => resumeDocument(data, query, documentScope, s => redactNames(s, names)), { write: false });
  }
  if (name === "list_subjects") {
    const { child, kind } = listSubjectsSchema.parse(input);
    await knownChild(child);
    return transaction(data => {
      const profile = data.profiles.find(p => p.child === child);
      const choices = kind === "lesson" ? lessonSubject.options : missionSubject.options;
      return {
        child, kind,
        subjects: choices.filter(key => !profile || profile.subjects.includes(key)).map(key => ({
          subject: key, label: SUBJECT_LABELS[key], description: SUBJECT_DESCRIPTIONS[key],
          ...(kind === "lesson" && key !== "autre" ? { covers: chapterCovers(key) } : {}),
        })),
      };
    }, { write: false });
  }
  if (name === "save_transcription") {
    const confirmation = confirmationSchema.safeParse(input);
    if (confirmation.success) {
      const p = confirmation.data;
      const family = await knownChild(p.child);
      p.confirmations = p.confirmations.map((c) => ({
        ...c,
        chosen_text: redactNames(c.chosen_text, familyNames(family)),
      }));
      return transaction((data) => {
        const saved = once(data, p.request_id, p, () => {
          const t = data.transcriptions.find(
            (t) => t.id === p.transcription_id && t.child === p.child,
          );
          if (!t || (t.resumeFor && t.resumeFor !== documentScope)) throw new AgentError("Transcription absente ou expirée.");
          if (p.expected_revision !== undefined && t.revision !== p.expected_revision)
            throw new AgentError('La lecture du document a changé. Relire resume_transcription avant de confirmer.', 409);
          let changed = false;
          for (const c of p.confirmations) {
            const segment = t.data.segments.find((s) => s.id === c.segment_id);
            if (!segment) throw new AgentError("Segment inconnu.");
            if (segment.status === "sure") {
              if (segment.text !== c.chosen_text) {
                throw new AgentError(
                  "Ce segment est déjà sûr. Enregistrez une nouvelle transcription pour corriger sa lecture.",
                );
              }
              continue;
            }
            segment.text = c.chosen_text;
            segment.status = "sure";
            t.confirmed.push(segment.id);
            changed = true;
          }
          if (changed) t.revision++;
          return transcriptionResult(t);
        });
        return refreshTranscription(data, p.child, saved, documentScope);
      });
    }
    const p = transcriptionSchema.parse(input);
    const family = await knownChild(p.child);
    return transaction(
      (data) => {
        const saved = once(
          data,
          p.request_id,
          p,
          () => {
            const redactions: string[] = [];
            const names = familyNames(family);
            p.segments = p.segments.map((s) => {
              const value = redactNames(s.text, names);
              const alternatives = s.alternatives?.map((v) =>
                redactNames(v, names),
              );
              if (
                value !== s.text ||
                alternatives?.some((v, i) => v !== s.alternatives?.[i])
              )
                redactions.push(s.id);
              return { ...s, text: value, alternatives };
            });
            if (p.notes) {
              const notes = redactNames(p.notes, names);
              if (notes !== p.notes) redactions.push("notes");
              p.notes = notes;
            }
            const t = {
              id: id("tr"),
              child: p.child,
              created: Date.now(),
              revision: 1,
              data: p,
              confirmed: [],
              ...(documentScope && { resumeFor: documentScope }),
            };
            if (!p.dry_run && data.transcriptions.length >= 500)
              throw new AgentError("Trop de transcriptions récentes.", 429);
            if (!p.dry_run) data.transcriptions.push(t);
            return {
              ...transcriptionResult(t, !p.dry_run),
              redactions,
              dry_run: !!p.dry_run,
              saved: !p.dry_run,
            };
          },
          { cache: !p.dry_run },
        );
        return refreshTranscription(data, p.child, saved, documentScope);
      },
      { write: !p.dry_run },
    );
  }
  if (name === "create_mission_draft" || name === "create_lesson_draft" || name === "create_observatory_draft" || name === 'edit_draft_section') {
    const edit = name === 'edit_draft_section' ? sectionEdit.parse(input) : null;
    if (edit) {
      await knownChild(edit.child);
      input = await expandSectionEdit(edit);
    }
    const kind = name === "create_lesson_draft" || edit?.lesson ? "lesson" : "mission";
    const recipeRequest = name === "create_observatory_draft" ? observatoryDraftRequestSchema.parse(input) : null;
    const p: Draft["payload"] = recipeRequest ? generateObservatoryMission(recipeRequest) :
      kind === "mission"
        ? missionDraftSchema.parse(input)
        : lessonDraftSchema.parse(input);
    if (p.programme) (await import("./programmes/catalogue")).checkProgramme(p.subject, p.subject_name, p.programme);
    // Les textes fictifs restent transitoires. Seuls les verdicts de cette version accompagnent la relecture.
    const checks = "answer_checks" in p ? p.answer_checks : undefined;
    if (!recipeRequest) for (const asset of imageIds("steps" in p ? p.steps : p.stopovers)) await loadStudyImage(asset);
    if ("answer_checks" in p) delete p.answer_checks;
    const family = await knownChild(p.child);
    return transaction(
      async (data) => {
        let preview: (() => ReturnType<typeof practicePreview>) | undefined;
        const saved = once(
          data,
          p.request_id,
          edit ? { ...edit, dry_run: undefined } :
          recipeRequest ? { ...recipeRequest, dry_run: undefined, due_on: recipeRequest.due_on ?? undefined,
            replaces_draft_id: recipeRequest.replaces_draft_id ?? undefined } :
            checks?.length ? {...p, checksDigest:hash(JSON.stringify(checks))} : p,
          () => {
            // A pending document is private to the depositing connection, including
            // during previews. Once attached, the existing draft is shared for review.
            const document = p.transcription_id
              ? data.transcriptions.find(t => t.child === p.child && t.id === p.transcription_id)
              : undefined;
            if (document?.resumeFor && !document.usedForDraft && document.resumeFor !== documentScope)
              throw new AgentError("Transcription absente ou expirée.");
            const rules = validate(data, kind, p, familyNames(family), true);
            const revision = "revision_of" in p ? p.revision_of : undefined;
            if (revision) checkChapterRevision(publishedSource(data, p.child, revision), p);
            let draft: Draft;
            let changed: string[] | undefined;
            if (p.replaces_draft_id) {
              const previous = data.drafts.find(
                (d) =>
                  d.id === p.replaces_draft_id &&
                  d.child === p.child &&
                  d.kind === kind && ("observatory" in d.payload) === !!recipeRequest,
              );
              if (kind === "lesson" && previous?.appliedTo) {
                const applied = previous.appliedTo;
                const target = data.drafts.find(d => d.id === applied.draft_id && d.child === p.child && d.kind === "lesson");
                const next = target?.status === "published" && target.delivery?.lesson
                  ? `Pour la modifier, relisez son payload avec list_drafts, puis créez un brouillon avec revision_of ${JSON.stringify({ draft_id: target.id, version: target.version })} et un nouveau request_id.`
                  : "La fiche publiée est désormais indisponible. Consultez list_drafts.";
                throw new AgentError(`Ce brouillon a déjà été intégré à la version ${applied.version} de la leçon. ${next}`, 409);
              }
              if (kind === "lesson" && (previous?.status === "published" || previous?.status === "retracted"))
                throw new AgentError(
                  "Ce cours a déjà été envoyé. Pour en corriger le contenu, préparez un nouveau brouillon à faire relire par le parent.",
                  409,
                );
              if (!previous || previous.status !== "draft")
                throw new AgentError(
                  "Seul un brouillon non envoyé peut être révisé.",
                );
              if (p.expected_version !== previous.version)
                throw new AgentError(
                  "Le brouillon a changé. Relisez sa version et passez expected_version.",
                  409,
                );
              if (revision && previous.revisionOf && (previous.revisionOf.draft_id !== revision.draft_id || previous.revisionOf.version !== revision.version))
                throw new AgentError("Ce brouillon concerne une autre publication.", 409);
              if (previous.feedback && revision && !previous.revisionOf)
                throw new AgentError("Une demande parentale ne peut pas être redirigée vers une autre fiche.", 409);
              if (!revision && previous.revisionOf)
                checkChapterRevision(publishedSource(data, p.child, previous.revisionOf), p);
              draft = {
                ...previous,
                ...(revision ? { revisionOf: revision } : {}),
                version: previous.version + 1,
                payload: p,
                pronunciation: currentPronunciation(previous, p),
                updated: Date.now(),
              };
              if (edit) {
                changed = compareContent(previous, draft).map(c => c.area + ' · ' + c.details.join(', '));
                if (!changed.length) throw new AgentError('Ce passage est déjà identique. Aucune modification enregistrée.');
              }
              refreshFeedback(draft);
              if (!p.dry_run)
                data.drafts = data.drafts.map((d) =>
                  d.id === draft.id ? draft : d,
                );
            } else {
              if (
                !p.dry_run &&
                data.drafts.filter((d) => d.created > Date.now() - 3600000)
                  .length >= 20
              )
                throw new AgentError(
                  "Vingt brouillons par heure au plus. Réutilisez un brouillon existant.",
                  429,
                );
              draft = {
                id: id("brouillon"),
                ...(revision ? { revisionOf: revision } : {}),
                child: p.child,
                kind,
                version: 1,
                status: "draft",
                created: Date.now(),
                updated: Date.now(),
                payload: p,
                receipts: {},
              };
              if (!p.dry_run) data.drafts.push(draft);
            }
            choosePracticeRotation(draft, data.drafts);
            retainSchoolRule(draft, document, draft.revisionOf && publishedSource(data, draft.child, draft.revisionOf));
            if (!p.dry_run && document?.resumeFor) document.usedForDraft = true;
            if (!edit) delete draft.answerTests;
            if (checks?.length && !p.dry_run) {
              draft.answerTests = previewMissionAnswers(draft,checks).checks.map(({step,expect,outcome})=>({step,expect,outcome}));
            }
            const sample = p.dry_run && !recipeRequest ? previewDraft(draft) : undefined;
            if (sample && sample.mission?.homeworkMode !== 'organize_only') {
              preview = () => practicePreview(sample, draft, data.drafts, previewDraft);
            }
            return {
              ...result(draft, !p.dry_run),
              ...(changed && { changed_sections: changed, ...(draft.feedback && { change_state_after_edit: draft.feedback.state }) }),
              dry_run: !!p.dry_run,
              saved: !p.dry_run,
              ...(isObservatoryMission(p) ? { instructions: p.steps.map(s => s.instruction) } : {}),
              ...(!recipeRequest && 'steps' in p && p.homework_mode !== 'organize_only'
                ? { support_review: reviewMissionMaterials(p as MissionDraft) } : {}),
              ...(!recipeRequest ? { context_review: contextReview(p) } : {}),
              ...(!p.dry_run && !recipeRequest && 'steps' in p && p.homework_mode !== 'organize_only'
                ? { answer_conflicts:draftConflicts(p as MissionDraft) } : {}),
              ...(sample && !recipeRequest ? { practice_review: draftReview(p,practicePlan(p,sample.mission,false,sample.lesson)) } : {}),
              ...(p.dry_run && "stopovers" in p ? { fog_preview: previewLessonRecall(p), role_preview: previewRoleReversal(p) } : {}),
              ...(p.dry_run && "stopovers" in p && p.transcription_id ? {
                coverage_review: coverageReview(p, source(data, p.child, p.transcription_id).data.segments.map(segment => segment.text)),
              } : {}),
              ...(p.dry_run && !recipeRequest && "steps" in p && p.homework_mode !== "organize_only" ? {
                answer_preview: previewMissionAnswers(draft, checks ?? []),
                instruction_preview: p.steps.map((step, index) => ({
                  step: index + 1, kind: step.kind, full: step.instruction, short: step.instruction_short,
                  short_words: words(step.instruction_short), short_word_limit: rules.short_instruction_words,
                  action_in_short: agentInstructionVerb(step.instruction_short),
                  document: (step.support ?? findStudySupport(p.steps, step.support_ref))?.title ?? null,
                  ...(step.review_criteria && { review_criteria: step.review_criteria }),
                })),
              } : {}),
              parent_checks: [
                recipeRequest ? "Rejouer la simulation et vérifier la mesure attendue."
                  : kind === "mission" && p.source_mode === "original" ? "Relire l’énoncé original, ses supports et les réponses."
                  : kind === "lesson" && !p.transcription_id ? (p.subject === "anglais" ? "Relire le cours d’anglais, ses exercices et ses réponses." : "Relire le cours original, ses figures et ses réponses.")
                  : "Relire la transcription et tous les textes.",
                "Vérifier dans la simulation ce qui est corrigé directement et ce qui demande une relecture autorisée.",
              ],
            };
          },
          { cache: !p.dry_run, legacyInputs: recipeRequest ? () => legacyObservatoryInputs(recipeRequest) : undefined },
        );
        // A cached reply from before subject was exposed still describes this exact draft version.
        const context = { ...draftSubjectResult(p), ...pronunciationContextFields(p) };
        if (preview) return { ...saved, ...context, practice_preview:await preview() };
        if (!saved.draft_id) return { ...saved, ...context };
        // An idempotent replay has already been checked against this draft version by once().
        const draft = data.drafts.find(d => d.id === saved.draft_id);
        if (!draft) return saved;
        return { ...saved, ...context, ...await resultWithAvailablePronunciation(data, draft) };
      },
      { write: !p.dry_run },
    );
  }
  if (name === "list_drafts") return listDrafts(input, false);
  if (name === "list_lessons") {
    const query = listLessonsSchema.parse(input);
    await knownChild(query.child);
    return transaction(data => lessonLibrary(data.drafts, query), { write: false });
  }
  if (name === "discard_draft") {
    const p = discardDraftSchema.parse(input);
    return transaction((data) => {
      const d = data.drafts.find((d) => d.id === p.draft_id);
      if (!d) throw new AgentError("Brouillon introuvable.", 404);
      if (d.feedback) throw new AgentError("Ce brouillon fait l’objet d’une demande de modification. Seul le parent peut l’écarter.", 409);
      transitionDraft(data, d, p.version, "discarded");
      return { ...result(d), ...handoff(d) };
    });
  }
  throw new AgentError("Outil inconnu.");
}
// On replay, a different device may already have confirmed the uncertain lines.
function refreshTranscription(data: AgentData, child: string, saved: ReturnType<typeof transcriptionResult>, documentScope?: string) {
  if (!saved.transcription_id) return saved;
  const source = data.transcriptions.find(t => t.child === child && t.id === saved.transcription_id);
  if (!source || (source.resumeFor && source.resumeFor !== documentScope))
    throw new AgentError('Transcription absente ou expirée.');
  return { ...saved, ...transcriptionResult(source) };
}

function transcriptionResult(t: import("./storage").Transcription, saved = true) {
  return {
    ...(saved ? { transcription_id: t.id, revision: t.revision, retained_until: new Date(t.created + SOURCE_TTL).toISOString() } : {}),
    ...transcriptionChecks(t),
  };
}
// Figer le choix au brouillon pour que la prévisualisation, la lecture audio,
// la livraison et la reprise retrouvent le même exemple, même hors connexion.
function choosePracticeRotation(d:Draft, drafts:Draft[]) {
  if (!('steps' in d.payload) || 'observatory' in d.payload || d.payload.homework_mode!=='exercise') return;
  const recent = drafts.filter(other=>other.id!==d.id && other.kind==='mission' && other.child===d.child &&
    (other.status==='draft' || other.status==='published') && other.payload.subject===d.payload.subject &&
    !('observatory' in other.payload)).sort((a,b)=>b.updated-a.updated).slice(0,8);
  if (!recent.length) return;
  const used=new Set(recent.map(other=>(other.delivery?.mission ?? mapMission(other,false,false,true)).flashValidation15s.prompt));
  const initial=mapMission(d,false,false,true);
  if (!initial.flashValidation15s.transferStep || !used.has(initial.flashValidation15s.prompt)) return;
  for(let rotation=1;rotation<=15;rotation++){
    const next=withEngineVariant({...initial,practiceRotation:rotation});
    if (!used.has(next.flashValidation15s.prompt)) {
      d.practiceRotation=rotation;
      return;
    }
  }
}

export function mapMission(
  d: Draft,
  verified: boolean,
  organizeOnly: boolean,
  direct = false,
  reviewed: ReadonlySet<number> = new Set(),
): SlicedHomeworkMission {
  const p = d.payload as MissionDraft | ObservatoryMission;
  const steps = organizeOnly
    ? [
        {
          instruction: "Lis la consigne dans ton cahier.",
          instruction_short: "Lis la consigne.",
        },
        {
          instruction:
            "Prépare ton matériel puis fais le devoir sans aide numérique.",
          instruction_short: "Prépare ton matériel.",
        },
        {
          instruction: "Relis ton travail avec la consigne.",
          instruction_short: "Relis ton travail.",
        },
      ].map((s, i) => ({
        stepNumber: i + 1,
        badgeLabel: String(i + 1),
        actionVerbDetected: "Prépare",
        extractedDataTokens: [],
        unitTrapWarning: null,
        ballparkCheck: null,
        planAHighEnergy: {
          instructionLine: s.instruction,
          preFilledStarter: "",
          expectedUserCompletion: "",
          acceptableSynonyms: [],
          magneticBricks: [],
          secHintInverseQuestion: "Quelle est la prochaine action ?",
        },
        planBBivouac: {
          instructionLine: s.instruction_short,
          preFilledStarter: "",
          expectedUserCompletion: "",
          acceptableSynonyms: [],
          magneticBricks: [],
          secHintInverseQuestion: "Quelle est la prochaine action ?",
        },
        completedLineForNotebook: "",
        initialChildDraftTrace: "",
        stepKind: "check" as const,
        selfCheck: "As-tu terminé cette action ?",
        hintLadder: ["Quelle est la prochaine action ?"],
      }))
    : p.steps.map((s, i) => {
        const support = s.support ?? findStudySupport(p.steps, s.support_ref);
        const checked = verified || (!direct && reviewed.has(i) && s.kind === 'answer');
        const answer =
          checked && s.kind === "answer"
            ? s.answer_forms.map(
                (f) => `${f.value}${f.unit ? ` ${f.unit}` : ""}`,
              )
            : [];
        const plan = {
          instructionLine: s.instruction,
          preFilledStarter: s.starter,
          expectedUserCompletion: answer[0] ?? "",
          acceptableSynonyms:
            checked && s.kind === "answer"
              ? [...answer, ...s.answer_synonyms]
              : [],
          magneticBricks: s.bricks,
          secHintInverseQuestion: s.hints[0],
        };
        return {
          stepNumber: i + 1,
          ...('answer_language' in s && s.answer_language && {answerLanguage:s.answer_language}),
          badgeLabel: String(i + 1),
          actionVerbDetected: agentInstructionVerb(s.instruction) ?? 'Réponds',
          ...(support ? { support } : {}),
          ...(s.visual ? { visual: s.visual } : {}),
          ...(s.required_supports ? { requiredSupports: s.required_supports } : {}),
          ...(s.visual_output ? {visualOutput:s.visual_output} : {}),
          // Never deliver a correction for a closed question without a verified key.
          ...(verified && !direct && s.kind === 'answer' && s.discovery && { discovery: s.discovery }),
          ...(verified && !direct && s.kind === 'answer' && s.transfer && s.revisits && { revisits: s.revisits }),
          ...(s.memory_aid && (verified || s.kind !== 'answer') ? { memoryAid: s.memory_aid } : {}),
          ...(s.notion && { notion: s.notion }),
          extractedDataTokens: s.data_tokens,
          unitTrapWarning: null,
          ballparkCheck: null,
          planAHighEnergy: plan,
          planBBivouac: {
            ...plan,
            instructionLine: safeShort(s.instruction, s.instruction_short),
            preFilledStarter: s.starter_bivouac,
          },
          completedLineForNotebook: s.notebook_line_model,
          initialChildDraftTrace: "",
          ...(checked && !verified && {verifiedHere:true as const}),
          ...(checked && s.kind === 'answer' && s.multiple_results && { verifiedResults: answer }),
          answerUnit: s.kind === "answer" ? s.answer_forms[0]?.unit : undefined,
          ...(!checked && s.kind === 'answer' && !("observatory" in p) && s.answer_policy && {answerPolicy:s.answer_policy}),
          ...(checked && s.kind === 'answer' && !("observatory" in p) && { answerPolicy: answerPolicy(
            s.answer_policy, s.instruction + ' ' + p.statement_for_child, s.answer_forms[0]?.unit ?? '', answer[0] ?? '') }),
          stepKind: s.kind,
          selfCheck: s.self_check,
          ...(s.review_criteria ? { reviewCriteria: s.review_criteria } : {}),
          ...(s.family_prompt && { familyPrompt: s.family_prompt }),
          hintLadder: s.hints,
        };
      });
  const flashValidation15s = finalQuestion(p, verified && !organizeOnly && !direct);
  const mission: SlicedHomeworkMission = {
    missionId: `mission_agent_${d.id}`,
    ...(d.practiceRotation && {practiceRotation:d.practiceRotation}),
    title: p.title,
    // Un devoir de « autre » dont le titre ou l'énoncé nomme la matière (« Espagnol », « EPS ») porte ce nom sur sa fiche.
    subjectLabel:
      (p.subject === "autre"
        ? otherSubjectNamedIn(`${p.title}\n${p.statement_for_child}`)
        : null) ?? draftSubjectLabel(p),
    subjectBridgeColor: p.subject === "autre" ? "GRIS_AUTRE" : lessonColor(p.subject),
    exerciseReference: p.exercise_reference,
    sourceOrigin: "observatory" in p ? "PARENT_OBSERVATORY" : p.source_mode === "original" ? "PARENT_AGENT_ORIGINAL" : "PARENT_AGENT_PHOTO",
    ...("observatory" in p && !organizeOnly ? { observatory: p.observatory } : {}),
    createdAtUtc: new Date(d.created).toISOString(),
    rawStatementText: p.statement_for_child,
    tcliScore: 0,
    detectedActionVerbs: steps.map((s) => s.actionVerbDetected),
    highlightedDataTokens: steps.flatMap((s) => s.extractedDataTokens),
    passion20PercentHook: null,
    steps,
    flashValidation15s,
    prideMoment60s: familyChallenge(steps.length, flashValidation15s),
    homeworkMode: organizeOnly ? "organize_only" : p.homework_mode,
    dueOnIso: p.due_on ?? undefined,
    dueStatus: dueStatus(p.due_on),
    answerMode: verified && !organizeOnly ? "verified_key" : "self_check",
    aidsSource: "agent",
    releaseOnIso: p.release_on ?? localIsoDay(new Date()),
    provenance: direct ? "parent_authorized_agent" : "parent_reviewed_agent",
  };
  return withEngineVariant(mission);
}
export function mapLesson(d: Draft, direct = false): ImportedLesson {
  const p = d.payload as LessonDraft;
  const key = publishedLessonId(d.id);
  const pronunciation = currentPronunciation(d);
  return mappedLesson(p, key, direct, pronunciation);
}
function checkChapterRevision(source: Draft, update: Draft["payload"]) {
  const chapterId = declaredChapterId(source);
  if (chapterId && (!("chapter_title" in update) || update.part?.chapter_id?.toLowerCase() !== chapterId))
    throw new AgentError("Conservez le champ part.chapter_id de la leçon à corriger. Relisez son contenu avec list_drafts.");
}

function publishedSource(data: AgentData, child: string, revision: NonNullable<Draft["revisionOf"]>) {
  const source = data.drafts.find(d => d.id === revision.draft_id && d.kind === "lesson" && d.child === child);
  if (source?.status !== "published" || !source.delivery?.lesson || source.version !== revision.version)
    throw new AgentError("La leçon a changé ou a été retirée. Relisez la publication avec list_drafts.", 409);
  return source;
}
export async function publishDraft(input: unknown, reviewerName?: string) {
  const p = z
    .object({
      draft_id: text(80),
      version: z.number().int().positive(),
      reviewed: z.literal(true),
      verified_steps: z.array(z.number().int().nonnegative()).default([]),
      school_ai_policy: z.enum(["allowed", "forbidden", "unknown"]),
      lesson_local_only: z.literal(true).optional(),
      mission_local_only: z.literal(true).optional(),
    })
    .strict()
    .parse(input);
  return deliverDraft(p, { kind: "parent", reviewerName });
}

const SCREEN_PARTS: Record<string, string> = {
  steps: "Étape", stopovers: "Escale", syllable_puzzles: "Mot à reconstruire", true_or_trap: "Vrai ou piège",
  role_reversal: "Inversion des rôles", objective: "Objectif", coverage: "Ce que la fiche reprend du cours",
};
const SCREEN_FIELDS: Record<string, string> = {
  instruction: "consigne", instruction_short: "consigne courte", hints: "indices", bricks: "morceaux", support: "document",
  support_ref: "document", data_tokens: "données de l’énoncé", answer_forms: "réponse attendue", visual: "activité",
  summary: "résumé", key_point: "phrase à retenir", example: "exemple", memory_hook: "astuce pour retenir",
  fog_question: "question", fog_hint: "indice", fog_distractors: "autres choix", hint_level_2: "indice",
  statement: "phrase", explanation: "explication", what_is_wrong: "erreur expliquée", reveal: "correction",
};
/** Le parent lit ce refus au moment d’envoyer : l’endroit avec les mots de l’écran d’abord, les champs pour Claude à la fin. */
export function publicationRefusal(message: string): string {
  const paths: string[] = [];
  const readable = message.replace(/^([a-z_]+)(?:\[(\d+)\])?(?:\.([a-z_0-9]+))?([\w.[\]]*) [:·] /gmu, (match, part: string, index?: string, field?: string) => {
    if (!Object.hasOwn(SCREEN_PARTS, part)) return match;
    paths.push(match.slice(0, -3));
    return SCREEN_PARTS[part] + (index ? " " + (Number(index) + 1) : "") +
      (field && Object.hasOwn(SCREEN_FIELDS, field) ? ", " + SCREEN_FIELDS[field] : "") + " : ";
  });
  return paths.length ? `${readable} Demandez à Claude de corriger ce brouillon (${paths.join(", ")}).` : message;
}
function checkedForSending<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof AgentError) throw new AgentError(publicationRefusal(error.message), error.status);
    if (error instanceof z.ZodError)
      throw new AgentError(`Cette fiche contient une partie que Précepteur ne peut plus lire. Demandez à Claude de la corriger (${error.issues.map(issue => issue.path.join(".")).join(", ")}).`);
    throw error;
  }
}

/** Same checks for a read-only handoff and a send. No reservation, provider call or grant change. */
async function validatePublication(
  data: AgentData, d: Draft, family: Awaited<ReturnType<typeof familyChildren>>,
  policy: 'allowed' | 'unknown' | 'forbidden', selected: ReadonlySet<number>,
) {
  if ("observatory" in d.payload && policy === "forbidden")
    throw new AgentError("Cet exercice repose sur une expérience animée. Si l’enseignant interdit l’aide d’une IA, gardez-le en brouillon.", 409);
  if (d.kind === "lesson" && policy === "forbidden")
    throw new AgentError(
      "Une leçon ne peut pas être envoyée si l’enseignant interdit l’aide d’une IA. Gardez-la en brouillon.",
      409,
    );
  const recipient = d.child;
  if (!family.some((c) => c.key === recipient))
    throw new AgentError("Cet enfant ne fait plus partie de la famille. Actualisez la page.", 409);
  // Revalidate after profile changes; the original draft may exceed the current writing rules.
  const payload: Draft["payload"] = checkedForSending(() =>
    "observatory" in d.payload ? observatoryMissionSchema.parse(d.payload) : d.kind === "mission"
      ? missionDraftSchema.parse(d.payload)
      : lessonDraftSchema.parse(d.payload));
  if (payload.programme)
    (await import("./programmes/catalogue")).checkProgramme(payload.subject, payload.subject_name, payload.programme);
  checkedForSending(() => validate(data, d.kind, payload, familyNames(family)));
  // Re-run the same check for parent and direct MCP publication, including saved older drafts.
  if ('steps' in payload && !isObservatoryMission(payload) && payload.homework_mode !== 'organize_only' && policy !== 'forbidden') {
    const blocked = reviewMissionMaterials(payload).steps.filter(step => step.issues.length);
    if (blocked.length) throw new AgentError('Des documents sont à compléter avant l’envoi. ' + blocked
      .map(step => 'Étape ' + step.step + ' · ' + step.issues.join(' ')).join(' '), 409);
  }
  for (const id of imageIds("steps" in payload ? payload.steps : payload.stopovers)) await loadStudyImage(id);
  const pronunciation = await locallyAvailablePronunciation(d);
  const pronunciationPending = pronunciationStatus({ ...d, pronunciation })?.remaining;
  if (pronunciationPending?.length)
    throw new AgentError(`Il manque la prononciation de ces mots : ${pronunciationPending.join(", ")}. Avant l’envoi, demandez à Claude de la préparer ou de retirer ces mots du brouillon.`, 409);
  if (isObservatoryMission(payload)) {
    const expected = generateObservatoryMission({ child: payload.child, request_id: payload.request_id, observatory: payload.observatory });
    const measure = payload.steps[1], expectedMeasure = expected.steps[1];
    const key = measure.answer_forms[0], expectedKey = expectedMeasure.answer_forms[0];
    // Two different horizons can give the same number of centres. Check what the family actually read.
    const matchesStatement = payload.statement_for_child === expected.statement_for_child ||
      (payload.observatory.scene === "andromede" && payload.statement_for_child === galaxyStatement(payload.observatory));
    if (!matchesStatement || measure.parent_key !== expectedMeasure.parent_key ||
        key.value !== expectedKey.value || key.unit !== expectedKey.unit) {
      throw new AgentError("L’énoncé ou la réponse attendue ne correspond plus à l’expérience. Préparez une nouvelle version et rejouez-la avant l’envoi.", 409);
    }
  }
  const mission = d.kind === "mission" ? (d.payload as MissionDraft) : null;
  if ([...selected].some(index => mission?.steps[index]?.kind !== "answer"))
    throw new AgentError("Seules les étapes qui ont une réponse à vérifier peuvent être cochées.");
  const verified =
    !!mission && selected.size > 0 &&
    mission.steps.every(
      (s, i) => s.kind !== "answer" || selected.has(i),
    );
  if (selected.size && mission && !isObservatoryMission(payload) && policy !== 'forbidden') {
    const failed = d.answerTests?.find(t => selected.has(t.step-1) && t.expect !== t.outcome);
    if (failed) throw new AgentError('Étape ' + failed.step + ' · Une réponse d’essai n’est pas corrigée comme prévu. Demandez à Claude de revoir la réponse attendue, ou décochez la case de cette étape pour envoyer sans correction automatique.',409);
    const conflict = draftConflicts(mission).find(c=>selected.has(c.step-1));
    if (conflict) throw new AgentError('Étape ' + conflict.step + ' · ' + conflict.message + ' Demandez à Claude de revoir la réponse attendue, ou décochez la case de cette étape pour envoyer sans correction automatique.', 409);
  }
  const revision = d.revisionOf;
  let releaseOn = d.payload.release_on ?? localIsoDay(new Date());
  const target = revision && publishedSource(data, d.child, revision);
  if (target) {
    checkChapterRevision(target, d.payload);
    if (target.review?.school_ai_policy === 'forbidden')
      throw new AgentError("L’enseignant interdit l’aide d’une IA pour la leçon déjà envoyée. Gardez cette mise à jour en brouillon.", 409);
    releaseOn = d.payload.release_on ?? target.delivery!.release_on;
    if (releaseOn > localIsoDay(new Date()) && releaseOn !== target.delivery!.release_on)
      throw new AgentError("Pour une mise à jour, gardez la date de disponibilité de la leçon ou choisissez aujourd’hui.", 409);
    const priorGrant = data.lessonAudio?.find(g => g.draftId === target.id);
    if (priorGrant?.status === "retracted" && pronunciation.length)
      throw new AgentError("L’écoute des mots anglais a été retirée pour cette leçon. Demandez à Claude de retirer aussi ces mots du brouillon.", 409);
  }
  return { target, pronunciation, releaseOn, verified, mission };
}

async function deliverDraft(
  p: { draft_id: string; version: number; verified_steps: number[]; school_ai_policy: "allowed" | "forbidden" | "unknown"; lesson_local_only?: true; mission_local_only?: true },
  authority: { kind: "parent"; reviewerName?: string } | { kind: "direct"; child: string; content: "lesson" | "mission" },
) {
  const family = await familyChildren();
  const delivered = await transaction(async (data) => {
    let d = data.drafts.find(d => d.id === p.draft_id);
    if (authority.kind === "direct") {
      const member = family.find(c => c.key === authority.child);
      // Each kind has its own parent consent: allowing lessons never allows homework.
      const rights = member && publicationRights(data, member);
      if (!member || !rights?.[authority.content === 'lesson' ? 'direct_lesson_publication' : 'direct_mission_publication'] ||
          d?.child !== member.key || d.kind !== authority.content)
        throw new AgentError((authority.content === "lesson"
          ? "L’envoi direct de cette leçon demande l’autorisation du parent pour cet enfant (« Envoi des leçons »)."
          : "L’envoi direct de ce devoir demande l’autorisation du parent pour cet enfant (« Envoi des devoirs ») : celle des leçons ne vaut pas pour les devoirs.") +
          ` Remettre le lien de relecture au parent. Il peut autoriser l’envoi sans relecture dans « Connecter Claude », dans l’Espace Parents${publicationSettingsUrl() ? ` : ${publicationSettingsUrl()}` : ""}.`, 403);
    }
    if (!d || (authority.kind === 'direct' && d.kind === 'lesson' && !(await visibleDrafts(data.drafts, [d], false)).length))
      throw new AgentError("Brouillon introuvable ou expiré.", 404);
    if (p.lesson_local_only && d.kind !== 'lesson') throw new AgentError("Ce choix est réservé aux leçons.");
    if (p.mission_local_only && d.kind !== 'mission') throw new AgentError("Ce choix est réservé aux devoirs.");
    if (d.version !== p.version)
      throw new AgentError(
        "Ce brouillon a changé. Rechargez et relisez la nouvelle version.",
        409,
      );
    if (d.feedback && authority.kind === 'direct')
      throw new AgentError("Cette fiche attend une décision du parent. Donnez-lui le lien de relecture.", 409);
    if (d.feedback?.state === 'requested')
      throw new AgentError("La modification demandée reste en attente. Relisez la fiche ou annulez la demande avant l’envoi.", 409);
    if (d.appliedTo) return resultWithAvailablePronunciation(data, publishedSource(data, d.child, d.appliedTo));
    const effective = schoolPolicy(d, p.school_ai_policy);
    if (effective !== p.school_ai_policy) p = { ...p, school_ai_policy: effective, verified_steps: [] };
    const selected = new Set(p.verified_steps);
    if (d.status === "published") {
      const review = d.review;
      const recorded = new Set(review?.verified_steps);
      if (authority.kind === "direct") {
        if (p.school_ai_policy === 'forbidden' && review?.school_ai_policy !== 'forbidden')
          throw new AgentError("Ce devoir est déjà envoyé. Demandez au parent de retirer l’aide pour ce devoir.", 409);
        return resultWithAvailablePronunciation(data, d);
      }
      if (review?.school_ai_policy === p.school_ai_policy &&
          recorded.size === selected.size && [...selected].every(index => recorded.has(index))) {
        return resultWithAvailablePronunciation(data, d);
      }
      throw new AgentError("Ce contenu a déjà été envoyé. Actualisez la page pour voir ce qui a été enregistré.", 409);
    }
    if (d.status !== "draft")
      throw new AgentError("Ce brouillon ne peut plus être envoyé.", 409);
    const { target, pronunciation, releaseOn, verified, mission } = await validatePublication(data, d, family, p.school_ai_policy, selected);
    clearFeedback(d);
    const correction = p.lesson_local_only || p.mission_local_only ? 'unknown' : draftCorrectionDefault(data, d, family);
    if (target) {
      const priorGrant = data.lessonAudio?.find(g => g.draftId === target.id);
      if (priorGrant?.status === "published") {
        if (pronunciation.length) data.lessonAudio = data.lessonAudio?.filter(g => g !== priorGrant);
        else retractLessonAudioGrant(data, target.id, target.version);
      }
      const delta = comparePair(data.drafts, target, d);
      target.firstPublishedAt = firstPublication(target);
      target.lastRevision = {
        from_version: target.version, release_changed: delta.dates.length > 0,
        sections: delta.changes.map(c => c.area + ' · ' + c.details.join(', ')),
      };
      target.version++;
      const { revision_of, replaces_draft_id, expected_version, ...publishedLesson } = d.payload as LessonDraft;
      target.payload = publishedLesson;
      target.schoolRule = d.schoolRule;
      target.schoolEvidence = d.schoolEvidence;
      target.pronunciation = pronunciation;
      target.receipts = {};
      d.status = "discarded";
      d.updated = Date.now();
      d.appliedTo = { draft_id: target.id, version: target.version };
      d = target;
    }
    d.delivery = {
      id: d.id,
      version: d.version,
      child: d.child,
      kind: d.kind,
      status: "published",
      release_on: releaseOn,
      ...(d.kind === "mission"
        ? {
            mission: mapMission(
              d,
              verified,
              p.school_ai_policy === "forbidden" ||
                mission?.homework_mode === "organize_only",
              authority.kind === "direct", selected,
            ),
          }
        : { lesson: { ...mapLesson(d, authority.kind === "direct"), ...(target ? { contentRevision: d.version } : {}) } }),
    };
    const sentMission = d.delivery.mission;
    const reviewable = d.kind === 'lesson' || sentMission?.steps.some(step => canReview(sentMission, step) || paperTask(sentMission, step));
    d.review = {
      ...(authority.kind === "direct" ? { direct: true } : authority.reviewerName ? { reviewedBy: authority.reviewerName } : {}),
      school_ai_policy: p.school_ai_policy,
      ...(correction && reviewable && p.school_ai_policy !== 'forbidden' && { correctionPolicy: correction }),
      verified_steps: [...selected].sort((a, b) => a - b),
      at: Date.now(),
    };
    if (!target) d.firstPublishedAt = d.review.at;
    d.status = "published";
    d.updated = Date.now();
    recordLessonAudioGrant(data, d);
    updateImageGrant(data,d);
    return { ...result(d), ...handoff(d) };
  });
  // Les voix ElevenLabs des phrases publiées se préparent en tâche de fond : la publication ne les attend pas.
  scheduleContentVoices();
  return delivered;
}
