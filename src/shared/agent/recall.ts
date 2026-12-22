/** Des mots qui renvoient à l'écran de la leçon : la question n'a plus de sens trois jours plus tard, seule. */
export const NEEDS_THE_LESSON_ON_SCREEN =
  /(?<![\p{L}])(?:ci-dessus|ci-dessous|ci-contre|cette escale|cette étape|dans le texte|sur l[’']image|sur la carte|sur le schéma|sur le plan|dans le tableau|sur le graphique)(?![\p{L}])/iu;

/** Les mots d'au moins 4 lettres d'un texte, sans accents ni majuscules. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4);
}

/**
 * La question livre-t-elle la bonne réponse ? Oui quand un mot de la bonne réponse y est écrit et que ce mot ne figure dans aucune
 * des fausses (« matière » est dans « Matière organique » comme dans « Matière minérale » : il ne départage rien).
 */
function givesTheAnswerAway(question: string, correct: string, wrong: readonly string[]): boolean {
  const inQuestion = new Set(wordsOf(question));
  const inWrong = new Set(wrong.flatMap(wordsOf));
  return wordsOf(correct).some((word) => inQuestion.has(word) && !inWrong.has(word));
}

/** Les révisions guidées peuvent afficher la manipulation et vérifier un ensemble.
 * Les rappels de 20 secondes acceptent uniquement un choix unique autonome. */
export function recallAvailability(question: string, answers: string[], wrong: string[], support: boolean, visual: boolean) {
  const reason = question.length < 8 ? 'La question est trop courte.' :
    (!support && !visual && NEEDS_THE_LESSON_ON_SCREEN.test(question)) ? 'La question parle d’un document qui n’est pas joint.' :
    !wrong.length ? 'Ajouter au moins une réponse fausse.' :
    answers.some(answer=>givesTheAnswerAway(question,answer,wrong)) ? 'La question donne un indice sur la réponse.' : undefined;
  return { exam: !reason, flash: !reason && answers.length === 1 && (!visual || support),
    selection: answers.length > 1 ? 'multiple' : 'single', visual, support, reason };
}
