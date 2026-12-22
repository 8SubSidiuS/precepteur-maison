import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { documentCheck, documentFeedback, requestsHint } from '@/shared/agent/document-check';
import { stepContext, missingEvidence, evidenceHint, perimeterFeedback } from '@/shared/practice-context';
import { isPaperLine } from '@/shared/paper';
import { challengeForNeeds } from '@/shared/agent/engine-variant';
import { checkCalculation } from '@/engines/numbers/calculation-check';
import type { AnswerReview } from '@/stores/missionContinuity';
import type { Suggestion } from '@/shared/correction';
import { cleanInstruction } from './text';
import { compareReview, inconsistentKey } from './review';
import { privateText } from '@/shared/privateText';
import { geometryLength, compareLength } from '@/shared/agent/geometry-data';
import { canReview, isFreeAnswer, verifiedHere } from '@/shared/homeworkAnswer';
import { evaluateMonoconsigneStepAttempt } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { answerIsOwn } from './own';

export const labels = {
  solide: 'Bien compris', erreur: 'À corriger', incomplet: 'À compléter',
  formulation: 'À reformuler', incertain: 'À vérifier', adulte: 'Avec un adulte', relire: 'À relire',
};

export type Feedback = {
  status: keyof typeof labels;
  explanation: string;
  hint: string;
  example?: string;
  excerpt?: string;
  source: 'indice' | 'document' | 'calcul' | 'corrigé' | 'guide' | 'famille' | 'Codex';
};

export function answerText(step: MonoconsigneStep, line: string) {
  return line.trim().replace(new RegExp('^' + step.stepNumber + '\\)\\s+', 'u'), '');
}

const guides = {
  ROUGE_MATHS: 'Refais ton calcul une deuxième fois. Trouves-tu la même chose ? Vérifie aussi l’unité.',
  BLEU_FRANCAIS: 'Relis ta phrase à voix basse. Repère le sujet puis vérifie la terminaison du verbe.',
  VIOLET_ANGLAIS: 'Repère qui fait l’action, puis vérifie la place et la forme du verbe.',
  JAUNE_HISTOIRE_GEO: 'Cherche une preuve dans le document ou dans ta leçon : un lieu, une date ou un mot.',
  VERT_SVT: 'Dis d’abord ce que tu vois. Dis ensuite ce que cela t’apprend.',
  ORANGE_PHYSIQUE_CHIMIE: 'Cherche ce qui est mesuré. Vérifie le nombre et son unité. Dis ensuite ce qu’il montre.',
  GRIS_AUTRE: 'Repère le verbe de la consigne. Ta réponse fait-elle bien ce qu’il demande ?',
};

/**
 * Un devoir d'exemple a une solution connue, celle qui vient de faire dire « C'est juste ! » à l'étape :
 * la correction ne doit pas demander ensuite de relire la même réponse. Le cahier écrit le début donné
 * (« Grillage = 146 - 3,5 = ») devant les mots de l'enfant : on compare donc aussi sans lui.
 */
function matchesKnownSolution(mission: SlicedHomeworkMission, step: MonoconsigneStep, answer: string): boolean {
  if (mission.aidsSource === 'agent' || answerIsOwn(mission, step) || (step.stepKind && step.stepKind !== 'answer')) return false;
  const written = answer.replace(/\.$/u, '').trim();
  return [step.planAHighEnergy, step.planBBivouac].some(plan => {
    const start = plan.preFilledStarter.trim();
    return [written, start && written.startsWith(start) ? written.slice(start.length).trim() : '']
      .some(candidate => candidate !== '' && evaluateMonoconsigneStepAttempt({ step, activePlan: plan, candidateRaw: candidate, isCustomMission: false }).isValid);
  });
}

export function localFeedback(mission: SlicedHomeworkMission, step: MonoconsigneStep,
  line: string, review?: AnswerReview): Feedback {
  const answer = answerText(step, line);
  const prompt = cleanInstruction(step.planAHighEnergy.instructionLine);
  const hint = step.reviewCriteria?.[0] || step.selfCheck || step.parentReviewedHints?.[0] || guides[mission.subjectBridgeColor];
  if (review) return { status: 'adulte', source: 'famille', hint, explanation: review.checkedLine
    ? 'Cette réponse a été relue en famille.' : 'Un adulte doit encore relire cette réponse avec toi.' };
  // L’expression peut être elle-même la réponse attendue dans un exercice de langue.
  const stuck = requestsHint(prompt,answer);
  if (inconsistentKey(mission, step)) return { status: 'adulte', source: 'famille',
    explanation: 'Le corrigé de cet exercice est à vérifier.', hint: 'Montre la consigne à un adulte. Ta réponse est gardée.' };
  const compared = compareReview(mission, step, line);
  if (compared !== undefined) return { source: 'corrigé', status: compared ? 'solide' : 'incertain', hint,
    explanation: compared ? 'Ta réponse correspond au corrigé vérifié.' : 'Ta réponse diffère du corrigé. Vérifie avec un adulte si elle dit la même chose autrement.' };
  if (matchesKnownSolution(mission, step, answer)) return { source: 'corrigé', status: 'solide', hint,
    explanation: 'Ta réponse est juste.' };
  if (mission.subjectBridgeColor === 'ROUGE_MATHS' && !step.answerUnit && (!step.answerPolicy || step.answerPolicy==='meaning')) {
    const result = checkCalculation(prompt, answer);
    if (result) return result;
  }
  if (isFreeAnswer(mission, step)) {
    const context = stepContext(mission, step);
    if (mission.subjectBridgeColor==='ROUGE_MATHS' && !step.visual && !step.support && !stuck) {
      const length=geometryLength(mission.rawStatementText ?? '',prompt);
      if (length) {
        const match=compareLength(length,answer);
        if (match!==undefined) return {source:'calcul', status:match?'solide':'erreur',
          explanation:match ? 'Tu as trouvé la bonne longueur.' : 'Vérifie les longueurs et leur unité.',
          hint:length.hint,example:length.value};
        if (/^\d+(?:[.,]\d+)?\.?$/u.test(answer.trim())) return {source:'calcul',status:'incomplet',
          explanation:'Il manque l’unité de longueur.',hint:length.hint};
      }
    }
    if (context.mode === 'missing') {
      const reading = !step.visual && documentCheck(step.planAHighEnergy.instructionLine, step.support);
      const result = reading && documentFeedback(reading, answer);
      if (result) return result;
      if (reading) return { status: 'incertain', source: 'document', explanation: 'Je ne suis pas sûr d’avoir compris. Peux-tu donner une seule réponse plus courte ?', hint: reading.hint };
    }
    if (stuck) return { status:'incomplet', source:'indice', explanation:'Essaie juste la première étape.', hint: step.parentReviewedHints?.[0] || step.hintLadder?.[0] || hint };
    if (context.mode === 'missing') return { status: 'incertain', source: 'document',
      explanation: missingEvidence, hint: evidenceHint };
    if (context.rectangle) {
      const result = perimeterFeedback(context.rectangle, answer);
      if (result) return result;
    }
  }
  if (/\b(?:justifie|explique|pourquoi)\b/iu.test(prompt) && /^[-−]?[\d,.]+(?:\s*(?:kg|cm|m|g|€|%))?\.?$/iu.test(answer))
    return { status: 'incomplet', source: 'guide', explanation: 'Tu as donné un nombre. La consigne demande aussi de dire comment tu le sais.',
      hint: 'Ajoute une phrase avec « parce que » ou écris le calcul qui te donne ce nombre.' };
  return { status: 'relire', source: 'guide', explanation: 'Voici un point à vérifier toi-même.', hint };
}

export function codexCandidate(mission: SlicedHomeworkMission, step: MonoconsigneStep, answer: string, local: Feedback) {
  // Un contrôle local sûr reste décisif. Codex ne tranche que ce que Précepteur n'a pas su lire.
  const open = local.source === 'guide' || (local.status === 'incertain' && (local.source === 'document' || local.source === 'corrigé'));
  return mission.missionId.startsWith('mission_agent_') && canReview(mission, step) && open && answer.length > 0 && answer.length <= 1800;
}

export type ReviewIssue = 'elsewhere' | 'interrupted' | 'error' | 'stopped' | 'busy' | 'local' | 'partial';
export type PracticeResult = { answer: string; suggestion: Suggestion; issue?: never }
  | { answer: string; issue: ReviewIssue; suggestion?: never };
export type PracticeResults = Record<number, PracticeResult>;

export function practiceRow(mission: SlicedHomeworkMission, step: MonoconsigneStep, line: string,
  names: string[], review?: AnswerReview) {
  const answer = answerText(step, line);
  const local = localFeedback(mission, step, line, review);
  const candidate = codexCandidate(mission, step, answer, local);
  const personal = candidate && (privateText(answer, names) || privateText(stepContext(mission,step).instruction, names));
  return { n: step.stepNumber, step, line, answer, local, personal, eligible: candidate && !personal };
}

// Seule la dernière copie compte. Ne rien inférer d'un délai, d'un doute ou d'une feuille.
export function practiceNeeds(mission:SlicedHomeworkMission, lines:Record<number,string>, results:PracticeResults,
  reviews:Record<number,AnswerReview> = {}, improved:ReadonlySet<number> = new Set()) {
  const needs = [];
  for (const step of mission.steps) {
    const n = step.stepNumber;
    const line = lines[n];
    if (!line || reviews[n] || isPaperLine(n,line)) continue;
    if (verifiedHere(mission,step) && step.stepKind==='answer' && !step.parentAnswerRule && improved.has(n)) {
      if (compareReview(mission, step, line)===true) needs.push({step:n,weight:1});
      continue;
    }
    if (!isFreeAnswer(mission,step)) continue;
    const row = practiceRow(mission,step,line,[]);
    const result = results[n];
    const status = (row.eligible && result?.answer === row.answer && result.suggestion)
      ? result.suggestion.status : row.local.status;
    const weight = status === 'erreur' ? 3 : status === 'incomplet' ? 2 :
      status === 'solide' && improved.has(n) ? 1 : 0;
    if (weight) needs.push({step:n,weight});
  }
  return needs;
}

export function adaptiveChallenge(mission:SlicedHomeworkMission, lines:Record<number,string>, results:PracticeResults,
  reviews:Record<number,AnswerReview> = {}, improved:ReadonlySet<number> = new Set()) {
  return challengeForNeeds(mission,practiceNeeds(mission,lines,results,reviews,improved));
}
