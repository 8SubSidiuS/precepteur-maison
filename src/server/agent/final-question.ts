import type { FlashValidation15s } from '@/ai/schemas/monoconsigne.schema';
import type { MissionDraft } from '@/shared/agent/schema';

function method(p: MissionDraft): [string, string, string, string] {
  if (p.homework_mode === 'writing_plan' || p.steps.some(s => s.review_criteria))
    return ['Comment vérifier que ton texte répond à la consigne ?', 'Retrouver dans mon texte chaque élément demandé.',
      'Compter seulement les lignes.', 'Pointe un passage pour chaque idée demandée. La longueur ne dit pas si les idées y sont.'];
  if (p.homework_mode === 'reading_questions' || p.steps.some(s => s.support || s.visual))
    return ['Comment vérifier une réponse tirée d’un document ?', 'Retrouver le passage ou le repère qui la justifie.',
      'Me fier au titre seulement.', 'Le titre annonce le sujet. Cherche le mot, le nombre ou le dessin qui prouve ta réponse.'];
  if (p.subject === 'maths' || p.subject === 'physique_chimie')
    return ['Que vérifier avant de recopier un résultat ?', 'Que mon résultat répond à la question, avec la bonne unité si nécessaire.',
      'Que j’ai utilisé tous les nombres.', 'Des nombres peuvent être inutiles. Relis ce que tu cherches et vérifie ton résultat.'];
  if (p.subject === 'anglais')
    return ['Comment vérifier une phrase en anglais ?', 'Repérer qui fait l’action et vérifier le verbe.',
      'Regarder seulement la majuscule.', 'Cherche le sujet et le verbe ensemble. La majuscule indique seulement le début de la phrase.'];
  return ['Comment repérer une partie oubliée ?', 'Relire la consigne et pointer chaque action faite.',
    'Regarder seulement la dernière ligne.', 'Cherche les verbes de la consigne. Pour chacun, retrouve ce que tu as fait.'];
}

export function finalQuestion(p: MissionDraft, approved: boolean): FlashValidation15s {
  const index = approved ? p.steps.findIndex(s => s.kind === 'answer' && s.transfer && s.notion) : -1;
  const exercise = p.steps[index]?.transfer;
  const [prompt, answer, wrong, explanation] = method(p);
  const choices = exercise?.distractors ?? [{ answer: wrong, feedback: explanation }];
  const options: Omit<FlashValidation15s['options'][number], 'id'>[] = choices.map(d => ({ label: d.answer, isCorrect: false, feedback: d.feedback }));
  const slot = Array.from(exercise?.question ?? p.title).reduce((sum, c) => sum + c.charCodeAt(0), 0) % (1 + choices.length);
  options.splice(slot, 0, { label: exercise?.answer ?? answer, isCorrect: true });
  return {
    format: 'MIROIR_INVERSE',
    formatLabel: exercise ? 'Un autre exemple' : 'Ta méthode',
    ...(exercise && { transferStep: index + 1 }),
    prompt: exercise?.question ?? prompt,
    options: options.map((o, i) => ({ ...o, id: 'choix-' + (i + 1) })),
    focusEclair30sExplanation: exercise?.explanation ?? explanation,
  };
}
