import type { Comparison, Challenge } from '@/shared/agent/demonstration';

// Le titre et l'explication ne sont visibles qu'après le choix. Les deux
// textes et la question doivent donc suffire pour décider.
function pair(
  question: string,
  answer: string,
  items: Comparison['items'],
  next_case: NonNullable<Challenge['next_case']>,
  rectangle?: Challenge['rectangle']
): Comparison {
  return {
    type: 'compare',
    items,
    challenge: { question, answer, next_case, ...(rectangle && { rectangle }) },
  };
}

export const comparisons = {
  maths: pair(
    'Pour quel projet faut-il mesurer le périmètre ?',
    'Le périmètre',
    [
      {
        label: 'L’aire',
        text: 'Je veux couvrir tout le fond du cadre.',
        focus: 'couvrir tout le fond',
        result: 'Je compte les carrés qui recouvrent la surface.',
      },
      {
        label: 'Le périmètre',
        text: 'Je veux un ruban tout autour du cadre.',
        focus: 'tout autour',
        result: 'Le ruban suit le bord. J’additionne les quatre longueurs.',
      },
    ],
    {
      text: 'La piscine est rectangulaire. Tu veux carreler tout le fond.',
      question: 'Quelle mesure te faut-il pour acheter les carreaux ?',
      focus: 'carreler tout le fond',
      answer: 'L’aire',
      result:
        'Les carreaux doivent recouvrir toute la surface. En mesurant seulement le tour, tu oublierais le milieu.',
    },
    { perimeter: 'Le périmètre', area: 'L’aire' }
  ),
  histoire_geo: pair(
    'Dans quel cas faut-il monter sur l’Acropole d’Athènes ?',
    'L’Acropole',
    [
      {
        label: 'L’Acropole',
        text: 'Un visiteur veut voir le temple du Parthénon.',
        focus: 'le temple du Parthénon',
        result: 'Le Parthénon se trouve en haut de la colline, sur l’Acropole.',
      },
      {
        label: 'L’Agora',
        text: 'Un visiteur veut acheter du miel sur la place du marché.',
        focus: 'la place du marché',
        result: 'Les marchands se retrouvent en bas, sur l’Agora.',
      },
    ],
    {
      text: 'Un potier athénien apporte ses bols pour les vendre aux passants.',
      question: 'Où a-t-il intérêt à s’installer ?',
      focus: 'les vendre',
      answer: 'L’Agora',
      result: 'Il cherche des acheteurs. Il va sur la place du marché, en bas de la colline des temples.',
    }
  ),
  svt: pair(
    'Quelle plante manque de lumière ?',
    'La lumière',
    [
      {
        label: 'L’eau',
        text: 'Le pot est au soleil. La terre est sèche depuis plusieurs jours.',
        focus: 'La terre est sèche',
        result: 'Au soleil, la plante reçoit de la lumière. Ses racines ont besoin d’eau.',
      },
      {
        label: 'La lumière',
        text: 'Le pot est dans un placard fermé. La terre est humide.',
        focus: 'placard fermé',
        result: 'La plante a de l’eau, mais ses feuilles restent dans le noir.',
      },
    ],
    {
      text: 'Près de la fenêtre, le basilic reçoit du soleil. Sa terre est toute sèche.',
      question: 'Que manque-t-il surtout à cette plante ?',
      focus: 'terre est toute sèche',
      answer: 'L’eau',
      result:
        'La lumière arrive déjà par la fenêtre. Il faut humidifier la terre pour que les racines puissent y puiser de l’eau.',
    }
  ),
  anglais: pair(
    'Qui peut parfois aller à l’école à pied au lieu de prendre le bus ?',
    'La plupart du temps',
    [
      {
        label: 'La plupart du temps',
        text: 'I usually go to school by bus.',
        focus: 'usually',
        result: 'D’habitude, je prends le bus. Certains jours, je peux faire le trajet à pied.',
      },
      {
        label: 'Sans exception',
        text: 'I always go to school by bus.',
        focus: 'always',
        result: 'Je prends le bus à chaque fois. Un trajet entièrement à pied serait une exception.',
      },
    ],
    {
      text: 'I read before bed every night, even on holiday.',
      question: 'Que dit cette personne de sa lecture du soir ?',
      focus: 'every night',
      answer: 'Sans exception',
      result:
        'Même en vacances, elle lit tous les soirs. Dire qu’elle lit d’habitude laisserait la possibilité de sauter un soir.',
    }
  ),
  francais: pair(
    'Dans quelle phrase le mot « rose » donne-t-il une couleur ?',
    'Un adjectif',
    [
      {
        label: 'Un nom',
        text: 'Une rose pousse près du banc.',
        focus: 'Une rose',
        result: 'Le mot désigne une fleur. On peut en compter une, deux ou trois.',
      },
      {
        label: 'Un adjectif',
        text: 'Une fleur rose pousse près du banc.',
        focus: 'fleur rose',
        result: 'Le mot précise comment est la fleur. On peut le remplacer par « rouge ».',
      },
    ],
    {
      text: 'Un papillon orange se pose sur la vitre.',
      question: 'Quel est le rôle du mot « orange » ?',
      focus: 'papillon orange',
      answer: 'Un adjectif',
      result:
        'Ici, « orange » donne la couleur du papillon. Ce mot désignerait un fruit dans « Je mange une orange ».',
    }
  ),
  physique_chimie: pair(
    'Dans quel cas de la matière peut-elle quitter le récipient ?',
    'Récipient ouvert',
    [
      {
        label: 'Récipient ouvert',
        text: 'De l’eau reste dans un bocal sans couvercle.',
        focus: 'sans couvercle',
        result: 'De la vapeur d’eau peut partir dans l’air de la pièce.',
      },
      {
        label: 'Récipient fermé',
        text: 'De l’eau reste dans un bocal hermétiquement fermé.',
        focus: 'hermétiquement fermé',
        result: 'Même si de l’eau s’évapore, la vapeur reste dans le bocal.',
      },
    ],
    {
      text: 'On pèse une boîte étanche avant et après la fonte du glaçon enfermé dedans.',
      question: 'De quel type de récipient s’agit-il ?',
      focus: 'boîte étanche',
      answer: 'Récipient fermé',
      result: 'Le glaçon change d’état. Rien ne sort de la boîte, donc la masse de l’ensemble ne change pas.',
    }
  ),
  technologie: pair(
    'Dans quelle règle faut-il que les deux conditions soient vraies ?',
    'Les deux conditions',
    [
      {
        label: 'Une condition suffit',
        text: 'Le robot avance si tu appuies sur le bouton bleu ou sur le bouton vert.',
        focus: 'ou sur',
        result: 'Un seul des deux boutons suffit pour avancer.',
      },
      {
        label: 'Les deux conditions',
        text: 'Le robot avance si tu appuies sur le bouton bleu et sur le bouton vert.',
        focus: 'et sur',
        result: 'Avec un seul bouton enfoncé, le robot reste sur place.',
      },
    ],
    {
      text: 'Le coffre s’ouvre avec le code seul. La clé seule permet aussi de l’ouvrir.',
      question: 'Quelle règle programmer ?',
      focus: 'le code seul',
      answer: 'Une condition suffit',
      result:
        'Le code suffit, la clé aussi. Avec ET, il faudrait les présenter ensemble. Ici, on utilise OU.',
    }
  ),
  eps: pair(
    'Dans quel relais le témoin continue-t-il sa course sans attendre ?',
    'Un échange en mouvement',
    [
      {
        label: 'Un échange en mouvement',
        text: 'Le coureur avance dès qu’il reçoit le témoin.',
        focus: 'dès qu’il reçoit',
        result: 'Le témoin poursuit son chemin sans pause.',
      },
      {
        label: 'Un échange avec une pause',
        text: 'Le coureur attend deux secondes avant de repartir avec le témoin.',
        focus: 'attend deux secondes',
        result: 'Le chronomètre continue pendant ces deux secondes.',
      },
    ],
    {
      text: 'Au moment du passage, les deux élèves courent côte à côte sans s’arrêter.',
      question: 'Quel type de passage observes-tu ?',
      focus: 'sans s’arrêter',
      answer: 'Un échange en mouvement',
      result:
        'Le témoin change de main pendant la course. Aucun des deux élèves ne s’immobilise pour le transmettre.',
    }
  ),
  source: pair(
    'Dans quel cas peux-tu vérifier qui a écrit le message ?',
    'La source est visible',
    [
      {
        label: 'La source manque',
        text: 'Une capture du message circule sans signature ni lien.',
        focus: 'sans signature ni lien',
        result: 'La personne qui partage le message ne l’a peut-être pas écrit.',
      },
      {
        label: 'La source est visible',
        text: 'Le lien ouvre la publication signée sur le site du collège.',
        focus: 'publication signée',
        result: 'Tu peux lire la signature sur la page qui a publié le message.',
      },
    ],
    {
      text: 'On te transfère une annonce copiée dans un message. Personne ne sait qui l’a publiée.',
      question: 'Que peux-tu dire de l’origine de cette annonce ?',
      focus: 'Personne ne sait qui',
      answer: 'La source manque',
      result:
        'Tu connais la personne qui a transféré le message. Il faut encore retrouver la publication d’origine pour vérifier l’auteur.',
    }
  ),
  tempo: pair(
    'Quand le tempo de la chanson change-t-il ?',
    'Le tempo',
    [
      {
        label: 'Le volume',
        text: 'La chanteuse chante plus fort en gardant la même pulsation.',
        focus: 'plus fort',
        result: 'Le son porte plus loin, mais les battements restent aussi espacés.',
      },
      {
        label: 'Le tempo',
        text: 'La chanteuse accélère et les battements se rapprochent.',
        focus: 'se rapprochent',
        result: 'Tu dois taper des mains plus vite pour la suivre.',
      },
    ],
    {
      text: 'Le batteur joue de moins en moins fort. Ses coups restent espacés de la même façon.',
      question: 'Qu’est-ce qui change ?',
      focus: 'moins en moins fort',
      answer: 'Le volume',
      result:
        'Le son devient plus doux. L’écart entre les coups ne change pas, donc tu peux garder la même pulsation.',
    }
  ),
  depth: pair(
    'Quand l’arbre qui te paraît le plus petit est-il forcément le plus loin ?',
    'Même taille réelle',
    [
      {
        label: 'Même taille réelle',
        text: 'Tu vois deux arbres aussi grands en réalité. L’un te paraît plus petit.',
        focus: 'aussi grands en réalité',
        result: 'Le plus éloigné paraît plus petit.',
      },
      {
        label: 'Tailles réelles inconnues',
        text: 'Tu vois deux arbres de hauteurs inconnues. L’un te paraît plus petit.',
        focus: 'hauteurs inconnues',
        result: 'L’un peut être plus petit en réalité. La taille que tu vois ne suffit pas.',
      },
    ],
    {
      text: 'Deux vélos du même modèle et de même taille sont sur une route. L’un te paraît plus petit.',
      question: 'Quelle information t’aide à trouver le vélo le plus éloigné ?',
      focus: 'de même taille',
      answer: 'Même taille réelle',
      result:
        'Tu sais que les vélos sont aussi grands l’un que l’autre. Celui qui paraît plus petit est donc plus loin.',
    }
  ),
  roots: pair(
    'Dans quelle phrase « feuille » désigne-t-il une partie de plante ?',
    'Une partie de plante',
    [
      {
        label: 'Du papier',
        text: 'La feuille sort de l’imprimante.',
        focus: 'l’imprimante',
        result: 'Le mot voisin évoque une page que l’on imprime.',
      },
      {
        label: 'Une partie de plante',
        text: 'La feuille pousse au bout de la branche.',
        focus: 'la branche',
        result: 'Le contexte indique que la feuille appartient à un arbre.',
      },
    ],
    {
      text: 'Plie la feuille en deux pour fabriquer un avion en origami.',
      question: 'Que désigne « feuille » dans cette consigne ?',
      focus: 'avion en origami',
      answer: 'Du papier',
      result:
        'L’origami est l’art du pliage de papier. C’est le projet d’avion qui permet de choisir ce sens du mot.',
    }
  ),
  dialogue: pair(
    'Dans quelle scène la personne cherche-t-elle plutôt son chemin ?',
    'Une direction',
    [
      {
        label: 'Une direction',
        text: 'Elle montre un nom de rue et désigne le carrefour.',
        focus: 'le carrefour',
        result: 'Le nom de rue et le geste vers la route donnent deux indices.',
      },
      {
        label: 'Un prix',
        text: 'Elle montre une pomme et ouvre son porte-monnaie.',
        focus: 'son porte-monnaie',
        result: 'Le geste vers l’argent fait penser à un achat.',
      },
    ],
    {
      text: 'Au marché, une cliente montre un panier et tend des pièces au vendeur.',
      question: 'Que cherche-t-elle probablement à connaître ?',
      focus: 'tend des pièces',
      answer: 'Un prix',
      result:
        'Les pièces indiquent que la cliente veut payer. Pour demander son chemin, elle aurait plutôt montré une adresse.',
    }
  ),
};
