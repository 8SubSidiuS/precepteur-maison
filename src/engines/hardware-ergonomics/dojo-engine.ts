/**
 * [JALON 3 — TOME 1 §1.2 & §2] Moteur du « Permis PC / Dojo Ergothérapie » (5 Niveaux en micro-sessions de 90s)
 * Implémente :
 * 1. Le Curriculum Complet des 5 Niveaux et leurs 17 compétences cliniques (Tome 1 §2).
 * 2. La Matrice de Transfert du Permis PC pendant le devoir du soir (Tome 1 §1.2) :
 *    - Difficulté ÉLEVÉE -> INTERDIT (Niveau 1 « Mode Capitaine »)
 *    - Difficulté MOYENNE + Frais/Moyen -> PASSIF UNIQUEMENT (Niveau 2 « Mode Cordée 50/50 »)
 *    - Difficulté MOYENNE + Fatigué -> INTERDIT (Bascule auto en Niveau 1 « Mode Capitaine »)
 *    - Difficulté FAIBLE + Frais -> ACTIF « Défi Mousqueton » (Niveau 3 « Mode Grimpe Solo »)
 * 3. Les validateurs déterministes des défis interactifs de 90 secondes des 5 niveaux.
 */

import { isIsoDay, localIsoDay } from '../daily-life/day-clock';

export type DojoLevelNumber = 1 | 2 | 3 | 4 | 5;

export type ScholasticDifficultyBand = 'HIGH' | 'MEDIUM' | 'LOW';
export type MotorEnergyBand = 'FRESH' | 'MEDIUM' | 'FATIGUED';

export type DojoHomeworkTransferPolicy =
  | 'FORBIDDEN'
  | 'PASSIVE_ONLY'
  | 'ACTIVE_CARABINER_CHALLENGE';

export interface DojoHomeworkTransferDecision {
  interactionModeLevel: 1 | 2 | 3;
  interactionModeLabel:
    | 'Niveau 1 — Assistance Maximale (« Mode Capitaine »)'
    | 'Niveau 2 — Co-Rédaction (« Mode Cordée 50/50 »)'
    | 'Niveau 3 — Autonomie & Entraînement (« Mode Grimpe Solo »)';
  transferPolicy: DojoHomeworkTransferPolicy;
  activeReminderOrChallenge: string | null;
  clinicalRationale: string;
}

export interface DojoSubSkill {
  skillId: string;
  code: string;
  title: string;
  exerciseName: string;
  clinicalGoal: string;
  validationCriterion: string;
  shortcutOrGesture: string;
}

export interface DojoLevelCurriculum {
  level: DojoLevelNumber;
  badgeTitle: string;
  badgeIcon: string;
  /** 90 secondes par micro-défi unitaire (Tome 6 Jalon 3), soit ~2,5 min pour l'ensemble du niveau (Tome 1 §2) */
  sessionDurationSeconds: 90;
  estimatedTotalLevelMinutes?: number;
  clinicalObjective: string;
  subSkills: DojoSubSkill[];
}

export const DOJO_5_LEVELS_CURRICULUM: DojoLevelCurriculum[] = [
  {
    level: 1,
    badgeTitle: 'Matelot d’Amarrage',
    badgeIcon: '⚓',
    sessionDurationSeconds: 90,
    clinicalObjective:
      'Éliminer les erreurs involontaires de manipulation (trackpad capricieux, piège de la touche Majuscule sur AZERTY, peur d’effacer son travail).',
    subSkills: [
      {
        skillId: 'dojo-1-1',
        code: '1.1',
        title: 'Arbitrage Souris Externe vs Trackpad & Réglage Anti-Paume',
        exerciseName: 'L’Amarrage des Bouées',
        clinicalGoal:
          'Cliquer sur des bouées de tailles décroissantes et utiliser la molette pour descendre l’ancre à la bonne profondeur.',
        validationCriterion: '10 cibles atteintes en moins de 15 secondes sans clic glissé involontaire.',
        shortcutOrGesture: 'Clic franc + Molette',
      },
      {
        skillId: 'dojo-1-2',
        code: '1.2',
        title: 'Le « Clic-Clic Magnétique » (Remplacement du Glisser-Déposer)',
        exerciseName: 'Chargement du Ferry (8 véhicules)',
        clinicalGoal:
          '1 clic pour prendre un véhicule, déplacement libre de la main sans maintenir enfoncé, 1 clic pour poser sur le pont.',
        validationCriterion: '8 placements consécutifs sans relâchement accidentel.',
        shortcutOrGesture: 'Clic-Prise → Mouvement libre → Clic-Dépose',
      },
      {
        skillId: 'dojo-1-3',
        code: '1.3',
        title: 'Les Pièges du Clavier AZERTY (Chiffres, Point, Apostrophe, Accents)',
        exerciseName: 'Le Code Radio du Phare',
        clinicalGoal:
          'Repérer é (2), è (7), à (0), ç (9), apostrophe (4), chiffres sans Maj et Double-Espace pour créer un point.',
        validationCriterion: 'Saisir 5 mots accentués et 3 nombres sans baisser la tête plus de 2s par touche.',
        shortcutOrGesture: 'é(2) è(7) à(0) + Double-Espace = .',
      },
      {
        skillId: 'dojo-1-4',
        code: '1.4',
        title: 'Le Raccourci Bouclier : Ctrl + Z (« La Machine à Remonter le Temps »)',
        exerciseName: 'La Vague Scélérate',
        clinicalGoal:
          'Automatiser le réflexe Ctrl + Z dès qu’un texte disparaît pour éradiquer la panique de « j’ai tout cassé ».',
        validationCriterion: 'Réflexe acquis en moins de 2 secondes sur 3 essais.',
        shortcutOrGesture: 'Ctrl + Z',
      },
    ],
  },
  {
    level: 2,
    badgeTitle: 'Timonier au Radar',
    badgeIcon: '🧭',
    sessionDurationSeconds: 90,
    clinicalObjective:
      'Supprimer le va-et-vient épuisant des yeux entre l’écran et le clavier physique, qui fait perdre la ligne de lecture.',
    subSkills: [
      {
        skillId: 'dojo-2-1',
        code: '2.1',
        title: 'Les Deux Taquets d’Amarrage Tactiles (F et J)',
        exerciseName: 'Accostage dans le Brouillard',
        clinicalGoal:
          'Retrouver au toucher les deux petits reliefs physiques sur F (index gauche) et J (index droit).',
        validationCriterion: 'Retrouver F et J 5 fois de suite en moins de 3 secondes sans baisser le menton.',
        shortcutOrGesture: 'Index Gauche = F | Index Droit = J',
      },
      {
        skillId: 'dojo-2-2',
        code: '2.2',
        title: 'La Rangée d’Ancrage (Q S D F G — H J K L M) avec le Clavier-Radar',
        exerciseName: 'Les Prises Centrales',
        clinicalGoal:
          'Frapper les lettres de la ligne centrale en s’aidant du Clavier-Radar sous la zone de texte.',
        validationCriterion: '90 % de précision à 15 mots/minute en gardant le regard à l’écran.',
        shortcutOrGesture: 'Q S D F G — H J K L M',
      },
      {
        skillId: 'dojo-2-3',
        code: '2.3',
        title: 'La Rangée du Haut (A Z E R T Y U I O P) & Voyelles Fréquentes',
        exerciseName: 'La Traversée des Îles (10 mots-outils de 6e)',
        clinicalGoal:
          'Taper les 10 petits mots outils les plus fréquents du collège : le, la, de, que, pour, dans, avec, mais, donc, car.',
        validationCriterion: 'Taper les 10 mots-outils de 6e en moins de 30 secondes sans erreur.',
        shortcutOrGesture: 'le, la, de, que, pour, dans, avec, mais, donc, car',
      },
      {
        skillId: 'dojo-2-4',
        code: '2.4',
        title: 'Navigation « Zéro Souris » : Tab, Entrée et Maintenir Espace (Voix)',
        exerciseName: 'Séquence de Pont Zéro Souris',
        clinicalGoal:
          'Enchaîner 4 cases courtes uniquement avec Tab (case suivante), Maj+Tab (précédente), Entrée (valider) et Espace.',
        validationCriterion: 'Remplir une fiche de 4 questions courtes sans toucher la souris ni le trackpad.',
        shortcutOrGesture: 'Tab / Maj+Tab / Entrée / Maintenir Espace',
      },
    ],
  },
  {
    level: 3,
    badgeTitle: 'Grimpeur de Cordée',
    badgeIcon: '🧗‍♀️',
    sessionDurationSeconds: 90,
    clinicalObjective:
      'Permettre à l’enfant de corriger, déplacer et prélever des informations dans un texte de 6e sans jamais tout effacer ni tout retaper.',
    subSkills: [
      {
        skillId: 'dojo-3-1',
        code: '3.1',
        title: 'Le « Saut de Prise en Prise » (Ctrl + Flèche Gauche / Droite)',
        exerciseName: 'L’Inspecteur de Coque',
        clinicalGoal:
          'Aller réparer un mot précis au milieu d’une phrase en sautant de mot en mot sans effacer la fin de sa phrase.',
        validationCriterion: 'Corriger un mot situé en milieu de phrase en moins de 4 sauts sans effacer la suite.',
        shortcutOrGesture: 'Ctrl + Flèche Gauche / Droite',
      },
      {
        skillId: 'dojo-3-2',
        code: '3.2',
        title: 'Sélectionner et Surligner sans Dérapage (Double-Clic)',
        exerciseName: 'Le Chasseur d’Indices (4 verbes)',
        clinicalGoal:
          'Double-cliquer sur un mot pour le sélectionner entièrement d’un coup sans glisser péniblement le curseur.',
        validationCriterion: '4 verbes sélectionnés net au double-clic sans sélection partielle.',
        shortcutOrGesture: 'Double-Clic = 1 mot | Triple-Clic = Phrase',
      },
      {
        skillId: 'dojo-3-3',
        code: '3.3',
        title: 'Le Trio « Copier / Coller / Déplacer » (Ctrl + C, Ctrl + V, Ctrl + X)',
        exerciseName: 'Le Transbordeur de Conteneurs',
        clinicalGoal:
          'Prélever une citation dans l’énoncé (Ctrl + C) et la déposer entre guillemets dans son coffre de réponse (Ctrl + V).',
        validationCriterion: 'Citer correctement 2 extraits de texte en moins de 20 secondes.',
        shortcutOrGesture: 'Ctrl + C → Ctrl + V',
      },
    ],
  },
  {
    level: 4,
    badgeTitle: 'Ingénieur de Pont',
    badgeIcon: '📐',
    sessionDurationSeconds: 90,
    clinicalObjective:
      'Rendre les mathématiques sur ordinateur plus simples et plus propres que sur papier (grille anti-décalage, conversions, trousse magnétique).',
    subSkills: [
      {
        skillId: 'dojo-4-1',
        code: '4.1',
        title: 'Pose d’Opérations en Colonnes Assistée (Grille Anti-Décalage)',
        exerciseName: 'Alignement Virgule, Produits Partiels & Potence',
        clinicalGoal:
          'Poser son propre calcul (addition, soustraction, multiplication à la française, division en potence) case par case, retenues comprises.',
        validationCriterion: 'Poser et résoudre une opération sans afficher la solution.',
        shortcutOrGesture: 'Curseur Droite → Gauche + Flèche Haut (Retenue)',
      },
      {
        skillId: 'dojo-4-2',
        code: '4.2',
        title: 'Tableaux de Numération, de Conversion et de Proportionnalité',
        exerciseName: 'Virgule Glissante & Problème en 3 Étages',
        clinicalGoal:
          'Placer le chiffre des unités dans la bonne colonne (longueurs, masses, contenances, aires), poser les zéros et faire glisser la virgule ; résoudre un problème en 3 étages.',
        validationCriterion: 'Réussir 3 conversions différentes et mener un problème jusqu’à la phrase-réponse.',
        shortcutOrGesture: 'Bouton « Compléter avec des zéros »',
      },
      {
        skillId: 'dojo-4-3',
        code: '4.3',
        title: 'La Trousse de Géométrie Magnétique (Zéro Double Tâche Manuelle)',
        exerciseName: 'Feuille de Géométrie à Instruments Aimantés',
        clinicalGoal:
          'Utiliser règle, équerre, compas et rapporteur aimantés au clic (sans glisser obligatoire) sur une vraie feuille de construction.',
        validationCriterion: 'Tracer la perpendiculaire à (AB) passant par C et construire un triangle isocèle au compas (vérification géométrique, sans chrono).',
        shortcutOrGesture: 'Clic, puis clic (aimantation) + Saisie directe cm/°',
      },
    ],
  },
  {
    level: 5,
    badgeTitle: 'Commandant de Bord',
    badgeIcon: '⛴️',
    sessionDurationSeconds: 90,
    clinicalObjective:
      'Éviter le syndrome du « Bureau Windows chaotique » (Sans titre (1).pdf) grâce aux Ponts-Couleurs et au nommage automatique.',
    subSkills: [
      {
        skillId: 'dojo-5-1',
        code: '5.1',
        title: 'Le Classement Automatique par « Ponts-Couleurs » (Dossiers Matières)',
        exerciseName: 'Aiguillage Ponts-Couleurs',
        clinicalGoal:
          'Associer chaque document à sa couleur fixe (Bleu = Français, Rouge = Maths, Vert = SVT, Jaune = Histoire-Géo, Violet = Anglais).',
        validationCriterion: 'Ranger 5 documents scolaires sans jamais ouvrir l’explorateur Windows complexe.',
        shortcutOrGesture: '1 clic sur la pastille Pont-Couleur',
      },
      {
        skillId: 'dojo-5-2',
        code: '5.2',
        title: 'L’Étiquetage Automatique Sans Effort (Nommage Propre)',
        exerciseName: 'Générateur d’Étiquette Collège',
        clinicalGoal:
          'Laisser le Précepteur pré-remplir [Date] - [Matière] - Ex [Numéro] et taper uniquement le mot-clé final.',
        validationCriterion: 'Nommer proprement un fichier (ex: 2026-10-14_Maths_Ex4p52_Fractions.pdf) en 3 secondes.',
        shortcutOrGesture: '[Date]_[Matière]_Ex[N]_[MotClé].pdf',
      },
      {
        skillId: 'dojo-5-3',
        code: '5.3',
        title: 'Ouvrir, Redresser et Annoter un Document de Classe (PDF / Photo Pronote)',
        exerciseName: 'Zones Blanches Anti-Débordement',
        clinicalGoal:
          'Redresser en 1 clic une fiche prise en photo, écrire dans les zones blanches détectées et retrouver le fichier en < 10s.',
        validationCriterion: 'Compléter, ranger et retrouver sa fiche en moins de 10 secondes.',
        shortcutOrGesture: 'Redressement 1-clic + Zones Blanches',
      },
    ],
  },
];

export const TEN_CONNECTOR_WORDS_6E = [
  'le',
  'la',
  'de',
  'que',
  'pour',
  'dans',
  'avec',
  'mais',
  'donc',
  'car',
] as const;

export const BRIDGE_COLOR_FOLDERS_6E = [
  {
    folderId: 'BLEU_FRANCAIS',
    subjectLabel: 'Français',
    colorBadge: '🔵 Bleu',
    deckName: 'Pont Bleu — Français & Récits',
  },
  {
    folderId: 'ROUGE_MATHS',
    subjectLabel: 'Mathématiques',
    colorBadge: '🔴 Rouge',
    deckName: 'Pont Rouge — Mathématiques & Géométrie',
  },
  {
    folderId: 'VERT_SVT',
    subjectLabel: 'SVT & Sciences',
    colorBadge: '🟢 Vert',
    deckName: 'Pont Vert — SVT, Physique & Vivant',
  },
  {
    folderId: 'JAUNE_HISTOIRE_GEO',
    subjectLabel: 'Histoire-Géo-EMC',
    colorBadge: '🟡 Jaune',
    deckName: 'Pont Jaune — Histoire, Géographie & Cartes',
  },
  {
    folderId: 'VIOLET_ANGLAIS',
    subjectLabel: 'Anglais',
    colorBadge: '🟣 Violet',
    deckName: 'Pont Violet — Anglais & Langues',
  },
] as const;

/**
 * Implémente exactement le Tableau Clinique de la Section 1.2 du Tome 1 :
 * Arbitrage du transfert du « Permis PC » pendant un devoir du soir selon la difficulté scolaire et l'énergie motrice.
 */
export function evaluateDojoTransferForHomeworkStep(params: {
  scholasticDifficultyScore: number; // [0..1] (> 0.72 = ÉLEVÉ, 0.42..0.72 = MOYEN, < 0.42 = FAIBLE)
  inferredEnergyScore: number; // [0..1] (< 0.48 = Fatigué, 0.48..0.72 = Moyen, > 0.72 = Frais)
  expectedFingerFatigue: number; // [0..1]
  unlockedDojoLevels: DojoLevelNumber[];
}): DojoHomeworkTransferDecision {
  const { unlockedDojoLevels } = params;
  // Fail-Safe : toute entrée non finie replie vers Difficulté ÉLEVÉE / Énergie FATIGUÉE (Niveau 1 Mode Capitaine)
  const safeDifficulty = Number.isFinite(params.scholasticDifficultyScore)
    ? params.scholasticDifficultyScore
    : 0.75;
  const safeEnergy = Number.isFinite(params.inferredEnergyScore)
    ? params.inferredEnergyScore
    : 0.35;
  const safeFingerFatigue = Number.isFinite(params.expectedFingerFatigue)
    ? params.expectedFingerFatigue
    : 0.65;

  const difficultyBand: ScholasticDifficultyBand =
    safeDifficulty >= 0.72
      ? 'HIGH'
      : safeDifficulty >= 0.42
        ? 'MEDIUM'
        : 'LOW';

  const motorBand: MotorEnergyBand =
    safeEnergy < 0.48 || safeFingerFatigue >= 0.6
      ? 'FATIGUED'
      : safeEnergy <= 0.72
        ? 'MEDIUM'
        : 'FRESH';

  // Ligne 1 du Tableau Tome 1 §1.2 : Difficulté ÉLEVÉE -> Niveau 1 ("Mode Capitaine"), Transfert INTERDIT
  if (difficultyBand === 'HIGH') {
    return {
      interactionModeLevel: 1,
      interactionModeLabel: 'Niveau 1 — Assistance Maximale (« Mode Capitaine »)',
      transferPolicy: 'FORBIDDEN',
      activeReminderOrChallenge: null,
      clinicalRationale:
        'Difficulté scolaire ÉLEVÉE : transfert du Permis PC INTERDIT. Zéro défi clavier ou raccourci, toute l’énergie mentale est protégée pour le raisonnement.',
    };
  }

  // Ligne 3 du Tableau Tome 1 §1.2 : Difficulté MOYENNE + Fatigué -> Bascule automatique en Niveau 1 ("Mode Capitaine"), Transfert INTERDIT
  if (difficultyBand === 'MEDIUM' && motorBand === 'FATIGUED') {
    return {
      interactionModeLevel: 1,
      interactionModeLabel: 'Niveau 1 — Assistance Maximale (« Mode Capitaine »)',
      transferPolicy: 'FORBIDDEN',
      activeReminderOrChallenge: null,
      clinicalRationale:
        'Difficulté MOYENNE mais fatigue motrice de soirée détectée : bascule automatique en Niveau 1 (« Mode Capitaine ») et transfert Permis PC INTERDIT.',
    };
  }

  // Ligne 2 du Tableau Tome 1 §1.2 : Difficulté MOYENNE + Frais ou Moyen -> Niveau 2 ("Mode Cordée 50/50"), Transfert PASSIF UNIQUEMENT
  if (difficultyBand === 'MEDIUM' || (difficultyBand === 'LOW' && motorBand !== 'FRESH')) {
    const hasLevel2 = unlockedDojoLevels.includes(2);
    return {
      interactionModeLevel: 2,
      interactionModeLabel: 'Niveau 2 — Co-Rédaction (« Mode Cordée 50/50 »)',
      transferPolicy: 'PASSIVE_ONLY',
      activeReminderOrChallenge: hasLevel2
        ? '💡 Rappel doux du Dojo (sans obligation) : tu peux utiliser `Tab` pour passer au trou suivant ou `Double-Espace` pour faire un point.'
        : '💡 Rappel doux du Dojo (sans obligation) : `Ctrl + Z` annule toute erreur en 1 seconde.',
      clinicalRationale:
        'Difficulté MOYENNE avec énergie Fraîche/Moyenne : Mode Cordée 50/50 actif. Rappel visuel discret d’un raccourci déjà acquis au Dojo, sans aucune obligation.',
    };
  }

  // Ligne 4 du Tableau Tome 1 §1.2 : Difficulté FAIBLE + Frais -> Niveau 3 ("Mode Grimpe Solo"), Transfert ACTIF (« Défi Mousqueton »)
  const highestLevel = unlockedDojoLevels.length > 0 ? Math.max(...unlockedDojoLevels) : 1;
  return {
    interactionModeLevel: 3,
    interactionModeLabel: 'Niveau 3 — Autonomie & Entraînement (« Mode Grimpe Solo »)',
    transferPolicy: 'ACTIVE_CARABINER_CHALLENGE',
    activeReminderOrChallenge:
      highestLevel >= 3
        ? '🧗‍♀️ Défi Mousqueton (Niveau 3) : pour aller d’un mot à l’autre, utilise `Ctrl + Flèche` et garde les yeux sur l’écran !'
        : '🧗‍♀️ Défi Mousqueton (Niveau 2) : garde tes index sur les repères tactiles `F` et `J` et tape la phrase en regardant l’écran !',
    clinicalRationale:
      'Difficulté scolaire FAIBLE et enfant FRAÎCHE : ouverture du Niveau 3 (« Mode Grimpe Solo ») avec Défi Mousqueton actif pour réinvestir le Permis PC.',
  };
}

/**
 * Validateur Niveau 1.3 — « Le Code Radio du Phare » (Accents é/è/à/ç, Chiffres sans Maj, Double-Espace = point).
 */
export function evaluateLighthouseRadioChallenge(typedText: string): {
  isValid: boolean;
  hasAccents: boolean;
  hasNumbers: boolean;
  hasPeriodOrApostrophe: boolean;
  feedback: string;
} {
  const normalized = typedText.trim();
  const hasAccents = /[éèàçùêîôûëï]/i.test(normalized);
  const hasNumbers = /\d+/.test(normalized);
  const hasPeriodOrApostrophe = /[.'’?!]/.test(normalized);
  const isValid = hasAccents && hasNumbers && hasPeriodOrApostrophe;

  return {
    isValid,
    hasAccents,
    hasNumbers,
    hasPeriodOrApostrophe,
    feedback: isValid
      ? '✅ Code Radio du Phare transmis ! Accents (é/è/à/ç), nombres sans Maj et ponctuation maîtrisés.'
      : '🗼 Continue ton message radio : inclus au moins un accent (é/è/à/ç), un nombre (ex: 14 ou 38) et un point (Double-Espace) ou apostrophe.',
  };
}

/**
 * Validateur Niveau 1.4 — « La Vague Scélérate » (`Ctrl + Z` en moins de 2 secondes sur 3 essais).
 */
export function evaluateCtrlZRogueWaveTrial(reactionLatencyMs: number): {
  isSuccessUnder2s: boolean;
  feedback: string;
} {
  const safeLatencyMs =
    Number.isFinite(reactionLatencyMs) && reactionLatencyMs >= 0
      ? reactionLatencyMs
      : 99999;
  const isSuccessUnder2s = safeLatencyMs <= 2000;
  return {
    isSuccessUnder2s,
    feedback: isSuccessUnder2s
      ? `⚡ Réflexe Bouclier validé en ${(safeLatencyMs / 1000).toFixed(2)}s (< 2s) ! Le ferry est intact.`
      : `🌊 Bateau récupéré en ${(safeLatencyMs / 1000).toFixed(2)}s ! Entraîne ton auriculaire gauche sur Ctrl + index sur Z pour descendre sous 2 secondes.`,
  };
}

/**
 * Validateur Niveau 2.1 — « Accostage dans le Brouillard » (Retrouver les ergots tactiles F et J 5 fois de suite en < 3s).
 */
export function evaluateTactileAnchorsFJChallenge(params: {
  consecutiveHits: number;
  elapsedMs: number;
}): {
  isValidated: boolean;
  feedback: string;
} {
  const safeHits = Number.isFinite(params.consecutiveHits)
    ? Math.max(0, Math.round(params.consecutiveHits))
    : 0;
  const safeElapsedMs =
    Number.isFinite(params.elapsedMs) && params.elapsedMs >= 0
      ? params.elapsedMs
      : 99999;
  const isValidated = safeHits >= 5 && safeElapsedMs <= 3000;
  return {
    isValidated,
    feedback: isValidated
      ? `🧭 Amarrage tactile F/J validé : ${safeHits}/5 frappes en ${(safeElapsedMs / 1000).toFixed(2)}s (< 3s) sans baisser les yeux !`
      : `⚓ Repères F/J : ${safeHits}/5 (${(safeElapsedMs / 1000).toFixed(1)}s) — garde tes index sur les petits reliefs physiques de F et J.`,
  };
}

/**
 * Validateur Niveau 3.1 — « L'Inspecteur de Coque » (Corriger un mot au milieu de la phrase avec Ctrl + Flèche sans effacer la suite).
 */
export function evaluateHullInspectorChallenge(params: {
  editedSentence: string;
  ctrlArrowJumpsCount: number;
}): {
  isValidated: boolean;
  hasCorrectedVerb: boolean;
  hasPreservedTail: boolean;
  hasUsedCtrlArrow: boolean;
  feedback: string;
} {
  const { editedSentence, ctrlArrowJumpsCount } = params;
  const normalized = editedSentence.trim().replace(/\s+/g, ' ');
  const normalizedLower = normalized.toLowerCase();
  const hasCorrectedVerb =
    /(?<![\p{L}])v[ée]rifie(?![\p{L}])/iu.test(normalized) &&
    !/(?<![\p{L}])v[ée]rifi(?![\p{L}])/iu.test(normalized);
  const hasPreservedTail =
    normalizedLower.includes('les stabilisateurs du grand ferry avant le départ') ||
    normalizedLower.includes('les stabilisateurs du grand ferry avant le depart');
  const hasUsedCtrlArrow = ctrlArrowJumpsCount >= 1;
  const isValidated = hasCorrectedVerb && hasPreservedTail && hasUsedCtrlArrow;

  let feedback = '';
  if (isValidated) {
    feedback = `🧗‍♀️ Réparation chirurgicale réussie en ${ctrlArrowJumpsCount} saut(s) Ctrl + Flèche sans abîmer la fin de la phrase !`;
  } else if (!hasPreservedTail) {
    feedback =
      '⚠️ Attention : la fin de la phrase a été effacée ! Utilise Ctrl + Z puis saute directement sur « verifi » avec Ctrl + Flèche Gauche.';
  } else if (!hasUsedCtrlArrow) {
    feedback =
      '💡 Utilise au moins 1 saut « Ctrl + Flèche Gauche/Droite » pour aller jusqu’au mot « verifi » comme de prise en prise.';
  } else {
    feedback = '🔧 Corrige le mot « verifi » en « vérifie » au milieu de la phrase.';
  }

  return {
    isValidated,
    hasCorrectedVerb,
    hasPreservedTail,
    hasUsedCtrlArrow,
    feedback,
  };
}

/**
 * Validateur Niveau 5.2 — « L'Étiquetage Automatique Sans Effort » (Tome 1 Compétence 5.2) :
 * Pré-remplit automatiquement `[Date du jour] - [Matière] - Ex [Numéro]` et ajoute le mot-clé final choisi par l'enfant.
 */
export function buildAutoTaggedSchoolFilename(params: {
  dateIso: string; // ex: "2026-10-14"
  subjectBridgeColor:
    | 'ROUGE_MATHS'
    | 'BLEU_FRANCAIS'
    | 'JAUNE_HISTOIRE_GEO'
    | 'VERT_SVT'
    | 'VIOLET_ANGLAIS'
    | 'ORANGE_PHYSIQUE_CHIMIE'
    | 'GRIS_AUTRE';
  exerciseNumber: string; // ex: "Ex4p52"
  childKeyword: string; // ex: "Fractions" ou "Odyssée"
}): {
  displayLabel: string;
  normalizedPdfFilename: string;
  targetBridgeFolder: string;
} {
  const subjectMap: Record<
    typeof params.subjectBridgeColor,
    { short: string; folder: string }
  > = {
    ROUGE_MATHS: { short: 'Maths', folder: 'Pont Rouge — Mathématiques' },
    BLEU_FRANCAIS: { short: 'Francais', folder: 'Pont Bleu — Français' },
    JAUNE_HISTOIRE_GEO: { short: 'HistGeo', folder: 'Pont Jaune — Histoire-Géo' },
    VERT_SVT: { short: 'SVT', folder: 'Pont Vert — SVT & Sciences' },
    VIOLET_ANGLAIS: { short: 'Anglais', folder: 'Pont Violet — Anglais' },
    ORANGE_PHYSIQUE_CHIMIE: { short: 'PhysChim', folder: 'Pont Orange — Physique-chimie' },
    GRIS_AUTRE: { short: 'Autre', folder: 'Pont Gris — Autres matières' },
  };

  const subj = subjectMap[params.subjectBridgeColor] ?? subjectMap.ROUGE_MATHS;
  // Sans jour valide, c'est aujourd'hui (jour local) : jamais une date figée dans le code.
  const givenDay = (params.dateIso ?? '').trim();
  const safeDateIso = isIsoDay(givenDay) ? givenDay : localIsoDay(new Date());
  const cleanEx =
    (params.exerciseNumber ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '') || 'Ex1';
  const cleanKeyword =
    (params.childKeyword ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '') || 'Devoir';

  const displayLabel = `${safeDateIso} - ${subj.short} - ${cleanEx} - ${(params.childKeyword ?? '').trim() || 'Devoir'}`;
  const normalizedPdfFilename = `${safeDateIso}_${subj.short}_${cleanEx}_${cleanKeyword}.pdf`;

  return {
    displayLabel,
    normalizedPdfFilename,
    targetBridgeFolder: subj.folder,
  };
}
