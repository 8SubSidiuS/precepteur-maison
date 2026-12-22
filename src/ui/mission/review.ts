import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { evaluateParentAnswer, hasReviewedParentAnswerKey } from '@/engines/parent-preparation/answer-key';
import { matchesVerifiedMissionAnswer } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import type { AnswerReviews } from '@/stores/missionContinuity';
import { verifiedHere } from '@/shared/homeworkAnswer';
import { answerPolicy, contradictsCalculation } from '@/shared/agent/answer-policy';

// Les clés déjà distribuées ne repassent pas par le contrôle à la publication.
export function inconsistentKey(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  if (mission.aidsSource !== 'agent' || !verifiedHere(mission,step) || mission.observatory ||
      mission.subjectBridgeColor !== 'ROUGE_MATHS' || step.stepKind !== 'answer') return false;
  const plan = step.planAHighEnergy;
  return contradictsCalculation(mission.rawStatementText ?? '', plan.instructionLine,
    [plan.expectedUserCompletion, ...plan.acceptableSynonyms]);
}

// Les anciens devoirs peuvent préciser l’unité uniquement dans l’énoncé complet.
export function reviewedStep(mission:SlicedHomeworkMission,step:MonoconsigneStep) {
  if (step.answerPolicy || mission.observatory || mission.aidsSource !== 'agent' || !verifiedHere(mission,step)) return step;
  const plan = step.planAHighEnergy;
  return {...step, answerPolicy:answerPolicy(undefined, plan.instructionLine+' '+mission.rawStatementText,
    step.answerUnit ?? '',plan.expectedUserCompletion)};
}

// Retirer uniquement le numéro que le cahier ajoute à cette étape.
export function compareReview(mission:SlicedHomeworkMission,step:MonoconsigneStep,line:string) {
  const answer = line.trim().replace(new RegExp('^'+step.stepNumber+'\\)\\s+','u'),'');
  if (step.stepKind && step.stepKind !== 'answer') return;
  if (mission.aidsSource === 'agent' && verifiedHere(mission,step)) {
    if (inconsistentKey(mission, step)) return;
    const checked = reviewedStep(mission,step);
    if (matchesVerifiedMissionAnswer(checked,mission.subjectBridgeColor,answer)) return true;
    // Le cahier ajoute un point aux lignes numérotées. Ne pas assouplir la saisie brute.
    return line.trim() !== answer && answer.endsWith('.') &&
      matchesVerifiedMissionAnswer(checked,mission.subjectBridgeColor,answer.slice(0,-1));
  }
  if (hasReviewedParentAnswerKey(mission) && step.parentAnswerRule && step.parentAnswerRule.kind !== 'self-check')
    return evaluateParentAnswer(step.parentAnswerRule,answer.replace(/\.$/u,'')).status === 'correct';
}

// Une décision familiale sans correspondance reste distincte d’une validation automatique.
export function familyOnly(mission:SlicedHomeworkMission,reviews:AnswerReviews) {
  return mission.steps.some(step=>{
    const checked = reviews[mission.missionId]?.[step.stepNumber]?.checkedLine;
    return !!checked && compareReview(mission,step,checked) !== true;
  });
}
