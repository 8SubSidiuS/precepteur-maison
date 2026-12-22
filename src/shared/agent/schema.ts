import { familyPrompt } from './family-prompt';
import { discoverySchema, revisitsSchema } from './discovery';
import { checkLessonSequences, checkSequence, revealsSolution } from './discovery-checks';
import { requiredSupports } from '@/shared/agent/material-types';
import { systemOfUnit } from '../../engines/numbers/units';
import { answerPolicySchema } from './answer-policy';
import { programmeReference } from "./programme";
import {
  acceptsSubjectName, collegeSubjects, coreColors, customSubjectNames, lessonColor,
  MAX_DRAFT_SUBJECT_NAME_LENGTH, needsSubjectName, subjectLabels, subjectNamesAllowed,
} from "./college-subjects";
import { acceptsCover, subjectFromColor } from "../lesson-covers";
import { feedbackSchema, notionSchema, transferSchema } from './practice';
import { memoryAidSchema } from './memory-aid';
import { lessonVisualSchema } from '@/engines/lesson-visual/recipe';
import { ENGLISH_AUDIO_MAX_WORD_LENGTH, ENGLISH_AUDIO_WORD_PATTERN } from "./english-pronunciation";
/** Contrats réseau communs : aucune donnée clinique, aucun code exécutable. */
import { z } from "zod";
import { observatoryRecipeSchema } from "@/engines/cosmos/exerciseRecipe";
import { agentPuzzleReconstructsWord, normalizeAgentLessonAnswer, usesStrictAgentNotation } from "./notation";
import {
  SubjectBridgeColorSchema,
  SlicedHomeworkMissionSchema,
  reviewCriteriaSchema,
} from "@/ai/schemas/monoconsigne.schema";

import { text } from "./plain-text";
import { findStudySupport, studySupportSchema, type StudySupportSource } from "./study-support";
export { text } from "./plain-text";

export const lessonSubject = z.enum(collegeSubjects);
export const subject = z.enum([...collegeSubjects, "autre"]);
export const missionSubject = subject;
export const childKey = z.string().regex(/^(?:default|dest-[a-z0-9]{6,40})$/);
export const listLessonsSchema = z.object({
  child: childKey.describe("Clé de l’enfant donnée par list_children."),
  shelf: z.enum(["active", "completed", "archived", "all"]).default("active")
    .describe("active pour la liste initiale, completed pour les terminées, archived pour les archives, all pour tout le cartable."),
  limit: z.number().int().min(1).max(100).default(50)
    .describe("Maximum de fiches. La page peut être plus courte pour garder un chapitre entier. Suivre next_cursor tant qu’il est présent."),
  cursor: z.number().int().nonnegative().optional(),
}).strict();
export const listSubjectsSchema = z.object({
  child: childKey.describe("Clé de l’enfant donnée par list_children."),
  kind: z.enum(["lesson", "mission"]).describe("lesson pour une leçon, mission pour un devoir."),
}).strict();
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const date = new Date(`${v}T12:00:00Z`);
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === v;
  }, "Date réelle attendue (AAAA-MM-JJ).");
const optionalText = (max: number) => text(max).nullable().optional();
export const discardDraftSchema = z.object({ draft_id: text(80), version: z.number().int().positive() }).strict();
export const listDraftsSchema = z.object({
  kind: z.enum(["mission", "lesson"]).optional().describe("Limiter l’historique aux devoirs ou aux leçons."),
  subject: subject.optional().describe("Matière issue de list_subjects."),
  change_request: z.enum(['requested', 'review']).optional().describe("Brouillons à modifier sur demande du parent (requested) ou modifiés et en attente de relecture (review)."),
  updated_since: day.optional().describe("Date incluse. Retrouver les fiches modifiées ou ayant reçu un accusé depuis ce jour, y compris les retraits encore conservés."),
  query: text(100).optional().describe("Mots du titre, de la matière, de la référence, de l’objectif ou des notions. Accents et casse ignorés."),
  child: text(80).optional(),
  draft_id: text(80).optional(),
  status: z.enum(["draft", "published", "retracted", "discarded"]).optional(),
  limit: z.number().int().min(1).max(20).default(20),
  cursor: text(80).optional(),
}).strict().refine(value => !value.draft_id || !value.cursor, {
  path: ["cursor"], message: "Pour ouvrir un brouillon précis, donnez son draft_id seul ou avec ses filtres.",
}).meta({ not: { required: ["draft_id", "cursor"] } });
export const profileSchema = z
  .object({
    child: childKey,
    age_band: z.enum(["explorateur", "aventurier", "pilote"]),
    grade: text(12),
    subjects: z.array(subject).min(1).max(subject.options.length),
    passions: z
      .array(z.object({ label: text(40), nuance: text(100) }).strict())
      .max(5)
      .default([]),
  })
  .strict();
export const transcriptionSchema = z
  .object({
    request_id: z.string().uuid(),
    child: childKey,
    dry_run: z.boolean().optional(),
    images_count: z.number().int().min(1).max(20),
    document_type: z.enum([
      "exercise",
      "lesson",
      "exam_announcement",
      "word_list",
      "poem",
      "reading_text",
      "agenda",
      "other",
    ]),
    subject_guess: subject.describe("Première estimation à la lecture du document. Le choix final se fait dans le champ subject du brouillon."),
    segments: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
            image_index: z.number().int().min(1).max(20),
            text: text(600),
            status: z.enum(["sure", "doubtful", "illegible"]),
            school_restriction: z.enum(['forbidden','conditional']).optional().describe(
              "Isoler la règle de l’enseignant dans son propre segment, avec ses mots exacts. Signaler toute interdiction de correction ou condition, même si le résumé l’omet. Ne confère jamais une autorisation."),
            alternatives: z.array(text(600)).max(4).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    teacher_marks_present: z.boolean(),
    child_answer_seen: z.boolean(),
    third_party_names_seen: z.boolean(),
    notes: optionalText(400),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (new Set(v.segments.map((s) => s.id)).size !== v.segments.length)
      ctx.addIssue({
        code: "custom",
        message: "Les identifiants de segment doivent être uniques.",
      });
    if (v.segments.some((s) => s.image_index > v.images_count))
      ctx.addIssue({
        code: "custom",
        message: "Le numéro de page dépasse images_count.",
      });
    if (new Set(v.segments.map((s) => s.image_index)).size !== v.images_count)
      ctx.addIssue({
        code: "custom",
        path: ["segments"],
        message:
          "Chaque image déclarée doit avoir au moins un segment transcrit ou signalé illisible.",
      });
  });
export const confirmationSchema = z
  .object({
    request_id: z.string().uuid(),
    child: childKey,
    transcription_id: text(80),
    expected_revision: z.number().int().positive().optional().describe("Révision de la transcription relue avec resume_transcription. En cas de conflit, reprendre les questions à jour."),
    confirmations: z
      .array(
        z.object({ segment_id: text(40), chosen_text: text(600) }).strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()
  .refine(
    (v) =>
      new Set(v.confirmations.map((c) => c.segment_id)).size ===
      v.confirmations.length,
    "Un segment ne peut être confirmé qu’une fois par appel.",
  );
const common = {
  programme: programmeReference.optional().describe("Pour un contenu scolaire, rattacher la séance à une page du programme avec get_curriculum."),
  request_id: z.string().uuid(),
  dry_run: z.boolean().optional(),
  child: childKey,
  transcription_id: text(80),
  replaces_draft_id: optionalText(80),
  expected_version: z.number().int().positive().optional(),
  subject: missionSubject.describe("Choisir la matière du devoir parmi les identifiants retournés par list_subjects pour cet enfant et kind mission."),
  release_on: day.optional(),
};
function revisionFields(
  value: { replaces_draft_id?: string | null; expected_version?: number },
  ctx: z.RefinementCtx,
) {
  if (!!value.replaces_draft_id !== (value.expected_version !== undefined))
    ctx.addIssue({
      code: "custom",
      path: [
        value.replaces_draft_id ? "expected_version" : "replaces_draft_id",
      ],
      message:
        "Une révision exige ensemble replaces_draft_id et expected_version. Retirez expected_version pour créer un nouveau brouillon.",
    });
}
// superRefine checks the pair at runtime. Expose the same condition in tools/list, including null for a creation.
const revisionJsonSchema = {
  if: { required: ["replaces_draft_id"], properties: { replaces_draft_id: { type: "string" } } },
  then: { required: ["expected_version"] },
  else: { not: { required: ["expected_version"] } },
};
// Claude Code can omit tools with a root allOf. Both drafts require subject, so a
// draft-7 schema dependency applies these same object-wide conditions to every valid draft.
function draftContract(conditions: object[]) {
  return { ...revisionJsonSchema, dependencies: { subject: { allOf: conditions } } };
}
const subjectNameConditions = [
  { if: { anyOf: [
    { properties: { subject: { enum: [...customSubjectNames] } } },
    { required: ["programme"], properties: { subject: { const: "cultures_europeennes" } } },
  ] },
    then: { required: ["subject_name"] } },
  { if: { properties: { subject: { not: { enum: [...subjectNamesAllowed] } } } },
    then: { not: { required: ["subject_name"] } } },
];
function checkSubjectName(value: { subject: string; subject_name?: string; programme?: object }, ctx: z.RefinementCtx) {
  const required = needsSubjectName(value.subject) || (value.subject === "cultures_europeennes" && value.programme);
  if (value.subject_name && !acceptsSubjectName(value.subject))
    ctx.addIssue({ code: "custom", path: ["subject_name"], message: "Le nom est réservé aux matières et aux enseignements à nommer." });
  if (!value.subject_name && required)
    ctx.addIssue({ code: "custom", path: ["subject_name"], message: "Indiquez la langue ou le nom de l’enseignement." });
}
function missionDatesAndRevision(
  value: Parameters<typeof revisionFields>[0] & { release_on?: string; due_on?: string | null },
  ctx: z.RefinementCtx,
) {
  revisionFields(value, ctx);
  if (value.release_on && value.due_on && value.due_on < value.release_on)
    ctx.addIssue({ code: "custom", path: ["due_on"], message: "La date à rendre ne peut pas être avant le jour où l’enfant voit le devoir." });
}
const supportRef = text(80).describe("Titre principal exact d’un support joint à ce brouillon. Son contexte, son lexique et son éventuel second document seront affichés ici.");

function checkSupportRef(sources: StudySupportSource[], title: string | undefined, path: (string | number)[], ctx: z.RefinementCtx) {
  if (title && !findStudySupport(sources, title)) ctx.addIssue({
    code: "custom", path, message: "Le titre doit désigner un seul support de ce brouillon. Vérifiez le titre principal et les doublons.",
  });
}

export const missionDraftSchema = z
  .object({
    ...common,
    due_on: day.nullable().optional(),
    subject_name: text(MAX_DRAFT_SUBJECT_NAME_LENGTH).optional().describe("Nom de la langue ou de l’enseignement. Pour cultures_europeennes, préciser la langue si une référence au programme est jointe."),
    source_mode: z.enum(["document", "original"]).optional().describe("original pour inventer un devoir autonome sans fiche. Une fiche exige sa transcription confirmée."),
    transcription_id: common.transcription_id.optional(),
    title: text(46),
    exercise_reference: text(24),
    statement_for_child: text(6000),
    answer_checks: z.array(z.object({
      step: z.number().int().min(1).max(5).describe("Numéro de l’étape à partir de 1."),
      answer: text(240).describe("Réponse fictive à essayer."),
      expect: z.enum(["recognized", "unrecognized", "self_review"]),
    }).strict()).min(1).max(12).optional().describe("Renvoyer ces essais lors de l’enregistrement. Seuls les verdicts sont conservés par version. Une divergence suspend la correction automatique. Comparer des formulations plausibles à la clé telle qu’elle fonctionnerait après vérification par le parent. self_review désigne une réponse personnelle sans verdict."),
    homework_mode: z
      .enum(["exercise", "writing_plan", "reading_questions", "organize_only"])
      .default("exercise"),
    steps: z
      .array(
        z
          .object({
            visual: lessonVisualSchema.optional(),
            required_supports: requiredSupports.optional(),
            visual_output: z.enum(['practice','submit','paper']).optional().describe("practice pour manipuler librement, submit pour joindre le cercle réellement tracé au compas au PDF, paper pour une production séparée sur papier."),
            support: studySupportSchema.optional(),
            support_ref: supportRef.optional(),
            discovery: discoverySchema.optional(),
            revisits: revisitsSchema.optional(),
            memory_aid: memoryAidSchema.optional(),
            notion: notionSchema.optional(),
            transfer: transferSchema.optional(),
            kind: z.enum(["answer", "plan_question", "check"]),
            instruction: text(180).describe(
              "Pour la correction après l’exercice, écrire si possible une consigne compréhensible seule, sans prénom ni identifiant. Inclure les données indispensables au raisonnement. Une seule action concrète par étape, en phrase courte (instruction_words du palier au plus). Jamais deux actions enchaînées (« Mesure X puis trace Y »). Traduire immédiatement tout code, symbole ou unité.",
            ),
            answer_language: z.enum(['fr','en']).optional().describe("Langue de la réponse attendue à l’oral. Peut différer de la consigne."),
            instruction_short: text(140).describe(
              "Même tâche en une consigne courte pour le mode Bivouac (short_instruction_words au plus). Conserver les repères nécessaires, le point de comparaison et la justification demandée.",
            ),
            starter: z.string().max(140),
            starter_bivouac: z.string().max(140),
            data_tokens: z.array(text(40)).max(3),
            bricks: z.array(text(50)).max(5),
            family_prompt: familyPrompt.optional(),
            hints: z.array(text(180)).length(3).describe(
              "Trois indices progressifs courts (hint_words au plus), du concret visuel vers la méthode, sans jamais donner la réponse.",
            ),
            review_criteria: reviewCriteriaSchema.optional().describe("Réponse ouverte sur plan_question uniquement, sans answer_forms ni answer_synonyms. Deux à quatre critères consultables avant d’écrire, puis affichés à la relecture. Indiquer le geste ou la preuve attendue, en laissant l’enfant choisir et justifier sa réponse."),
            self_check: text(180).describe(
              "Question courte et concrète permettant à l’enfant de vérifier seul son essai.",
            ),
            answer_policy: answerPolicySchema.optional().describe("spelling pour les accents, meaning pour le sens, exact pour une graphie imposée, required_unit pour une unité imposée, equivalent_units pour des mesures métriques équivalentes."),
            multiple_results: z.boolean().optional().describe("Seulement si plusieurs résultats numériques différents sont justes. Déclarer chacun dans answer_forms."),
            answer_forms: z
              .array(
                z
                  .object({ value: text(100), unit: z.string().max(20) })
                  .strict(),
              )
              .max(12),
            answer_synonyms: z.array(text(120)).max(12).default([]),
            parent_key: text(300),
            notebook_line_model: text(180),
          })
          .strict().meta({
            not: { required: ["support", "support_ref"] },
            if: { required: ["review_criteria"] },
            then: { properties: { kind: { const: "plan_question" }, answer_forms: { maxItems: 0 }, answer_synonyms: { maxItems: 0 } } },
          }),
      )
      .min(1)
      .max(5),
    parent_coaching: z.array(text(180)).max(3).default([]),
  })
  .strict()
  .superRefine((m, ctx) => {
    missionDatesAndRevision(m, ctx);
    if (m.answer_checks) {
      m.answer_checks.forEach((trial, i) => {
        const step = m.steps[trial.step - 1];
        if (!step || step.kind === "check" || m.homework_mode === "organize_only")
          ctx.addIssue({ code: "custom", path: ["answer_checks", i, "step"], message: "Choisissez une étape existante qui demande une réponse écrite." });
      });
    }
    m.steps.forEach((step, i) => {
      if (step.discovery || step.revisits) {
        const questions = m.steps.flatMap(s => [s.instruction, s.instruction_short, ...(s.transfer ? [s.transfer.question] : [])]);
        checkSequence(step, questions, ctx, ['steps', i]);
        if (!step.answer_forms.length)
          ctx.addIssue({code:'custom',path:['steps',i,'answer_forms'],message:'Associer la découverte et les rappels à un corrigé que le parent pourra vérifier.'});
      }
      if (step.discovery && revealsSolution(step.discovery, m.steps.flatMap(s=>[
        ...s.answer_forms.map(a=>(a.value+' '+a.unit).trim()), ...s.answer_synonyms, ...(s.transfer ? [s.transfer.answer] : []),
      ])))
        ctx.addIssue({code:'custom',path:['steps',i,'discovery'],message:'La découverte reprend une solution. Choisir d’autres données et un autre exemple.'});
      if (step.discovery && (step.kind !== 'answer' || m.homework_mode === 'organize_only' || m.steps.findIndex(s=>s.discovery) !== i))
        ctx.addIssue({ code:'custom', path:['steps',i,'discovery'], message:'Une seule découverte, sur une étape answer avec corrigé vérifié.' });
      if (step.revisits && !step.transfer)
        ctx.addIssue({ code:'custom', path:['steps',i,'revisits'], message:'Associer les rappels au défi transfer du devoir.' });
      if (step.answer_policy && (step.kind !== 'answer' || m.homework_mode === 'organize_only' ||
          (['required_unit','equivalent_units'].includes(step.answer_policy) &&
           (!step.answer_forms[0]?.unit || step.answer_forms.some(f=>f.unit !== step.answer_forms[0].unit) ||
            (step.answer_policy === 'equivalent_units' && !systemOfUnit(step.answer_forms[0].unit))))))
        ctx.addIssue({code:'custom',path:['steps',i,'answer_policy'],message:'Précisez la règle sur une réponse vérifiée et une même unité de référence pour une mesure. Les conversions concernent les longueurs, aires, masses et contenances.'});
      if (step.visual_output && (!step.visual || (step.visual_output === 'submit' &&
          (step.visual.kind !== 'plane_geometry' || !step.visual.construction)))) {
        ctx.addIssue({code:'custom',path:['steps',i,'visual_output'],message:'Joignez une figure. Le rendu numérique submit nécessite une construction au compas.'});
      }
      if (step.transfer && (!step.notion || step.kind !== 'answer' || m.homework_mode === 'organize_only' ||
          m.steps.findIndex(s => s.transfer) !== i || step.instruction.trim() === step.transfer.question.trim()))
        ctx.addIssue({ code: 'custom', path: ['steps', i, 'transfer'],
          message: 'Un seul défi, dans un autre contexte, sur une étape answer avec une notion et un corrigé à vérifier.' });
      if (step.review_criteria && (step.kind !== "plan_question" || step.answer_forms.length || step.answer_synonyms.length))
        ctx.addIssue({ code: "custom", path: ["steps", i, "review_criteria"], message: "Une réponse ouverte utilise plan_question et des listes de réponses et de synonymes vides." });
      if (step.support && step.support_ref) ctx.addIssue({ code: "custom", path: ["steps", i, "support_ref"],
        message: "Choisissez support pour joindre un document ou support_ref pour en réutiliser un." });
      else checkSupportRef(m.steps, step.support_ref, ["steps", i, "support_ref"], ctx);
    });
    if (m.source_mode === "original" && m.transcription_id)
      ctx.addIssue({ code: "custom", path: ["transcription_id"], message: "Omettez la transcription pour un devoir original." });
    if (m.source_mode !== "original" && !m.transcription_id)
      ctx.addIssue({ code: "custom", path: ["transcription_id"], message: "Indiquez la transcription confirmée de la fiche ou choisissez source_mode original pour inventer un devoir." });
    checkSubjectName(m, ctx);
  }).meta(draftContract([
    { if: { required: ["answer_checks"] }, then: { properties: {
      homework_mode: { not: { const: "organize_only" } },
    } } },
    { if: { required: ["source_mode"], properties: { source_mode: { const: "original" } } },
      then: { not: { required: ["transcription_id"] } }, else: { required: ["transcription_id"] } },
    ...subjectNameConditions,
  ]));
// Only the generated exercise endpoint accepts a simulation as its source.
const observatoryRequestFields = {
  request_id: common.request_id, child: childKey, dry_run: common.dry_run,
  release_on: common.release_on, due_on: missionDraftSchema.shape.due_on,
  replaces_draft_id: common.replaces_draft_id, expected_version: common.expected_version,
  observatory: observatoryRecipeSchema,
};
export const observatoryDraftRequestSchema = z.object(observatoryRequestFields).strict()
  .superRefine(missionDatesAndRevision).meta(revisionJsonSchema);
const missionStep = missionDraftSchema.shape.steps.element.extend({ discovery: z.never().optional(), revisits: z.never().optional(), answer_policy:z.never().optional(), notion: z.never().optional(), transfer: z.never().optional(), memory_aid: z.never().optional(), visual: z.never().optional(), visual_output: z.never().optional(), required_supports: z.never().optional(), review_criteria: z.never().optional(), support: z.never().optional(), support_ref: z.never().optional() });
const openObservationStep = missionStep.extend({
  kind: z.literal("plan_question"), answer_forms: missionStep.shape.answer_forms.max(0),
});
const measurementStep = missionStep.extend({
  kind: z.literal("answer"), answer_forms: missionStep.shape.answer_forms.length(1),
  answer_synonyms: z.array(z.string()).max(0).default([]),
});
export const observatoryMissionSchema = z.object({
  ...missionDraftSchema.shape, ...observatoryRequestFields, answer_checks: z.never().optional(), transcription_id: z.never().optional(),
  source_mode: z.never().optional(), subject_name: z.never().optional(),
  subject: z.literal("physique_chimie"), homework_mode: z.literal("exercise"),
  steps: z.tuple([openObservationStep, measurementStep, openObservationStep]),
}).strict().superRefine(missionDatesAndRevision);
export type ObservatoryDraftRequest = z.infer<typeof observatoryDraftRequestSchema>;
export type ObservatoryMission = z.infer<typeof observatoryMissionSchema>;
export const MAX_LESSON_PRONUNCIATION_WORDS = 6;
const pronunciationWord = z.string().min(1).max(ENGLISH_AUDIO_MAX_WORD_LENGTH)
  .regex(ENGLISH_AUDIO_WORD_PATTERN, "Indiquez un mot ou une courte expression anglaise. Séparez les mots par un espace et gardez les apostrophes ou traits d’union internes.");
const lessonPronunciationClip = z.object({
  word: pronunciationWord,
  clipId: z.string().regex(/^[a-f0-9]{64}$/u),
}).strict();

export const generateLessonPronunciationSchema = z.object({
  draft_id: text(80),
  expected_version: z.number().int().positive(),
  repair_published: z.boolean().optional().describe("Seulement sur demande explicite du parent : restaure les MP3 manquants du cours envoyé, avec leurs identifiants d’origine."),
}).strict();

export const publishLessonSchema = z.object({
  child: childKey, draft_id: text(80), expected_version: z.number().int().positive(),
}).strict();

export const publishMissionSchema = z.object({
  child: childKey, draft_id: text(80), expected_version: z.number().int().positive(),
  school_ai_policy: z.literal('forbidden').optional().describe("Si l’enseignant interdit l’IA, publier uniquement l’organisation du travail. Le MCP ne peut jamais autoriser Codex."),
}).strict();

export const lessonRevisionSchema = z.object({ draft_id: text(80), version: z.number().int().positive() }).strict();

export const lessonDraftSchema = z
  .object({
    ...common,
    revision_of: lessonRevisionSchema.optional()
      .describe("Pour mettre à jour une leçon publiée : référence lue avec list_drafts. La fiche et son lien seront conservés."),
    subject: lessonSubject.describe("Choisir la matière enseignée parmi les identifiants retournés par list_subjects pour cet enfant et kind lesson. Pour les schémas électriques, choisir physique_chimie."),
    subject_name: text(MAX_DRAFT_SUBJECT_NAME_LENGTH).optional().describe("Nom de la langue ou de l’enseignement. Pour cultures_europeennes, préciser la langue si une référence au programme est jointe."),
    cover_theme: text(60).optional().describe("Identifiant d’une couverture de cette matière dans list_subjects. Choisir selon la notion enseignée, même pour un titre imagé."),
    source_mode: z.enum(["document", "original"]).optional().describe("original pour créer une leçon dans la matière choisie. document pour reprendre une fiche confirmée."),
    transcription_id: common.transcription_id.optional()
      .describe("Identifiant de la transcription confirmée du document. À omettre pour une création originale."),
    pronunciation_words: z.array(pronunciationWord).min(1).max(MAX_LESSON_PRONUNCIATION_WORDS).optional()
      .describe("Anglais seul. Liste de mots ou d’extraits exacts du cours, dans l’ordre souhaité. Six entrées de 40 caractères au plus. La création ne lance pas la génération."),
    chapter_title: text(60),
    objective: text(200).optional().describe(
      "Obligatoire pour une nouvelle leçon. Ce que l’enfant saura dire ou faire à la fin, en une phrase de 20 mots au plus qui commence par un verbe (« Expliquer pourquoi… », « Reconnaître… »). Affichée en tête de la fiche : l’enfant sait où il va avant de commencer.",
    ),
    part: z.object({
      number: z.number().int().min(1).max(4),
      total: z.number().int().min(2).max(4),
      chapter_id: z.string().uuid().optional().describe("Même UUID pour toutes les parties et corrections de ce chapitre. Utiliser un nouvel UUID pour un autre chapitre, même homonyme."),
    }).strict().optional().describe(
      "Pour un cours trop long pour 4 escales : une leçon par partie, chacune de 3 ou 4 escales, avec le même chapter_title. number est la partie de ce brouillon, total le nombre de parties. Donner à chaque partie son propre objective et un cover_theme qui illustre sa propre notion : l’application affiche « Partie n sur total » et donne des images différentes aux parties d’un chapitre.",
    ),
    coverage: z.array(z.object({
      item: text(120).describe("Un élément du cours source repris mot pour mot : un mot de vocabulaire, une date, un nom, une formule ou le cœur d’une définition."),
      stopover: z.number().int().min(1).max(4).describe("Numéro de l’escale (1 à 4) dont le titre, key_point, summary, example ou memory_hook contient cet élément."),
    }).strict()).min(1).max(40).optional().describe(
      "Obligatoire pour une leçon tirée d’un document (transcription_id). La liste de tout ce que le cours source demande de savoir, avec l’escale qui le reprend. Le serveur vérifie que chaque élément figure dans son escale ; en dry_run, coverage_review liste les lignes de la transcription qu’aucun élément ne reprend.",
    ),
    mode: z.enum(["map", "vocabulary"]).default("map"),
    stopovers: z
      .array(
        z
          .object({
            title: text(40),
            family_prompt: familyPrompt.optional(),
            key_point: text(300).optional().describe(
              "Obligatoire pour une nouvelle leçon. La phrase « À retenir » de l’escale : la définition, la règle, la date ou le fait exact que le contrôle attend, dans les mots du professeur pour une leçon tirée d’un document (key_point_words du palier au plus). L’enfant l’apprend par cœur.",
            ),
            example: text(300).optional().describe(
              "Un exemple concret, un cas tiré de la vie de l’enfant ou un contre-exemple qui montre la phrase à retenir en action (30 mots au plus). C’est ce que le cahier n’a souvent pas.",
            ),
            memory_hook: text(240).optional().describe(
              "Une astuce pour retenir (25 mots au plus) : une image mentale, une famille de mots, un moyen mnémotechnique ou un geste. Seulement si elle aide vraiment ; jamais une blague qui détourne de la notion.",
            ),
            summary: text(400).describe(
              "Synthèse limpide de l’escale en 2 à 4 phrases courtes aérées (18 mots au plus par phrase, summary_words du palier au plus : 45 à 55 mots). Partir du concret observé avant le mot savant, expliquer le vrai pourquoi, et traduire immédiatement tout code ou symbole (ex. la pile (G), 4e millénaire av. J.-C. (IVe : de -4000 à -3001)).",
            ),
            support: studySupportSchema.optional(),
            visual: lessonVisualSchema.optional(),
            discovery: discoverySchema.optional(),
            revisits: revisitsSchema.optional(),
            memory_aid: memoryAidSchema.optional(),
            notion: notionSchema.optional(),
            fog_feedback: z.array(feedbackSchema).min(1).max(3).optional().describe('Un indice par distracteur, exactement dans l’ordre de fog_distractors.'),
            fog_keywords: z.array(text(40)).min(1).max(3),
            fog_evidence: text(300).optional().describe("Pour une question de compréhension, citer le passage exact de summary, key_point ou example qui justifie la réponse. Réservé à la relecture."),
            fog_question: text(180).describe(
              "Une seule question courte et directe (18 mots au plus), sans double consigne ni symbole non traduit.",
            ),
            question_language: z.enum(['fr','en']).optional().describe("Langue d’une question entièrement en français ou en anglais. Omettre pour une consigne bilingue."),
            answer_language: z.enum(['fr','en']).optional().describe("Langue des choix et de la réponse dictée, indépendante de la question. Pour du vocabulaire anglais, utiliser en."),
            fog_answer: z.union([text(100), z.array(text(100)).min(2).max(4)])
              .describe('Une chaîne pour une seule réponse juste, ou une liste de réponses toutes requises pour un choix multiple. Pas des variantes équivalentes.'),
            fog_distractors: z.array(text(100)).min(1).max(3),
            fog_hint: text(180),
          })
          .strict()
          .refine(s => !s.fog_feedback || s.fog_feedback.length === s.fog_distractors.length,
            { message: 'Indiquer un indice pour chaque distracteur.' })
          .refine(s => Array.isArray(s.fog_answer) || s.fog_distractors.length >= 2,
            { message: 'Une question à réponse unique exige au moins deux distracteurs.' }),
      )
      .min(3)
      .max(4),
    true_or_trap: z
      .array(
        z
          .object({
            memory_aid: memoryAidSchema.optional(),
            stopover_number: z.number().int().min(1).max(4).optional().describe("Numéro de l’escale qui travaille la même notion, à partir de 1. Omettre si le lien est incertain."),
            statement: text(240).describe("Affirmation courte d’une seule idée (22 mots au plus), sans piège de double négation."),
            support_ref: supportRef.optional(),
            verdict: z.enum(["true", "trap"]),
            explanation: text(300).describe("Explication concrète en 1 à 3 phrases courtes (40 mots au plus) montrant pourquoi c’est vrai ou où est le piège."),
          })
          .strict(),
      )
      .length(5),
    role_reversal: z
      .object({
        memory_aid: memoryAidSchema.optional(),
        wrong_claim: text(250),
        support_ref: supportRef.optional(),
        what_is_wrong: text(300),
        correction_keywords: z.array(text(40)).min(1).max(4),
        accepted_corrections: z.array(text(300)).min(1).max(5).optional(),
        victory_reply: text(250),
        hint_level_2: text(180),
        reveal: text(300),
      })
      .strict(),
    syllable_puzzles: z
      .array(
        z
          .object({
            word: text(40),
            meaning_fr: text(100),
            phonetic_hint: text(180),
            bricks: z.array(text(30)).min(2).max(5),
          })
          .strict(),
      )
      .max(6)
      .default([]),
  })
  .strict()
  .superRefine((lesson, ctx) => {
    revisionFields(lesson, ctx);
    checkLessonSequences(lesson.stopovers, ctx);
    lesson.true_or_trap.forEach((s, i) => {
      checkSupportRef(lesson.stopovers, s.support_ref, ["true_or_trap", i, "support_ref"], ctx);
      if (s.stopover_number && s.stopover_number > lesson.stopovers.length)
        ctx.addIssue({code:"custom", path:["true_or_trap",i,"stopover_number"], message:"Cette escale n’existe pas."});
    });
    checkSupportRef(lesson.stopovers, lesson.role_reversal.support_ref, ["role_reversal", "support_ref"], ctx);
    checkSubjectName(lesson, ctx);
    if (lesson.cover_theme && !acceptsCover(lesson.subject, lesson.cover_theme))
      ctx.addIssue({ code: "custom", path: ["cover_theme"], message: "Choisissez une couverture proposée pour cette matière par list_subjects." });
    if (lesson.source_mode === "original") {
      if (lesson.transcription_id)
        ctx.addIssue({ code: "custom", path: ["source_mode"], message: "Une création originale ne comporte pas de document source." });
    } else if (!lesson.transcription_id && (lesson.subject !== "anglais" || lesson.source_mode === "document")) {
      ctx.addIssue({ code: "custom", path: ["transcription_id"], message: "Une transcription confirmée est requise pour cette matière ou ce document." });
    }
    if (lesson.subject !== "anglais" && lesson.pronunciation_words)
      ctx.addIssue({ code: "custom", path: ["pronunciation_words"], message: "La prononciation est réservée aux leçons d’anglais." });
  }).meta(draftContract([
    { if: { required: ["source_mode"], properties: { source_mode: { const: "original" } } },
      then: { not: { required: ["transcription_id"] } },
      else: { if: { anyOf: [{ required: ["source_mode"] }, { properties: { subject: { not: { const: "anglais" } } } }] },
        then: { required: ["transcription_id"] } } },
    ...subjectNameConditions,
    { if: { properties: { subject: { not: { const: "anglais" } } } }, then: { not: { required: ["pronunciation_words"] } } },
  ]));

export const importedLessonSchema = z
  .object({
    lessonId: text(80),
    subjectBridgeColor: SubjectBridgeColorSchema,
    lessonSubject: lessonSubject.optional(),
    coverTheme: text(60).optional(),
    subjectLabel: text(40),
    chapterTitle: text(60),
    objective: text(200).optional(),
    part: z.object({ number: z.number().int().min(1).max(4), total: z.number().int().min(2).max(4) }).strict().optional(),
    pronunciation: z.array(lessonPronunciationClip).min(1).max(MAX_LESSON_PRONUNCIATION_WORDS).optional(),
    stopovers: z
      .array(
        z
          .object({
            stopoverNumber: z.union([
              z.literal(1),
              z.literal(2),
              z.literal(3),
              z.literal(4),
            ]),
            title: text(40),
            bridgeDeckLabel: text(40),
            keyPoint: text(300).optional(),
            example: text(300).optional(),
            familyPrompt: familyPrompt.optional(),
            memoryHook: text(240).optional(),
            visibleSummary: text(400),
            support: studySupportSchema.optional(),
            visual: lessonVisualSchema.optional(),
            discovery: discoverySchema.optional(),
            revisits: revisitsSchema.optional(),
            memoryAid: memoryAidSchema.optional(),
            notion: notionSchema.optional(),
            fogFeedback: z.array(feedbackSchema).min(1).max(3).optional(),
            fogHiddenKeywords: z.array(text(40)).min(1).max(3),
            questionLanguage: z.enum(['fr','en']).optional(),
            answerLanguage: z.enum(['fr','en']).optional(),
            fogQuestionPrompt: text(180),
            expectedFogAnswer: text(100),
            expectedFogAnswers: z.array(text(100)).min(2).max(4).optional(),
          })
          .strict(),
      )
      .min(3)
      .max(4),
    trueOrTrapStatements: z
      .array(
        z
          .object({
            id: text(100),
            memoryAid: memoryAidSchema.optional(),
            stopoverNumber: z.number().int().min(1).max(4).optional(),
            statement: text(240),
            supportRef: supportRef.optional(),
            verdict: z.enum(["VRAI", "PIEGE"]),
            explanation: text(300),
          })
          .strict(),
      )
      .length(5),
    roleReversalChallenge: z
      .object({
        id: text(100),
        memoryAid: memoryAidSchema.optional(),
        precepteurHesitantClaim: text(250),
        supportRef: supportRef.optional(),
        mistakeToCorrect: text(300),
        expectedCorrectionKeywords: z.array(text(40)).min(1).max(4),
        acceptedCorrections: z.array(text(300)).min(1).max(5).optional(),
        victoryReplyFromPrecepteur: text(250),
      })
      .strict(),
    syllablePuzzles: z.array(
      z
        .object({
          id: text(100),
          fullWord: text(40),
          frenchMeaning: text(100),
          phoneticHint: text(180),
          syllableBricks: z.array(text(30)).min(2).max(5),
        })
        .strict(),
    ).max(6),
    fogDistractors: z.record(z.string().regex(/^[1-4]$/), z.array(text(100)).min(1).max(3)),
    fogHints: z.record(z.string().regex(/^[1-4]$/), text(180)),
    roleHints: z.object({ hint: text(180), reveal: text(300) }).strict(),
    contentRevision: z.number().int().positive().optional(),
    provenance: z.enum(["parent_reviewed_agent", "parent_authorized_agent"]),
  })
  .strict()
  .superRefine((lesson, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    const discipline = lesson.lessonSubject ?? subjectFromColor(lesson.subjectBridgeColor);
    lesson.trueOrTrapStatements.forEach((s, i) => {
      checkSupportRef(lesson.stopovers, s.supportRef, ["trueOrTrapStatements", i, "supportRef"], ctx);
      if (s.stopoverNumber && !lesson.stopovers.some(stop => stop.stopoverNumber === s.stopoverNumber))
        ctx.addIssue({code:"custom", path:["trueOrTrapStatements",i,"stopoverNumber"], message:"Cette escale n’existe pas."});
    });
    checkSupportRef(lesson.stopovers, lesson.roleReversalChallenge.supportRef, ["roleReversalChallenge", "supportRef"], ctx);
    if (!discipline || lessonColor(discipline) !== lesson.subjectBridgeColor)
      issue(["subjectBridgeColor"], "Matière et couleur de leçon incohérentes.");
    if (discipline && lesson.subjectBridgeColor === "GRIS_AUTRE" && !needsSubjectName(discipline) && lesson.subjectLabel !== subjectLabels[discipline])
      issue(["subjectLabel"], "Libellé incohérent avec la matière de cette leçon.");
    if (lesson.coverTheme && (!discipline || !acceptsCover(discipline, lesson.coverTheme)))
      issue(["coverTheme"], "Couverture inconnue pour cette matière.");
    if (lesson.pronunciation && lesson.subjectBridgeColor !== "VIOLET_ANGLAIS")
      issue(["pronunciation"], "La prononciation est réservée aux leçons d’anglais.");
    if (lesson.pronunciation && new Set(lesson.pronunciation.map(({ word }) => word)).size !== lesson.pronunciation.length)
      issue(["pronunciation"], "Les mots à prononcer doivent être distincts.");
    lesson.stopovers.forEach((stop, index) => {
      if (stop.stopoverNumber !== index + 1)
        issue(["stopovers", index, "stopoverNumber"], "Les escales doivent être numérotées dans leur ordre de lecture.");
      const key = String(stop.stopoverNumber);
      if (stop.fogFeedback && stop.fogFeedback.length !== lesson.fogDistractors[key]?.length)
        issue(["stopovers", index, "fogFeedback"], "Un indice par distracteur est attendu.");
      if (!lesson.fogDistractors[key] || !lesson.fogHints[key])
        issue(["stopovers", index], "Chaque escale doit garder ses choix et son indice de brouillard.");
      const answers = stop.expectedFogAnswers ?? [stop.expectedFogAnswer], distractors = lesson.fogDistractors[key] ?? [];
      if (stop.expectedFogAnswers && stop.expectedFogAnswers[0] !== stop.expectedFogAnswer)
        issue(["stopovers", index, "expectedFogAnswers"], "La première réponse doit correspondre à la réponse principale.");
      if (!stop.expectedFogAnswers && distractors.length < 2)
        issue(["fogDistractors", key], "Une question à réponse unique exige au moins deux distracteurs.");
      if (stop.expectedFogAnswers) {
        const scientific = ['ROUGE_MATHS', 'VERT_SVT', 'ORANGE_PHYSIQUE_CHIMIE'].includes(lesson.subjectBridgeColor);
        const notation = answers.some(a => usesStrictAgentNotation(a, scientific));
        const choices = [...answers, ...distractors].map(a => normalizeAgentLessonAnswer(a, notation, scientific));
        if (choices.length > 5 || new Set(choices).size !== choices.length)
          issue(["stopovers", index], "Les choix doivent être distincts, cinq au plus.");
      }
    });
    for (const [field, items] of [["trueOrTrapStatements", lesson.trueOrTrapStatements], ["syllablePuzzles", lesson.syllablePuzzles]] as const) {
      if (new Set(items.map((item) => item.id)).size !== items.length)
        issue([field], "Les identifiants doivent être uniques dans cette activité.");
    }
    lesson.syllablePuzzles.forEach((puzzle, index) => {
      if (!agentPuzzleReconstructsWord(puzzle.fullWord, puzzle.syllableBricks))
        issue(["syllablePuzzles", index], "Les morceaux, mis bout à bout, doivent former exactement le mot.");
    });
  });
export type ImportedLesson = z.infer<typeof importedLessonSchema>;
export type MissionDraft = z.infer<typeof missionDraftSchema>;
export type LessonDraft = z.infer<typeof lessonDraftSchema>;
export type AgentProfile = z.infer<typeof profileSchema>;
export const deliverySchema = z
  .object({
    id: text(80),
    version: z.number().int().positive(),
    child: childKey,
    kind: z.enum(["mission", "lesson"]),
    status: z.enum(["published", "retracted"]),
    release_on: day,
    receipt_status: z
      .enum(["delivered", "retracted", "kept_started"])
      .optional(),
    mission: SlicedHomeworkMissionSchema.optional(),
    lesson: importedLessonSchema.optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.status === "retracted" ||
      (v.kind === "mission"
        ? !!v.mission && !v.lesson && v.mission.missionId === `mission_agent_${v.id}`
        : !!v.lesson && !v.mission && v.lesson.lessonId === `lecon-agent-${v.id}`),
    "Contenu incohérent.",
  );
export type AgentDelivery = z.infer<typeof deliverySchema>;
export const COLORS = { ...coreColors, autre: "GRIS_AUTRE" } as const;
export const SUBJECT_LABELS = subjectLabels;
export const WRITING_RULES = {
  explorateur: {
    max_choices: 3,
    instruction_words: 12,
    short_instruction_words: 8,
    hint_words: 15,
    max_steps: 3,
    max_stopovers: 3,
    max_puzzles: 3,
    summary_words: 45,
    key_point_words: 20,
  },
  aventurier: {
    max_choices: 4,
    instruction_words: 18,
    short_instruction_words: 12,
    hint_words: 20,
    max_steps: 4,
    max_stopovers: 4,
    max_puzzles: 4,
    summary_words: 50,
    key_point_words: 25,
  },
  pilote: {
    max_choices: 5,
    instruction_words: 22,
    short_instruction_words: 15,
    hint_words: 25,
    max_steps: 5,
    max_stopovers: 4,
    max_puzzles: 6,
    summary_words: 55,
    key_point_words: 30,
  },
};
