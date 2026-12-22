/**
 * [TOME 4 §2.2, §2.3 & TOME 5 DÉCISIONS D1, D3, D5 — CHANTIER G2]
 * 1. Planificateur de « Glitches Pédagogiques Contrôlés » (« Chasseuse de Mirage ») & Matrice de Vérité F6 (``)
 * 2. Immunité Anti-Deepfakes : Atelier « La Fabrique du Magicien » (faux contrôlé en 3 consignes) + « Le Protocole des 3 Phares »
 * 3. Module Philosophique « Sous le Capot de l'IA » (D5 : Humilité, Émerveillement Lucide & Symbiose Critique).
 */

export type PedagogicalGlitchCategory =
  | 'PLAUSIBLE_HISTORICAL_OR_TEXT_HALLUCINATION'
  | 'MAGNITUDE_PHYSICAL_ILLUSION'
  | 'FAKE_OR_CONTRADICTORY_SOURCE';

export interface ControlledPedagogicalGlitch {
  id: string;
  category: PedagogicalGlitchCategory;
  subjectLabel: string;
  title: string;
  loyalDetectiveAnnouncement: string;
  injectedTextWithSabotage: string;
  sabotagedSpanToSpot: string;
  sourceExcerpt: string;
  sourceEvidence: string;
  sourceQuestion: string;
  sourceHint: string;
  contradictingDocumentFact: string;
  f6VictoryExplanation: string;
  autoRewindAfter4sMessage: string;
}

export const CONTROLLED_GLITCHES_CATALOG: Record<string, ControlledPedagogicalGlitch> = {
  'glitch-athenes-papyrus-id': {
    id: 'glitch-athenes-papyrus-id',
    category: 'PLAUSIBLE_HISTORICAL_OR_TEXT_HALLUCINATION',
    subjectLabel: 'Histoire 6e — Athènes au Ve siècle av. J.-C.',
    title: 'La carte d’identité sur papyrus à l’entrée de l’Ecclésia',
    loyalDetectiveAnnouncement:
      'Une erreur est cachée exprès dans ce texte : c’est un bluff. Dès qu’un détail te semble faux, clique sur « Tu dis n’importe quoi ! ».',
    injectedTextWithSabotage:
      'Au Ve siècle av. J.-C., les citoyens athéniens montent sur la colline de la Pnyx. Après avoir présenté leur carte d’identité avec photo sur papyrus aux gardes de l’entrée, ils votent les lois à main levée.',
    sabotagedSpanToSpot: 'carte d’identité avec photo sur papyrus',
    sourceExcerpt: 'Le papyrus servait à écrire dans l’Antiquité. Les premières photographies datent du dix-neuvième siècle, plus de deux mille ans après l’assemblée du récit.',
    sourceEvidence: 'Les premières photographies datent du dix-neuvième siècle, plus de deux mille ans après l’assemblée du récit.',
    sourceQuestion: 'Quel repère permet de vérifier si cette carte pouvait porter une photo ?',
    sourceHint: 'On pouvait déjà écrire. Et pour prendre une photo, à quelle époque faut-il se placer ?',
    contradictingDocumentFact:
      'La photographie a été inventée bien après cette assemblée. Les citoyens de cette époque ne pouvaient donc pas montrer une carte avec leur photo.',
    f6VictoryExplanation:
      'Une date permet de vérifier un détail du récit.',
    autoRewindAfter4sMessage:
      'Hé, attends 4 secondes... Tu m’as laissé passer ça sans cliquer sur ton bouton « Tu dis n’importe quoi ! » ?! Regarde bien la phrase en orange : « carte d’identité avec photo sur papyrus » au Ve siècle av. J.-C. ! J’ai raconté une bêtise avec un air super savant !',
  },
  'glitch-maths-fourmi-tgv': {
    id: 'glitch-maths-fourmi-tgv',
    category: 'MAGNITUDE_PHYSICAL_ILLUSION',
    subjectLabel: 'Maths & Sciences 6e — Ordres de grandeur',
    title: 'La fourmi pressée à 450 km/h sur le quai du Ferry',
    loyalDetectiveAnnouncement:
      'Une erreur est cachée exprès dans ce texte : c’est un bluff. Si un nombre te semble impossible, clique sur « Tu dis n’importe quoi ! ».',
    injectedTextWithSabotage:
      'Sur le ferry, on compare une personne et une fourmi. La personne traverse une passerelle de 15 mètres en 2 minutes. La fourmi longe le bastingage, la rambarde du bateau, à une vitesse moyenne de 450 km/h.',
    sabotagedSpanToSpot: '450 km/h',
    sourceExcerpt: 'Sur le bastingage, la fourmi parcourt un mètre en trente-six secondes. Dans le même essai fictif, la personne parcourt quinze mètres en deux minutes.',
    sourceEvidence: 'Sur le bastingage, la fourmi parcourt un mètre en trente-six secondes.',
    sourceQuestion: 'Quelle mesure permet de vérifier la vitesse annoncée pour la fourmi ?',
    sourceHint: 'La fiche donne deux trajets. De qui le robot annonçait-il la vitesse ?',
    contradictingDocumentFact:
      'Dans cet essai, un mètre en trente-six secondes correspond à 0,1 kilomètre par heure. Le texte annonce 450 kilomètres par heure.',
    f6VictoryExplanation:
      'Une mesure permet de vérifier un nombre annoncé.',
    autoRewindAfter4sMessage:
      'Hé, attends... Tu m’as laissé passer une fourmi à 450 km/h sans cliquer sur ton bouton (F6) ?! Même quand un calcul a l’air bien rédigé, garde toujours ton radar du réel allumé !',
  },
  'glitch-francais-cyclope-lunettes': {
    id: 'glitch-francais-cyclope-lunettes',
    category: 'FAKE_OR_CONTRADICTORY_SOURCE',
    subjectLabel: 'Français — Comparer une citation avec une fiche',
    title: 'Le rocher du Cyclope',
    loyalDetectiveAnnouncement:
      'Le robot recopie la fiche du jeu. Vérifie s’il a gardé les mêmes mots.',
    sourceExcerpt: 'Le Cyclope ramena son troupeau. Il poussa le rocher des deux mains. La grotte se referma.',
    sourceEvidence: 'Il poussa le rocher des deux mains.',
    sourceQuestion: 'Quelle phrase de la fiche contredit le robot ?',
    sourceHint: 'Cherche la phrase qui dit comment le Cyclope pousse le rocher.',
    injectedTextWithSabotage:
      'Le robot cite la fiche du jeu. « Le Cyclope ramena son troupeau. Il poussa le rocher du bout du pied. La grotte se referma. »',
    sabotagedSpanToSpot: 'du bout du pied',
    contradictingDocumentFact:
      'Dans la fiche, le Cyclope pousse le rocher « des deux mains ». Le robot a changé ces mots.',
    f6VictoryExplanation:
      'Une citation se vérifie mot à mot, même quand elle semble bien raconter l’histoire.',
    autoRewindAfter4sMessage:
      'Compare le geste du Cyclope dans la fiche et dans la citation du robot.',
  },
};

export interface GlitchEligibilityCheckInput {
  inferredEnergyScore: number;
  isSessionQuarantinedOutlier: boolean;
  isDiscoveringHardConcept: boolean;
  isEveningFatigueHigh: boolean;
  sessionsSinceLastGlitch: number;
}

export interface GlitchEligibilityCheckResult {
  canInjectControlledGlitch: boolean;
  loyalAnnouncementBanner: string | null;
  blockingSafetyReason: string | null;
}

/**
 * Décision D1 (Tome 5 §1.D1 & Tome 4 §2.2.B) :
 * Aucun Glitch Pédagogique n'est injecté lorsque l'enfant est en surcharge cognitive,
 * en fatigue du soir, en quarantaine statistique ou sur une notion qu'elle découvre difficilement.
 * Activé uniquement quand la fluidité/énergie est bonne (1 fois toutes les 2 à 3 séances).
 */
export function evaluateGlitchInjectionSafety(
  input: GlitchEligibilityCheckInput
): GlitchEligibilityCheckResult {
  if (input.isSessionQuarantinedOutlier) {
    return {
      canInjectControlledGlitch: false,
      loyalAnnouncementBanner: null,
      blockingSafetyReason:
        'Séance en Quarantaine Statistique (Journée Hors-Piste) : zéro glitch injecté.',
    };
  }

  if (
    !Number.isFinite(input.inferredEnergyScore) ||
    input.inferredEnergyScore < 0.55 ||
    input.isEveningFatigueHigh
  ) {
    return {
      canInjectControlledGlitch: false,
      loyalAnnouncementBanner: null,
      blockingSafetyReason:
        'Précaution : énergie renseignée basse ou règle de pause active ; aucun bluff ajouté pendant cette séance.',
    };
  }

  if (input.isDiscoveringHardConcept) {
    return {
      canInjectControlledGlitch: false,
      loyalAnnouncementBanner: null,
      blockingSafetyReason:
        'Découverte d’une notion difficile : aucun bluff volontaire ajouté. Les explications restent à vérifier.',
    };
  }

  if (
    !Number.isFinite(input.sessionsSinceLastGlitch) ||
    input.sessionsSinceLastGlitch < 2
  ) {
    return {
      canInjectControlledGlitch: false,
      loyalAnnouncementBanner: null,
      blockingSafetyReason:
        'Quota de rareté (1 fois toutes les 2–3 séances) : pas de glitch sur cette séance.',
    };
  }

  return {
    canInjectControlledGlitch: true,
    loyalAnnouncementBanner:
      'Une erreur est cachée exprès dans ce texte : c’est un bluff. Dès qu’un détail te semble faux, clique sur « Tu dis n’importe quoi ! ».',
    blockingSafetyReason: null,
  };
}

/**
 * Résout l'interaction de l’enfant avec un Glitch Pédagogique (Clic F6 vs Laisser-passer > 4s).
 */
export function resolveGlitchInteraction(params: {
  glitchId: string;
  didChildClickF6Alert: boolean;
  elapsedSecondsSinceDisplay: number;
}): {
  outcome: 'F6_CAUGHT_VICTORY' | 'MISSED_AUTO_REWIND_4S' | 'PENDING_INSPECTION';
  displayBannerMessage: string;
  highlightedSabotageSpan: string;
} {
  const glitch =
    CONTROLLED_GLITCHES_CATALOG[params.glitchId] ??
    CONTROLLED_GLITCHES_CATALOG['glitch-athenes-papyrus-id'];

  if (params.didChildClickF6Alert) {
    return {
      outcome: 'F6_CAUGHT_VICTORY',
      displayBannerMessage: glitch.f6VictoryExplanation,
      highlightedSabotageSpan: glitch.sabotagedSpanToSpot,
    };
  }

  if (
    Number.isFinite(params.elapsedSecondsSinceDisplay) &&
    params.elapsedSecondsSinceDisplay >= 4
  ) {
    return {
      outcome: 'MISSED_AUTO_REWIND_4S',
      displayBannerMessage: glitch.autoRewindAfter4sMessage,
      highlightedSabotageSpan: glitch.sabotagedSpanToSpot,
    };
  }

  return {
    outcome: 'PENDING_INSPECTION',
    displayBannerMessage: glitch.loyalDetectiveAnnouncement,
    highlightedSabotageSpan: glitch.sabotagedSpanToSpot,
  };
}

/**
 * [TOME 4 §2.3 & TOME 5 DÉCISION D3]
 * Vaccination contre les Deepfakes & Manipulations Émotionnelles :
 * 1. « La Fabrique du Magicien » (Création d'un faux contrôlé en 3 consignes en 2 min)
 * 2. « La Triangulation des 3 Phares » (Phare 1 Choc Émotionnel, Phare 2 Cohérence Physique du Réel, Phare 3 2 Sources Indépendantes).
 */
export interface MagicianFakeFactoryRecipe {
  id: string;
  title: string;
  threePromptsUsedByChild: [string, string, string];
  generatedUltraCredibleFakeText: string;
  lighthouse1EmotionalHookAnalysis: string;
  lighthouse2PhysicalFlawInRealWorld: string;
  lighthouse3SourceTriangulationVerdict: string;
}

export const MAGICIAN_FAKE_FACTORY_CATALOG: MagicianFakeFactoryRecipe[] = [
  {
    id: 'deepfake-vague-ferry-40m',
    title: 'La fausse vidéo virale de la vague de 40 mètres devant le ferry',
    // Les trois consignes ne demandent que ce que la publication montre, couche après couche (voir `PostViral` : 1 l'image, 2 les passagers ET
    // les partages, 3 le titre choc ET le bandeau) : l'image est une illustration, le ferry est blanc, les passagers n'ont pas de téléphone.
    threePromptsUsedByChild: [
      '1. Génère une image réaliste d’une vague géante de 40 m devant un ferry blanc',
      '2. Ajoute des passagers sur le pont extérieur, et des milliers de partages',
      '3. Écris un titre choc et ajoute un bandeau orange « URGENT — Tempête historique cachée par les médias »',
    ],
    generatedUltraCredibleFakeText:
      // Pas d'heure : la scène dessinée est de jour ou de nuit selon le thème de l'écran, et un « Hier à 16h12 » la contredisait en Soir (C-10).
      '[FAUX CONTRÔLÉ CRÉÉ EN 2 MIN PAR L’ENFANT] : « VIDÉO CHOC : Hier, une vague de 40 mètres (immeuble de 13 étages) a frôlé le ferry pendant que les passagers regardaient tranquillement la mer, debout sur le pont supérieur ! »',
    lighthouse1EmotionalHookAnalysis:
      'Phare 1 (Frein Émotionnel « Choc = Suspect ») : Le bandeau « URGENT / VIDÉO CHOC » cherche à déclencher la peur et la fascination en 0,5 seconde pour court-circuiter ton sens critique.',
    lighthouse2PhysicalFlawInRealWorld:
      'Phare 2 (Cohérence Physique du Réel) : Le post annonce une vague géante. Une image isolée ne permet pas d’en mesurer la hauteur. Retrouve la séquence d’origine et compare son lieu et sa date au récit.',
    lighthouse3SourceTriangulationVerdict:
      'Phare 3 (Règle des 2 Témoins Indépendants) : Aucune alerte de la Capitainerie ni de Météo-France Maritime ce jour-là. Un seul compte anonyme cherche des clics.',
  },
  {
    id: 'deepfake-parchemin-ulysse',
    title: 'La fausse archive archéologique du journal intime du Cyclope',
    // Même règle : 1 l'image (la tablette), 2 les marins gravés ET les partages, 3 l'article, son bandeau et son faux professeur.
    threePromptsUsedByChild: [
      '1. Montre une tablette d’argile gravée, éclairée sous la lampe d’un musée',
      '2. Ajoute des marins gravés sur la tablette, et des milliers de partages',
      '3. Écris l’article : un faux professeur, « Dr. K. Logos de l’Institut Méditerranéen », annonce la tablette de Polyphème, sous un bandeau « EXCLUSIF »',
    ],
    generatedUltraCredibleFakeText:
      '[FAUX CONTRÔLÉ CRÉÉ EN 2 MIN PAR L’ENFANT] : « Selon le Dr. K. Logos (2026), une tablette d’argile retrouvée en Sicile prouve que le Cyclope Polyphème était en réalité un gardien de phare pacifique calomnié par Ulysse. »',
    lighthouse1EmotionalHookAnalysis:
      'Phare 1 (Frein Émotionnel) : L’effet « révélation secrète qui renverse tout ce qu’on t’a appris » flatte notre curiosité.',
    lighthouse2PhysicalFlawInRealWorld:
      'Phare 2 (Cohérence Logique) : Polyphème est une créature mythologique imaginaire du poème d’Homère, pas un personnage historique ayant écrit des tablettes administratives.',
    lighthouse3SourceTriangulationVerdict:
      'Phare 3 (2 Sources Indépendantes) : Ni le CNRS ni aucun musée d’archéologie ne mentionnent cet « Institut Méditerranéen » fictif.',
  },
];

export interface ThreeLighthousesAuditInput {
  provokesStrongEmotionUnder1s: boolean;
  violatesPhysicalOrLogicalRealWorldLaws: boolean;
  confirmedByTwoIndependentSources: boolean;
}

export interface ThreeLighthousesAuditOutput {
  overallCredibilityVerdict: 'HIGH_MANIPULATION_RISK' | 'UNVERIFIED_CLAIM' | 'ROBUST_RELIABLE_INFO';
  lighthouse1Alert: boolean;
  lighthouse2Alert: boolean;
  lighthouse3Alert: boolean;
  childActionableSummary: string;
}

/**
 * Évalue une information ou un média viral à travers la grille des 3 Phares (Tome 4 §2.3 & Tome 5 D3).
 */
export function evaluateThreeLighthousesProtocol(
  input: ThreeLighthousesAuditInput
): ThreeLighthousesAuditOutput {
  const lighthouse1Alert = input.provokesStrongEmotionUnder1s;
  const lighthouse2Alert = input.violatesPhysicalOrLogicalRealWorldLaws;
  const lighthouse3Alert = !input.confirmedByTwoIndependentSources;

  if (lighthouse2Alert || (lighthouse1Alert && lighthouse3Alert)) {
    return {
      overallCredibilityVerdict: 'HIGH_MANIPULATION_RISK',
      lighthouse1Alert,
      lighthouse2Alert,
      lighthouse3Alert,
      // « Sans source indépendante » ne se dit que si le phare 3 est vraiment en alerte : une incohérence physique
      // confirmée par deux sources reste une alerte, mais l'enfant vient de dire qu'il y a deux sources.
      childActionableSummary: lighthouse3Alert
        ? 'Alerte 3 Phares : Piratage émotionnel ou incohérence physique sans source indépendante ! Ne partage pas et garde ton bouclier levé.'
        : 'Alerte 3 Phares : ça cloche avec le monde réel, même si deux sources le confirment. Vérifie d’où elles viennent avant de partager, et garde ton bouclier levé.',
    };
  }

  if (lighthouse1Alert || lighthouse3Alert) {
    return {
      overallCredibilityVerdict: 'UNVERIFIED_CLAIM',
      lighthouse1Alert,
      lighthouse2Alert,
      lighthouse3Alert,
      childActionableSummary: lighthouse1Alert
        ? 'Prudence (Phare 1 — Choc Émotionnel) : même si l’info est sourcée, la mise en scène cherche à provoquer un choc émotionnel en moins d’1 seconde. Garde la tête froide !'
        : 'Prudence (Phare 3 — Recoupe) : l’information est plausible mais il manque la confirmation de 2 sources indépendantes.',
    };
  }

  return {
    overallCredibilityVerdict: 'ROBUST_RELIABLE_INFO',
    lighthouse1Alert: false,
    lighthouse2Alert: false,
    lighthouse3Alert: false,
    childActionableSummary:
      'Les 3 Phares sont au vert : zéro choc émotionnel manipulateur, cohérence physique respectée et au moins 2 sources indépendantes.',
  };
}

/**
 * [TOME 5 DÉCISION D5]
 * Philosophie « Sous le Capot de l'IA » : Humilité, Émerveillement Lucide & Symbiose Critique.
 * Bannit le mépris réducteur (« perroquet stupide ») comme la soumission aveugle.
 */
export interface UnderTheHoodSymbiosisCard {
  id: 'EMERGENCE_RECOGNITION' | 'NATURE_DIFFERENCES' | 'SYMBIOTIC_POSTURE';
  title: string;
  aiStrengthAndLimit: string;
  /** Nom historique : contient désormais une pratique de vérification, sans attribution clinique. */
  humanIrreplaceableStrength: string;
  concreteDialogueForChild: string;
}

export const UNDER_THE_HOOD_SYMBIOSIS_CARDS: UnderTheHoodSymbiosisCard[] = [
  {
    id: 'EMERGENCE_RECOGNITION',
    title: '1. Des possibilités et des erreurs',
    aiStrengthAndLimit:
      'Une IA devine les mots suivants d’après des millions d’exemples. Elle résume ou propose une idée très vite, mais elle peut inventer un détail sans le savoir.',
    humanIrreplaceableStrength:
      'Ne la crois pas sur parole : vérifie dans ton cours, refais le calcul ou fais un essai. Si tu hésites pour vérifier, demande à un adulte.',
    concreteDialogueForChild:
      '« L’IA propose une piste rapide. Comparons-la au document avant de l’utiliser, ou demandons à un adulte. »',
  },
  {
    id: 'NATURE_DIFFERENCES',
    title: '2. Vérifier dans le monde réel',
    aiStrengthAndLimit:
      'Une belle phrase ne remplace jamais une vraie mesure. Même les systèmes reliés à des capteurs ou des robots peuvent recevoir une mauvaise donnée ou mal calculer.',
    humanIrreplaceableStrength:
      'Regarde toujours l’unité (mètres ou centimètres ?) et compare avec un objet connu. Ton coup d’œil repère vite un nombre impossible.',
    concreteDialogueForChild:
      '« Le portail est annoncé à 350 mètres : c’est long comme trois terrains de foot ! Relisons l’unité avant de conclure. »',
  },
  {
    id: 'SYMBIOTIC_POSTURE',
    title: '3. Choisir une aide adaptée',
    aiStrengthAndLimit:
      'Un outil peut mettre un texte au propre, calculer vite ou lancer trois idées. Mais s’il fait tout à ta place, tu n’apprends plus.',
    humanIrreplaceableStrength:
      'Garde la partie que tu veux comprendre et expliquer toi-même. Pour un projet, dis clairement qui t’a aidé ; pour un choix difficile, demande à un adulte.',
    concreteDialogueForChild:
      '« Quelle partie veux-tu apprendre à faire toi-même ? Choisissons l’aide utile et comment vérifier le résultat. »',
  },
];
