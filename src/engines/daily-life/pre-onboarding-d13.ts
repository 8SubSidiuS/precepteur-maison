/**
 * [TOME 5 DÉCISION D13 & TOME 6 §3] Moteur de « Pré-Embarquement Parent » à Distance
 * Permet au parent d'envoyer une photo ou un texte Pronote en journée depuis son smartphone :
 * l'IA calcule immédiatement le TCLI et pré-forge le Plan A (Sommet/Croisière) et le Plan B (Bivouac)
 * afin que l’enfant démarre sa séance du soir en 0 seconde d'attente.
 */

import { computeTeacherDocumentLoadTcli } from '../data-intelligence/context-vector-ct';
import { recomposePastedHomework } from '../pasted-text';
import { sliceRawHomeworkIntoMonoconsigneMission } from '../scaffolding-6e/monoconsigne-slicer';
import { OTHER_SUBJECTS } from '../scaffolding-6e/other-subjects';
import type {
  SlicedHomeworkMission,
  SubjectBridgeColor,
} from '../../ai/schemas/monoconsigne.schema';

export interface ParentPreOnboardingRequest {
  title?: string;
  subjectBridgeColor?: SubjectBridgeColor;
  exerciseReference?: string;
  rawStatementText: string;
  sourceOrigin?:
    | 'PARENT_PRE_ONBOARDING_D13'
    | 'WINDOWS_CLIPBOARD_CAPTURE'
    | 'PRONOTE_PASTE';
  /** Le jour local (« AAAA-MM-JJ ») du parent qui saisit le devoir : « pour demain », « pour jeudi » se comptent à partir de lui. */
  todayIsoDay?: string;
}

export interface ParentPreOnboardingResult {
  mission: SlicedHomeworkMission;
  tcliAnalysis: ReturnType<typeof computeTeacherDocumentLoadTcli>;
  zeroWaitReadyForTonight: true;
}

/** Un mot entier (accents compris), insensible à la casse. `\p{L}*` accepte les terminaisons (« calcule », « calculez »). */
const word = (source: string): RegExp => new RegExp(`(?<![\\p{L}])(?:${source})(?![\\p{L}])`, 'giu');

/** Un indice de matière : chaque expression différente qu'il reconnaît compte `weight` (trois au plus, pour qu'un mot répété ne décide pas seul). */
interface SubjectSignal {
  weight: number;
  pattern: RegExp;
}

// Ces expressions désignent le sujet d’un cours d’électricité, même si le document porte seulement l’en-tête « Sciences ».
const electricCircuit: SubjectSignal = {
  weight: 6,
  pattern: word('(?:circuits?|sch[ée]mas?|courants?|dip[oô]les?)\\s+[ée]lectriques?|(?:circuits?|montages?)\\s+en\\s+(?:s[ée]rie|d[ée]rivation|parall[èe]le)|[ée]lectricit[ée]'),
};

/**
 * Les indices de chaque matière. Un énoncé de maths parle souvent de « Rome », d'une « échelle », d'un
 * « personnage » ou d'une « planète » : un seul mot ne décide donc pas, c'est la matière qui a le plus d'indices
 * qui l'emporte. Les nombres suivis d'une unité ou d'une opération pèsent pour les maths, pas pour les autres matières.
 */
const SUBJECT_SIGNALS: Record<SubjectBridgeColor, SubjectSignal[]> = {
  ROUGE_MATHS: [
    { weight: 3, pattern: word('maths?|math[ée]matiques') },
    // Pas de « / » : « 12/10 » est une date à rendre, pas une division.
    { weight: 2, pattern: /\d\s*(?:[+×÷*=−]|x(?=\s*\d))\s*\d/giu },
    {
      weight: 2,
      pattern: /\d\s*(?:mm|cm|dm|km|kg|mg|cl|ml|€|euros?|%|°|(?:m|g|l|h|min)(?![\p{L}'’]))/giu,
    },
    // « Combien… ? » est la question d'un problème : « Combien lui en reste-t-il ? Écris une phrase-réponse. » n'a aucun autre mot de maths,
    // mais « phrase » ne doit pas en faire un exercice de français (la phrase-réponse est celle d'un problème, voir plus bas).
    { weight: 2, pattern: word('combien|phrases?[- ]r[ée]ponses?') },
    // « 3 fois plus de timbres que Pierre » : la comparaison d'un problème.
    { weight: 2, pattern: /\d\s+fois\s+(?:plus|moins)(?![\p{L}])/giu },
    // « Reproduire la figure à l'échelle 1/2 puis la compléter pour obtenir un hexagone régulier » : de la géométrie sans le mot « maths ».
    {
      weight: 1,
      pattern: word('figures?|hexagones?|pentagones?|polygones?|sym[ée]tri\\p{L}*|parall[èe]les?|perpendiculaires?|m[ée]diatrices?|bissectrices?|rep[èe]res?|coordonn[ée]es|sommets?|diagonales?'),
    },
    {
      weight: 1,
      pattern: word(
        'calcul\\p{L}*|p[ée]rim[èe]tres?|aires?|fractions?|d[ée]cima\\p{L}*|op[ée]rations?|additions?|additionn\\p{L}*|soustractions?|multiplications?|multipli\\p{L}*|divisions?|divis\\p{L}*|quotients?|sommes?|produits?|diff[ée]rences?|triangles?|rectangles?|carr[ée]s?|losanges?|cercles?|angles?|segments?|rayons?|diam[èe]tres?|droites?|convertis\\p{L}*|nombres?|chiffres?|mesur\\p{L}*|longueurs?|largeurs?|hauteurs?|vitesses?|prix|euros?|km|m[èe]tres?|litres?|grammes?|pourcentages?|proportionnalit[ée]|[ée]quations?|r[ée]sous|r[ée]solvez|pose'
      ),
    },
  ],
  BLEU_FRANCAIS: [
    { weight: 3, pattern: word('fran[çc]ais') },
    { weight: 2, pattern: word('odyss[ée]e|hom[èe]re|ulysse|cyclopes?|polyph[èe]me') },
    // « Apprendre la poésie », « la fable », « la deuxième strophe » : des devoirs de français sans le mot « français ».
    { weight: 2, pattern: word('po[ée]sies?|strophes?|fables?|rimes?|r[ée]citations?|romans?|contes?') },
    // Un devoir de lecture ou de vocabulaire sans le mot « français » : « lire le chapitre six du livre », « noter les mots nouveaux »,
    // « le sens du mot », « faire un résumé ». (« Un livre a 12 chapitres. Combien de pages… ? » n'en a pas : on n'y lit rien.)
    // Un seul point : « lire le chapitre 3 et workbook p 14 ex 2 » reste un devoir d'anglais.
    {
      weight: 1,
      pattern: word(
        "(?:re)?lire\\s+(?:le|les|un|du|des)\\s+(?:chapitres?|livre|roman)|lis\\s+(?:le|les|un)\\s+(?:chapitres?|livre|roman)|mots\\s+(?:nouveaux|inconnus|difficiles|pas\\s+compris)|dictionnaire|sens\\s+d(?:u|es)\\s+mots?|r[ée]sum[ée]s?"
      ),
    },
    // Les homophones à choisir : « Complète avec « a » ou « à » », « par « et » ou « est » ».
    { weight: 2, pattern: /[«"“]\s*(?:a|et|on|son|ou|ce|ces|la|leur|se)\s*[»"”]\s*(?:ou|et|\/)\s*[«"“]\s*(?:à|est|ont|sont|où|se|ses|ce|là|leurs)\s*[»"”]/giu },
    {
      weight: 1,
      pattern: word(
        // « Phrase-réponse » et « Rédige ta réponse » sont des consignes de problème, pas de français.
        'verbes?|conjug\\p{L}*|imparfait|futur simple|pass[ée] compos[ée]|pass[ée] simple|sujets?|compl[ée]ments?|phrases?(?![- ]r[ée]ponse)|textes?|lis|lisez|lecture|narrateurs?|r[ée]cits?|auteurs?|personnages?|po[èe]mes?|grammaire|orthographe|dict[ée]e|adjectifs?|adverbes?|pronoms?|synonymes?|antonymes?|noms? communs?|figures? de style|m[ée]taphores?|r[ée]dige(?!\\s+(?:ta|une|votre)\\s+r[ée]ponse)\\p{L}*|r[ée]daction|accord\\p{L}*|nature et fonction|f[ée]minins?|masculins?|pluriels?|singuliers?|homophones?|lexique|d[ée]terminants?|ponctuation|majuscules?'
      ),
    },
  ],
  JAUNE_HISTOIRE_GEO: [
    // (« Imagine la suite de l'histoire », « Raconte une histoire drôle » : l'histoire racontée n'est pas la matière ; « cours d'histoire », « en histoire », « histoire-géo » le sont.)
    { weight: 3, pattern: word("(?<!(?:l['’]|une\\s|cette\\s|cet\\s|mon\\s|ton\\s|son\\s|ma\\s|ta\\s|sa\\s|quelle\\s|chaque\\s|belle\\s|petite\\s|longue\\s|grande\\s|cette\\s))histoire|g[ée]ographie|hist(?:oire)?[- ]g[ée]o(?:graphie)?|hg") },
    // L'enseignement moral et civique est fait par le professeur d'histoire-géographie : il se range avec elle, pas dans « Autre ».
    { weight: 3, pattern: word('emc|[ée]ducation\\s+civique|enseignement\\s+moral\\s+et\\s+civique') },
    {
      weight: 2,
      pattern: word('antiquit[ée]|m[ée]sopotamie|ath[èe]nes|chronologie|frise historique|frise chronologique|habiter|d[ée]mocratie|pharaons?|[ée]gypte'),
    },
    { weight: 2, pattern: word('pr[ée]histoire|pr[ée]historiques?|n[ée]olithique|pal[ée]olithique|sum[ée]riens?|babylone|vercing[ée]torix|r[ée]publique|monarchie|f[ée]odalit[ée]') },
    // De la géographie sans son nom : « apprendre les villes de France », « les capitales des pays d'Europe ».
    { weight: 2, pattern: word("villes\\s+de\\s+(?:france|l['’]europe)|pays\\s+d['’](?:europe|afrique|asie|am[ée]rique)|voies\\s+romaines|gallo-romaines?") },
    // (« Une frise décorative mesure 2,4 m » est un énoncé de maths : un seul point.)
    { weight: 1, pattern: word('frises?|capitales?') },
    {
      weight: 1,
      pattern: word(
        '[ée]chelle|grecs?|romains?|gaulois|continents?|oc[ée]ans?|m[ée]tropoles?|rome|empire|territoires?|paysages?|fleuves?|relief|h[ée]misph[èe]re|citoyens?|si[èe]cles?|batailles?|guerres?|rois?|empereurs?'
      ),
    },
    { weight: 2, pattern: word('(?:cartes?)\\s+(?:physiques?|politiques?|de\\s+(?:la\\s+)?(?:france|europe|l[’\']europe))|(?:france|europe|monde)\\s+(?:physique|politique)') },
    // « 120 cartes » sont des cartes à jouer : la carte d'un lieu, c'est « la carte », « sur la carte » ou « carte géographique ».
    { weight: 1, pattern: /(?<![\p{L}])(?:(?:la|une|cette|ma|ta|sa)\s+carte|cartes?\s+(?:g[ée]ographiques?|historiques?|murales?|muettes?))(?![\p{L}])/giu },
  ],
  VERT_SVT: [
    { weight: 3, pattern: word('svt|sciences?|technologie|techno|tech') },
    { weight: 2, pattern: word('objets? techniques?|prototypes?|germination|digestion|respiration') },
    // Ces mots apparaissent aussi dans des problèmes de maths (« 120 graines »).
    { weight: 1, pattern: word('maquettes?|croquis|haricots?|graines?|racines?|muscles?') },
    {
      weight: 2,
      pattern: word('cellules?|noyau|cytoplasme|membrane|[êe]tres? vivants?|photosynth[èe]se|organismes?|biodiversit[ée]|cycle de vie|cha[iî]ne alimentaire|r[ée]gime alimentaire|microscope|vert[ée]br[ée]s?|invert[ée]br[ée]s?|mammif[èe]res?'),
    },
    { weight: 1, pattern: word('esp[èe]ces?|classification|[ée]cosyst[èe]mes?|plan[èe]tes?|volcans?|s[ée]ismes?|squelette|fossiles?') },
    // Des sciences ou de la technologie sans leur nom : le corps, le vivant, l'expérience, le programme.
    {
      weight: 2,
      pattern: word(
        "appareil\\s+(?:digestif|respiratoire|circulatoire|reproducteur)|syst[èe]mes?\\s+(?:digestif|respiratoire|circulatoire|nerveux|solaire)|organes?|exp[ée]riences?|protocole|hypoth[èe]ses?|habitats?|insectes?|loupe|d[ée]chets|cycle\\s+de\\s+l['’]eau|[ée]vaporation|condensation|combustion|[ée]tats\\s+de\\s+l['’]eau|thermom[èe]tre|mat[ée]riaux|algorigramme|tp"
      ),
    },
    // Des mots d'énoncé de maths aussi (« fais un schéma du problème », « un script Scratch qui trace un carré de côté 50 », « un robot avance
    // de 3,5 m par seconde ») : un seul point. « Lampe », « pile » et « animal » n'y sont pas : ce sont autant des mots de problème (« ranger
    // 24 livres en 4 piles ») ou d'anglais (« My favourite animal »).
    { weight: 1, pattern: word('sch[ée]mas?|l[ée]gendes?|gla[çc]ons?|scratch|robots?') },
    // « plante » est aussi un verbe (« Un jardinier plante 36 rosiers ») : c'est un nom seulement derrière un déterminant.
    { weight: 1, pattern: /(?<![\p{L}])(?:la|une|les|des|ces|cette|chaque|sa|ses|leurs?)\s+plantes?(?![\p{L}])/giu },
  ],
  ORANGE_PHYSIQUE_CHIMIE: [
    electricCircuit,
    { weight: 3, pattern: word('(?<!(?:france|europe|monde|afrique|asie|carte|cartes|relief|reliefs|[ée]ducation|activit[ée]|activit[ée]s|portrait|portraits|condition|forme)\\s)physique(?:[- ]chimie)?|chimie') },
    { weight: 2, pattern: word('interrupteurs?|corps purs?|[ée]tats? de la mati[èe]re|dissolution') },
    { weight: 1, pattern: word('[ée]nergie|ampoules?|m[ée]langes?|tension|intensit[ée]') },
  ],
  VIOLET_ANGLAIS: [
    { weight: 3, pattern: word('anglais|english|angl') },
    { weight: 1, pattern: word('translate|write|read|listen|london|british|vocabulary|grammar') },
    // Le livre et la grammaire de la classe d'anglais : aucun de ces mots n'existe en français.
    {
      weight: 2,
      pattern: word(
        "work\\s?books?|student['’]?s\\s+book|course\\s?book|flashcards?|units?\\s*\\d+|irregular\\s+verbs|(?:have|has|haven['’]t|hasn['’]t)\\s+got|there\\s+(?:is|are)|(?:present|past)\\s+(?:simple|continuous|perfect)|to\\s+be|homework"
      ),
    },
    // Les consignes écrites en anglais (« Learn: », « Match the words », « Bring your notebook ») ; « complete », « prepare » et « revise » s'écrivent aussi en français sans accents.
    { weight: 2, pattern: word('learn|match|circle|underline|unscramble|answer|copy|draw|bring|tick|choose|watch|look|sing') },
    // Les petits mots d'un texte en anglais qui n'ont pas de sens en français.
    { weight: 1, pattern: word('exercises?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|please|before|after|each|any|some|their|our|its|these|those') },
    // Un énoncé écrit en anglais (« Complete the sentences… », « Choose the right answer ») : des mots-outils et des mots de
    // consigne qui n'existent pas en français. Trois mots différents suffisent.
    {
      weight: 1,
      pattern: word(
        'the|and|you|your|with|she|he|they|we|my|his|her|is|are|was|have|has|this|that|what|where|when|who|how|from|of|school|every|day|sentences?|verbs?|blanks?|choose|fill|learn|about|answers?|paragraph|family|house|circle|tick|underline'
      ),
    },
  ],
  // « Autre » : l'espagnol, les arts plastiques, la musique, l'EPS, la vie de classe. Leurs mots servent aussi dans les problèmes de maths
  // (« Une paire de baskets coûte 45 € », « Un pot de peinture couvre 12 m² ») et dans les autres matières (« Rédige le portrait d'Ulysse »,
  // « Dessine ce que tu vois au microscope », « une affiche sur les volcans avec un dessin ») : les plus ambigus ne valent qu'un point, et
  // seuls, ils ne l'emportent jamais sur une matière qui a ses propres indices (voir `otherSubjectScore`).
  GRIS_AUTRE: [
    // Le nom de la matière. (« Le latin » est aussi la langue des Romains dans une leçon d'histoire, « sport » se lit dans bien des problèmes : deux points.)
    { weight: 3, pattern: word(`${OTHER_SUBJECTS.filter((subject) => subject.label !== 'Latin').map((subject) => subject.names).join('|')}|vie\\s+scolaire|vie\\s+de\\s+classe`) },
    { weight: 2, pattern: word('latin|sport') },
    // La musique : le chant, la flûte, l'écoute d'un extrait, les notes de la gamme.
    {
      weight: 2,
      pattern: word(
        "chorale|refrains?|couplets?|partitions?|fl[ûu]tes?|m[ée]lodies?|tempo|gamme|instruments?\\s+(?:à\\s+(?:cordes|vent|percussions?)|de\\s+musique)|paroles\\s+d(?:e\\s+la|u)\\s+(?:chanson|chant|couplet|refrain)|[ée]cout(?:er|e|ez)\\s+(?:\\p{L}+\\s+fois\\s+|\\d+\\s+fois\\s+)?(?:l['’]extrait|le\\s+morceau|les\\s+(?:\\d+|\\p{L}+)\\s+extraits)|do,\\s*r[ée],\\s*mi"
      ),
    },
    // (« Apporter ses instruments de géométrie » est un rappel de maths.)
    { weight: 1, pattern: word('chansons?|chant(?:er|e|ez)?|rythme|paroles|morceaux?|instruments?(?!\\s+de\\s+(?:g[ée]om[ée]trie|mesure))') },
    // Les arts plastiques : ce qu'on réalise, et avec quoi.
    {
      weight: 2,
      pattern: word(
        'autoportraits?|gouache|fusain|canson|peindre|peinture|collages?|couleurs\\s+(?:primaires|secondaires|chaudes|froides|dominantes?)|(?:cercle|roue)\\s+chromatique|nature\\s+morte|traits\\s+de\\s+pinceau|papier\\s+d[ée]chir[ée]|photographi(?:er|ez)|van\\s+gogh|monet|picasso|matisse'
      ),
    },
    // (« Rédige le portrait d'Ulysse », « Dessine un triangle », « Un crayon coûte 0,80 € », « Réalise une affiche sur le système solaire » : un seul point.)
    { weight: 1, pattern: word('portraits?|dessin(?:er|e|ez|s)?|colori(?:er|e|ez)|feutres?|crayons?|d[ée]coup(?:er|e|ez)|coll(?:er|e|ez)|affiches?|(?:œ|oe)uvres?') },
    // L'EPS : la tenue à prévoir, la séance, l'activité.
    {
      weight: 2,
      pattern: word(
        'tenue\\s+de\\s+(?:sport|rechange)|maillot(?:\\s+de\\s+bain)?|bonnet(?:\\s+de\\s+bain)?|cross|[ée]chauff\\p{L}*|gymnastique|volley(?:-ball)?|handball|badminton|course\\s+(?:à\\s+pied|longue|de\\s+dur[ée]e)|corde\\s+à\\s+sauter|à\\s+la\\s+corde|certificat\\s+m[ée]dical|gourde|vestiaires?|cirque|acrobatie|jonglage'
      ),
    },
    { weight: 1, pattern: word('baskets?|piscine|natation|short|k-way') },
    // La vie de classe : le carnet à faire signer, l'autorisation à rapporter, la sortie à préparer.
    {
      weight: 2,
      pattern: word(
        "carnets?\\s+(?:de\\s+(?:correspondance|liaison)\\s+)?sign[ée]s?|carnet\\s+de\\s+(?:correspondance|liaison)|sign(?:er|e|ez)\\s+(?:le|ton|son|mon)\\s+carnet|autorisations?|faire\\s+signer|signature|bulletin\\s+sign[ée]|coupon-r[ée]ponse|fiche\\s+m[ée]dicale|sortie\\s+(?:scolaire|au\\s+(?:mus[ée]e|zoo|th[ée][âa]tre|cin[ée]ma)|[àa]\\s+la\\s+piscine|de\\s+ski|v[ée]lo)"
      ),
    },
    // (« Pour le goûter, Léa partage 3 gâteaux en 4 parts » est un problème : un seul point.)
    { weight: 1, pattern: word('pique[- ]?niques?|picnic|go[uû]ters?') },
  ],
};

/**
 * En cas d'égalité, la première matière de cette liste gagne ; sans aucun indice, ce sont les maths. « Autre » passe après les quatre
 * matières qui se reconnaissent à leurs mots, et avant les maths : à égalité avec elles, « apporter 5 euros et la fiche médicale » n'est
 * pas un problème.
 */
const SUBJECT_TIE_ORDER: SubjectBridgeColor[] = [
  'BLEU_FRANCAIS',
  'JAUNE_HISTOIRE_GEO',
  'ORANGE_PHYSIQUE_CHIMIE',
  'VERT_SVT',
  'VIOLET_ANGLAIS',
  'GRIS_AUTRE',
  'ROUGE_MATHS',
];

/** Un seul mot ambigu (« crayons », « dessine », « piscine », « goûter ») ne fait pas d'un devoir un devoir de « Autre » : il en faut deux points. */
const OTHER_MIN_SCORE = 2;
/** Un indice de « Autre » qui ne se lit que dans ces matières-là (« autoportrait », « refrain », « tenue de sport », « carnet signé »), ou leur nom. */
const OTHER_STRONG_WEIGHT = 2;

/**
 * Le nom de la matière en tête du texte (« Technologie - M. Faure », « Français », « SVT : … », « Mathématiques (M. Durand) ») : c'est la matière du devoir, quelles que
 * soient les unités ou les mots que l'énoncé contient (« avance de 20 cm » ne fait pas d'un devoir de technologie un devoir de maths). Le nom ne compte que seul sur
 * la première ligne, ou suivi d'un tiret, d'un « : », d'une parenthèse ou du nom du professeur.
 */
const SUBJECT_IN_HEADER: Array<[SubjectBridgeColor, string]> = [
  ['ROUGE_MATHS', 'math[ée]matiques?|maths?|mat'],
  ['BLEU_FRANCAIS', 'fran[çc]ais|fr|conj|gram|orth|vocab|dict[ée]e|po[ée]sie|r[ée]dac'],
  ['JAUNE_HISTOIRE_GEO', 'histoire(?:[- ]g[ée]o(?:graphie)?)?|g[ée]ographie|hist\\.?[- ]?g[ée]o(?:graphie)?\\.?|hist\\.?|g[ée]o\\.?|hg|emc|[ée]ducation\\s+civique|enseignement\\s+moral\\s+et\\s+civique'],
  ['ORANGE_PHYSIQUE_CHIMIE', 'physique(?:[- ]chimie)?|phys|chimie|sciences?\\s+physiques?|sc\\.?\\s*physiques?'],
  ['VERT_SVT', 'svt|sciences\\s+de\\s+la\\s+vie(?:\\s+et\\s+de\\s+la\\s+terre)?|sciences?(?:\\s+et\\s+technologie)?|sc\\.?\\s*vie\\s*(?:&|et)\\s*terre|technologie|techno|tech'],
  ['VIOLET_ANGLAIS', 'anglais|english|angl?'],
  ['GRIS_AUTRE', `${OTHER_SUBJECTS.map((subject) => subject.names).join('|')}|arts?|sport|chant|vie\\s+scolaire|vie\\s+de\\s+classe`],
];
const AFTER_THE_SUBJECT_NAME = '(?=\\s*$|\\s*[-–—:,(/]|\\s+(?:M\\.|Mme|Mlle|Mrs|Mr|Ms|Prof)(?![\\p{L}]))';
function subjectForHeader(color: SubjectBridgeColor, name: string, topic: string): SubjectBridgeColor {
  if (color === 'VERT_SVT' && /^sciences?(?:\s+et\s+technologie)?$/iu.test(name) && distinctMatches(recomposePastedHomework(topic), electricCircuit) > 0) {
    return 'ORANGE_PHYSIQUE_CHIMIE';
  }
  return color;
}

function subjectNamedInHeader(rawStatementText: string, title = ''): SubjectBridgeColor | null {
  const firstLine = rawStatementText.split('\n').map((line) => line.trim()).find((line) => line.length > 0) ?? '';
  const header = recomposePastedHomework(firstLine);
  for (const [color, names] of SUBJECT_IN_HEADER) {
    const match = new RegExp(`^(?:${names})(?![\\p{L}])${AFTER_THE_SUBJECT_NAME}`, 'iu').exec(header);
    if (match) return subjectForHeader(color, match[0], `${title} ${rawStatementText}`);
  }
  return null;
}

/**
 * Le nom de matière qui ouvre un texte, et ce qui le suit : « Mathématiques : exercice 5 » donne les maths et « : exercice 5 »,
 * « techno – finir la maquette » les sciences, « angl ex 2 p 17 » l'anglais. Contrairement à `subjectNamedInHeader`, rien n'est exigé
 * derrière le nom : c'est à l'appelant de dire ce qu'il accepte (voir le découpage d'un cahier de textes, `homework-agenda.ts`).
 */
export function leadingSubjectName(text: string): { subject: SubjectBridgeColor; name: string; rest: string } | null {
  for (const [color, names] of SUBJECT_IN_HEADER) {
    const found = new RegExp(`^(?:${names})(?![\\p{L}])`, 'iu').exec(text);
    if (found) return { subject: subjectForHeader(color, found[0], text), name: found[0], rest: text.slice(found[0].length) };
  }
  return null;
}

/** Les expressions différentes qu'un indice reconnaît dans le texte (trois au plus comptent). */
function distinctMatches(text: string, signal: SubjectSignal): number {
  return Math.min(3, new Set([...text.matchAll(signal.pattern)].map((m) => m[0].toLowerCase().replace(/\s+/g, ' '))).size);
}

function subjectScore(text: string, subject: SubjectBridgeColor): number {
  return SUBJECT_SIGNALS[subject].reduce((sum, signal) => sum + signal.weight * distinctMatches(text, signal), 0);
}

/**
 * Les points de « Autre », ou 0 quand ils ne suffisent pas à en faire la matière du devoir :
 * - moins de deux points (un seul mot ambigu) ;
 * - des mots ambigus seulement (« dessine », « affiche », « colle », « goûter ») alors qu'une autre matière a ses propres indices :
 *   « une affiche sur les volcans avec un dessin » reste un devoir de SVT, « Construire un triangle. Colorier le dessin. » un devoir de maths.
 *   Seuls, ces mots ne remplacent que les maths par défaut (« apporter 3 magazines à découper et un tube de colle »).
 */
function otherSubjectScore(text: string, anotherSubjectHasSignals: boolean): number {
  const score = subjectScore(text, 'GRIS_AUTRE');
  if (score < OTHER_MIN_SCORE) return 0;
  const strong = SUBJECT_SIGNALS.GRIS_AUTRE.some((signal) => signal.weight >= OTHER_STRONG_WEIGHT && distinctMatches(text, signal) > 0);
  return strong || !anotherSubjectHasSignals ? score : 0;
}

export function inferSubjectBridgeColorFromText(
  rawStatementText: string,
  title?: string
): SubjectBridgeColor {
  const named = subjectNamedInHeader(rawStatementText, title);
  if (named) return named;
  const combined = recomposePastedHomework(`${title ?? ''} ${rawStatementText}`);
  const scores = new Map<SubjectBridgeColor, number>();
  for (const subject of SUBJECT_TIE_ORDER) {
    if (subject !== 'GRIS_AUTRE') scores.set(subject, subjectScore(combined, subject));
  }
  scores.set('GRIS_AUTRE', otherSubjectScore(combined, [...scores.values()].some((score) => score > 0)));
  let best: SubjectBridgeColor = 'ROUGE_MATHS';
  let bestScore = 0;
  for (const subject of SUBJECT_TIE_ORDER) {
    const score = scores.get(subject) ?? 0;
    if (score > bestScore) {
      best = subject;
      bestScore = score;
    }
  }
  return best;
}

export function processParentPreOnboardingD13(
  input: ParentPreOnboardingRequest
): ParentPreOnboardingResult {
  const tcliAnalysis = computeTeacherDocumentLoadTcli(input.rawStatementText);
  const resolvedSubject =
    input.subjectBridgeColor ??
    inferSubjectBridgeColorFromText(input.rawStatementText, input.title);
  const mission = sliceRawHomeworkIntoMonoconsigneMission({
    title: input.title,
    subjectBridgeColor: resolvedSubject,
    exerciseReference: input.exerciseReference,
    rawStatementText: input.rawStatementText,
    sourceOrigin: input.sourceOrigin ?? 'PARENT_PRE_ONBOARDING_D13',
    todayIsoDay: input.todayIsoDay,
  });

  return {
    mission,
    tcliAnalysis,
    zeroWaitReadyForTonight: true,
  };
}
