import { familyChallenge } from '@/shared/familyChallenge';
import { SlicedHomeworkMissionSchema, type SlicedHomeworkMission, type SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { ParentPreparationContent, ParentPreparationContext } from '@/engines/parent-preparation/contract';
import { parentAnswerKeySchema, type ParentAnswerKey } from '@/engines/parent-preparation/answer-key';
import { buildOwnHomeworkFlash } from '@/engines/scaffolding-6e/flash-validation-15s';
import { extractDataTokens } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { computeTeacherDocumentLoadTcli } from '@/engines/data-intelligence/context-vector-ct';

const SUBJECTS: Record<SubjectBridgeColor, string> = {
  ROUGE_MATHS: 'Mathématiques', BLEU_FRANCAIS: 'Français', JAUNE_HISTOIRE_GEO: 'Histoire-géographie',
  VERT_SVT: 'SVT', VIOLET_ANGLAIS: 'Anglais', ORANGE_PHYSIQUE_CHIMIE: 'Physique-chimie', GRIS_AUTRE: 'Autre matière',
};

/** Une consigne relue ne reçoit pas les nombres d'une autre étape ou de la durée annoncée. */
function reviewedStepData(instruction: string): string[] {
  return extractDataTokens(instruction).slice(0, 3);
}

/**
 * Les missions déjà publiées peuvent contenir d'anciens repères extraits de l'énoncé entier.
 * Corrige uniquement ces repères à l'affichage, sans réécrire la mission ni la progression persistées.
 * Le texte, les amorces et les indices relus restent exactement ceux du parent.
 */
export function normalizeParentPreparedMissionForDisplay(mission: SlicedHomeworkMission): SlicedHomeworkMission {
  if (mission.sourceOrigin !== 'PARENT_CLAUDE_REVIEWED') return mission;
  let changed = false;
  const steps = mission.steps.map((step) => {
    const tokens = reviewedStepData(step.planAHighEnergy.instructionLine);
    if (tokens.length === step.extractedDataTokens.length && tokens.every((token, index) => token === step.extractedDataTokens[index])) {
      return step;
    }
    changed = true;
    return { ...step, extractedDataTokens: tokens };
  });
  return changed ? { ...mission, steps } : mission;
}

/** Projection explicite vers l'enfant. Aucun étalement du dossier privé parent dans la mission. */
export function buildParentPreparedMission(params: {
  missionId: string; context: ParentPreparationContext; content: ParentPreparationContent;
  model: string; promptVersion: string; reviewedAt: string; revision: number; publishedAt: string;
  answerKey?: ParentAnswerKey | null; answerKeyValidated?: boolean;
}): SlicedHomeworkMission {
  const { context, content } = params;
  const answerKey = params.answerKey ? parentAnswerKeySchema.parse(params.answerKey) : null;
  if (answerKey && answerKey.steps.length !== content.steps.length) throw new Error('Le corrigé ne correspond pas aux étapes du devoir.');
  const hasCorrection = answerKey?.steps.some(rule => rule.kind !== 'self-check') ?? false;
  if (hasCorrection && !params.answerKeyValidated) throw new Error('Le corrigé doit être vérifié par le parent avant publication.');
  const steps = content.steps.map((step, index) => {
    const tokens = reviewedStepData(step.instruction);
    const plan = {
      instructionLine: step.instruction,
      preFilledStarter: step.starter,
      expectedUserCompletion: '', acceptableSynonyms: [], magneticBricks: [],
      secHintInverseQuestion: step.hints[0] ?? '',
    };
    return {
      stepNumber: index + 1, badgeLabel: `${index + 1}`, actionVerbDetected: 'Réponds', extractedDataTokens: tokens,
      unitTrapWarning: null, ballparkCheck: null,
      planAHighEnergy: { ...plan }, planBBivouac: { ...plan },
      completedLineForNotebook: `${index + 1}) …`, initialChildDraftTrace: '', parentReviewedHints: [...step.hints],
      ...(hasCorrection ? { parentAnswerRule: answerKey!.steps[index] } : {}),
    };
  });
  return SlicedHomeworkMissionSchema.parse({
    missionId: params.missionId, title: content.title, subjectLabel: SUBJECTS[context.subject], subjectBridgeColor: context.subject,
    exerciseReference: 'Devoir préparé avec un parent', sourceOrigin: 'PARENT_CLAUDE_REVIEWED', createdAtUtc: params.publishedAt,
    rawStatementText: context.statement, tcliScore: computeTeacherDocumentLoadTcli(context.statement).tcliScore, detectedActionVerbs: [], highlightedDataTokens: extractDataTokens(context.statement),
    passion20PercentHook: null, steps,
    parentPreparation: {
      model: params.model, promptVersion: params.promptVersion, reviewedAt: params.reviewedAt, revision: params.revision,
      evaluation: hasCorrection ? 'parent-key' : 'self-check',
      ...(hasCorrection ? { answerKeyReviewedAt: params.reviewedAt } : {}),
    },
    flashValidation15s: buildOwnHomeworkFlash({ subjectLabel: SUBJECTS[context.subject], lastVerb: 'Réponds' }),
    // Pas de corrigé ajouté au dossier relu. Le jeu compte les étapes à l’affichage.
    prideMoment60s: { ...familyChallenge(steps.length), secretAnswerKey: '' },
  });
}
