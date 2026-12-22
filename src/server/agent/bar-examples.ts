import type { Discovery, Revisits } from '@/shared/agent/discovery';

// Une même représentation, mais l'inconnue change de place. Les variantes
// gardent la difficulté et ne demandent aucune conversion.
export const barExamples = {
  notion: 'Reconnaître le tout et les parts',
  discovery: {
    question:
      'Tu verses 15 cL de jus de pomme et 25 cL de jus de poire dans un pichet vide. Quelle quantité de jus obtiens-tu ?',
    guesses: ['10 cL', '40 cL'],
    answer: '40 cL',
    explanation:
      'Les deux jus restent dans le pichet. La quantité totale est plus grande que celle de chaque jus.',
    usefulness: 'Tu peux prévoir si le mélange tiendra dans le pichet avant de verser.',
    application: 'Un pichet de 35 cL suffit-il pour ton mélange ?',
    application_example: 'Il manque 5 cL de place. Je choisis un pichet plus grand pour éviter de déborder.',
    demonstration: {
      type: 'bars',
      unit: 'cL',
      model: {
        kind: 'sum',
        parts: [
          { value: 15, name: 'pomme' },
          { value: 25, name: 'poire' },
        ],
      },
    },
  },
  revisits: [
    {
      question:
        'Une gourde contient 75 cL de jus. Tu sers 30 cL à un ami. Combien reste-t-il dans la gourde ?',
      hint: 'Imagine toute la gourde avant de servir. Quelle partie est déjà dans le verre ?',
      hint_focus: 'reste-t-il',
      answer: '45 cL',
      explanation: 'Les 30 cL du verre faisaient partie des 75 cL. Il reste moins de jus qu’au départ.',
      distractors: [
        {
          answer: '105 cL',
          feedback: 'Le jus passe de la gourde au verre. Est-ce que la gourde se remplit ?',
        },
      ],
      demonstration: { type: 'bars', unit: 'cL', model: { kind: 'missing', total: 75, known: 30 } },
      retry: {
        question: 'Tu as un ruban de 90 cm. Tu coupes 35 cm pour un cadeau. Quelle longueur te reste-t-il ?',
        hint: 'Imagine le ruban entier. Quelle partie est déjà sur le cadeau ?',
        hint_focus: 'Tu coupes',
        answer: '55 cm',
        explanation: 'Le morceau du cadeau et le morceau restant formaient le ruban de départ.',
        distractors: [
          {
            answer: '125 cm',
            feedback: 'Après la coupe, le morceau qui reste est plus court que le ruban entier.',
          },
        ],
        link: 'Le verre servi et le morceau coupé sont pris dans un tout déjà connu.',
        demonstration: { type: 'bars', unit: 'cm', model: { kind: 'missing', total: 90, known: 35 } },
      },
    },
    {
      question:
        'Pour la fête de l’école, tu prépares 3 guirlandes de 65 cm chacune. Quelle longueur de fil faut-il en tout ?',
      hint: 'Imagine tes guirlandes bout à bout. Combien de fois retrouves-tu la même longueur ?',
      hint_focus: 'chacune',
      answer: '195 cm',
      explanation: 'Chaque guirlande demande la même longueur de fil. On compte trois fois cette longueur.',
      distractors: [
        {
          answer: '68 cm',
          feedback: 'Le nombre de guirlandes indique combien de longueurs tu dois compter.',
        },
      ],
      bridge:
        'Dans la gourde, tu connaissais le tout. Pour les guirlandes, tu connais les parts et tu cherches le tout.',
      demonstration: { type: 'bars', unit: 'cm', model: { kind: 'groups', count: 3, each: 65 } },
      retry: {
        question:
          'Tu prépares 4 sachets de graines de 25 g chacun. Quelle masse de graines te faut-il au total ?',
        hint: 'Dessine un trait pour chaque sachet. Quelle masse représente un trait ?',
        hint_focus: 'chacun',
        answer: '100 g',
        explanation: 'Chaque sachet contient la même masse de graines. On compte cette masse quatre fois.',
        distractors: [
          {
            answer: '29 g',
            feedback: 'Le 4 compte des sachets, pas des grammes. Tu ne peux pas l’ajouter à 25 g.',
          },
        ],
        link: 'Pour réunir des parts égales, multiplie la valeur d’une part par le nombre de parts.',
        demonstration: { type: 'bars', unit: 'g', model: { kind: 'groups', count: 4, each: 25 } },
      },
    },
    {
      question:
        'Tu répartis 96 g de graines à parts égales dans 4 mangeoires. Combien de grammes mets-tu dans chaque mangeoire ?',
      hint: 'Les graines sont déjà pesées toutes ensemble. Que représente une seule mangeoire ?',
      hint_focus: 'à parts égales',
      answer: '24 g',
      explanation:
        'Les quatre mangeoires reçoivent la même masse. Pour vérifier, quatre fois 24 g redonnent 96 g.',
      distractors: [
        { answer: '384 g', feedback: 'Une mangeoire reçoit seulement une partie des graines disponibles.' },
      ],
      bridge:
        'Pour les guirlandes, tu réunissais des parts égales. Pour les mangeoires, tu pars du tout et tu cherches une part.',
      demonstration: { type: 'bars', unit: 'g', model: { kind: 'share', total: 96, count: 4 } },
      retry: {
        question:
          'Tu découpes une corde de 84 cm en 3 morceaux de même longueur. Combien mesure un morceau ?',
        hint: 'Imagine les morceaux remis bout à bout. Que mesure la corde entière ?',
        hint_focus: 'de même longueur',
        answer: '28 cm',
        explanation: 'Chaque morceau représente un tiers de la corde. Trois fois 28 cm redonnent 84 cm.',
        distractors: [
          { answer: '252 cm', feedback: 'Un morceau doit être plus court que la corde entière.' },
        ],
        link: 'Dans les deux cas, on connaît le tout et le nombre de parts égales. On cherche la valeur d’une part.',
        demonstration: { type: 'bars', unit: 'cm', model: { kind: 'share', total: 84, count: 3 } },
      },
    },
  ],
} satisfies { notion: string; discovery: Discovery; revisits: Revisits };
