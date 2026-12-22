import { familyPrompt } from '@/shared/agent/family-prompt';
import { discoverySchema, revisitsSchema } from '@/shared/agent/discovery';
import { requiredSupports } from '@/shared/agent/material-types';
import { answerPolicySchema } from '@/shared/agent/answer-policy';
import { notionSchema, feedbackSchema } from '@/shared/agent/practice';
import { memoryAidSchema } from '@/shared/agent/memory-aid';
import { lessonVisualSchema } from '@/engines/lesson-visual/recipe';
import { studySupportSchema } from '@/shared/agent/study-support';
import { observatoryRecipeSchema } from '@/engines/cosmos/exerciseRecipe';
/**
 * [JALON 2 — TOME 2, TOME 5 (D13) & TOME 7] Schémas Zod stricts du Pipeline Devoirs du Soir
 * - Contrat de sortie du Découpeur Monoconsigne avec Pré-Forge double (Plan A Énergie Haute / Plan B Mode Bivouac).
 * - Contrat du Défi Flash de Validation de 15s (Verrou Anti-Surmâchage).
 * - Contrat du Moment Fierté de 60s (D9).
 */

import { z } from 'zod';
import { parentAnswerRuleSchema } from '@/engines/parent-preparation/answer-key';
import { text } from '@/shared/agent/plain-text';

export const reviewCriteriaSchema = z.array(text(140)).min(2).max(4);

/**
 * La matière d'un devoir, d'un contrôle, d'une copie, d'un PDF du cartable ou d'une ligne du journal. `GRIS_AUTRE` range ce qui n'est
 * aucune des cinq premières : l'espagnol, les arts plastiques, la musique, l'EPS, la vie de classe. Sans elle, ces devoirs étaient
 * rangés en mathématiques.
 */
export const SubjectBridgeColorSchema = z.enum([
  'ROUGE_MATHS',
  'BLEU_FRANCAIS',
  'JAUNE_HISTOIRE_GEO',
  'VERT_SVT',
  'VIOLET_ANGLAIS',
  'ORANGE_PHYSIQUE_CHIMIE',
  'GRIS_AUTRE',
]);

export type SubjectBridgeColor = z.infer<typeof SubjectBridgeColorSchema>;

/** Les six matières historiques du jeu des Ponts-Couleurs, chacune avec sa couleur dédiée. */
export const CoreSubjectBridgeColorSchema = SubjectBridgeColorSchema.exclude(['GRIS_AUTRE']);

export type CoreSubjectBridgeColor = z.infer<typeof CoreSubjectBridgeColorSchema>;

export const MonoconsigneStepPlanSchema = z.object({
  instructionLine: z.string().describe(
    'Une seule action concrète par étape, phrase courte (12 à 18 mots max), concret avant mot savant, tout symbole ou unité traduit immédiatement (jamais « fais X puis Y »).'
  ),
  preFilledStarter: z.string(),
  expectedUserCompletion: z.string(),
  acceptableSynonyms: z.array(z.string()),
  magneticBricks: z.array(z.string()),
  secHintInverseQuestion: z.string().describe(
    'Question courte d’ancrage concret guidant vers le prochain geste sans donner la réponse.'
  ),
});

export const BallparkQuestionSchema = z.object({
  prompt: z.string(),
  options: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      isPlausibleOrderOfMagnitude: z.boolean(),
      feedback: z.string(),
    })
  ),
});

export const MonoconsigneStepSchema = z.object({
  support: studySupportSchema.optional(),
  visual: lessonVisualSchema.optional(),
  requiredSupports: requiredSupports.optional(),
  visualOutput: z.enum(['practice','submit','paper']).optional(),
  discovery: discoverySchema.optional(),
  revisits: revisitsSchema.optional(),
  memoryAid: memoryAidSchema.optional(),
  notion: notionSchema.optional(),
  answerUnit: z.string().optional(),
  answerLanguage: z.enum(['fr','en']).optional(),
  answerPolicy: answerPolicySchema.optional(),
  // Seul le serveur de publication pose ce marqueur pour les devoirs mixtes.
  verifiedHere: z.literal(true).optional(),
  verifiedResults: z.array(z.string().max(121)).max(12).optional(),
  stepKind: z.enum(['answer', 'plan_question', 'check']).optional(),
  selfCheck: z.string().optional(),
  reviewCriteria: reviewCriteriaSchema.optional(),
  familyPrompt: familyPrompt.optional(),
  hintLadder: z.array(z.string()).max(3).optional(),
  stepNumber: z.number().int().positive(),
  badgeLabel: z.string(), // ex: "①", "②", "③"
  actionVerbDetected: z.string(), // ex: "Calcule", "Déduis", "Justifie"
  extractedDataTokens: z.array(z.string()), // Fluo Jaune (nombres & unités)
  unitTrapWarning: z.string().nullable(), // Piège d'unité éventuel
  ballparkCheck: BallparkQuestionSchema.nullable(), // Question "À vue de nez" (Tome 4)
  planAHighEnergy: MonoconsigneStepPlanSchema, // Plan A (Amorce 50%, saisie assistée)
  planBBivouac: MonoconsigneStepPlanSchema, // Plan B (Consigne 1 ligne, Amorce 75%, Briques Clic-Clic)
  completedLineForNotebook: z.string(), // Ligne condensée produite une fois l'étape validée
  initialChildDraftTrace: z.string(), // Trace du raisonnement initial de l'enfant (pour le Certificat PAP)
  /** Indices relus par le parent : ne pas les remplacer par des indices générés depuis l'énoncé. */
  parentReviewedHints: z.array(z.string().max(700)).max(3).optional(),
  /** Corrigé local explicitement validé par le parent, distinct des indices et des amorces. */
  parentAnswerRule: parentAnswerRuleSchema.optional(),
});

export const FlashValidation15sSchema = z.object({
  transferStep: z.number().int().min(1).max(5).optional(),
  format: z.enum(['MIROIR_INVERSE', 'PIEGE_DU_PRECEPTEUR', 'SECRET_D_OUVREUSE']),
  formatLabel: z.string(),
  prompt: z.string(),
  options: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      feedback: feedbackSchema.optional(),
      isCorrect: z.boolean(),
    })
  ),
  focusEclair30sExplanation: z.string(),
});

export const PrideMoment60sSchema = z.object({
  title: z.string(),
  childPitchPrompt: z.string(),
  trapQuestionForParent: z.string(),
  secretAnswerKey: z.string(),
});

export const SlicedHomeworkMissionSchema = z.object({
  observatory: observatoryRecipeSchema.optional(),
  homeworkMode: z.enum(['exercise', 'writing_plan', 'reading_questions', 'organize_only']).optional(),
  answerMode: z.enum(['self_check', 'verified_key']).optional(),
  aidsSource: z.enum(['statement', 'agent']).optional(),
  releaseOnIso: z.string().optional(),
  dueOnIso: z.string().optional(),
  dueStatus: z.enum(['unknown','none','dated']).optional(),
  /** `parent_authorized_agent` : publié par l'assistant avec l'autorisation du parent, sans relecture. */
  practiceRotation: z.number().int().min(0).max(15).optional(),
  provenance: z.enum(['parent_reviewed_agent', 'parent_authorized_agent']).optional(),
  missionId: z.string(),
  title: z.string(),
  subjectLabel: z.string(),
  subjectBridgeColor: SubjectBridgeColorSchema,
  exerciseReference: z.string(), // ex: "Ex. 4 p. 52"
  sourceOrigin: z.enum([
    'PARENT_PRE_ONBOARDING_D13',
    'WINDOWS_CLIPBOARD_CAPTURE',
    'PRONOTE_PASTE',
    'PARENT_AGENT_PHOTO',
    'PARENT_AGENT_ORIGINAL',
    'PARENT_OBSERVATORY',
    'PARENT_CLAUDE_REVIEWED',
  ]),
  /** Attribution publique uniquement. Les notes parent, identifiants de profil/requête et raisons de validation restent dans le dossier parent. */
  parentPreparation: z.object({
    model: z.string().max(160),
    promptVersion: z.string().max(160),
    reviewedAt: z.string().datetime(),
    revision: z.number().int().nonnegative(),
    evaluation: z.enum(['self-check', 'parent-key']),
    answerKeyReviewedAt: z.string().datetime().optional(),
  }).strict().optional(),
  createdAtUtc: z.string(),
  rawStatementText: z.string(),
  tcliScore: z.number().min(0).max(1),
  detectedActionVerbs: z.array(z.string()),
  highlightedDataTokens: z.array(z.string()),
  passion20PercentHook: z.string().nullable(), // Règle 20/80 : max 1 accroche d'intérêt au démarrage
  steps: z.array(MonoconsigneStepSchema).min(1),
  flashValidation15s: FlashValidation15sSchema,
  prideMoment60s: PrideMoment60sSchema,
}).refine(mission => (mission.sourceOrigin === 'PARENT_OBSERVATORY') === (mission.observatory !== undefined), {
  path: ['observatory'],
  message: 'Un devoir de l’Observatoire doit transporter les réglages de sa scène.',
});

export type MonoconsigneStep = z.infer<typeof MonoconsigneStepSchema>;
export type FlashValidation15s = z.infer<typeof FlashValidation15sSchema>;
export type PrideMoment60s = z.infer<typeof PrideMoment60sSchema>;
export type SlicedHomeworkMission = z.infer<typeof SlicedHomeworkMissionSchema>;
