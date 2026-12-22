/**
 * Jalon 5 — « Le Studio de Direction d'Idées » & Co-Conception par l'Enfant
 * (Tome 4 §4.2, Tome 5 Décision D4 & Tome 7 Pilier 1.1 / §4.3)
 *
 * Entraîne le « Super-Pouvoir » de l’enfant (pensée en arborescence, imagination,
 * direction créative d'IA) hors de toute pression de note scolaire :
 * - 3 Ateliers d'Exploration Créative
 * - Mécanique en 4 étapes :
 *   1. Impulsion Directrice + « Refus du Flou » (refuse les prompts passifs < 3 contraintes)
 *   2. Table de Montage (2 Esquisses Contrastées A vs B + 3 boutons de direction :
 *      [Garde ça ✓], [Jette ça ✗ — Trop cliché !], [Pousse le curseur ⚡])
 *   3. Crash-Test du Réel (Ancrage Physique & Scientifique : Archimède, gravité, nœuds)
 *   4. Carte Postale de Création (pour le Moment Fierté de 60s)
 * - Mesure de la « Ligne de Base Syntaxique Haute » (Tome 7 §1.1)
 */

export type StudioWorkshopId =
  | 'WORKSHOP_SHIP_ENGINEERING'
  | 'WORKSHOP_CHALLENGE_MINIGAME_CREATOR'
  | 'WORKSHOP_CLIMBING_TOPO_ADVENTURE'
  | 'WORKSHOP_FREE_CURIOSITY_LAB';

export type StudioDirectionActionType =
  | 'KEEP_ELEMENT'         // [Garde ça ✓]
  | 'REJECT_CLICHE'        // [Jette ça ✗ — Trop cliché !]
  | 'PUSH_CURSOR_EXTREME'; // [Pousse le curseur ⚡]

export interface StudioContrastSketch {
  sketchId: 'A' | 'B';
  title: string;
  angleTag: string;
  pitchFr: string;
  technicalHighlightFr: string;
  pushedVariantFr: string;
}

export interface StudioWorkshopPreset {
  id: StudioWorkshopId;
  titleFr: string;
  subtitleFr: string;
  icon: string;
  suggestedConstraints: string[];
  passivePromptExample: string;
  richDirectorPromptExample: string;
  sketches: [StudioContrastSketch, StudioContrastSketch];
  realWorldCrashTest: {
    questionFr: string;
    physicalLawName: string;
    options: {
      id: string;
      textFr: string;
      isPhysicallyValid: boolean;
      scientificExplanationFr: string;
    }[];
  };
}

export interface RefusDuFlouCheckResult {
  acceptedAsDirectorBrief: boolean;
  detectedConstraintsCount: number;
  refusalOrApprovalPromptFr: string;
  syntacticBaselineMetrics: {
    wordCount: number;
    subordinateAndCausalConnectorsCount: number;
    domainTechnicalTermsCount: number;
    estimatedHighSyntacticBaselineScorePct: number;
  };
}

export interface StudioCreationPostcard {
  postcardId: string;
  workshopId: StudioWorkshopId;
  workshopTitleFr: string;
  directorBriefFr: string;
  selectedSketchId: 'A' | 'B';
  appliedDirectionActions: StudioDirectionActionType[];
  finalAssembledConceptFr: string;
  /** Les choix que l’enfant a décidé de publier après relecture de la proposition locale. */
  reviewedChoicesFr?: string[];
  creationTitleFr?: string;
  projectTextFr?: string;
  rejectedDetailFr?: string;
  /** Empreinte du croquis au moment où la carte est postée, pour son tampon. */
  drawingKey?: string;
  physicalLawValidated: string;
  /** Décision personnelle après l’essai guidé. Elle reste à essayer sur la création. */
  adaptationReelFr?: string;
  highSyntacticBaselineScorePct: number | null;
  createdAtIso: string;
  /**
   * L'univers du jour où la carte a été postée : son timbre le garde pour toujours (Tome 14, K7, C-16). Absent d'une carte postée avant
   * ce champ : elle prend l'univers du moment, comme avant.
   */
  universId?: 'traversee' | 'falaise' | 'orbite' | 'circuit' | 'horizon';
}

export const STUDIO_WORKSHOPS_CATALOG: StudioWorkshopPreset[] = [
  {
    id: 'WORKSHOP_SHIP_ENGINEERING',
    titleFr: 'L’Ingénierie de Navire & d’Exploration',
    subtitleFr:
      'Concevoir un ferry du futur capable de traverser une mer déchaînée sans que personne n’ait le mal de mer.',
    icon: '⛴️',
    suggestedConstraints: [
      'Ailerons stabilisateurs gyroscopiques sous la coque',
      'Pont panoramique anti-houle suspendu par câbles',
      'Propulsion hybride hydrogène + voiles rigides rétractables',
      'Garage central à ballast automatique ultra-bas',
    ],
    passivePromptExample: 'Fais un bateau',
    richDirectorPromptExample:
      'Conçois un ferry pour mer de force 9 parce que je veux zéro roulis grâce à des ailerons stabilisateurs sous la ligne de flottaison, un garage lourd tout en bas et une passerelle vitrée suspendue.',
    sketches: [
      {
        sketchId: 'A',
        title: 'Esquisse A — Le Catamaran Forteresse « Albatros-Stabilisé »',
        angleTag: 'Le plus stable',
        pitchFr:
          'Un bateau très large, posé sur deux coques. Sous l’eau, 4 ailes tournent dans le sens contraire des vagues, en moins de 0,2 seconde.',
        technicalHighlightFr:
          'Les camions de 40 tonnes sont garés tout en bas. Ce poids aide le bateau à rester droit.',
        pushedVariantFr:
          '⚡ Curseur poussé : Un grand réservoir relie les deux coques. L’eau passe d’un côté à l’autre et freine les balancements, même avec des vagues de 8 mètres !',
      },
      {
        sketchId: 'B',
        title: 'Esquisse B — Le Navire à Bulle Suspendue « Gyro-Phare »',
        angleTag: 'Le plus confortable',
        pitchFr:
          'Les vagues secouent la coque, mais pas le salon. Il est suspendu dans de grands anneaux qui tournent, comme une boussole de marin. Il reste donc à l’horizontale.',
        technicalHighlightFr:
          'Les hublots montrent une ligne d’horizon qui ne bouge pas. Regarder un horizon fixe aide à ne pas avoir le mal de mer.',
        pushedVariantFr:
          '⚡ Curseur poussé : De gros amortisseurs à aimants entourent le salon. Ils freinent les secousses avant qu’elles arrivent aux passagers !',
      },
    ],
    realWorldCrashTest: {
      questionFr:
        'Crash-Test du Réel : Ton ferry a une salle de cinéma en verre tout en haut au Pont 9. Pourquoi risque-t-il de tanguer davantage si on met toutes les machines lourdes là-haut ?',
      physicalLawName: 'Centre de gravité & Poussée d’Archimède',
      options: [
        {
          id: 'opt-gravity-low',
          textFr:
            'Parce que le poids placé trop haut élève le centre de gravité et fait pencher le navire comme un pendule inversé : il faut lester les cales tout en bas sous la ligne de flottaison.',
          isPhysicallyValid: true,
          scientificExplanationFr:
            'Exact ! En architecture navale, abaisser le centre de gravité sous le métacentre garantit le couple de redressement du ferry.',
        },
        {
          id: 'opt-gravity-wind',
          textFr:
            'Parce que le verre attire les vagues par électricité statique.',
          isPhysicallyValid: false,
          scientificExplanationFr:
            'Attention aux fausses intuitions : c’est la hauteur de la masse (centre de gravité) et la prise au vent qui créent le roulis, pas le matériau du verre.',
        },
      ],
    },
  },
  {
    id: 'WORKSHOP_CLIMBING_TOPO_ADVENTURE',
    titleFr: 'Le Topo de Grande Voie & d’Aventure',
    subtitleFr:
      'Inventer une grande voie d’escalade sur une falaise maritime ou un récit d’expédition à choix multiples.',
    icon: '🧗‍♀️',
    suggestedConstraints: [
      'Départ depuis une barge amarrée au pied des falaises de Bonifacio',
      'Crux en dévers au-dessus de l’écume à 45 mètres de haut',
      'Relais sécurisé dans une grotte marine abritée du vent',
      'Système de poulie de hissage pour le sac de bivouac',
    ],
    passivePromptExample: 'Invente une histoire d’escalade',
    richDirectorPromptExample:
      'Trace un topo de 3 longueurs sur une falaise calcaire au-dessus du port, avec un passage en fissure où il faut coincer les pieds et un relais abrité dans une arche rocheuse.',
    sketches: [
      {
        sketchId: 'A',
        title: 'Esquisse A — La Voie « L’Arche du Sémaphore »',
        angleTag: 'Bien lire le rocher',
        pitchFr:
          'Une voie en 3 longueurs. D’abord, une dalle creusée par le sel. Ensuite, un passage de côté sous un toit de roche. Enfin, un grand pilier face au port, où entrent les ferries.',
        technicalHighlightFr:
          'Il y a un relais tous les 25 mètres pour s’attacher et se reposer. À cette distance, on s’entend encore malgré le bruit des vagues.',
        pushedVariantFr:
          '⚡ Curseur poussé : Une tyrolienne relie le haut de la falaise au pont du bateau. C’est le chemin du retour !',
      },
      {
        sketchId: 'B',
        title: 'Esquisse B — L’Expédition « Le Phare Oublié des Cyclopes »',
        angleTag: 'Une aventure avec une énigme',
        pitchFr:
          'Un vieux phare se dresse en haut de la falaise. Pour ouvrir sa trappe, il faut choisir les prises qui font un angle de 60° avec la grande fissure.',
        technicalHighlightFr:
          'La corde sert aussi à se parler. Deux petits coups veulent dire : « Je suis en sécurité au relais. »',
        pushedVariantFr:
          '⚡ Curseur poussé : La mer monte de 1,5 mètre par heure. Il faut calculer l’heure du départ à un quart d’heure près !',
      },
    ],
    realWorldCrashTest: {
      questionFr:
        'Crash-Test du Réel : il faut hisser un sac de matériel de 20 kg jusqu’au relais R2 à 30 mètres de haut. Quel montage mécanique divise par 2 la force de traction ?',
      physicalLawName: 'Poulie mobile & Démultiplication des forces (Mouflage)',
      options: [
        {
          id: 'opt-pulley-mouflage',
          textFr:
            'Un mouflage avec une poulie mobile attachée au sac : deux brins de corde portent la charge, donc il ne faut tirer que l’équivalent de 10 kg (en tirant deux fois plus de longueur de corde).',
          isPhysicallyValid: true,
          scientificExplanationFr:
            'Bravo ! C’est la loi de conservation du travail mécanique (Archimède) utilisée par tous les grimpeurs de grande voie et les grues de port.',
        },
        {
          id: 'opt-pulley-knot',
          textFr:
            'Faire trois nœuds de huit supplémentaires sur le baudrier pour alléger la gravité.',
          isPhysicallyValid: false,
          scientificExplanationFr:
            'Les nœuds sécurisent l’encordement mais ne réduisent jamais le poids du sac : seule une poulie mobile (mouflage) divise la force.',
        },
      ],
    },
  },
  {
    id: 'WORKSHOP_FREE_CURIOSITY_LAB',
    titleFr: 'L’Atelier Libre / Question Insolite (« Et si... ? »)',
    subtitleFr:
      'Explorer une question scientifique ou historique insolite sans aucune consigne d’école.',
    icon: '🔭',
    suggestedConstraints: [
      'Hypothèse physique audacieuse (« Et si la Méditerranée... »)',
      'Comparaison chiffrée concrète (taille, vitesse, pression)',
      'Piège logique à éviter dans l’explication',
    ],
    passivePromptExample: 'Explique la mer',
    richDirectorPromptExample:
      'Et si on vidait toute l’eau entre le continent et la Corse : quelle serait la profondeur de la vallée sous-marine et combien de temps mettrait un randonneur pour traverser à pied ?',
    sketches: [
      {
        sketchId: 'A',
        title: 'Esquisse A — Le Canyon Abyssal de 2 500 mètres',
        angleTag: 'Un voyage au fond de la mer',
        pitchFr:
          'Sans eau, plus de ferry : il faut traverser à pied. Le fond de la mer est 2 500 mètres plus bas. C’est presque la hauteur du Monte Cinto, le plus haut sommet de Corse, mais à l’envers !',
        technicalHighlightFr:
          'Il y a 180 km à parcourir, avec une longue descente puis une longue montée. À 4 km par heure, il faudrait 6 jours de marche. En ferry, on met 5 heures.',
        pushedVariantFr:
          '⚡ Curseur poussé : Tout au fond du canyon, l’air appuierait plus fort sur nous et il ferait environ 15 °C de plus qu’en haut !',
      },
      {
        sketchId: 'B',
        title: 'Esquisse B — La Crue Géante de la Méditerranée',
        angleTag: 'Une histoire vraie',
        pitchFr:
          'Il y a plus de 5 millions d’années, le passage entre l’Atlantique et la Méditerranée s’est fermé. La mer a beaucoup baissé. Puis l’océan est revenu d’un coup, en une cascade géante !',
        technicalHighlightFr:
          'D’après des chercheurs, l’eau a pu monter de 10 mètres en un seul jour. C’est la hauteur d’un immeuble de 3 étages.',
        pushedVariantFr:
          '⚡ Curseur poussé : La cascade de Gibraltar aurait versé 1 000 fois plus d’eau que le fleuve Amazone aujourd’hui !',
      },
    ],
    realWorldCrashTest: {
      questionFr:
        'Crash-Test du Réel : Quand on descend à 2 500 mètres de profondeur sous l’eau (dans un sous-marin), pourquoi les hublots doivent-ils être ultra-épais et bombés ?',
      physicalLawName: 'Pression hydrostatique (+1 bar tous les 10 mètres)',
      options: [
        {
          id: 'opt-pressure-depth',
          textFr:
            'Parce que le poids de la colonne d’eau ajoute 1 bar de pression tous les 10 mètres : à 2 500 m, la pression écrase la coque avec 250 fois la pression de l’air !',
          isPhysicallyValid: true,
          scientificExplanationFr:
            'Parfait ! C’est la loi de la pression hydrostatique : la forme sphérique répartit cette force de 250 bars sur toute la voûte.',
        },
        {
          id: 'opt-pressure-cold',
          textFr:
            'Uniquement pour empêcher les poissons des abysses de cogner contre la vitre.',
          isPhysicallyValid: false,
          scientificExplanationFr:
            'Ce ne sont pas les poissons mais la masse colossale de l’eau au-dessus du sous-marin (250 kg par cm²) qui impose une coque sphérique en titane.',
        },
      ],
    },
  },
  {
    id: 'WORKSHOP_CHALLENGE_MINIGAME_CREATOR',
    titleFr: 'Créatrice de Défis & Mini-Jeux (Quiz-Piège 6e)',
    subtitleFr:
      'Concevoir les règles d’une énigme logique ou d’un mini-jeu d’enquête basé sur ton cours de 6e pour piéger ton père ou tes amis !',
    icon: '🎲',
    suggestedConstraints: [
      'Un indice caché dans les unités (mètres vs décimètres)',
      'Un faux témoin sur le pont du ferry qui inverse l’ordre de grandeur',
      'Trois portes verrouillées par un code de géométrie 6e',
      'Un joker « Appel au Capitaine » si le joueur tombe dans le piège',
    ],
    passivePromptExample: 'Fais un quiz de maths',
    richDirectorPromptExample:
      'Crée une enquête sur le ferry de nuit où mon père doit ouvrir 3 portes de la salle des machines en déjouant un piège d’unités entre mètres et décimètres, avec un faux indice donné par un mousse étourdi.',
    sketches: [
      {
        sketchId: 'A',
        title: 'Esquisse A — Le Code Secret de la Salle des Machines',
        angleTag: 'Une énigme de calcul',
        pitchFr:
          'Le joueur doit régler 3 leviers. Le mousse annonce 450 m de câble, mais le plan indique 45 dm + 12 m. Quelle longueur faut-il vraiment ?',
        technicalHighlightFr:
          'Le piège, c’est de compter 45 + 12 = 57 sans changer les décimètres en mètres. Le bon calcul est 4,5 m + 12 m = 16,5 m.',
        pushedVariantFr:
          '⚡ Curseur poussé : Si le joueur tombe dans le piège des 57 m, une alarme rigolote sonne : « Moussaillon pris au piège des décimètres ! » Ensuite, il entend ton explication.',
      },
      {
        sketchId: 'B',
        title: 'Esquisse B — L’Intrus du Tribunal d’Athènes',
        angleTag: 'Une enquête dans l’histoire',
        pitchFr:
          'À Athènes, au Ve siècle av. J.-C., trois citoyens parlent devant le tribunal. L’un d’eux cite deux objets qui n’existaient pas encore. C’est lui, l’intrus !',
        technicalHighlightFr:
          'Le joueur compare la carte de la cité et la frise chronologique. Il doit trouver l’intrus avec très peu d’indices.',
        pushedVariantFr:
          '⚡ Curseur poussé : Ajoute un coffre à preuves. Le joueur y range ses indices, puis c’est toi qui valides ou refuses sa réponse !',
      },
    ],
    realWorldCrashTest: {
      questionFr:
        'Crash-Test du Réel (Game Design) : Pour qu’une énigme-piège soit loyale et amusante pour ton père, quelle règle d’or un créateur de jeu doit-il toujours respecter ?',
      physicalLawName: 'Règle d’équité ludique (Indice visible mais camouflé)',
      options: [
        {
          id: 'opt-fair-clue',
          textFr:
            'L’indice qui permet d’éviter le piège (comme l’unité « dm ») doit être écrit noir sur blanc dans l’énoncé dès le début pour que le joueur se dise « Ah mais oui, tout était sous mes yeux ! ».',
          isPhysicallyValid: true,
          scientificExplanationFr:
            'Exactement ! En Game Design, un bon piège n’est jamais une triche : la preuve est visible dès la première lecture.',
        },
        {
          id: 'opt-impossible-clue',
          textFr:
            'Cacher une règle secrète impossible à deviner pour être sûre que le joueur perde à tous les coups.',
          isPhysicallyValid: false,
          scientificExplanationFr:
            'Si la règle est cachée, le joueur se sent trahi. Le vrai plaisir de créatrice, c’est quand le piège repose sur un détail bien visible que le joueur a lu trop vite !',
        },
      ],
    },
  },
];

const CAUSAL_AND_SUBORDINATE_MARKERS = [
  'parce que',
  'car',
  'grâce à',
  'pour que',
  'si',
  'quand',
  'alors',
  'donc',
  'comme',
  'sans que',
  'afin de',
  'tandis que',
];

const TECHNICAL_DIRECTOR_MARKERS = [
  'stabilisateur',
  'coque',
  'cale',
  'pont',
  'flottaison',
  'roulis',
  'ballast',
  'gyro',
  'relais',
  'crux',
  'dévers',
  'fissure',
  'poulie',
  'mousqueton',
  'corde',
  'dénivelé',
  'pression',
  'vitesse',
  'nœud',
  'canyon',
  'moteur',
  'hublot',
  'verre',
  'gravité',
  'oxygène',
  'astronaute',
  'piscine',
  'héliport',
  'voile',
  'hydrogène',
  'falaise',
  'arche',
  'énigme',
  'piège',
  'unité',
  'décimètre',
  'mètre',
  'indice',
  'mousse',
  'porte',
  'code',
  'athènes',
  'agora',
  'citoyen',
  'joker',
  'levier',
  'machine',
  'enquête',
];

const PASSIVE_VAGUE_BRIEF_PATTERNS = [
  /^(fais|fais-moi|invente|cr[ée]e|dessine|explique|raconte)\s+(moi\s+)?(un|une|le|la|les|des)\s+[a-zàâçéèêëîïôûùüÿñæœ\s]{1,28}$/iu,
  /^je\s+(veux|voudrais)\s+(que\s+tu\s+me\s+fasses\s+)?(un|une)\s+(tr[èe]s\s+)?(grand|beau|belle|joli|super)\s+[a-zàâçéèêëîïôûùüÿñæœ\s]{1,28}$/iu,
];

function countWholeWordMarkers(text: string, markers: string[], allowPlural = false): number {
  let count = 0;
  for (const marker of markers) {
    const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pluralSuffix = allowPlural && !marker.endsWith('s') && !marker.endsWith('x') ? 's?' : '';
    const regex = new RegExp(
      `(?:^|[^a-zàâçéèêëîïôûùüÿñæœ])(${escaped}${pluralSuffix})(?=$|[^a-zàâçéèêëîïôûùüÿñæœ])`,
      'iu'
    );
    if (regex.test(text)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Étape 1 du Studio : Vérifie le « Refus du Flou » (Tome 4 §4.2) et mesure
 * la « Ligne de Base Syntaxique Haute » de l’enfant hors contrainte scolaire (Tome 7 §1.1).
 */
export function evaluateStudioDirectorBrief(
  rawBrief: string,
  selectedConstraintPillsCount: number = 0
): RefusDuFlouCheckResult {
  const trimmed = rawBrief.trim();
  const words = trimmed.length === 0 ? [] : trimmed.split(/\s+/);
  const lower = trimmed.toLowerCase();

  const subordinateCount = countWholeWordMarkers(
    lower,
    CAUSAL_AND_SUBORDINATE_MARKERS
  );
  const technicalCount = countWholeWordMarkers(
    lower,
    TECHNICAL_DIRECTOR_MARKERS,
    true
  );

  // Détection des décisions architecturales concrètes dans le texte écrit :
  // - ponctuation d'énumération (, ; +)
  // - prépositions de contrainte ("avec", "sans", "entre", "contre", "sous", "au-dessus", "autour", "jusqu'à")
  // - quantités numériques explicites (ex: "3 longueurs", "force 9", "2500 m", "12m", "deux", "trois")
  const clauseSeparators = (trimmed.match(/[,;+]/g) ?? []).length;
  const constraintPrepositions = (
    lower.match(
      /(?:^|\s)(?:(?:avec|sans|sous|contre|entre|grâce|grace|au-dessus|autour|pour|et)(?=\s)|jusqu(?=['’\s]))/gu
    ) ?? []
  ).length;
  const numericQuantities = (
    lower.match(
      /(?:^|[^\p{L}\p{N}])(\d+(?:[.,]\d+)?|zéro|zero|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|cent|mille)(?=$|[^\p{L}\p{N}]|[m°%])/gu
    ) ?? []
  ).length;

  const isPassiveVagueSentence =
    words.length < 7 ||
    (PASSIVE_VAGUE_BRIEF_PATTERNS.some((rx) => rx.test(trimmed)) &&
      technicalCount <= 1 &&
      clauseSeparators === 0 &&
      numericQuantities === 0);

  const safePillsCount = Number.isFinite(selectedConstraintPillsCount)
    ? Math.max(0, Math.trunc(selectedConstraintPillsCount))
    : 0;

  const rawInferredTextConstraints = Math.min(
    5,
    technicalCount +
      clauseSeparators +
      Math.min(2, constraintPrepositions) +
      Math.min(2, numericQuantities) +
      Math.min(1, subordinateCount)
  );

  const inferredTextConstraints = isPassiveVagueSentence
    ? Math.min(1, technicalCount)
    : technicalCount === 0 && numericQuantities === 0
      ? Math.min(2, rawInferredTextConstraints)
      : rawInferredTextConstraints;

  // Les pilules cliquées ne comptent que si le texte écrit n'est pas un ordre passif flou
  const detectedConstraintsCount = isPassiveVagueSentence
    ? inferredTextConstraints
    : Math.max(safePillsCount, inferredTextConstraints);

  const acceptedAsDirectorBrief =
    !isPassiveVagueSentence && detectedConstraintsCount >= 3 && words.length >= 6;

  const estimatedHighSyntacticBaselineScorePct = Math.min(
    99,
    Math.max(
      40,
      45 + words.length * 1.6 + subordinateCount * 10 + technicalCount * 7
    )
  );

  const refusalOrApprovalPromptFr = acceptedAsDirectorBrief
    ? `🎬 Brief de Directrice validé (${detectedConstraintsCount} contraintes précises détectées) ! Voici 2 esquisses contrastées sur ta Table de Montage : c'est toi qui gardes, jettes ou pousses le curseur.`
    : `🛑 Refus du Flou : « Je suis ton ingénieur exécutant, pas le capitaine ! Si tu ne me donnes pas au moins 3 contraintes précises (actuellement : ${detectedConstraintsCount}/3), je vais fabriquer un projet banal et ennuyeux. Choisis ou dicte tes 3 règles du jeu ! »`;

  return {
    acceptedAsDirectorBrief,
    detectedConstraintsCount,
    refusalOrApprovalPromptFr,
    syntacticBaselineMetrics: {
      wordCount: words.length,
      subordinateAndCausalConnectorsCount: subordinateCount,
      domainTechnicalTermsCount: technicalCount,
      estimatedHighSyntacticBaselineScorePct: Math.round(
        estimatedHighSyntacticBaselineScorePct
      ),
    },
  };
}

let studioPostcardSeq = 0;

/**
 * Étape 4 du Studio : Assemble la Carte Postale de Création après direction d'esquisses
 * et validation du Crash-Test du Réel.
 */
export function assembleStudioCreationPostcard(params: {
  workshop: StudioWorkshopPreset;
  directorBriefFr: string;
  selectedSketchId: 'A' | 'B';
  appliedDirectionActions: StudioDirectionActionType[];
  highSyntacticBaselineScorePct: number | null;
  adaptationReelFr?: string;
  sketchIsReference?: boolean;
}): StudioCreationPostcard {
  const sketch =
    params.workshop.sketches.find((s) => s.sketchId === params.selectedSketchId) ??
    params.workshop.sketches[0];

  const hasKeptElement = params.appliedDirectionActions.includes('KEEP_ELEMENT');
  const hasPushedCursor = params.appliedDirectionActions.includes('PUSH_CURSOR_EXTREME');
  const hasRejectedCliche = params.appliedDirectionActions.includes('REJECT_CLICHE');

  const finalAssembledConceptFr = [
    sketch.title,
    `• Brief initial : ${params.directorBriefFr}`,
    params.sketchIsReference
      ? `• Modèle comparé au dessin : ${sketch.title}.`
      : `• Modèle choisi : ${sketch.pitchFr} ${sketch.technicalHighlightFr}`,
    hasKeptElement
      ? `• « Garde ça » : cette idée est gardée sur la carte.`
      : null,
    hasRejectedCliche
      ? `• « Jette ça » : un détail trop cliché a été retiré.`
      : null,
    hasPushedCursor ? `• ${sketch.pushedVariantFr.replace('⚡ Curseur poussé', 'Idée poussée à fond')}` : null,
    `• Ce que j’ai testé : ${params.workshop.realWorldCrashTest.physicalLawName}.`,
    params.adaptationReelFr ? `• Mon changement : ${params.adaptationReelFr}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    postcardId: `postcard-${Date.now()}-${++studioPostcardSeq}`,
    workshopId: params.workshop.id,
    workshopTitleFr: params.workshop.titleFr,
    directorBriefFr: params.directorBriefFr,
    selectedSketchId: params.selectedSketchId,
    appliedDirectionActions: params.appliedDirectionActions,
    finalAssembledConceptFr,
    physicalLawValidated: params.workshop.realWorldCrashTest.physicalLawName,
    ...(params.adaptationReelFr ? { adaptationReelFr: params.adaptationReelFr } : {}),
    highSyntacticBaselineScorePct: params.highSyntacticBaselineScorePct,
    createdAtIso: new Date().toISOString(),
  };
}
