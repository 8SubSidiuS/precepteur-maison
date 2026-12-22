import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';

import type { ImportedLesson, LessonDraft, MissionDraft } from '@/shared/agent/schema';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';

// Retirer seulement l'objet explicitement cité d'un exercice de langue.
// Traiter chaque segment avant la jointure pour préserver les consignes voisines.
export function schoolInstruction(text: string) {
  return text.trim()
    .replace(/\b(?:le nom|le titre|le slogan|intitulé[e]?)\s+[«“"][^»”"\n]+[»”"]/giu,'')
    .replace(/(^|[.!?\n]\s*)(?:traduis|recopie|conjugue|explique)(?: la phrase| l’expression)?(?: en (?:anglais|français))?\s*:?\s*(?:«[^«»\n]+»|“[^“”\n]+”|"[^"\n]+")/giu, '$1 ')
    .replace(/\b(voiture|machine|robot|appareil|objet|véhicule)s? sans (?:IA|intelligence artificielle)\b(?= et (?:une?|la|le) | autonome|[.,?]|$)/giu, '$1');
}

// Filet de sécurité pour les fiches dont la consigne indique une interdiction
// sans qu'elle ait été reportée dans le règlement structuré. Ne donne jamais d'accord.
export function explicitAiBan(text = '') {
  const instruction = schoolInstruction(text);
  const plain = instruction.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’\s:–—-]+/gu, ' ');
  const source = plain.replace(/\bj ai\b/gu,'je');
  if (/\b(?:ne (?:fais|faites) pas appel a|ne pas faire appel a|ne (?:recourez|recours) pas a|vous ne pouvez pas recourir a|you (?:may|can|should) not use|never use|no generative) (?:(?:l|une|un|outil|d|de) ){0,4}(?:ia|ai|chatgpt|intelligence artificielle|artificial intelligence)\b/u.test(source) ||
      /\b(?:ia|ai|chatgpt|intelligence artificielle|artificial intelligence) (?:generative )?(?:ne doi(?:t|vent) (?:pas |jamais )?etre utilise|(?:assistance|use|tools?) (?:is |are )?(?:forbidden|prohibited|not permitted|not allowed)|[^.?!]{0,80}\bjamais (?:a |pour )(?:corriger|verifier))/u.test(source)) return true;
  if (/\b(?:sans utiliser|ne pouvez pas utiliser|ne peux pas utiliser|defendu de (?:recourir a|utiliser)|no use of) (?:(?:l|de|d|une|la|aide) ){0,4}(?:ia|chatgpt|ai|intelligence artificielle|artificial intelligence)\b/u.test(plain) ||
      /\b(?:les )?outils (?:comme|tels que) (?:chatgpt|l ia) sont (?:exclus|interdits)\b/u.test(plain) ||
      /\b(?:ia|chatgpt|ai|intelligence artificielle)\b[^.!?]{0,100}\b(?:mais )?pas pour (?:la correction|corriger|verifier)\b/u.test(plain)) return true;
  if (/\b(?:ne devez pas utiliser|ne pas recourir a|interdite? de se servir|sans assistance|must not use) (?:(?:l|de|d|une|la|aide) ){0,4}(?:ia|chatgpt|ai|intelligence artificielle|artificial intelligence)\b/u.test(plain) ||
      /\b(?:ia|chatgpt|ai|intelligence artificielle|artificial intelligence) (?:generative )?(?:ne sont pas autorises|n est pas permis(?:e)?|may not be used|must not be used|is not permitted)\b/u.test(plain)) return true;
  return /\b(?:sans|pas de|pas d|aucune?|(?:interdiction|interdite?) (?:d utiliser|de recourir a|de|d)|ne pas utiliser|n utilisez pas|n utilise pas|no|without|do not use|don t use) (?:(?:l|d|a|de|une|outil|outils|aide|recours|usage|utilisation) ){0,5}(?:ia|ai|intelligence artificielle|chatgpt|artificial intelligence)\b/u.test(plain) ||
    /\b(?:ia|ai|intelligence artificielle|chatgpt|artificial intelligence) (?:(?:generative|est|sont|strictement|is|tools|are) ){0,3}(?:n est pas autorisee?|ne sont pas autorisees?|interdit(?:e)?s?|non autorise(?:e)?s?|proscrites?|not allowed|forbidden|prohibited)\b/u.test(plain);
}

function visualBan(visual?: LessonVisual) {
  return visual?.kind === 'learning_activity' &&
    (explicitAiBan(visual.instruction) || explicitAiBan(visual.response?.prompt));
}

// Même règle pour les réponses écrites, dictées et photographiées, y compris
// si l'interdiction se trouve dans une autre étape de la fiche.
export function missionAiBan(mission: SlicedHomeworkMission) {
  return explicitAiBan(mission.title) || explicitAiBan(mission.rawStatementText) ||
    mission.steps.some(s => explicitAiBan(s.planAHighEnergy?.instructionLine) ||
      explicitAiBan(s.planBBivouac?.instructionLine) || visualBan(s.visual));
}

export function lessonAiBan(lesson: ImportedLesson) {
  return explicitAiBan(lesson.chapterTitle) || explicitAiBan(lesson.objective) ||
    explicitAiBan(lesson.roleReversalChallenge?.precepteurHesitantClaim) ||
    explicitAiBan(lesson.roleReversalChallenge?.memoryAid?.question) ||
    !!lesson.trueOrTrapStatements?.some(s => explicitAiBan(s.memoryAid?.question)) ||
    !!lesson.stopovers?.some(s => explicitAiBan(s.visibleSummary) || explicitAiBan(s.fogQuestionPrompt) ||
      explicitAiBan(s.memoryAid?.question) || visualBan(s.visual));
}

export function draftAiBan(draft: MissionDraft | LessonDraft) {
  if ('steps' in draft) return explicitAiBan(draft.title) || explicitAiBan(draft.statement_for_child) ||
    draft.steps.some(s => explicitAiBan(s.instruction) || explicitAiBan(s.instruction_short) || visualBan(s.visual));
  return explicitAiBan(draft.chapter_title) || explicitAiBan(draft.objective) ||
    explicitAiBan(draft.role_reversal.wrong_claim) || explicitAiBan(draft.role_reversal.memory_aid?.question) ||
    draft.true_or_trap.some(s => explicitAiBan(s.memory_aid?.question)) ||
    draft.stopovers.some(s => explicitAiBan(s.summary) || explicitAiBan(s.fog_question) ||
      explicitAiBan(s.memory_aid?.question) || visualBan(s.visual));
}

/** Une rédaction avec relecture produit une réponse. Une note de préparation reste privée. */
export function isHomeworkAnswer(step: MonoconsigneStep) {
  return !step.stepKind || step.stepKind === 'answer' ||
    (step.stepKind === 'plan_question' && !!step.reviewCriteria?.length);
}

export function verifiedHere(mission: Pick<SlicedHomeworkMission,'answerMode'>, step: Pick<MonoconsigneStep,'verifiedHere'|'stepKind'>) {
  return step.stepKind === 'answer' && (mission.answerMode === 'verified_key' || step.verifiedHere === true);
}

/** Un devoir peut mêler des questions fermées à clé vérifiée et une rédaction libre. */
export function isFreeAnswer(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  return mission.aidsSource === 'agent' && mission.homeworkMode !== 'organize_only' &&
    !mission.observatory && isHomeworkAnswer(step) && !step.parentAnswerRule &&
    !verifiedHere(mission,step) && !missionAiBan(mission) &&
    (mission.answerMode === 'self_check' || (mission.answerMode === 'verified_key' && step.stepKind === 'plan_question'));
}

/** Codex peut relire une réponse libre, ou départager une formulation que le corrigé ne reconnaît pas. */
export function canReview(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  return isFreeAnswer(mission, step) || (mission.aidsSource === 'agent' && mission.homeworkMode !== 'organize_only' &&
    !mission.observatory && !step.parentAnswerRule && verifiedHere(mission, step) && !missionAiBan(mission));
}
