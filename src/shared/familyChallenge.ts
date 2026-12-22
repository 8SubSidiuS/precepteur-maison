import type { FlashValidation15s, PrideMoment60s, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';

/** C'est au proche de deviner. Seul un exemple de transfert déjà vérifié peut servir de corrigé. */
export function familyChallenge(stepCount: number, flash?: FlashValidation15s): PrideMoment60s {
  const example = flash?.transferStep ? flash : undefined;
  const answers = example?.options.filter(option => option.isCorrect) ?? [];
  const quiz = example && answers.length === 1 && answers[0].label.trim() && example.prompt.trim();
  return {
    title: 'Défi en famille',
    childPitchPrompt: 'Si tu veux, pose cette devinette à quelqu’un de ta famille.',
    trapQuestionForParent: quiz
      ? `À toi de jouer ! ${example.prompt}`
      : 'Devine combien d’étapes il y avait dans mon devoir !',
    secretAnswerKey: quiz
      ? `Réponse attendue · ${answers[0].label}`
      : stepCount === 1 ? 'Une seule étape !' : `${stepCount} étapes !`,
  };
}

/** Les devoirs déjà enregistrés gardent leur progression. Remplacer seulement les anciens récits génériques. */
export function familyChallengeFor(mission: SlicedHomeworkMission): PrideMoment60s {
  const challenge = mission.prideMoment60s;
  if (challenge.trapQuestionForParent === 'Quel premier geste t’a aidé ?' ||
      (mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED' && !challenge.secretAnswerKey.trim())) {
    return familyChallenge(mission.steps.length, mission.flashValidation15s);
  }
  return challenge;
}
