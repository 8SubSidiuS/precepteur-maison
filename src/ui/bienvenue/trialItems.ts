import { instructionCue } from '@/engines/learning/instruction-cue';
import type { TrialLevel, TrialSkill } from '@/engines/learning/welcome-trials';
import { cycleOf, resolveGrade } from '@/ui/grade';

export function trialLevel(gradeText: string, age: number): TrialLevel {
  const grade = resolveGrade(gradeText, age);
  if (!grade || grade === 'CP' || grade === 'CE1' || grade === 'CE2') return 'debut';
  if (grade === 'CM1' || grade === 'CM2' || grade === '6e') return 'cycle3';
  return cycleOf(grade) === 'lycee' ? 'lycee' : 'college';
}

export interface TrialItem {
  text: string;
  question: string;
  choices: readonly string[];
  answer: string;
  hint: string;
  explanation: string;
}

function instruction(text: string, verb: string, choices: string[], answer: string, explanation: string): TrialItem {
  return { text, question: 'Que dois-tu faire ?', choices, answer, hint: instructionCue(verb), explanation };
}

function lengths(choices: string[], answer: string, hint: string, explanation: string): TrialItem {
  return { text: `Trois rubans mesurent ${choices[0]}, ${choices[1]} et ${choices[2]}.`,
    question: 'Quel ruban est le plus long ?', choices, answer, hint, explanation };
}

// Chaque paire porte sur la même opération avec un contenu et une position de réponse différents.
const ITEMS: Record<TrialLevel, Record<TrialSkill, [TrialItem, TrialItem]>> = {
  debut: {
    instruction: [
      instruction('Entoure le chat.', 'Entoure', ['Dessiner un chat', 'Faire un rond autour du chat', 'Barrer le chat'], 'Faire un rond autour du chat', 'Entourer le chat, c’est faire un rond autour de lui.'),
      instruction('Entoure la lune.', 'Entoure', ['Faire un rond autour de la lune', 'Colorier la lune', 'Dessiner la lune'], 'Faire un rond autour de la lune', 'Tu traces une boucle autour de la lune.'),
    ],
    length: [
      lengths(['3 cm', '7 cm', '5 cm'], '7 cm', 'Les barres partent du même bord. Regarde laquelle va le plus loin.', '7 cm, c’est plus long que 5 cm et que 3 cm.'),
      lengths(['8 cm', '4 cm', '6 cm'], '8 cm', 'Pars du bord gauche et suis chaque barre.', '8 cm, c’est plus long que 6 cm et que 4 cm.'),
    ],
  },
  cycle3: {
    instruction: [
      instruction('Justifie ton choix de trajet.', 'Justifie', ['Nommer le trajet', 'Dessiner le trajet', 'Dire pourquoi tu choisis ce trajet'], 'Dire pourquoi tu choisis ce trajet', 'Justifier son choix, c’est en donner une raison.'),
      instruction('Justifie le titre de ton affiche.', 'Justifie', ['Expliquer pourquoi ce titre convient', 'Recopier le titre', 'Changer le titre'], 'Expliquer pourquoi ce titre convient', 'Ta raison permet de comprendre le choix du titre.'),
    ],
    length: [
      lengths(['80 cm', '1 m', '95 cm'], '1 m', '1 mètre vaut 100 cm. Regarde les barres pour comparer 80 cm, 100 cm et 95 cm.', '1 m vaut 100 cm : c’est plus long que 95 cm et que 80 cm.'),
      lengths(['1 m', '90 cm', '105 cm'], '105 cm', '1 mètre vaut 100 cm. Compare tout en centimètres.', '105 cm dépasse 1 m (100 cm) et dépasse aussi 90 cm.'),
    ],
  },
  college: {
    instruction: [
      instruction('Déduis la saison à partir des mesures de température.', 'Déduis', ['Tirer une conclusion des mesures', 'Recopier les mesures', 'Définir une saison'], 'Tirer une conclusion des mesures', 'Déduire, c’est partir des indices donnés pour trouver la réponse logique.'),
      instruction('Déduis le lieu de la scène à partir du dialogue.', 'Déduis', ['Recopier le dialogue', 'Trouver le lieu grâce aux indices', 'Donner ton lieu préféré'], 'Trouver le lieu grâce aux indices', 'Les indices du dialogue permettent de trouver où la scène se passe.'),
    ],
    length: [
      lengths(['1,05 m', '112 cm', '1 090 mm'], '112 cm', 'Mets tout en centimètres : 1 m = 100 cm et 10 mm = 1 cm.', 'En centimètres, les trois rubans mesurent 105 cm, 112 cm et 109 cm.'),
      lengths(['970 mm', '0,95 m', '96 cm'], '970 mm', 'Mets tout en centimètres : 10 mm = 1 cm et 1 m = 100 cm.', 'En centimètres, les trois rubans mesurent 97 cm, 95 cm et 96 cm.'),
    ],
  },
  lycee: {
    instruction: [
      instruction('Nuance la conclusion de cette étude.', 'Nuance', ['Répéter la conclusion', 'Identifier une limite à sa portée', 'La rejeter entièrement'], 'Identifier une limite à sa portée', 'Nuancer une conclusion, c’est préciser dans quelles conditions elle vaut.'),
      instruction('Nuance l’affirmation de cet éditorial.', 'Nuance', ['Relire son titre', 'Approuver toute l’affirmation', 'Préciser un cas où elle vaut moins bien'], 'Préciser un cas où elle vaut moins bien', 'Préciser une exception permet de nuancer l’affirmation.'),
    ],
    length: [
      lengths(['0,092 m', '7,05 cm', '81,5 mm'], '0,092 m', 'Choisis une même unité avant de comparer les décimales.', 'En millimètres, on compare 92, 70,5 et 81,5.'),
      lengths(['0,053 m', '64,2 mm', '6,08 cm'], '64,2 mm', 'Convertis les trois valeurs dans la même unité.', 'En millimètres, on compare 53, 64,2 et 60,8.'),
    ],
  },
};

export function trialItem(skill: TrialSkill, level: TrialLevel, review: boolean): TrialItem {
  return ITEMS[level][skill][review ? 1 : 0];
}

/** Énoncé complet du bouton de lecture, dans l'ordre affiché. */
export function trialQuestionSpeech(item: TrialItem): string {
  return `${item.text} ${item.question} ${item.choices.join('. ')}.`;
}

export function trialFeedbackSpeech(item: TrialItem, shown: boolean): string {
  return shown ? `On regarde ensemble. ${item.explanation}` : `Oui ! ${item.explanation}`;
}
