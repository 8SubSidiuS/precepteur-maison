import { barExamples } from './bar-examples';
import { comparisons } from './comparisons';
import { z } from 'zod';
import { checkSequence } from '@/shared/agent/discovery-checks';
import { discoveryKey, discoverySchema, previewSequence, revisitsSchema } from '@/shared/agent/discovery';
import { introductions } from '@/shared/agent/discovery-examples';
import type { LessonSubject } from '@/shared/agent/college-subjects';
import type { Discovery, Retry, Revisits } from '@/shared/agent/discovery';
import { NEEDS_THE_LESSON_ON_SCREEN } from '@/shared/agent/recall';
import { notionSchema, transferSchema } from '@/shared/agent/practice';
import { text } from '@/shared/agent/plain-text';
import { subject } from '@/shared/agent/schema';

export const discoveryRequest = z
  .object({
    subject,
    template: z
      .literal('bars')
      .optional()
      .describe(
        'Avec subject maths seul, exemple complet sur les parties et le tout. Ne pas recopier template dans le brouillon.'
      ),
    notion: notionSchema.optional(),
    transfer: transferSchema.optional().describe('Devoir uniquement. Défi distinct de la consigne et des trois rappels. Relecture parentale requise.'),
    discovery: discoverySchema.optional(),
    revisits: revisitsSchema.optional(),
    original_question: text(180)
      .optional()
      .describe('Énoncé scolaire initial pour détecter les répétitions. Aucune réponse d’enfant.'),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (
      item.template &&
      (item.subject !== 'maths' || item.discovery || item.revisits || item.transfer || item.notion || item.original_question)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['template'],
        message:
          'Demander le modèle bars avec subject maths seul. Retirer template pour vérifier un contenu.',
      });
    }
    const originals=item.original_question ? [item.original_question] : [];
    if (item.transfer) {
      if (!item.notion || !item.revisits || NEEDS_THE_LESSON_ON_SCREEN.test(item.transfer.question) ||
          originals.some(q=>discoveryKey(q)===discoveryKey(item.transfer!.question))) {
        ctx.addIssue({code:'custom',path:['transfer'],message:'Joindre la notion et trois rappels. Le défi doit se comprendre seul et changer la situation initiale.'});
      }
      originals.push(item.transfer.question);
    }
    checkSequence(item, originals, ctx);
    if (!item.discovery && !item.revisits && (item.notion || item.original_question))
      ctx.addIssue({
        code: 'custom',
        path: ['discovery'],
        message:
          'Envoyer la matière seule pour un exemple, ou joindre discovery ou revisits avec la notion choisie.',
      });
  });

function card(
  question: string,
  answer: string,
  explanation: string,
  wrong: string,
  feedback: string,
  hint: string,
  hint_focus: string,
  retry?: Retry,
  demonstration?: Revisits[number]['demonstration']
): Revisits[number] {
  return {
    question,
    answer,
    explanation,
    hint,
    hint_focus,
    ...(retry && { retry }),
    ...(demonstration && { demonstration }),
    distractors: [{ answer: wrong, feedback }],
  };
}

type Sequence = { notion: string; discovery: Discovery; revisits: Revisits };

function sequence(
  notion: string,
  question: string,
  yes: string,
  no: string,
  explanation: string,
  usefulness: string,
  revisits: Revisits,
  application: string,
  application_example: string
): Sequence {
  return {
    notion,
    discovery: {
      question,
      guesses: [no, yes],
      answer: yes,
      explanation,
      usefulness,
      application,
      application_example,
    },
    revisits,
  };
}

const tempo = sequence(
  'Le tempo',
  'Tu chantes la même mélodie deux fois plus vite. Qu’est-ce qui a forcément changé ?',
  'Le tempo',
  'Le volume',
  'Le tempo indique la vitesse de la pulsation. Tu peux accélérer tout en gardant la même force de voix.',
  'En marquant la pulsation avec la main, tu peux rester en rythme avec les autres.',
  [
    card(
      'Que décrit le tempo ?',
      'La vitesse de la pulsation',
      'La pulsation peut être lente ou rapide.',
      'La hauteur du son',
      'La hauteur distingue les sons graves des sons aigus.',
      'Quand tu tapes la pulsation, qu’est-ce qui peut accélérer ?',
      'le tempo'
    ),
    card(
      'Une chorale chante de plus en plus vite. Comment espacer les gestes qui marquent chaque pulsation ?',
      'Les rapprocher',
      'Le temps entre les pulsations diminue.',
      'Les éloigner',
      'Des gestes plus espacés ralentissent la pulsation.',
      'Imagine une horloge dont les aiguilles accélèrent. Attends-tu plus longtemps entre deux battements ?',
      'de plus en plus vite',
      {
        question:
          'Tu danses sur une chanson. Le tempo ralentit. Comment taper des mains sur chaque pulsation ?',
        answer: 'En espaçant les frappes',
        explanation: 'Chaque pulsation arrive un peu plus tard.',
        distractors: [
          { answer: 'En tapant moins fort', feedback: 'Le volume peut changer sans que la vitesse change.' },
        ],
        hint: 'Pense au temps que tu attends avant de taper à nouveau.',
        hint_focus: 'ralentit',
        link: 'En chantant ou en dansant, le tempo règle le temps entre deux gestes.',
        application: 'Pourquoi taper plus fort ne suffit-il pas pour suivre une chanson qui accélère ?',
        application_example:
          'Je dois laisser moins de temps entre les frappes. Leur force change le volume du son.',
      }
    ),
    card(
      'Deux morceaux ont la même pulsation. Le second est joué moins fort. Lequel est le plus rapide ?',
      'Ils vont à la même vitesse',
      'Le volume ne modifie pas le tempo.',
      'Le premier',
      'Une musique forte peut être lente.',
      'Marque la pulsation avec la main sans tenir compte du volume.',
      'la même pulsation'
    ),
  ],
  'Comment montrer à un ami que le tempo et le volume peuvent changer séparément ?',
  'Je tape doucement puis plus fort, en gardant le même temps entre deux frappes. Le volume change, le tempo reste le même.'
);
const depth = sequence(
  'La profondeur dans une image',
  'Deux arbres identiques sont à des distances différentes. Comment dessiner le plus éloigné en perspective ?',
  'Plus petit',
  'Plus grand',
  'À taille réelle égale, un objet semble plus petit quand il est plus loin.',
  'Tu peux donner une impression de profondeur sur une feuille plate.',
  [
    card(
      'Une voiture s’éloigne de toi. Comment change la taille que tu vois ?',
      'Elle diminue',
      'La voiture occupe de moins en moins de place dans ton champ de vision.',
      'Elle augmente',
      'Imagine la voiture au bout de la route.',
      'Imagine une voiture qui part vers l’horizon.',
      's’éloigne'
    ),
    card(
      'Deux lampadaires identiques bordent un chemin. Lequel paraît le plus haut quand tu les regardes ?',
      'Le plus proche',
      'Vu de plus près, il occupe plus de place dans ton champ de vision.',
      'Le plus éloigné',
      'Pense à ce que tu vois au fond du chemin.',
      'Lequel occupe le plus de place dans ton champ de vision ?',
      'lampadaires identiques',
      {
        question: 'Deux bancs identiques sont alignés. Sur ta photo, l’un paraît plus petit. Où est-il ?',
        answer: 'Plus loin de toi',
        explanation: 'À taille égale, le banc éloigné prend moins de place sur la photo.',
        distractors: [{ answer: 'Plus près de toi', feedback: 'Imagine le banc juste devant toi.' }],
        hint: 'Quelle place prendrait un banc tout près de ton appareil ?',
        hint_focus: 'bancs identiques',
        link: 'Pour les bancs comme pour les lampadaires, on peut comparer les distances car les objets ont la même taille en réalité.',
        application: 'Sur une photo, une personne semble aussi haute qu’une tour. Comment est-ce possible ?',
        application_example:
          'La personne peut être très près de l’appareil et la tour très loin derrière elle.',
      }
    ),
    card(
      'Deux bateaux ont des tailles réelles inconnues. Celui qui paraît le plus petit est-il forcément le plus loin ?',
      'Non',
      'Il peut aussi être plus petit en réalité.',
      'Oui',
      'Connais-tu les dimensions des deux bateaux ?',
      'Que sais-tu de la taille réelle des bateaux ?',
      'tailles réelles inconnues'
    ),
  ],
  'Pour dessiner une file de vélos identiques qui part vers le fond, que fais-tu ?',
  'Je dessine le premier vélo en grand. Plus je place un vélo loin, plus je le dessine petit.'
);
const source = sequence(
  'Vérifier une information',
  'Dix messages reprennent la même rumeur. As-tu dix preuves indépendantes ?',
  'Non',
  'Oui',
  'Les dix messages peuvent venir d’une seule publication. Vérifie son origine.',
  'Tu peux éviter de partager une fausse alerte.',
  [
    card(
      'Que cherches-tu pour remonter à la source d’une citation ?',
      'Le texte d’origine',
      'Le texte complet permet de retrouver les mots dans leur contexte.',
      'Le nombre de partages',
      'La popularité ne garantit pas la fidélité des mots.',
      'Si quelqu’un répète une phrase, où vérifier les mots exacts ?',
      'la source'
    ),
    card(
      'Une annonce dit « piscine fermée ce jeudi ». Quel détail vérifier pour savoir si elle te concerne cette semaine ?',
      'La date de publication',
      'Le message peut dater de la semaine dernière.',
      'La couleur du titre',
      'Elle attire le regard sans dater le message.',
      'Quel jeudi est désigné par « ce jeudi » ?',
      'ce jeudi',
      {
        question:
          'Un message dit « La bibliothèque rouvre demain ». Avant de te déplacer, que dois-tu vérifier ?',
        answer: 'Le jour où le message a été écrit',
        explanation: '« Demain » désigne le lendemain du jour où le message a été écrit.',
        distractors: [
          {
            answer: 'Le nombre de lecteurs',
            feedback: 'Même un ancien message peut avoir beaucoup de lecteurs.',
          },
        ],
        hint: 'Imagine que tu reçoives le message avec trois jours de retard.',
        hint_focus: 'demain',
        link: 'Pour comprendre « demain » ou « ce jeudi », il faut savoir quand la personne a parlé.',
        application:
          'Comment réécrire « demain » pour éviter un malentendu si le message est partagé plus tard ?',
        application_example:
          'Je peux donner la date complète du jour de la réouverture. Elle garde le même sens toute la semaine.',
      }
    ),
    card(
      'Une photo circule après une tempête. Tu retrouves la même image dans un journal vieux de trois ans. Que peux-tu conclure ?',
      'La photo est plus ancienne',
      'La photo existait déjà avant cette tempête.',
      'La tempête n’a pas eu lieu',
      'Une vieille photo ne dit pas si la tempête a eu lieu ou non.',
      'Compare la date du journal et celle de la tempête.',
      'vieux de trois ans'
    ),
  ],
  'Deux amis te racontent la même nouvelle. Que peux-tu leur demander avant de la partager ?',
  'Je demande à chacun où il a vu cette information. Ils ont peut-être lu le même message.'
);
const dialogue = sequence(
  'Comprendre un dialogue grâce au contexte',
  'Dans une langue que tu apprends, tu entends une formule au moment où deux amis se quittent. Quelle piste tester ?',
  'Une formule d’au revoir',
  'Un prix',
  'Leurs gestes et le moment de la scène donnent un indice. Écoute à nouveau pour vérifier.',
  'Tu peux suivre une conversation même si un mot te manque.',
  [
    card(
      'Dans un dialogue, qu’est-ce qui aide à comprendre une expression inconnue ?',
      'Les gestes et la situation',
      'Ils donnent des indices à vérifier avec les mots connus.',
      'La longueur du mot seule',
      'Un petit mot peut avoir plusieurs sens.',
      'Imagine la scène en coupant le son.',
      'Dans un dialogue'
    ),
    card(
      'Une personne pointe une pâtisserie et sort des pièces. Quel sujet paraît le plus probable ?',
      'Un achat',
      'Elle montre un objet et sort de l’argent. Elle veut sans doute l’acheter.',
      'La météo',
      'Cherche ce que les gestes ont en commun.',
      'À quoi les pièces vont-elles servir ?',
      'sort des pièces',
      {
        question:
          'Une voyageuse montre sa valise et son billet à un agent sur le quai. Que cherche-t-elle probablement ?',
        answer: 'Son train',
        explanation: 'Le billet et le quai indiquent un départ en train.',
        distractors: [{ answer: 'Une recette', feedback: 'Le lieu donne un indice sur la conversation.' }],
        hint: 'Regarde ce que la personne a en main et imagine le lieu.',
        hint_focus: 'sur le quai',
        link: 'À la pâtisserie comme à la gare, les objets et le lieu aident à deviner de quoi on parle.',
        application: 'Sur le quai, quel autre signe pourrait confirmer ton idée ?',
        application_example: 'Je peux regarder si la voyageuse montre le numéro de son train sur son billet.',
      }
    ),
    card(
      'Une formule revient à la fin de plusieurs appels. Comment vérifier son sens ?',
      'Comparer les fins de dialogue',
      'On peut vérifier si les personnes se quittent chaque fois.',
      'Se fier au premier son',
      'La prononciation seule ne donne pas le sens.',
      'Cherche ce qui se répète au moment de raccrocher.',
      'à la fin de plusieurs appels'
    ),
  ],
  'Tu ne comprends pas les mots, mais quelqu’un montre une chaise vide et sourit. Quelle idée peux-tu vérifier ?',
  'Cette personne me propose peut-être de m’asseoir. Je regarde si elle écarte la chaise pour me faire une place.'
);
const roots = sequence(
  'Les éléments des mots',
  'Un mot inconnu commence comme un mot que tu connais. Peux-tu être sûr de son sens ?',
  'Il faut vérifier',
  'Oui, toujours',
  'Une ressemblance peut aider, mais il faut vérifier le sens des éléments du mot et la phrase entière.',
  'Tu peux proposer un sens puis le tester en traduisant.',
  [
    card(
      'Dans un mot nouveau, tu reconnais une partie déjà connue. Que t’apporte-t-elle ?',
      'Une piste',
      'Il reste à comprendre le reste du mot.',
      'La traduction de la phrase',
      'Observe aussi les autres mots.',
      'Connais-tu déjà tout le mot ou seulement une partie ?',
      'une partie déjà connue'
    ),
    card(
      'Tu hésites entre deux sens du dictionnaire. Que vas-tu regarder ?',
      'La phrase autour du mot',
      'Le contexte aide à choisir le sens qui convient.',
      'Le nombre de lettres',
      'Le mot garde la même longueur dans les deux cas.',
      'Lis aussi les mots juste avant et juste après.',
      'deux sens',
      {
        question:
          'Un mot peut vouloir dire « feuille de papier » ou « feuille d’arbre ». La phrase parle de branches. Quel sens essaies-tu ?',
        answer: 'Feuille d’arbre',
        explanation: 'Des branches peuvent porter des feuilles.',
        distractors: [
          { answer: 'Feuille de papier', feedback: 'Cherche ce qui peut pousser sur une branche.' },
        ],
        hint: 'Quel objet va avec les autres mots de la phrase ?',
        hint_focus: 'branches',
        link: 'Quand le dictionnaire propose plusieurs sens, la phrase aide à choisir celui qui convient.',
        application: 'La phrase parle maintenant d’un cahier. Comment change ta traduction ?',
        application_example: 'Je choisis le sens « feuille de papier », car un cahier contient des pages.',
      }
    ),
    card(
      'Un nom propre ressemble à un mot courant. Comment tester ta traduction ?',
      'Vérifier de qui parle le texte',
      'Un nom peut désigner une personne dans le récit.',
      'Remplacer sans relire',
      'Une ressemblance peut être trompeuse.',
      'Ce mot pourrait-il être le nom d’une personne ?',
      'Un nom propre'
    ),
  ],
  'Deux mots commencent de la même façon. Quelle précaution prends-tu avant de les traduire ?',
  'Je cherche les parties que je reconnais. Puis je relis toute la phrase pour voir si ma traduction a du sens.'
);
const core = {
  maths: {
    notion: 'Périmètre du rectangle',
    discovery: introductions.maths,
    revisits: [
      {
        ...card(
          'Pour poser une bordure autour d’un carré, que mesures-tu ?',
          'Son périmètre',
          'Le périmètre mesure tout le contour.',
          'Son aire',
          'L’aire mesure la surface à couvrir.',
          'Suis le bord d’un objet avec ton doigt. Que mesures-tu en faisant le tour ?',
          'autour d’un carré',
          {
            question: 'Tu veux coudre un ruban tout autour d’un coussin. Quelle mesure faut-il prendre ?',
            answer: 'La longueur du contour',
            explanation: 'Le ruban suit le bord du coussin.',
            distractors: [
              {
                answer: 'La surface du tissu',
                feedback: 'La surface sert à savoir combien de tissu il faut pour couvrir le coussin.',
              },
            ],
            hint: 'Imagine que tu poses le ruban. Où passe-t-il ?',
            hint_focus: 'tout autour',
            link: 'Bordure ou ruban, on mesure le tour de l’objet. Cette longueur s’appelle le périmètre.',
            application: 'Pour recouvrir le dessus du coussin, aurais-tu besoin de la même mesure ?',
            application_example:
              'Le ruban suit le bord. Pour recouvrir le dessus, je cherche la surface de tissu nécessaire.',
          }
        ),
        application: 'Si tu veux peindre le carré au lieu de suivre son bord, que dois-tu mesurer ?',
        application_example: 'Je cherche la surface à peindre. J’ai besoin de l’aire du carré.',
      },
      {
        ...card(
          'Un cadre mesure 8 cm sur 4 cm. Combien de ruban pour faire un tour ?',
          '24 cm',
          'Deux longueurs et deux largeurs font 8 + 4 + 8 + 4 cm.',
          '12 cm',
          'Continue le trajet sur les deux autres côtés.',
          'Pars d’un coin et reviens au même coin. Combien de côtés as-tu longés ?',
          'faire un tour',
          {
            question:
              'Ton potager rectangulaire mesure 7 m sur 3 m. Quelle longueur de bordure faut-il pour en faire le tour ?',
            answer: '20 m',
            explanation: 'En suivant le bord, tu mesures 7 + 3 + 7 + 3 m.',
            distractors: [
              { answer: '10 m', feedback: 'Tu es au coin opposé. Il reste à revenir au départ.' },
            ],
            hint: 'Combien de côtés faut-il longer pour revenir au départ ?',
            hint_focus: 'en faire le tour',
            link: 'Les dimensions changent. Pour le cadre comme pour le potager, additionne les quatre côtés.',
            application: 'Que manque-t-il si tu commandes seulement 10 m de bordure ?',
            application_example:
              'Avec 7 m puis 3 m, je suis au coin opposé du potager. Il me faut encore deux côtés pour revenir au départ.',
            demonstration: { type: 'perimeter', width: 7, height: 3, unit: 'm' },
          },
          { type: 'perimeter', width: 8, height: 4, unit: 'cm' }
        ),
        application: 'Pourquoi ajouter deux fois 8 cm et deux fois 4 cm ?',
        application_example:
          'Le haut et le bas du cadre mesurent chacun 8 cm. Il reste les deux côtés de 4 cm pour finir le tour.',
      },
      {
        ...card(
          'Un terrain rectangulaire de 9 m sur 6 m a une entrée de 2 m. Combien de mètres de clôture faut-il en laissant l’entrée libre ?',
          '28 m',
          'Le tour mesure 30 m. Retire les 2 m de passage.',
          '30 m',
          'Pense à laisser le passage libre.',
          'Calcule le tour complet. Quelle partie doit rester libre ?',
          'entrée de 2 m',
          {
            question:
              'Un enclos rectangulaire de 8 m sur 5 m a un portail de 3 m. Quelle longueur de grillage poser en dehors du portail ?',
            answer: '23 m',
            explanation: 'Le tour mesure 26 m. Le portail occupe 3 m de ce tour.',
            distractors: [
              {
                answer: '26 m',
                feedback: 'Ce serait la longueur du grillage si tu fermais aussi le portail.',
              },
            ],
            hint: 'Quelle partie du bord est déjà fermée ?',
            hint_focus: 'portail de 3 m',
            link: 'Une entrée libre et un portail occupent tous deux une partie du tour. Retire cette longueur avant de commander le grillage.',
            application: 'Si le portail est plus large, que devient la longueur de grillage à acheter ?',
            application_example:
              'Le tour reste le même. Le portail prend plus de place, alors j’achète moins de grillage.',
            demonstration: { type: 'perimeter', width: 8, height: 5, unit: 'm', opening: 3 },
          },
          { type: 'perimeter', width: 9, height: 6, unit: 'm', opening: 2 }
        ),
        application: 'Pourquoi achète-t-on moins de clôture si l’entrée est plus large ?',
        application_example:
          'Le tour du terrain ne change pas. Une plus grande partie du tour reste ouverte.',
      },
    ],
  },
  histoire_geo: {
    notion: 'Lieux d’Athènes',
    discovery: introductions.histoire_geo,
    revisits: [
      card(
        'Où se trouve le Parthénon à Athènes ?',
        'Sur l’Acropole',
        'Le temple domine la cité depuis la colline sacrée.',
        'Sur l’Agora',
        'La place du marché se situe en bas.',
        'Le temple se trouve-t-il près des étals ou sur une colline ?',
        'le Parthénon'
      ),
      card(
        'Où un marchand athénien installe-t-il son étal, la table où il vend ?',
        'Sur l’Agora',
        'Les échanges se font sur la place du marché.',
        'Sur l’Acropole',
        'La colline regroupe les temples.',
        'Cherche où l’on vend et où l’on achète dans la cité.',
        'son étal',
        {
          question:
            'Dans l’Athènes antique, tu repars du marché avec du pain. Quel lieu viens-tu de quitter ?',
          answer: 'L’Agora',
          explanation: 'L’Agora est la place où se tient le marché.',
          distractors: [
            { answer: 'L’Acropole', feedback: 'Sur la colline, tu verrais notamment des temples.' },
          ],
          hint: 'Visualise les étals et les marchands.',
          hint_focus: 'du marché',
          link: 'Qu’on y achète du pain ou qu’on y tienne un étal, on se retrouve au même endroit, sur l’Agora.',
          application: 'Quel détail dessinerais-tu sur une maquette pour qu’on reconnaisse le marché ?',
          application_example:
            'Je placerais des étals avec des marchands pour montrer que les gens y font leurs achats.',
        }
      ),
      card(
        'Une maquette montre un temple sur une colline et des étals en bas. Quelle étiquette placer en bas ?',
        'Agora',
        'Les étals permettent de repérer la place du marché.',
        'Acropole',
        'Repère la colline sacrée avant de choisir.',
        'Imagine ce que tu trouverais sur la place du marché.',
        'des étals en bas'
      ),
    ],
  },
  svt: {
    notion: 'Nutrition des plantes vertes',
    discovery: introductions.svt,
    revisits: [
      {
        ...card(
          'Quelle partie d’un plant de tomate absorbe l’eau du sol ?',
          'Les racines',
          'Les racines puisent l’eau et les sels minéraux.',
          'Les fleurs',
          'Cherche la partie enfouie dans le sol.',
          'Cherche la partie de la plante en contact avec la terre.',
          'l’eau du sol',
          {
            question:
              'Tu arroses une salade en pot. Par quelle partie l’eau du sol entre-t-elle dans la plante ?',
            answer: 'Par les racines',
            explanation: 'Les racines absorbent l’eau qui entoure leurs extrémités.',
            distractors: [
              { answer: 'Par la tige', feedback: 'La tige transporte l’eau une fois qu’elle est entrée.' },
            ],
            hint: 'Quelle partie touche le sol humide ?',
            hint_focus: 'l’eau du sol',
            link: 'Salade ou tomate, les racines absorbent l’eau du sol. La tige la transporte ensuite.',
            application: 'Pourquoi l’eau versée dans la terre peut-elle arriver jusqu’aux feuilles ?',
            application_example:
              'Les racines prennent l’eau dans le sol. La tige la transporte ensuite vers les feuilles.',
          }
        ),
        application: 'Pourquoi verser l’eau sur la terre plutôt que sur les fleurs ?',
        application_example: 'L’eau traverse la terre et atteint les racines qui peuvent l’absorber.',
      },
      card(
        'Deux plants identiques reçoivent autant d’eau et de lumière. L’un pousse sans terre. Que faut-il ajouter à son eau pure ?',
        'Des sels minéraux',
        'Les racines trouvent normalement ces éléments dans le sol.',
        'Du sucre',
        'Avec la lumière, la plante fabrique elle-même ses sucres.',
        'Qu’est-ce que les racines trouvaient dans le sol en plus de l’eau ?',
        'sans terre',
        {
          question:
            'Une laitue reçoit assez d’air et de lumière. Ses racines baignent dans de l’eau pure. Que faut-il y dissoudre pour bien la nourrir ?',
          answer: 'Des sels minéraux',
          explanation: 'La laitue trouve alors dans l’eau les éléments minéraux dont elle a besoin.',
          distractors: [{ answer: 'Du miel', feedback: 'La laitue fabrique ses sucres grâce à la lumière.' }],
          hint: 'Quelle substance utile aux plantes manquerait dans de l’eau parfaitement pure ?',
          hint_focus: 'l’eau pure',
          link: 'Dans un pot ou dans un bac, les racines ont besoin d’eau et de sels minéraux.',
          application: 'Pourquoi donner seulement de l’eau pure à la laitue ne suffit-il pas ?',
          application_example:
            'Dans le bac, les racines ne trouvent pas les sels minéraux que le sol leur fournit habituellement.',
        }
      ),
      card(
        'Dans une serre fermée, on apporte eau, sels minéraux et lumière. Quel gaz doit aussi rester disponible pour la photosynthèse ?',
        'Le dioxyde de carbone',
        'Les feuilles utilisent ce gaz pour fabriquer la matière organique.',
        'Le dioxygène',
        'Distingue le gaz utilisé pour respirer de celui utilisé pour la photosynthèse.',
        'Pense au gaz dont les feuilles utilisent le carbone.',
        'Quel gaz'
      ),
    ],
  },
  anglais: {
    notion: 'Fréquence en anglais',
    discovery: introductions.anglais,
    revisits: [
      {
        ...card(
          'Quel mot anglais signifie « d’habitude » ?',
          'Usually',
          'Une habitude peut avoir des exceptions.',
          'Always',
          'Ce mot ne laisse pas de place à une exception.',
          'Une habitude permet-elle une exception ?',
          'd’habitude',
          {
            question:
              'Quel mot anglais correspond à « toujours », même le dimanche et les jours de vacances ?',
            answer: 'Always',
            explanation: 'Avec « always », il n’y a aucune exception.',
            distractors: [{ answer: 'Usually', feedback: 'Une habitude peut changer certains jours.' }],
            hint: 'Est-ce qu’il reste un jour où cela peut changer ?',
            hint_focus: 'même le dimanche',
            link: '« Usually » laisse de la place aux exceptions. « Always » les exclut.',
            application:
              'Si ton personnage rate parfois son bus, quel mot choisir pour parler de son trajet habituel ?',
            application_example:
              'Je choisis « usually ». Le mot « always » ne laisserait aucune place aux exceptions.',
          }
        ),
        application: 'Une amie va souvent à vélo au collège et parfois en bus. Pourquoi éviter « always » ?',
        application_example:
          'Les trajets en bus sont des exceptions. « Always » voudrait dire qu’elle prend son vélo à chaque fois.',
      },
      card(
        '« I never drink tea. » Peux-tu proposer du thé comme boisson habituelle à cette personne ?',
        'Non',
        '« Never » veut dire « jamais ».',
        'Oui',
        'Repère le mot qui indique la fréquence.',
        'Repère le mot qui signifie « jamais ».',
        'never',
        {
          question: '« I often swim. » La personne peut-elle passer un samedi sans nager ?',
          answer: 'Oui',
          explanation: '« Often » veut dire « souvent ». On peut nager souvent sans nager tous les samedis.',
          distractors: [
            {
              answer: 'Non',
              feedback: 'Pour exclure toute exception, il faudrait préciser « every Saturday ».',
            },
          ],
          hint: 'À quelle fréquence va-t-elle nager ?',
          hint_focus: 'often',
          link: 'Pour le thé et la natation, cherche le mot qui donne la fréquence. « Never » signifie « jamais », « often » signifie « souvent ».',
          application: 'Pourquoi « often » ne permet-il pas de deviner le jour de la baignade ?',
          application_example: 'Ce mot dit que la personne nage souvent. Il ne donne aucun jour précis.',
        },
        {
          type: 'compare',
          items: [
            {
              label: 'Never',
              text: 'I never drink tea.',
              focus: 'never',
              result: 'Je ne bois jamais de thé.',
            },
            { label: 'Often', text: 'I often drink tea.', focus: 'often', result: 'Je bois souvent du thé.' },
          ],
        }
      ),
      card(
        'La bibliothèque ouvre chaque samedi sans exception. Quel mot complète « It … opens on Saturdays » ?',
        'always',
        'Il n’y a aucune exception.',
        'sometimes',
        'Ce mot convient si cela arrive seulement parfois.',
        'Quelle fréquence correspond à « sans exception » ?',
        'sans exception',
        {
          question:
            'Le bus passe devant chez toi sans jamais s’arrêter. Quel mot complète « It … stops here » ?',
          answer: 'never',
          explanation: '« Never » exclut tous les arrêts à cet endroit.',
          distractors: [
            { answer: 'always', feedback: 'Ce mot conviendrait si le bus s’arrêtait à chaque passage.' },
          ],
          hint: 'Combien de fois le bus s’arrête-t-il ici ?',
          hint_focus: 'sans jamais',
          link: 'Pour la bibliothèque, c’est à chaque fois. Pour le bus, c’est zéro fois. « Always » et « never » sont deux opposés.',
          application: 'Quel mot choisir si le bus s’arrête à chaque passage ?',
          application_example:
            'Je remplace « never » par « always ». Le bus passe de zéro arrêt à un arrêt à chaque passage.',
        }
      ),
    ],
  },
  francais: {
    notion: 'L’adjectif qualificatif',
    discovery: introductions.francais,
    revisits: [
      card(
        'Quel mot précise la couleur dans « un vélo vert » ?',
        'vert',
        'Cet adjectif décrit le vélo.',
        'vélo',
        'Ce mot nomme l’objet.',
        'Quel mot peux-tu retirer sans enlever le nom de l’objet ?',
        'la couleur'
      ),
      card(
        'Quel mot ajouter à « des pistes » pour dire qu’on risque de glisser dessus ?',
        'glissantes',
        'L’adjectif décrit les pistes et s’accorde avec elles.',
        'glisser',
        'Ce verbe indique une action.',
        'Le nom est féminin pluriel. Avec quel mot irait-il ?',
        'des pistes',
        {
          question: 'Tu décris des pierres qui brillent. Quel mot complète « des pierres … » ?',
          answer: 'brillantes',
          explanation: 'L’adjectif s’accorde avec « pierres », féminin pluriel.',
          distractors: [{ answer: 'briller', feedback: 'Ce mot à l’infinitif nomme une action.' }],
          hint: 'Cherche le mot qui peut accompagner un nom féminin pluriel.',
          hint_focus: 'qui brillent',
          link: '« Pistes » et « pierres » sont deux noms féminins pluriels. L’adjectif qui les décrit prend le même genre et le même nombre.',
          application: 'Que devient « brillantes » si tu ne parles que d’une pierre ?',
          application_example:
            'Je dis « une pierre brillante ». Je retire le s du pluriel et je garde le e du féminin.',
        }
      ),
      card(
        'Deux clés ont la même forme. Tu veux celle de couleur or. Quelle indication permet de la retrouver ?',
        'La clé dorée',
        'L’adjectif précise ici la couleur recherchée.',
        'La clé plate',
        'Les deux objets ont la même forme.',
        'Les clés se distinguent-elles par la forme ou par la couleur ?',
        'de couleur or'
      ),
    ],
  },
  physique_chimie: sequence(
    'Conservation de la masse',
    'Un récipient fermé contient de l’eau et un glaçon. Quand le glaçon fond, que dit la balance ?',
    'La même masse',
    'Une masse plus faible',
    'La glace devient de l’eau liquide. Rien ne sort du récipient.',
    'La balance permet de vérifier si de la matière a quitté un récipient.',
    [
      card(
        'Quand de la glace fond sans perte d’eau, que devient sa masse ?',
        'Elle reste la même',
        'L’eau change d’état et reste présente.',
        'Elle disparaît',
        'La glace solide a laissé place à de l’eau liquide.',
        'De l’eau a-t-elle quitté le récipient ?',
        'sans perte d’eau'
      ),
      {
        ...card(
          'Tu dissous 5 g de sucre dans 100 g d’eau sans rien perdre. Quelle est la masse du mélange ?',
          '105 g',
          'Les 5 g de sucre sont toujours dans l’eau.',
          '100 g',
          'Invisible ne signifie pas absent.',
          'Les grains de sucre sont devenus invisibles. Où est leur matière ?',
          'sans rien perdre',
          {
            question:
              'Tu dissous 4 g de sel dans 80 g d’eau sans rien renverser. Quelle masse de liquide obtiens-tu ?',
            answer: '84 g',
            explanation: 'Le sel dissous ajoute ses 4 g aux 80 g d’eau.',
            demonstration: {
              type: 'bars',
              unit: 'g',
              model: {
                kind: 'sum',
                parts: [
                  { value: 4, name: 'sel' },
                  { value: 80, name: 'eau' },
                ],
              },
            },
            distractors: [
              {
                answer: '80 g',
                feedback: 'Le sel est devenu invisible, mais il est encore dans le liquide.',
              },
            ],
            hint: 'De quoi est fait le mélange une fois les grains invisibles ?',
            hint_focus: 'sans rien renverser',
            link: 'Sel ou sucre, les grains disparaissent de ta vue, mais leur masse compte toujours dans celle du mélange.',
            application: 'Comment la balance permet-elle de savoir que le sel est encore là ?',
            application_example:
              'La masse du mélange est plus grande que celle de l’eau seule. La différence correspond au sel ajouté.',
          },
          {
            type: 'bars',
            unit: 'g',
            model: {
              kind: 'sum',
              parts: [
                { value: 5, name: 'sucre' },
                { value: 100, name: 'eau' },
              ],
            },
            items: [
              {
                label: 'Avant',
                text: 'Le verre contient 100 g d’eau.',
                focus: '100 g',
                result: 'Le sucre est encore sur la balance, à côté du verre.',
              },
              {
                label: 'Pendant',
                text: 'On verse les 5 g de sucre dans le verre.',
                focus: '5 g',
                result: 'Les grains se dissolvent, leur matière reste dans le verre.',
              },
              {
                label: 'Après',
                text: 'On additionne les masses de l’eau et du sucre.',
                result: 'La balance indique 105 g de mélange. Le sucre est encore là.',
              },
            ],
          }
        ),
        application:
          'Pourquoi les grains de sucre ne sont-ils plus visibles alors que leur masse est toujours là ?',
        application_example:
          'Le sucre se répartit dans l’eau. Les grains ne se voient plus, mais le sucre fait toujours partie du mélange.',
      },
      card(
        'Un verre ouvert et son eau pèsent moins après quelques jours. Où peut être passée une partie de l’eau ?',
        'Dans l’air',
        'De l’eau peut quitter le verre par évaporation.',
        'Elle a cessé d’exister',
        'Le verre était ouvert.',
        'Le verre est-il fermé ou ouvert ?',
        'verre ouvert'
      ),
    ],
    'Une bouteille fermée contient de la glace. Comment vérifier que la fonte ne change pas la masse ?',
    'Je pèse la bouteille fermée avant et après la fonte. Si rien ne sort, la balance indique la même masse.'
  ),
  technologie: sequence(
    'La condition dans un programme',
    'Une lampe s’allume seulement si la pièce est sombre ET si une présence est détectée. Tu entres en plein jour, la pièce est claire. Que fait la lampe ?',
    'Elle reste éteinte',
    'Elle s’allume',
    'Avec ET, il faut que les deux conditions soient vraies. Il manque l’obscurité.',
    'Tu peux prévoir puis tester le comportement d’un objet programmé.',
    [
      card(
        'Avec deux conditions liées par ET, combien doivent être vraies ?',
        'Les deux',
        'Une seule condition fausse suffit à bloquer l’action.',
        'Une seule suffit',
        'Que se passe-t-il si la deuxième condition est fausse ?',
        'Imagine qu’une seule condition soit remplie. Cela suffit-il avec ET ?',
        'liées par ET'
      ),
      card(
        'Un jeu donne une clé si tu as 5 étoiles ET un jeton. Tu as 5 étoiles et aucun jeton. Reçois-tu la clé ?',
        'Non',
        'Il te manque le jeton.',
        'Oui',
        'Vérifie aussi la deuxième condition.',
        'Vérifie séparément le nombre d’étoiles et le nombre de jetons.',
        'aucun jeton',
        {
          question:
            'Ton jeu ouvre la porte si tu as la clé ET le code. Tu as la clé et le bon code. La porte s’ouvre-t-elle ?',
          answer: 'Oui',
          explanation: 'Tu remplis les deux conditions.',
          distractors: [
            { answer: 'Non', feedback: 'Pour que la porte reste fermée, il faudrait qu’un élément manque.' },
          ],
          hint: 'Vérifie chaque condition une à une.',
          hint_focus: 'la clé ET le code',
          link: 'Avec ET, il faut tout réunir. Pour obtenir la clé, il manque un jeton. Pour la porte, rien ne manque.',
          application: 'Si le code est faux, pourquoi la clé ne suffit-elle pas ?',
          application_example:
            'Le jeu vérifie les deux conditions. Il manque le bon code, donc la porte reste fermée.',
        }
      ),
      card(
        'Une alerte sonne si au moins une des deux portes est ouverte. Quel mot relie les deux conditions ?',
        'OU',
        'Avec OU, une seule condition vraie suffit. L’alerte sonne aussi si les deux portes sont ouvertes.',
        'ET',
        'Essaie avec une seule porte ouverte.',
        'Essaie mentalement avec la première porte ouverte et la seconde fermée.',
        'au moins une des deux portes'
      ),
    ],
    'Comment tester si la lampe a bien besoin des deux conditions ?',
    'Je teste dans le noir sans bouger, puis en bougeant en pleine lumière. Ensuite, je teste en bougeant dans le noir.'
  ),
  eps: sequence(
    'La coopération dans un relais',
    'Deux équipes courent aussi vite. Une seule perd du temps à chaque passage de témoin. Peuvent-elles finir à des moments différents ?',
    'Oui',
    'Non',
    'Le temps du relais comprend aussi les passages du témoin.',
    'Tu peux repérer avec ton équipe le moment à améliorer.',
    [
      card(
        'Que mesure le temps total d’un relais ?',
        'La course avec les échanges',
        'Le chronomètre continue pendant chaque transmission.',
        'Les courses seules',
        'Le chronomètre s’arrête-t-il à chaque échange ?',
        'Le chronomètre continue-t-il pendant que le témoin change de main ?',
        'le temps total'
      ),
      card(
        'Ton équipe perd 2 secondes à chacun de ses 3 passages de témoin. Combien de temps perd-elle en tout ?',
        '6 secondes',
        'Les trois pertes s’ajoutent.',
        '2 secondes',
        'Compte tous les passages.',
        'Imagine le même retard à chaque passage. Combien de fois se répète-t-il ?',
        'chacun de ses 3 passages',
        {
          question:
            '4 passages de témoin prennent chacun 3 secondes. Combien de secondes durent les passages en tout ?',
          answer: '12 secondes',
          explanation: 'Les quatre échanges durent 3 + 3 + 3 + 3 secondes.',
          distractors: [
            {
              answer: '7 secondes',
              feedback: 'Le nombre de passages indique combien de fois compter les 3 secondes.',
            },
          ],
          hint: 'Imagine un chrono qui tourne pendant chaque échange.',
          hint_focus: 'chacun 3 secondes',
          demonstration: { type: 'bars', unit: 'secondes', model: { kind: 'groups', count: 4, each: 3 } },
          link: 'Quand tous les passages durent le même temps, multiplie la durée d’un passage par leur nombre.',
          application:
            'Si chaque échange prend une seconde de moins, combien de temps gagnes-tu en quatre échanges ?',
          application_example:
            'Chaque échange fait gagner une seconde. Avec quatre échanges je gagne quatre secondes en tout.',
        },
        { type: 'bars', unit: 'secondes', model: { kind: 'groups', count: 3, each: 2 } }
      ),
      card(
        'Les coureurs gardent la même vitesse mais améliorent le temps total. Quelle observation pourrait l’expliquer ?',
        'Des échanges plus courts',
        'L’équipe a gagné du temps pendant les transmissions.',
        'Des pauses plus longues',
        'Les pauses comptent aussi dans le temps total.',
        'Pense aux moments où le témoin passe d’une main à l’autre.',
        'la même vitesse'
      ),
    ],
    'Deux équipes courent à la même vitesse. Quel moment filmer pour comprendre leur écart à l’arrivée ?',
    'Je filme les passages du témoin. Une équipe peut perdre du temps quand elle donne le témoin au coureur suivant.'
  ),
};

// Le lien concerne deux situations principales successives. La variante a son propre lien.
function related<D extends Discovery>(
  model: Sequence & { discovery: D },
  contrast: keyof typeof comparisons,
  week: string,
  month: string
): Sequence & { discovery: D } {
  const [first, second, third] = model.revisits;
  return {
    ...model,
    revisits: [
      { ...first, demonstration: comparisons[contrast] },
      { ...second, bridge: week },
      { ...third, bridge: month },
    ],
  };
}

const sourceExamples = related(
  source,
  'source',
  'Remonte à la première publication. Qui a donné cette information et à quelle date ?',
  'Compare la date de la première publication avec celle de l’événement. Une image ou une annonce peut être réutilisée.'
);
const tempoExamples = related(
  tempo,
  'tempo',
  'Marque la pulsation du bout des doigts. Pour suivre un tempo plus rapide, laisse moins de temps entre deux gestes.',
  'Pour comparer les vitesses, écoute l’écart entre les battements, même si le volume change.'
);
const depthExamples = related(
  depth,
  'depth',
  'Imagine deux objets de même taille. En s’éloignant, chacun occupe moins de place dans ton champ de vision.',
  'Avant de comparer les tailles dans l’image, vérifie si les objets ont la même taille en réalité.'
);
const rootsExamples = related(
  roots,
  'roots',
  'Un morceau du mot te donne une idée. Remets le mot entier dans sa phrase pour vérifier le sens.',
  'Essaie chaque sens dans la phrase. Lequel convient aux personnages et à ce qui se passe ?'
);
const dialogueExamples = related(
  dialogue,
  'dialogue',
  'Si un mot t’échappe, observe les gestes et les objets. Ils t’aident à imaginer ce que la personne veut faire.',
  'Repère à quel moment la personne parle et ce qui se passe juste après. Ces indices t’aident à tester ton idée.'
);

export const examples = {
  maths: related(
    core.maths,
    'maths',
    'Pour la bordure comme pour le ruban, suis le bord jusqu’au point de départ. Compte chaque côté une seule fois.',
    'Commence par le tour complet. Puis repère les endroits où tu ne poses rien et enlève leur longueur.'
  ),
  histoire_geo: related(
    core.histoire_geo,
    'histoire_geo',
    'Pour situer un lieu à Athènes, cherche à quoi il sert. On va au temple pour honorer un dieu et au marché pour échanger.',
    'Un étal est un indice. Sur un plan comme dans une histoire, il t’aide à repérer la place du marché.'
  ),
  svt: related(
    core.svt,
    'svt',
    'Suis le trajet de l’eau depuis le sol. Les racines absorbent aussi ce qui est dissous dans cette eau.',
    'Fais la liste de ce que la plante reçoit déjà. Cherche ensuite ce qui pourrait lui manquer dans l’eau ou dans l’air.'
  ),
  anglais: related(
    core.anglais,
    'anglais',
    'Pour comprendre une habitude, cherche le petit mot qui dit combien de fois l’action se répète.',
    'Imagine un calendrier. Coche les jours où cela arrive. Compare une action qui n’arrive jamais et une autre qui arrive à chaque fois.'
  ),
  francais: related(
    core.francais,
    'francais',
    'Cherche le nom de l’objet et demande-toi comment il est. L’adjectif apporte cette précision.',
    'L’adjectif aide à reconnaître le bon objet. Vérifie quelle information il ajoute au nom.'
  ),
  physique_chimie: related(
    core.physique_chimie,
    'physique_chimie',
    'Même si un ingrédient change d’aspect, compte toute la matière qui est restée dans le récipient.',
    'Pour comparer deux pesées, vérifie d’abord si quelque chose est entré dans le récipient ou en est sorti.'
  ),
  technologie: related(
    core.technologie,
    'technologie',
    'Teste chaque condition séparément. Avec ET, une seule condition manquante suffit à bloquer l’action.',
    'Essaie le cas où une seule condition est vraie. Si l’action doit se produire, choisis OU. Sinon, teste si les deux sont nécessaires.'
  ),
  eps: related(
    core.eps,
    'eps',
    'Imagine le chronomètre du début à la fin. Il tourne aussi pendant chaque passage de témoin.',
    'Sépare le temps de course du temps des échanges. Tu peux alors repérer où l’équipe gagne ou perd du temps.'
  ),
  emc: sourceExamples,
  education_aux_medias: sourceExamples,
  education_musicale: tempoExamples,
  chant_choral: tempoExamples,
  arts_plastiques: depthExamples,
  histoire_des_arts: depthExamples,
  latin: rootsExamples,
  grec: rootsExamples,
  cultures_europeennes: rootsExamples,
  espagnol: dialogueExamples,
  allemand: dialogueExamples,
  italien: dialogueExamples,
  portugais: dialogueExamples,
  langue_vivante: dialogueExamples,
  langue_regionale: dialogueExamples,
  enseignement_complementaire: sourceExamples,
  autre: sourceExamples,
} satisfies Record<LessonSubject | 'autre', Sequence>;

export function composeDiscovery(input: z.infer<typeof discoveryRequest>) {
  const example = !input.discovery && !input.revisits;
  const fields = example
    ? input.template === 'bars'
      ? barExamples
      : examples[input.subject]
    : { notion: input.notion, discovery: input.discovery, revisits: input.revisits,
      ...(input.transfer && {transfer:input.transfer}) };
  return {
    example,
    subject: input.subject,
    fields,
    preview: previewSequence(fields),
    ...(input.transfer && {homework:{requires_parent_review:true,mode:'draft_only',question:input.transfer.question,
      next_question:input.revisits?.[0].question, parent:'Le défi et les trois rappels sont préparés. Le corrigé reste à vérifier avant utilisation.'}}),
    instructions: [
      ...(example
        ? ['Exemple de structure. Adapter le contenu à la matière, au niveau et à la notion avant emploi.']
        : []),
      ...(input.transfer ? ['Intégrer fields dans une seule étape answer du devoir avec le corrigé initial. Simuler puis faire vérifier la consigne, les réponses et le défi par un parent.'] : [
        'Pour une leçon, intégrer fields dans une escale, avec son support ou son expérience si nécessaire. Deux séries au plus par leçon.',
        'Pour un devoir, intégrer fields dans une étape answer. Ajouter un défi transfer distinct pour les rappels. Le parent vérifie le corrigé.',
      ]),
      'Préparer un indice facultatif dans hint pour chaque rappel. Dans demonstration, proposer un contraste, des étapes ou un tour de rectangle après la réponse. Vérifier les exemples sans montrer les choix.',
      'Avec hint, ajouter si utile hint_focus, un extrait bref et unique de question qui aide sans donner un choix. Pour perimeter, l’indice montre alors le croquis seul. Mentionner width, height puis opening si nécessaire dans cet ordre, chaque mesure avec son unité.',
      'Pour un total ou une part, choisir demonstration de type bars. Avec subject maths et template bars, obtenir un exemple complet des quatre opérations. Vérifier la place du point d’interrogation et les unités avant publication.',
      'Dans une démonstration compare, ajouter challenge si deux notions se confondent. Proposer deux situations courtes, chacune avec un détail distinctif dans focus. Le champ challenge.answer reprend le label de celle qui convient. Garder la justification dans result.',
      'Dans challenge.next_case, changer de contexte et poser une question pour choisir entre les deux labels. Inclure le détail utile dans text, le recopier dans focus et justifier le seul label correct (answer) dans result. Essai immédiat et facultatif.',
      'Dans bridge à J+7 et J+30, relier la question principale précédente à la nouvelle par une méthode que l’enfant pourra utiliser ailleurs. Comparer les exemples avant de montrer la méthode.',
      'Dans retry, changer une donnée ou le cadre en gardant la méthode et la difficulté. Relier les deux exemples dans link. Le nouvel essai remplace le rappel après une aide ou une erreur.',
      'Après la solution, proposer si utile une question pour raisonner avec ses mots (application) et un exemple de réponse à la demande (application_example). Rien à saisir.',
      'Vérifier le sens, les réponses, les unités et la progression. Ne dévoiler aucune solution du travail demandé. Tester le brouillon avec dry_run.',
    ],
  };
}
