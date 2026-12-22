/**
 * [TOME 2 §1 & TOME 7 PILIER 1 §1.1]
 * Saisie Dynamique des Passions (Matrice à 3 Couches), Dosage Anti-Lassitude « 20 / 80 »
 * & Suivi de l'Indice de Vélocité Dopaminergique (DVI) :
 * - Traduit toute passion de l'enfant en 3 couches :
 *   1. Lexique Technique Authentique (zéro mot bébé)
 *   2. Structure Métaphorique
 *   3. Données Réelles d'Exploration
 * - Applique la Règle Stricte du 20 / 80 :
 *   * 80 % d'échanges directs, neutres et complices
 *   * Interdiction absolue du placage cosmétique sur un énoncé narratif existant (ex: Ulysse, boulangerie)
 *   * 3 seuls moments autorisés (20 %) : Amorçage d'intérêt (max 1/chapitre), Analogie de déblocage (max 1/exercice), Parcours Hors-Piste
 * - Détecte les 3 signaux d'usure : Bouton « Mode direct ce soir », Zapping < 2s sur 3 sessions consécutives, Renouvellement à 28 jours.
 *
 * Les trois couches ne sont jamais génériques :
 * - une passion CONNUE du catalogue (escalade, ferries, jeux vidéo, manga…) reçoit de vrais mots de pros,
 *   une façon d'aider et de vrais chiffres qui lui sont propres, avec une version simplifiée pour les 6-8 ans
 *   (`explorateur`) et une version plus technique pour les 13 ans et plus (`pilote`) ;
 * - une passion LIBRE (« Judo », « Pokémon »…) ne reçoit AUCUN faux savoir : ses « mots » sont ceux que
 *   l'enfant a lui-même écrits, la façon d'aider est neutre et le « vrai chiffre » est une invitation à chercher.
 * Aucun texte n'accorde quoi que ce soit au genre de l'enfant.
 */

import { deLabel } from '@/ui/text';

export type AuthorizedPassionMomentType =
  | 'MOMENT_1_ABSTRACT_CHAPTER_HOOK'
  | 'MOMENT_2_REAL_BLOCK_ANALOGY'
  | 'MOMENT_3_HORS_PISTE_EXPLORATION'
  | 'ORDINARY_STEP_NEUTRAL_80_PCT';

/** Les trois paliers d'âge de l'interface : Explorateur (6-8 ans), Aventurier (9-12 ans), Pilote (13 ans et plus). */
export type PassionAgeBand = 'explorateur' | 'aventurier' | 'pilote';

export interface PassionThreeLayerMatrix {
  passionId: string;
  passionName: string;
  icon: string;
  expertDetailNote: string;
  /** D'où viennent les mots de la couche 1 : du catalogue (vrais mots de pros) ou de l'enfant lui-même. */
  lexiconSource: 'catalogue' | 'enfant';
  /** Couche 1 : Vrais termes techniques de pros (jamais de vocabulaire enfantin) ; pour une passion libre, les mots de l'enfant. */
  layer1AuthenticTechnicalLexicon: string[];
  /** Couche 2 : Structure métaphorique de méthode de travail */
  layer2MetaphoricalStructure: string;
  /** Couche 3 : Grandeurs chiffrées, lieux et phénomènes scientifiques réels (pour une passion libre : une invitation à chercher) */
  layer3RealExplorationData: string[];
}

export interface PassionDviAndWearMetrics {
  passionId: string;
  passionName: string;
  /** Indice de Vélocité Dopaminergique : gain relatif de TTFK vs exercice neutre */
  dopaminergicVelocityIndexDvi: number; // ex: +0.38 (+38% de vitesse d'amorçage)
  consecutiveFastSkipsUnder2s: number;
  frequencyMultiplier: number; // 1.0 nominal, 0.5 si >= 3 zappings rapides consécutifs
  directModeTonightActive: boolean;
  daysSinceLastRenewal: number;
  shouldPrompt4WeekRenewal: boolean;
}

export interface Passion2080ArbitrationResult {
  allowPassionInjection: boolean;
  proportionMode: '20_PCT_HIGH_VALUE_PASSION' | '80_PCT_DIRECT_NEUTRAL';
  selectedPassionMatrix: PassionThreeLayerMatrix | null;
  generatedMessage: string;
  rejectionReasonIfBlocked: string | null;
}

/* ------------------------------------------------------------------------------------------------
 * Le savoir sur les passions connues
 * ---------------------------------------------------------------------------------------------- */

interface KnownPassion {
  id: string;
  /** Nom de référence (celui que voient les parents). */
  name: string;
  icon: string;
  /** Reconnaît la passion dans un libellé : minuscules, sans accents. */
  match: RegExp;
  note: string;
  /** Vrais mots de pros, du plus important au moins important (7 au plus). */
  lexicon: string[];
  /** Les mêmes idées en 3 mots simples et concrets, pour les 6-8 ans. */
  easy: string[];
  method: Record<PassionAgeBand, string>;
  facts: Record<PassionAgeBand, string[]>;
}

/**
 * L'ordre compte : la première passion dont le motif reconnaît le libellé l'emporte
 * (« Cinéma & vidéo » est du cinéma, pas du jeu vidéo ; « Escalade & outdoor » de l'escalade, pas du sport).
 */
const KNOWN_PASSIONS: KnownPassion[] = [
  {
    id: 'jeux-video',
    name: 'Jeux vidéo',
    icon: '🎮',
    match: /jeux? ?(de )?video|jeu video|\bgam(ing|er|eur)\b|minecraft|fortnite|roblox|e-?sport|console|manette/,
    note: 'Maîtriser un jeu à fond : ses mécaniques, ses niveaux et la façon dont il est conçu.',
    lexicon: [
      'point de sauvegarde',
      'niveau',
      'boss',
      'build',
      'temps de recharge',
      'images par seconde (FPS)',
      'game design',
    ],
    easy: ['le niveau', 'le score', 'la manette'],
    method: {
      explorateur: 'Commence par le premier niveau. Lis la première question.',
      aventurier: 'Imagine un niveau par question. Vérifie ta réponse avant de passer au niveau suivant.',
      pilote: 'Prends chaque résultat vérifié comme un point de sauvegarde. Si tu bloques, repars de là.',
    },
    facts: {
      explorateur: ['Un jeu qui bouge bien affiche 60 images à chaque seconde.'],
      aventurier: [
        'Un jeu fluide tourne à 60 images par seconde.',
        'Une souris de jeu envoie sa position jusqu’à 1 000 fois par seconde (1 000 Hz).',
      ],
      pilote: [
        'À 60 images par seconde, chaque image dure environ 16,7 ms.',
        'Une souris de jeu à 1 000 Hz envoie sa position toutes les millisecondes.',
      ],
    },
  },
  {
    id: 'mecanique',
    name: 'Motos, voitures & mécanique',
    icon: '🏍️',
    match: /\bmotos?\b|motard|voiture|mecanique|automobile|formule ?1|\bf1\b|rallye|karting|moteur/,
    note: 'Comprendre ce qui fait avancer une moto ou une voiture, et ce qui la rend rapide.',
    lexicon: [
      'cylindrée',
      'couple moteur',
      'boîte de vitesses',
      'freinage',
      'adhérence',
      'aérodynamisme',
      'tours par minute',
    ],
    easy: ['le moteur', 'la roue', 'le volant'],
    method: {
      explorateur: 'Comme au départ d’une course, regarde d’abord où tu dois arriver.',
      aventurier: 'Avant de démarrer, lis la question. Qu’est-ce que tu dois trouver à l’arrivée ?',
      pilote: 'Comme pour un essai sur circuit, change une seule chose à la fois et vérifie le résultat.',
    },
    facts: {
      explorateur: ['Une voiture de Formule 1 roule à plus de 300 kilomètres à l’heure.'],
      aventurier: [
        'Une Formule 1 dépasse 350 km/h en vitesse de pointe.',
        'Un moteur de Formule 1 tourne jusqu’à 15 000 tours par minute.',
      ],
      pilote: [
        'À 6 000 tours par minute, un moteur fait 100 tours chaque seconde.',
        'Une Formule 1 dépasse 350 km/h en vitesse de pointe.',
        'Un moteur de Formule 1 est limité à 15 000 tours par minute.',
      ],
    },
  },
  {
    id: 'escalade',
    name: 'Escalade (Voie & Bloc)',
    icon: '🧗‍♀️',
    match: /escalad|grimp|varappe|\bbloc\b/,
    note: 'Chercher la méthode d’un bloc dur (crux) et grimper en tête.',
    lexicon: [
      'lecture de voie',
      'crux',
      'prise de pied',
      'relais',
      'dégaine',
      'sec (assurage)',
      'dévers',
      'cotation 6a',
    ],
    easy: ['la prise', 'la corde', 'le casque'],
    method: {
      explorateur: 'Une prise à la fois. Commence par la première question.',
      aventurier: 'En escalade, tu cherches la prochaine prise. Ici, cherche le mot qui te dit quoi faire.',
      pilote: 'Comme quand tu lis une voie, repère le passage difficile. De quoi as-tu besoin pour le franchir ?',
    },
    facts: {
      explorateur: ['Une corde d’escalade mesure en général de 60 à 80 mètres.'],
      aventurier: [
        'Une voie en falaise mesure souvent de 15 à 40 m de haut.',
        'Force de choc sur une corde dynamique : mesurée en kilonewtons (kN).',
        'Un « 6a » est une difficulté de niveau intermédiaire sur l’échelle française des cotations.',
      ],
      pilote: [
        'Une voie en falaise mesure souvent de 15 à 40 m de haut.',
        'La cotation française monte jusqu’au 9c, pour les voies les plus dures du monde.',
        'Force de choc sur une corde dynamique : mesurée en kilonewtons (kN).',
      ],
    },
  },
  {
    id: 'ferries',
    name: 'Ferries & Architecture Navale',
    icon: '⛴️',
    match: /ferr(y|ies)\b|bateau|navire|paquebot|croisiere|\bvoile\b/,
    note: 'L’organisation des ponts-garages, les phares et la puissance rassurante du navire qui traverse la mer.',
    lexicon: [
      'pont-garage',
      'passerelle d’embarquement',
      'stabilisateurs anti-roulis',
      'ligne de flottaison',
      'cap au compas',
      'tirant d’eau',
      'vitesse en nœuds',
    ],
    easy: ['la rampe', 'le pont', 'l’ancre'],
    method: {
      explorateur: 'Avant de partir, cherche le port d’arrivée. Que dois-tu trouver ?',
      aventurier: 'Imagine une escale par question. Termine la première avant de passer à la suivante.',
      pilote: 'Note ta destination, puis les étapes pour y arriver. À chaque escale, vérifie ce que tu as trouvé.',
    },
    facts: {
      explorateur: ['Un grand ferry transporte des centaines de voitures et des milliers de passagers.'],
      aventurier: [
        'Un grand ferry de Méditerranée mesure de 175 à 212 m de long.',
        'Capacité des ponts-garages : 600 véhicules et 2 000 passagers.',
        'Conversion marine : 1 nœud = 1,852 km/h (vitesse de croisière ~ 23 nœuds).',
      ],
      pilote: [
        '1 nœud = 1,852 km/h : à 23 nœuds, un ferry file à environ 43 km/h.',
        'Un grand ferry de Méditerranée mesure de 175 à 212 m de long.',
        'Capacité des ponts-garages : 600 véhicules et 2 000 passagers.',
      ],
    },
  },
  {
    id: 'patisserie',
    name: 'Pâtisserie de Précision',
    icon: '🥐',
    match: /patiss|cuisin|gateau|recette|boulang|macaron/,
    note: 'Peser au gramme près et réussir le feuilletage ou les macarons.',
    lexicon: [
      'pesée au gramme',
      'mise en place',
      'température de four',
      'émulsion',
      'poussée de la levure',
      'tant pour tant',
      'tourage',
    ],
    easy: ['la balance', 'la farine', 'le four'],
    method: {
      explorateur: 'Comme pour une recette, regarde d’abord ce qu’il te faut.',
      aventurier: 'Avant de cuisiner, tu sors les ingrédients. Ici, relève les nombres utiles et leurs unités.',
      pilote: 'Comme en pâtisserie, compare les quantités dans la même unité avant de les additionner.',
    },
    facts: {
      explorateur: ['Une recette pour 4 personnes ? Double tout, et tu nourris 8 personnes.'],
      aventurier: [
        'Pour passer de 4 à 6 personnes, on multiplie chaque ingrédient par 1,5.',
        'Conversion grammes / kilogrammes et millilitres / centilitres.',
        'Température de caramélisation du sucre : 160 °C à 180 °C.',
      ],
      pilote: [
        'Le sucre commence à caraméliser vers 160 °C.',
        'Un gâteau cuit en général entre 160 °C et 180 °C.',
        'Pour passer de 4 à 6 personnes, on multiplie chaque ingrédient par 1,5.',
      ],
    },
  },
  {
    id: 'astronomie',
    name: 'Exploration Spatiale & Astronomie',
    icon: '🔭',
    match: /\bastro|espace|fusee|planete|etoile|galaxie|cosmos|trou noir|\bnasa\b|spacex/,
    note: 'Les orbites planétaires, les fusées et les stations spatiales.',
    lexicon: [
      'orbite basse',
      'poussée des boosters',
      'apesanteur',
      'module d’amarrage',
      'vitesse de libération',
      'année-lumière',
    ],
    easy: ['la fusée', 'les étoiles', 'la Lune'],
    method: {
      explorateur: 'Avant le décollage, vérifie que tu as bien lu la question.',
      aventurier: 'Avant de lancer ta fusée, vérifie deux choses. Que cherches-tu ? Quels indices as-tu ?',
      pilote: 'Prépare ta liste de vérifications avant le décollage. Quelle donnée te manque encore ?',
    },
    facts: {
      explorateur: ['La Station spatiale fait le tour de la Terre en environ 90 minutes.'],
      aventurier: [
        'La Station spatiale internationale file à 28 000 km/h, à 400 km d’altitude.',
        'Durée d’une orbite complète autour de la Terre : 90 minutes.',
      ],
      pilote: [
        'La vitesse de libération de la Terre est d’environ 11,2 km/s.',
        'Une année-lumière représente environ 9 460 milliards de kilomètres.',
        'La Station spatiale internationale file à 28 000 km/h, à 400 km d’altitude.',
      ],
    },
  },
  {
    id: 'mangas',
    name: 'Mangas, BD & dessin',
    icon: '🎨',
    match: /manga|\bbd\b|bande dessinee|dessin|illustration|comics|anime|croquis/,
    note: 'Inventer des personnages, des univers et des histoires, case après case.',
    lexicon: ['storyboard', 'découpage', 'planche', 'encrage', 'trame', 'perspective', 'character design'],
    easy: ['la case', 'le crayon', 'le personnage'],
    method: {
      explorateur: 'Une case à la fois. Dessine ce qui se passe au début.',
      aventurier: 'Imagine une BD. Dans la première case, dessine ce que tu sais déjà. Que se passe-t-il ensuite ?',
      pilote: 'Dessine une case par étape. Quel lien manque entre deux cases pour comprendre ton raisonnement ?',
    },
    facts: {
      explorateur: ['Un manga se lit de droite à gauche.'],
      aventurier: [
        'Un manga se lit de droite à gauche.',
        'Un chapitre de manga publié chaque semaine compte environ 20 pages.',
      ],
      pilote: [
        'Un chapitre de manga publié chaque semaine compte environ 20 pages.',
        'En perspective, toutes les lignes de fuite se rejoignent au point de fuite.',
      ],
    },
  },
  {
    id: 'dinosaures',
    name: 'Dinosaures',
    icon: '🦖',
    match: /dino|prehistoire|paleonto|fossile/,
    note: 'Les dinosaures, les fossiles et la vie d’avant les humains.',
    lexicon: ['fossile', 'paléontologue', 'herbivore', 'carnivore', 'extinction', 'squelette'],
    easy: ['le fossile', 'l’herbivore', 'le carnivore'],
    method: {
      explorateur: 'Cherche un premier indice, comme si tu cherchais un fossile.',
      aventurier: 'Un squelette se reconstitue os par os. Relève un indice par phrase, puis relie tes indices.',
      pilote: 'Comme pour reconstituer un squelette, distingue les indices que tu as de ce que tu en déduis.',
    },
    facts: {
      explorateur: ['Les dinosaures ont disparu il y a environ 66 millions d’années.'],
      aventurier: [
        'Un Tyrannosaure mesurait environ 12 m de long.',
        'Il y a environ 66 millions d’années, un astéroïde a bouleversé le climat de la Terre.',
      ],
      pilote: [
        'Un Tyrannosaure mesurait environ 12 m de long.',
        'Les dinosaures ont disparu il y a environ 66 millions d’années.',
      ],
    },
  },
  {
    id: 'animaux',
    name: 'Animaux & nature',
    icon: '🐾',
    match: /animal|animaux|chien|\bchats?\b|\b(?:cheval|chevaux)\b|felin|faune|ecolog|\bnature\b/,
    note: 'Comprendre comment les animaux vivent, communiquent et s’adaptent.',
    lexicon: [
      'habitat',
      'régime alimentaire',
      'prédateur et proie',
      'migration',
      'adaptation',
      'espèce protégée',
      'écosystème',
    ],
    easy: ['l’habitat', 'la migration', 'le prédateur'],
    method: {
      explorateur: 'Imagine une trace de patte. Que vois-tu ? Que peux-tu deviner ?',
      aventurier: 'Pour reconnaître un animal, tu observes ses traces. Dans le texte, quels indices t’aident à répondre ?',
      pilote: 'Distingue ce que tu observes de ce que tu supposes. Quel indice permet de vérifier ton idée ?',
    },
    facts: {
      explorateur: ['Le guépard court à plus de 100 km/h.'],
      aventurier: [
        'Le guépard passe de 0 à 100 km/h en 3 secondes environ.',
        'Une baleine bleue peut dépasser 25 m de long.',
      ],
      pilote: [
        'La baleine bleue, le plus grand animal connu, peut atteindre 30 m de long.',
        'La sterne arctique migre sur plus de 70 000 km chaque année.',
        'Le guépard passe de 0 à 100 km/h en 3 secondes environ.',
      ],
    },
  },
  {
    id: 'construction',
    name: 'Architecture & constructions',
    icon: '🏗️',
    match: /architect|constru|\blego\b|batiment|genie civil/,
    note: 'Construire des ponts, des tours et des structures qui tiennent debout.',
    lexicon: ['fondations', 'charpente', 'charge', 'poutre', 'arche', 'contrainte', 'plan et coupe'],
    easy: ['la brique', 'le pont', 'le plan'],
    method: {
      explorateur: 'Commence par le bas de ta tour. Que sais-tu déjà ?',
      aventurier: 'Pour bâtir ta maison, il te faut une base solide. Écris d’abord ce que tu sais.',
      pilote: 'Pose les fondations de ta réponse. Sur quel fait ou calcul repose chaque étape ?',
    },
    facts: {
      explorateur: ['La tour Eiffel mesure plus de 300 mètres de haut.'],
      aventurier: [
        'La tour Eiffel mesure environ 330 m de haut.',
        'Le viaduc de Millau a un pylône de 343 m de haut.',
      ],
      pilote: [
        'Le viaduc de Millau mesure 2 460 m de long, avec des pylônes jusqu’à 343 m.',
        'La tour Eiffel mesure environ 330 m de haut.',
      ],
    },
  },
  {
    id: 'musique',
    name: 'Musique, danse & rythme',
    icon: '🎸',
    match: /musique|danse|\bchant(?:s|er|eur|eurs|euse|euses)?\b|guitare|piano|batterie|rythme|\bdj\b|instrument|playlist|\bbeats?\b/,
    note: 'Retenir un rythme, jouer, chanter ou créer sa propre musique.',
    lexicon: ['tempo (BPM)', 'mesure', 'accord', 'mélodie', 'rythme', 'refrain et couplet', 'arrangement'],
    easy: ['le rythme', 'la note', 'le refrain'],
    method: {
      explorateur: 'Frappe le rythme des mots. Dis une syllabe à la fois.',
      aventurier: 'Comme pour apprendre une chanson, travaille une phrase à la fois. Puis reprends le tout.',
      pilote: 'Reprends seulement le passage qui te pose problème, comme en répétition. Puis vérifie l’ensemble.',
    },
    facts: {
      explorateur: ['Une chanson dure souvent 3 ou 4 minutes.'],
      aventurier: [
        'Une chanson pop dure en général entre 3 et 4 minutes.',
        'Un tempo de 120 BPM, ce sont 2 battements par seconde.',
      ],
      pilote: [
        'Le la de référence vibre à 440 Hz ; une octave plus haut, c’est 880 Hz.',
        'Un tempo de 120 BPM, ce sont 2 battements par seconde.',
      ],
    },
  },
  {
    id: 'mythologie',
    name: 'Mythologie & enquêtes',
    icon: '🏛️',
    match: /mytholog|enquete|archeolog|antique|egypte|detective|enigme/,
    note: 'Les ruses des héros antiques et les énigmes à résoudre grâce aux indices.',
    lexicon: ['indice', 'hypothèse', 'chronologie', 'témoignage', 'alibi', 'oracle', 'épopée'],
    easy: ['l’indice', 'le héros', 'le trésor'],
    method: {
      explorateur: 'Joue au détective. Quel indice trouves-tu dans la première phrase ?',
      aventurier: 'Mène l’enquête. Trouve deux indices dans le texte et explique ce qu’ils te permettent de dire.',
      pilote: 'Teste ta piste comme dans une enquête. Un détail du texte contredit-il ta réponse ?',
    },
    facts: {
      explorateur: ['Les Jeux olympiques existent depuis plus de 2 700 ans.'],
      aventurier: [
        'L’Odyssée d’Homère compte 24 chants.',
        'Les Jeux olympiques antiques avaient lieu tous les 4 ans, à Olympie.',
      ],
      pilote: [
        'Dans l’Odyssée, Ulysse met dix ans à rentrer à Ithaque après la guerre de Troie.',
        'L’Odyssée d’Homère compte 24 chants.',
      ],
    },
  },
  {
    id: 'volcans',
    name: 'Volcans & forces de la Terre',
    icon: '🌋',
    match: /volcan|seisme|tectonique|geolog|cyclone|tempete/,
    note: 'Les éruptions, la tectonique des plaques, les séismes et les phénomènes extrêmes.',
    lexicon: ['magma', 'cratère', 'plaques tectoniques', 'faille', 'magnitude', 'éruption effusive', 'coulée de lave'],
    easy: ['la lave', 'le cratère', 'le séisme'],
    method: {
      explorateur: 'Observe comme si tu regardais un volcan. Qu’est-ce qui a changé ?',
      aventurier: 'Pour étudier un volcan, on compare les mesures. Qu’est-ce qui a changé entre le début et la fin ?',
      pilote: 'Comme pour suivre un volcan, relève les changements avant de les expliquer. Que montrent les mesures ?',
    },
    facts: {
      explorateur: ['La lave est brûlante : plus de 1 000 degrés.'],
      aventurier: [
        'La lave sort à plus de 1 000 °C.',
        'Le Piton de la Fournaise, à La Réunion, est l’un des volcans les plus actifs du monde.',
      ],
      pilote: [
        'Chaque point de magnitude en plus libère environ 32 fois plus d’énergie lors d’un séisme.',
        'La lave basaltique sort à plus de 1 000 °C.',
      ],
    },
  },
  {
    id: 'robots',
    name: 'Robots & inventions',
    icon: '🤖',
    match: /robot|programm(er|ation)|\bcode\b|coder|informatique|\bia\b|intelligence artificielle|electronique|arduino/,
    note: 'Comprendre ce qu’il y a sous le capot des machines, de l’IA et du code.',
    lexicon: ['capteur', 'actionneur', 'algorithme', 'boucle', 'condition', 'variable', 'microcontrôleur'],
    easy: ['le capteur', 'le moteur', 'le programme'],
    method: {
      explorateur: 'Dis au robot une chose à faire. Et ensuite ?',
      aventurier: 'Imagine que tu guides un robot. Donne-lui une seule consigne à la fois, dans le bon ordre.',
      pilote: 'Écris ta méthode comme un programme. Teste-la sur un exemple simple et repère la première étape qui bloque.',
    },
    facts: {
      explorateur: ['Un ordinateur compte avec seulement des 0 et des 1.'],
      aventurier: [
        'Un octet, c’est 8 bits.',
        'Un processeur moderne exécute des milliards d’opérations par seconde.',
      ],
      pilote: [
        'Un octet, c’est 8 bits : 256 valeurs possibles, de 0 à 255.',
        'Un processeur moderne exécute des milliards d’opérations par seconde.',
      ],
    },
  },
  {
    id: 'sport-equipe',
    name: 'Sports & défis',
    icon: '⚡',
    match: /\bsports?\b|\bfoot|ballon|courir|basket|tennis|rugby|handball|volley|natation|athletisme|fitness|musculation|gymnastique/,
    note: 'La vitesse, la précision du geste, la tactique d’équipe et les records à battre.',
    lexicon: [
      'échauffement',
      'endurance',
      'vitesse de pointe',
      'précision du geste',
      'tactique',
      'récupération',
      'record personnel',
    ],
    easy: ['courir', 'le but', 'l’équipe'],
    method: {
      explorateur: 'Pour t’échauffer, lis la première question à voix haute.',
      aventurier: 'Comme avant un match, commence par t’échauffer. Que sais-tu déjà faire dans cet exercice ?',
      pilote: 'Rejoue l’action au ralenti. À quel moment ton résultat s’éloigne-t-il de ce que tu attendais ?',
    },
    facts: {
      explorateur: ['Un terrain de foot mesure à peu près 100 mètres de long.'],
      aventurier: [
        'Un terrain de football mesure environ 105 m sur 68 m.',
        'Le record du monde du 100 m est de 9,58 s.',
      ],
      pilote: [
        'Le record du monde du 100 m est de 9,58 s, soit plus de 37 km/h de moyenne.',
        'Un terrain de football mesure environ 105 m sur 68 m.',
      ],
    },
  },
  {
    id: 'cinema',
    name: 'Cinéma & vidéo',
    icon: '🎬',
    match: /cinema|\bfilms?\b|tournage|montage|youtub|\bseries?\b/,
    note: 'Réaliser, cadrer et monter pour raconter une histoire en images.',
    lexicon: ['plan-séquence', 'cadrage', 'montage', 'storyboard', 'champ / contrechamp', 'bande-son', 'étalonnage'],
    easy: ['la caméra', 'le film', 'l’acteur'],
    method: {
      explorateur: 'Imagine un film. Que vois-tu dans la première scène ?',
      aventurier: 'Raconte les étapes comme les scènes d’un film. Que se passe-t-il en premier ? Et après ?',
      pilote: 'Relis ton explication comme un montage. Manque-t-il une scène pour comprendre la fin ?',
    },
    facts: {
      explorateur: ['Un film défile à 24 images par seconde.'],
      aventurier: ['Un film est projeté à 24 images par seconde.', 'Un plan de cinéma dure souvent entre 3 et 10 secondes.'],
      pilote: ['Au cinéma, 24 images par seconde ; en vidéo web, souvent 30 ou 60.'],
    },
  },
  {
    id: 'design',
    name: 'Mode, design & style',
    icon: '👟',
    match: /\bmode\b|design|\bstyle\b|vetement|sneaker|couture|stylisme/,
    note: 'Créer un style : choisir des formes, des couleurs et des matières.',
    lexicon: ['silhouette', 'patron', 'moodboard', 'palette de couleurs', 'coupe', 'tissu et matière', 'croquis'],
    easy: ['le tissu', 'la couleur', 'le dessin'],
    method: {
      explorateur: 'Choisis d’abord une pièce de ta tenue. Quelle est ton idée de départ ?',
      aventurier: 'Comme pour choisir une tenue, commence par une pièce. Écris ton idée, puis ajoute un détail.',
      pilote: 'Compose ta réponse autour d’une idée centrale. Chaque détail va-t-il avec cette idée ?',
    },
    facts: {
      explorateur: ['Pour faire un vêtement, on commence par un patron en papier.'],
      aventurier: [
        'Un patron est le plan en papier d’un vêtement, à l’échelle 1.',
        'Le nuancier Pantone répertorie des milliers de couleurs numérotées.',
      ],
      pilote: [
        'Un patron est le plan en papier d’un vêtement, à l’échelle 1.',
        'Le nuancier Pantone répertorie des milliers de couleurs numérotées.',
      ],
    },
  },
];

/** Les matrices de référence des passions connues, dans leur version « Aventurier ». */
export const PRESET_PASSIONS_3_LAYER_MATRICES: Record<string, PassionThreeLayerMatrix> = Object.fromEntries(
  KNOWN_PASSIONS.map((known) => [known.id, matrixForKnown(known, 'aventurier')])
);

/* ------------------------------------------------------------------------------------------------
 * Construction des matrices
 * ---------------------------------------------------------------------------------------------- */

/** Minuscules sans accents, sans espaces aux bords. */
function normalizeKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

function matrixForKnown(known: KnownPassion, band: PassionAgeBand): PassionThreeLayerMatrix {
  const lexicon =
    band === 'explorateur' ? known.easy : band === 'pilote' ? known.lexicon : known.lexicon.slice(0, 6);
  return {
    passionId: known.id,
    passionName: known.name,
    icon: known.icon,
    expertDetailNote: known.note,
    lexiconSource: 'catalogue',
    layer1AuthenticTechnicalLexicon: [...lexicon],
    layer2MetaphoricalStructure: known.method[band],
    layer3RealExplorationData: [...known.facts[band]],
  };
}

/** Débuts de nuance fabriqués par l'application elle-même (« Fan de Judo », « Tout ce qui touche à… ») : pas des mots de l'enfant. */
const AUTOMATIC_NUANCE = /^(fan\s+(de|d[’']|des|du)\b|tout ce qui touche)/i;

/**
 * Les mots que l'enfant a lui-même écrits en décrivant sa passion (« Les combats, les records, les secrets »
 * donne « combats », « records », « secrets »). Rien n'est inventé : si l'enfant n'a rien précisé, la liste est vide.
 */
function wordsFromChild(note: string | undefined, passionName: string): string[] {
  const text = (note ?? '').trim();
  if (!text || AUTOMATIC_NUANCE.test(text)) return [];
  const own = normalizeKey(passionName);
  const seen = new Set<string>();
  const words: string[] = [];
  for (const piece of text.split(/[,;/\n.]|\bet\b|\bou\b/i)) {
    const word = piece
      .trim()
      .replace(/^(?:(?:les?|la|des|du|de la|un|une)\s+|[ld][’'])/i, '')
      .replace(/[\s.!?…:]+$/u, '');
    const key = normalizeKey(word);
    if (word.length < 3 || word.length > 32 || key === own || seen.has(key)) continue;
    seen.add(key);
    words.push(word);
    if (words.length === 4) break;
  }
  return words;
}

/**
 * Génère dynamiquement la Matrice à 3 Couches pour n'importe quelle passion saisie par l'enfant (Tome 2 §1.1.B).
 * `band` (facultatif) adapte la longueur et les mots à l'âge ; sans lui, c'est la version « Aventurier ».
 */
export function buildPassionThreeLayerMatrix(params: {
  passionName: string;
  expertDetailNote?: string;
  band?: PassionAgeBand;
}): PassionThreeLayerMatrix {
  const band = params.band ?? 'aventurier';
  const key = normalizeKey(params.passionName);

  const known = KNOWN_PASSIONS.find((candidate) => candidate.match.test(key));
  if (known) return matrixForKnown(known, band);

  const safeName = params.passionName.trim() || 'Passion personnelle';

  // Passion libre : aucun faux savoir. Les « mots » sont ceux de l'enfant, la méthode est neutre,
  // et le « vrai chiffre » est une invitation à le chercher (jamais un chiffre inventé).
  const method =
    band === 'explorateur'
      ? `Une petite étape après l’autre. Parfois, je pense à « ${safeName} » pour t’aider.`
      : band === 'pilote'
        ? `Si tu bloques, on peut prendre un exemple lié à « ${safeName} ».`
        : `On avance par petites étapes. Si ça t’aide, je prends un exemple sur « ${safeName} ».`;
  const fact = `Cherche un vrai chiffre : une taille, une durée ou un record ${deLabel(safeName)}.`;

  return {
    passionId: key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'passion-perso',
    passionName: safeName,
    icon: '✨',
    expertDetailNote: params.expertDetailNote?.trim() || `Ce que tu aimes dans « ${safeName} ».`,
    lexiconSource: 'enfant',
    layer1AuthenticTechnicalLexicon: wordsFromChild(params.expertDetailNote, safeName),
    layer2MetaphoricalStructure: method,
    layer3RealExplorationData: [fact],
  };
}

/**
 * Calcule l'Indice de Vélocité Dopaminergique (DVI) et l'état d'usure d'une passion (Tome 2 §1.2.C & Tome 7 Pilier 1).
 * - Si l'enfant zappe l'analogie en < 2s sur 3 sessions consécutives -> fréquence divisée par 2 (0.5).
 * - Si >= 28 jours (4 semaines) sur les mêmes passions -> propose un renouvellement léger.
 */
export function computePassionDviAndWearState(params: {
  passionId: string;
  passionName: string;
  neutralMedianTtfkMs: number;
  passionMedianTtfkMs: number;
  consecutiveFastSkipsUnder2s: number;
  directModeTonightActive: boolean;
  daysSinceLastRenewal: number;
}): PassionDviAndWearMetrics {
  const safeNeutral = Number.isFinite(params.neutralMedianTtfkMs)
    ? Math.max(1000, params.neutralMedianTtfkMs)
    : 5000;
  const safePassionTtfk = Number.isFinite(params.passionMedianTtfkMs)
    ? Math.max(200, params.passionMedianTtfkMs)
    : safeNeutral;
  const safeSkips = Number.isFinite(params.consecutiveFastSkipsUnder2s)
    ? Math.max(0, Math.round(params.consecutiveFastSkipsUnder2s))
    : 0;
  const safeDays = Number.isFinite(params.daysSinceLastRenewal)
    ? Math.max(0, Math.round(params.daysSinceLastRenewal))
    : 0;

  const rawDvi = (safeNeutral - safePassionTtfk) / safeNeutral;
  const dvi = Number(Math.max(-1, Math.min(1, rawDvi)).toFixed(2));

  const frequencyMultiplier = params.directModeTonightActive
    ? 0
    : safeSkips >= 3
      ? 0.5
      : 1.0;

  return {
    passionId: params.passionId,
    passionName: params.passionName,
    dopaminergicVelocityIndexDvi: dvi,
    consecutiveFastSkipsUnder2s: safeSkips,
    frequencyMultiplier,
    directModeTonightActive: params.directModeTonightActive,
    daysSinceLastRenewal: safeDays,
    shouldPrompt4WeekRenewal: safeDays >= 28,
  };
}

/**
 * Arbitre la Règle du « 20 / 80 » (Tome 2 §1.2) :
 * - Interdit formellement le placage cosmétique sur un énoncé narratif existant (ex: Ulysse, boulangerie).
 * - Interdit toute métaphore si « Mode direct ce soir » est activé ou si le quota de la séance (20%) est déjà atteint.
 * - Autorise uniquement les 3 moments à haute valeur ajoutée.
 */
export function arbitratePassion2080Injection(params: {
  momentType: AuthorizedPassionMomentType;
  statementHasOwnNarrativeUniverse: boolean; // ex: true pour Ulysse & le Cyclope
  directModeTonightActive: boolean;
  passionTurnsAlreadyUsedInSession: number;
  totalTurnsInSession: number;
  availableMatrices: PassionThreeLayerMatrix[];
  consecutiveFastSkipsUnder2s?: number;
}): Passion2080ArbitrationResult {
  if (params.directModeTonightActive) {
    return {
      allowPassionInjection: false,
      proportionMode: '80_PCT_DIRECT_NEUTRAL',
      selectedPassionMatrix: null,
      generatedMessage: 'On va droit au but : je te prépare le début de l’étape et on avance.',
      rejectionReasonIfBlocked:
        '« Mode direct ce soir » est activé : aucune image tirée d’une passion jusqu’à la fin de la soirée.',
    };
  }

  if (params.momentType === 'ORDINARY_STEP_NEUTRAL_80_PCT') {
    return {
      allowPassionInjection: false,
      proportionMode: '80_PCT_DIRECT_NEUTRAL',
      selectedPassionMatrix: null,
      generatedMessage: 'On coupe cette étape en deux : regarde uniquement le premier verbe.',
      rejectionReasonIfBlocked:
        'C’est une étape ordinaire : 8 échanges sur 10 restent directs, sans image tirée d’une passion.',
    };
  }

  // Interdiction absolue de renommer ou plaquer une passion sur un énoncé narratif qui a déjà son propre sens (ex: Ulysse)
  if (
    params.statementHasOwnNarrativeUniverse &&
    params.momentType === 'MOMENT_1_ABSTRACT_CHAPTER_HOOK'
  ) {
    return {
      allowPassionInjection: false,
      proportionMode: '80_PCT_DIRECT_NEUTRAL',
      selectedPassionMatrix: null,
      generatedMessage:
        'Dans ce texte sur Ulysse et le Cyclope, on plonge directement dans la grotte avec lui !',
      rejectionReasonIfBlocked:
        'L’énoncé raconte déjà une histoire : on n’ajoute pas de passion par-dessus.',
    };
  }

  const fastSkips =
    params.consecutiveFastSkipsUnder2s !== undefined &&
    Number.isFinite(params.consecutiveFastSkipsUnder2s)
      ? Math.max(0, params.consecutiveFastSkipsUnder2s)
      : 0;
  const safePassionTurns = Number.isFinite(params.passionTurnsAlreadyUsedInSession)
    ? Math.max(0, params.passionTurnsAlreadyUsedInSession)
    : 0;
  const safeTotalTurns = Number.isFinite(params.totalTurnsInSession)
    ? Math.max(0, params.totalTurnsInSession)
    : 0;
  const wearMultiplier = fastSkips >= 3 ? 0.5 : 1.0;

  // Si l'enfant a zappé >= 3 fois en < 2s (Tome 2 §1.2.C), on divise la fréquence par 2 et on suspend l'amorçage auto de Moment 1
  if (fastSkips >= 3 && params.momentType === 'MOMENT_1_ABSTRACT_CHAPTER_HOOK') {
    return {
      allowPassionInjection: false,
      proportionMode: '80_PCT_DIRECT_NEUTRAL',
      selectedPassionMatrix: null,
      generatedMessage: 'On commence tout de suite l’exercice !',
      rejectionReasonIfBlocked:
        'L’enfant a passé ces images très vite, 3 fois de suite : elles apparaissent deux fois moins souvent.',
    };
  }

  const currentRatio =
    safeTotalTurns > 0
      ? safePassionTurns / safeTotalTurns
      : safePassionTurns > 0
        ? 1
        : 0;

  if (
    params.momentType !== 'MOMENT_3_HORS_PISTE_EXPLORATION' &&
    safePassionTurns >= 1 &&
    currentRatio > 0.22 * wearMultiplier
  ) {
    return {
      allowPassionInjection: false,
      proportionMode: '80_PCT_DIRECT_NEUTRAL',
      selectedPassionMatrix: null,
      generatedMessage: 'On continue simplement cette étape.',
      rejectionReasonIfBlocked:
        'Une passion a déjà servi dans cet exercice : on n’en remet pas, pour ne pas lasser.',
    };
  }

  if (!params.availableMatrices || params.availableMatrices.length === 0) {
    return {
      allowPassionInjection: false,
      proportionMode: '80_PCT_DIRECT_NEUTRAL',
      selectedPassionMatrix: null,
      generatedMessage: 'On avance sur cette étape, une chose à la fois.',
      rejectionReasonIfBlocked:
        'Aucune passion n’est active en ce moment : le langage reste direct.',
    };
  }

  const selected = params.availableMatrices[0];

  // Les messages ne s'accordent jamais au genre de l'enfant et ne placent jamais le nom d'une passion
  // derrière « en » ou « de » sans guillemets : « dans « Animaux & nature » », pas « en Animaux & nature ».
  const term = selected.layer1AuthenticTechnicalLexicon[0];
  const isCatalogue = selected.lexiconSource === 'catalogue' && Boolean(term);
  let generatedMessage = '';
  if (params.momentType === 'MOMENT_1_ABSTRACT_CHAPTER_HOOK') {
    generatedMessage = isCatalogue
      ? `${selected.icon} Sais-tu ce que veut dire « ${term} » dans « ${selected.passionName} » ?`
      : `${selected.icon} Qu’est-ce que tu aimes le plus dans « ${selected.passionName} » ?`;
  } else if (params.momentType === 'MOMENT_2_REAL_BLOCK_ANALOGY') {
    generatedMessage = isCatalogue
      ? `${selected.icon} Pense à « ${term} ». ${selected.layer2MetaphoricalStructure}`
      : `${selected.icon} ${selected.layer2MetaphoricalStructure}`;
  } else {
    generatedMessage = `${selected.icon} Défi Hors-Piste (${selected.passionName}) : ${selected.layer3RealExplorationData[0] ?? ''}`.trim();
  }

  return {
    allowPassionInjection: true,
    proportionMode: '20_PCT_HIGH_VALUE_PASSION',
    selectedPassionMatrix: selected,
    generatedMessage,
    rejectionReasonIfBlocked: null,
  };
}
