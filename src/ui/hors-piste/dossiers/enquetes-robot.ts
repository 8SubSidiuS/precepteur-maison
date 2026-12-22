export const AVIS = ['Je le crois', 'J’en doute', 'Je ne sais pas encore'] as const;
export type Avis = (typeof AVIS)[number];
export type Verdict = 'confirme' | 'contredit' | 'insuffisant';
export type Prevision = 0 | 1 | 2;
export type Comparaison = 'pareil' | 'different';
export const COMPARAISON: Record<Comparaison, string> = {
  pareil: 'C’est ce que j’avais prévu',
  different: 'J’avais prévu autre chose',
};
export const QUESTION_COMPARAISON = 'Compare ta prévision au résultat. Que remarques-tu ?';
export const INDICE_COMPARAISON = 'Relis ta prévision, puis regarde ce qui s’est passé dans le test.';
export const SANS_PREVISION = 'Je ne sais pas encore';
export const REPONSES_ROBOT: Record<Avis, string> = {
  'Je le crois': 'Moi aussi ! Tu as raison de le croire !',
  'J’en doute': 'Moi aussi ! Tu as raison de douter de cette idée !',
  'Je ne sais pas encore': 'Moi, je parie que cette idée est vraie. Tu peux me croire !',
};

/** Observations fictives à comparer, sans réponse d’une IA ni recherche à lancer. */
export interface EnqueteRobot {
  titre: string;
  idee: string;
  preuveEnPremier?: boolean;
  prevision: { question: string; choix: [string, string, typeof SANS_PREVISION]; observe: 0 | 1 };
  echo: { action: string; resultat: string; retour: string };
  preuve: { action: string; resultat: string; retour: string; verdict: 'confirme' | 'contredit' };
  indice: string;
}

export const ENQUETES_ROBOT: EnqueteRobot[] = [
  {
    titre: 'Le bateau et les pneus',
    idee: 'Ce ferry a besoin des pneus de ses camions pour flotter.',
    prevision: {
      question: 'Sans les camions, que penses-tu voir ?',
      choix: ['Le ferry coule', 'Le ferry flotte encore', SANS_PREVISION],
      observe: 1,
    },
    echo: {
      action: 'Demander au robot s’il est sûr',
      resultat: 'Le robot répète : « Oui, j’en suis sûr ! »',
      retour: 'Il répète son avis sans te donner de nouvel indice.',
    },
    preuve: {
      action: 'Regarder le ferry sans les camions',
      verdict: 'contredit',
      resultat: 'Tous les camions sont descendus. Le garage du ferry est vide. Le ferry flotte encore.',
      retour: 'Le ferry flotte alors que les pneus sont à quai. Il peut flotter sans eux.',
    },
    indice: 'Regarde le garage vide. Le ferry flotte-t-il encore ?',
  },
  {
    titre: 'La poudre des grimpeurs',
    preuveEnPremier: true,
    idee: 'La magnésie peut aider une grimpeuse à garder les mains sèches.',
    prevision: {
      question: 'Avec de la poudre sur une seule main humide, que penses-tu voir ?',
      choix: ['Seule la main avec la poudre devient sèche', 'Les deux mains restent humides', SANS_PREVISION],
      observe: 0,
    },
    echo: {
      action: 'Regarder la main qui tient une prise',
      resultat: 'Une grimpeuse serre une prise. Ses doigts sont couverts de poudre blanche.',
      retour: 'On voit la poudre. On ne sait pas si sa main est plus sèche.',
    },
    preuve: {
      action: 'Comparer ses deux mains humides',
      verdict: 'confirme',
      resultat: 'La grimpeuse met de la magnésie sur une seule main humide. Cette main devient sèche. L’autre est encore humide.',
      retour: 'La main avec la poudre est devenue sèche. Ce test montre que la magnésie peut aider.',
    },
    indice: 'Quelle main devient sèche dans le test : celle avec la poudre ou l’autre ?',
  },
];

export function lecturePrevision(scene: EnqueteRobot) {
  return [scene.prevision.question, ...scene.prevision.choix.map(choix => choix + '.')].join(' ');
}

export function lectureComparaison(scene: EnqueteRobot, prevision: Prevision) {
  return ['Ta prévision.', scene.prevision.choix[prevision] + '.', 'Ce que tu observes.', scene.preuve.resultat].join(' ');
}

export const LECTURE_QUESTION_COMPARAISON = [QUESTION_COMPARAISON, ...Object.values(COMPARAISON).map(choix => choix + '.')].join(' ');

export function lecturesPrevisionsRobot() {
  return [LECTURE_QUESTION_COMPARAISON, INDICE_COMPARAISON, ...ENQUETES_ROBOT.flatMap(scene =>
    [lecturePrevision(scene), ...([0, 1, 2] as const).map(index => lectureComparaison(scene, index))])];
}

export interface BrouillonRobot {
  manche: number;
  avis: Avis;
  robotInterroge?: boolean;
  observation?: 'echo' | 'preuve';
  prevision?: Prevision;
  comparaison?: Comparaison;
  verdict?: Verdict;
}

export function accordPrevision(scene: EnqueteRobot, prevision?: Prevision): Comparaison | null {
  if (prevision === undefined || prevision === 2) return null;
  return prevision === scene.prevision.observe ? 'pareil' : 'different';
}

export function reprendreRobot(brut: unknown, manche: number): BrouillonRobot | null {
  const scene = ENQUETES_ROBOT[manche];
  if (!scene || !brut || typeof brut !== 'object') return null;
  const b = brut as Partial<BrouillonRobot>;
  if (b.manche !== manche || !b.avis || !AVIS.includes(b.avis)) return null;
  if (b.robotInterroge !== true) return { manche, avis: b.avis };
  const observation = b.observation === 'echo' || b.observation === 'preuve' ? b.observation : undefined;
  if (!observation) return { manche, avis: b.avis, robotInterroge: true };
  const prevision = b.prevision === 0 || b.prevision === 1 || b.prevision === 2 ? b.prevision : undefined;
  const attendu = accordPrevision(scene, prevision);
  const comparaison = attendu && (b.comparaison === 'pareil' || b.comparaison === 'different') ? b.comparaison : undefined;
  const peutJuger = observation === 'echo' || prevision === 2 || (attendu !== null && comparaison === attendu);
  const verdict = peutJuger && (b.verdict === 'confirme' || b.verdict === 'contredit' || b.verdict === 'insuffisant') ? b.verdict : undefined;
  return { manche, avis: b.avis, robotInterroge: true, observation, prevision, comparaison, verdict };
}
