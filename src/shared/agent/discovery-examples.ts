import type { Discovery } from './discovery';

// Petites expériences autonomes. Elles ne dépendent ni d’un profil ni d’un intérêt supposé.
export const introductions = {
  maths: {
    demonstration: { type: 'perimeter', width: 3, height: 3, unit: 'm' },
    question: 'Pour entourer un jardin carré de 3 m de côté, tu as 10 m de grillage. Est-ce assez ?',
    guesses: ['Oui, il en restera', 'Non, il en manquera'],
    answer: 'Non, il en manquera',
    explanation:
      'Imagine le tour du carré. Les quatre côtés de 3 m font 12 m en tout. Il manque 2 m de grillage.',
    usefulness: 'Le périmètre te dit quelle longueur de grillage acheter pour fermer le jardin.',
    application: 'Suis le bord d’un livre avec ton doigt. Où dois-tu t’arrêter pour avoir fait un tour ?',
    application_example:
      'Je m’arrête quand je reviens à mon point de départ. Si je continue, je compte deux fois une partie du bord.',
  },
  histoire_geo: {
    demonstration: {
      type: 'compare',
      challenge: {
        question: 'Dans quelle scène es-tu près du grand temple d’Athéna ?',
        answer: 'Sur la colline',
        next_case: {
          text: 'Tu vois un pêcheur qui installe son étal pour vendre des poissons.',
          question: 'Où le pêcheur a-t-il le plus de chances de trouver des clients ?',
          focus: 'installe son étal',
          answer: 'Au marché',
          result:
            'Un étal sert à présenter les poissons aux clients. Le pêcheur rejoint les marchands sur la place en bas de la colline, loin des temples.',
        },
      },
      items: [
        {
          label: 'Au marché',
          text: 'Sur l’Agora, un marchand pèse des olives.',
          focus: 'Agora',
          result: 'Tu es sur la place où l’on achète et où l’on discute.',
        },
        {
          label: 'Sur la colline',
          text: 'Sur l’Acropole, tu passes devant le Parthénon.',
          focus: 'Acropole',
          result: 'Tu es près des temples.',
        },
      ],
    },
    question: 'Dans l’Athènes antique, tu veux acheter des olives et écouter les débats. Où vas-tu ?',
    guesses: ['Sur l’Acropole', 'Sur l’Agora'],
    answer: 'Sur l’Agora',
    explanation:
      'L’Agora est la place du marché et des discussions. Sur la colline de l’Acropole, on trouve les temples.',
    usefulness:
      'Sur un plan de la cité, tu peux maintenant retrouver la place du marché et la colline des temples.',
    application: 'Imagine le chemin du marché au Parthénon. Faudra-t-il monter ou descendre ?',
    application_example:
      'Je dois monter. Je quitte la place du marché pour rejoindre le temple sur la colline.',
  },
  svt: {
    demonstration: {
      type: 'compare',
      items: [
        {
          label: 'En terre',
          text: 'Les racines trouvent les sels minéraux dans l’eau du sol.',
          focus: 'eau du sol',
          result: 'Avec de l’air et de la lumière, la plante peut grandir.',
        },
        {
          label: 'Sans terre',
          text: 'Les racines trouvent les sels minéraux dans l’eau du bac.',
          focus: 'eau du bac',
          result: 'La plante peut aussi grandir si elle reçoit toujours de l’air et de la lumière.',
        },
      ],
    },
    question:
      'Une plante verte peut-elle grandir sans terre si ses racines baignent dans de l’eau enrichie en sels minéraux ?',
    guesses: ['Oui, avec de la lumière et de l’air', 'Non, il faut forcément de la terre'],
    answer: 'Oui, avec de la lumière et de l’air',
    explanation:
      'Dans un pot, les racines puisent de l’eau et des sels minéraux. On peut aussi les leur apporter directement dans l’eau.',
    usefulness: 'Tu peux comprendre comment on cultive des salades sans terre dans certaines serres.',
    application: 'Regarde une plante. D’où viennent l’eau et la lumière qu’elle reçoit ?',
    application_example:
      'Pour une plante en pot près de la fenêtre, la lumière passe par la vitre. Les racines prennent l’eau dans la terre humide.',
  },
  anglais: {
    demonstration: {
      type: 'compare',
      challenge: {
        question: 'Dans quelle phrase la personne prend-elle le ferry sans exception ?',
        answer: 'Chaque fois',
        next_case: {
          text: 'I take the train most days, but sometimes I walk.',
          question: 'Que dit cette personne de ses trajets en train ?',
          focus: 'sometimes I walk',
          answer: 'La plupart du temps',
          result:
            'Certains jours, cette personne va à pied. Le train est son moyen de transport habituel, avec des exceptions.',
        },
      },
      items: [
        {
          label: 'La plupart du temps',
          text: 'I usually take the ferry.',
          focus: 'usually',
          result: 'Je prends le ferry d’habitude. Un trajet en bus reste possible.',
        },
        {
          label: 'Chaque fois',
          text: 'I always take the ferry.',
          focus: 'always',
          result: 'Je prends toujours le ferry. Il n’y a aucune exception.',
        },
      ],
    },
    question: 'Le capitaine dit « I usually take the ferry ». Un matin, il prend le bus. Est-ce possible ?',
    guesses: ['Oui', 'Non'],
    answer: 'Oui',
    explanation:
      '« Usually » veut dire « d’habitude ». Le capitaine peut donc changer de trajet certains jours.',
    usefulness: 'Tu peux raconter une habitude en anglais même si tu fais parfois autrement.',
    application: 'Pense à une habitude du matin. Y a-t-il des jours où elle change ?',
    application_example:
      'Je peux dire « I usually walk to school. » Si je prends parfois le bus, ma phrase reste vraie.',
  },
  francais: {
    demonstration: {
      type: 'compare',
      items: [
        {
          label: 'Sans adjectif',
          text: 'Les maisons sont au bout du chemin.',
          focus: 'maisons',
          result: 'Tu sais où elles sont.',
        },
        {
          label: 'Avec adjectif',
          text: 'Les petites maisons sont au bout du chemin.',
          focus: 'petites',
          result: 'Tu connais aussi leur taille.',
        },
      ],
    },
    question:
      'Dans « les petites maisons », quel mot peux-tu enlever tout en gardant le nom et son déterminant ?',
    guesses: ['les', 'petites', 'maisons'],
    answer: 'petites',
    explanation:
      '« Les maisons » suffit pour nommer ce dont on parle. L’adjectif « petites » précise leur taille.',
    usefulness: 'Dans un récit, un adjectif aide le lecteur à imaginer la scène.',
    application: 'Choisis un objet. Trouve un adjectif qui aide à le reconnaître.',
    application_example:
      'Si deux trousses sont posées sur la table, je peux dire « la trousse bleue ». L’adjectif indique laquelle prendre.',
  },
} satisfies Record<string, Discovery>;
