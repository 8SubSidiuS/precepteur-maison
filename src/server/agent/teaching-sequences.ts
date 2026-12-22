import type { MissionDraft } from '@/shared/agent/schema';
import type { StudySupport } from '@/shared/agent/study-support';

export const poetryAssignment = {
  subject: 'francais', title: 'Quelle impression donne le quai ?', exercise_reference: 'Poème original',
  homework_mode: 'reading_questions', source_mode: 'original',
  statement_for_child: 'Un quai est le bord du port où les bateaux s’arrêtent. Quelle impression te donne ce quai au matin ? Choisis un vers. Dans ta réponse, cite ses mots entre guillemets. Explique ensuite ce qu’ils te font imaginer et pourquoi. Plusieurs lectures sont possibles.',
  parent_coaching: ['Demandez à votre enfant quels mots du vers lui ont donné cette idée.'],
  steps: [{
    kind: 'plan_question', instruction: 'Cite un vers entre guillemets et explique quel mot te donne cette impression du quai.',
    instruction_short: 'Cite un vers. Explique ton impression avec un mot du vers.', starter: 'Ce quai me semble…', starter_bivouac: 'J’imagine…',
    support: {
      title: 'Le quai au matin', context: 'Une personne regarde un port au lever du jour. Lis les quatre vers comme une petite scène. Choisis ensuite celui qui te fait le mieux imaginer le lieu.',
      source: 'Poème original écrit pour cet exercice.',
      content: { type: 'text', language: 'fr', numbering: { unit: 'verse' },
        passage: 'Au bord du quai la nuit replie ses ailes.\nUne corde grince au passage du vent.\nLa première barque entrouvre son sillage.\nLe jour pose un doigt sur les filets.' },
      glossary: [{ term: 'impression', meaning: 'Ce que la scène te fait ressentir ou imaginer quand tu lis.' },
        { term: 'sillage', meaning: 'La trace qu’un bateau laisse dans l’eau.' },
        { term: 'interpréter', meaning: 'Dire ce que les mots te font comprendre ou imaginer, et expliquer ce qui te donne cette idée.' }],
      worked_example: { question: 'Dans un autre poème, un vers dit « La fenêtre bâille ». Comment imagines-tu la maison ?',
        steps: ['Je cite le vers entier entre guillemets.', 'Je choisis le mot « bâille ». Il me rappelle le geste de quelqu’un qui se réveille.'],
        conclusion: 'Dans « La fenêtre bâille », le mot « bâille » me fait penser à un réveil. J’imagine une maison encore un peu endormie.' },
    },
    hints: ['Quel vers te fait voir ou entendre quelque chose ?', 'Quel mot te donne cette impression ?', 'Que te rappelle ce mot ?'],
    data_tokens: [], bricks: [], answer_forms: [], answer_synonyms: [],
    review_criteria: ['Je retrouve exactement les mots entre guillemets dans le vers choisi.',
      'Je nomme mon impression avec mes propres mots.', 'J’explique comment un mot du vers me donne cette impression.'],
    self_check: 'Une autre personne pourrait-elle retrouver le mot qui te donne cette impression ?',
    parent_key: 'Accueillir toute impression reliée à un mot précis. Demander à l’enfant de montrer ce lien.',
    notebook_line_model: 'Je garde ma citation et mon explication.',
  }],
} satisfies Omit<MissionDraft, 'request_id' | 'child'>;

export const leafPair = {
  title: 'Le hêtre à grandes feuilles', reference: 'A',
  context: 'Observe la grande feuille au centre de la photo. Suis le bord gauche de cette feuille avec ton doigt.',
  glossary: [{ term: 'bord denté', meaning: 'Un bord avec une suite de petites pointes.' }, { term: 'bord entier', meaning: 'Un bord continu, sans petites dents.' }],
  content: { type: 'diagram', image: 'beech', shapes: [], zones: [{ label: 'Bord', x: 25, y: 51 }, { label: 'Nervure centrale', x: 51, y: 56 }],
    description: 'La grande feuille verte présente de petites pointes répétées de chaque côté. De fines lignes relient la nervure centrale à ces pointes.' },
  companion: { title: 'Le magnolia de Virginie', reference: 'B', context: 'Une main montre le dessous clair de la feuille. Regarde le contour de cette feuille entre sa base et sa pointe.',
    content: { type: 'diagram', image: 'magnolia', shapes: [], zones: [{ label: 'Bord', x: 62, y: 70 }, { label: 'Nervure centrale', x: 49, y: 59 }],
      description: 'Le contour forme une courbe continue de chaque côté de la feuille claire. Une nervure traverse son milieu.' } },
  comparison: { primary: 'Suis le bord de la grande feuille verte.', companion: 'Suis le bord de la feuille claire.',
    connect: 'Choisis un mot du lexique pour chaque bord. Justifie chaque choix par un détail que tu observes.' },
} satisfies StudySupport;

export const sequenceGuide = [
  'Choisir la notion et le niveau adaptés au travail demandé. Poser la question de départ avant la séance. Si l’enfant hésite, faire le rappel proposé. Finir avec un nouvel exemple et lui demander comment il a décidé.',
  'Français · 6e · Justifier une impression de lecture. Diagnostic : dans « le volet soupire », quels mots appartiennent au texte et quelle idée imagines-tu ? Si l’enfant confond les deux, montrer le mot entre guillemets, puis verbaliser une impression possible. Entraînement : le brouillon de devoir ci-dessous contient un poème original numéroté, une méthode sur un autre vers et des critères de relecture. Transfert : dans « Le portail claque dans la rue vide », quelle atmosphère imagines-tu ? Accepter plusieurs lectures si un mot précis les justifie. Pour créer le devoir, ajouter child et un nouvel UUID request_id à cet objet.',
  JSON.stringify(poetryAssignment),
  'SVT · 6e · Décrire un caractère observable. Diagnostic : sur une feuille, montre le bord puis la nervure qui la traverse. Si les deux sont confondus, faire suivre le contour avec le doigt, puis la ligne centrale. Entraînement : comparer les deux photographies ci-dessous. Transfert : sur une autre feuille apportée en classe, décrire uniquement le bord en justifiant par une observation. Un seul caractère ne suffit pas pour identifier une espèce.',
  JSON.stringify({ instruction: 'Compare le bord des feuilles des documents A et B.', support: leafPair }),
  'Mathématiques · 5e · Calculer un prix après une hausse en pourcentage. Diagnostic : combien représentent vingt cases sur cent cases ? Si le lien manque, rappeler que 20 % signifie vingt sur cent. Entraînement : un sac coûte 30 euros. Une hausse de 20 % ajoute 6 euros car un cinquième de 30 vaut 6. Le nouveau prix est 36 euros. Transfert : un livre à 15 euros augmente de 20 %. Quel est son nouveau prix ? Repère pour le parent : la hausse vaut 3 euros et le nouveau prix vaut 18 euros. Si l’enfant répond 3, lui faire nommer ce que représente chaque montant.',
].join('\n');
