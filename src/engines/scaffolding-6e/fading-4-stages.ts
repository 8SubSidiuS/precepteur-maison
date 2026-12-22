/**
 * [TOME 2 §2, TOME 3 §2 & TOME 7 PILIER 1 §1.3]
 * Algorithme de Désétayage Progressif en 4 Paliers vers les Contrôles en Classe
 * + Les 4 Crans d'Étayage Intra-Étape (E1..E4)
 * + Matrice des 4 Quadrants Anti-Surmâchage (Fluidité Exercice x Défi Flash 15s)
 * + Quota d'Exploration Epsilon-Stretch = 15% en Haute Énergie
 * + Filet de Sécurité "Soirée Houleuse / Stabilisateurs" (bascule immédiate en Palier 1 sans remarque culpabilisante).
 */

export type AutonomyTier1To4 = 1 | 2 | 3 | 4;
export type IntraStepScaffoldingCran = 'E1' | 'E2' | 'E3' | 'E4';

export type AntiSpoonfeedingQuadrant =
  | 'OBSERVATION_ONLY'
  | 'QUADRANT_1_AUTHENTIC_LEARNING'
  | 'QUADRANT_2_SPOONFEEDING_TRAP_ILLUSION'
  | 'QUADRANT_3_PURE_MECHANICAL_OVERLOAD'
  | 'QUADRANT_4_TRUE_PEDAGOGICAL_BLOCK';

export interface TierTokenAnnotation {
  tokenIndex: number;
  word: string;
  role: 'ACTION_VERB' | 'USEFUL_DATA_NUMBER' | 'UNIT_TRAP' | 'NOISE_DETAIL' | 'NEUTRAL';
  expectedStepOrder?: 1 | 2 | 3 | 4;
}

export interface AutonomyTierDescriptor {
  tier: AutonomyTier1To4;
  title: string;
  metaphorSubtitle: string;
  scheduleWindow: string;
  childInstruction: string;
  requiresVerbHuntByChild: boolean;
  requiresDataHighlightByChild: boolean;
  requiresPhysicalPaper2Fluorescent: boolean;
}

export interface CoSlicingEvaluationResult {
  isComplete: boolean;
  foundActionVerbs: string[];
  missedActionVerbs: string[];
  foundUsefulData: string[];
  feedbackMessageChild: string;
}

export interface AntiSpoonfeedingDecision {
  quadrant: AntiSpoonfeedingQuadrant;
  previousCran: IntraStepScaffoldingCran;
  nextCran: IntraStepScaffoldingCran;
  rewardPenaltyScoreRt: number; // ex: +1.0 ou -0.8 sur piège du sur-mâchage
  requireReflectiveProofClick: boolean; // Micro-Arrêt Réflexif : cliquer sur le mot-preuve de l'énoncé
  switchToMotorTelegraphOnly: boolean;
  switchToVisualOrPassionChannel: boolean;
  whyTraceParent: string;
  feedbackChild: string;
}

export interface EmancipationTelemetryMetrics {
  emancipationVelocityGradS: number; // Delta Palier / Delta Semaines
  residualBrickDependencyIndex: number; // Écart de réussite Palier 3 (écran) vs Palier 4 (papier)
  epsilonStretchTriggered: boolean;
}

export const AUTONOMY_4_TIERS_CATALOG: Record<AutonomyTier1To4, AutonomyTierDescriptor> = {
  1: {
    tier: 1,
    title: 'Palier 1 — Découpage Total Commenté (« Je te montre où je coupe »)',
    metaphorSubtitle: '⛴️ Traversée sur Rail Stabilisé',
    scheduleWindow: 'Semaines 1–3 ou Soirée Houleuse',
    childInstruction:
      'Regarde ce gros bloc : j’ai mis un coup de ciseaux ✂️ à chaque verbe d’action (Calcule, Déduis, Explique). Ça nous fait 3 petites étapes. On attaque la ① !',
    requiresVerbHuntByChild: false,
    requiresDataHighlightByChild: false,
    requiresPhysicalPaper2Fluorescent: false,
  },
  2: {
    tier: 2,
    title: 'Palier 2 — Co-Découpage Guidé 50/50 (« Chasse aux Verbes & Données »)',
    metaphorSubtitle: '🧗‍♀️ Lecture de Voie en Cordée',
    scheduleWindow: 'Semaines 4–6 (Énergie normale)',
    childInstruction:
      'J’ai déjà surligné en VERT la 1re chose qu’on nous demande. Touche les 2 autres verbes d’action qui nous disent quoi faire ensuite pour numéroter ①, ②, ③ !',
    requiresVerbHuntByChild: true,
    requiresDataHighlightByChild: false,
    requiresPhysicalPaper2Fluorescent: false,
  },
  3: {
    tier: 3,
    title: 'Palier 3 — L’Ouvreuse de Voie Solo (« Pose tes prises ① ② ③ »)',
    metaphorSubtitle: '🧗‍♀️ Grimpe en Tête avec Fluo Jaune & Ciseau Vert',
    scheduleWindow: 'Semaines 7–10 (Régime de croisière)',
    childInstruction:
      'Prends ton Fluo Vert ✂️ pour toucher tous les verbes de consigne dans l’ordre (①, ②, ③) et ton Fluo Jaune 🖍️ pour toucher les nombres et données utiles !',
    requiresVerbHuntByChild: true,
    requiresDataHighlightByChild: true,
    requiresPhysicalPaper2Fluorescent: false,
  },
  4: {
    tier: 4,
    title: 'Palier 4 — Simulation « Condition Contrôle sur Table (2 Fluos + Cache-Feuille) »',
    metaphorSubtitle: '🎒 Transfert 100 % Papier Collège + Colonne de Sécurité',
    scheduleWindow: 'J-2 / J-1 avant contrôle ou fin de chapitre',
    childInstruction:
      'Mode Contrôle au Collège (30s) : prends ta feuille papier, entoure les verbes au fluo vert (①, ②, ③), souligne les nombres au fluo jaune, pose ta trousse pour cacher ② et ③, et note toujours ton résultat brut dans la Colonne de Sécurité au brouillon avant d’écrire ta phrase !',
    requiresVerbHuntByChild: true,
    requiresDataHighlightByChild: true,
    requiresPhysicalPaper2Fluorescent: true,
  },
};

/**
 * Calcule le Palier d'Autonomisation (1 à 4) actif pour la séance en respectant :
 * 1. Le Filet de Sécurité "Soirée Houleuse / Stabilisateurs" (bascule immédiate en Palier 1 si fatigue/orage)
 * 2. Le Mode Contrôle imminent (J-2 / J-1 -> Palier 4 si énergie suffisante)
 * 3. Le Quota d'Exploration Epsilon-Stretch = 15% en Haute Énergie (pousse vers Palier k+1 une fois sur ~7).
 */
export function selectActiveAutonomyTier(params: {
  baselineTier: AutonomyTier1To4;
  stormyEveningSafetyNetActive: boolean;
  inferredEnergyScore: number; // [0.0 - 1.0]
  examProximityDays: number | null;
  deterministicRoll0To1?: number; // Pour testabilité du quota 15% Epsilon-Stretch
}): {
  activeTier: AutonomyTier1To4;
  descriptor: AutonomyTierDescriptor;
  wasDowngradedBySafetyNet: boolean;
  wasPromotedByEpsilonStretch: boolean;
  rationale: string;
} {
  // Fail-Safe : si l'énergie est NaN, basculer sur le filet de sécurité (0.4 < 0.45)
  const safeEnergy = Number.isFinite(params.inferredEnergyScore)
    ? params.inferredEnergyScore
    : 0.4;
  // Filet de sécurité du soir (Tome 2 §2.2) : l'autonomie s'entraîne par beau temps, jamais sous l'orage
  if (params.stormyEveningSafetyNetActive || safeEnergy < 0.45) {
    return {
      activeTier: 1,
      descriptor: AUTONOMY_4_TIERS_CATALOG[1],
      wasDowngradedBySafetyNet: true,
      wasPromotedByEpsilonStretch: false,
      rationale:
        '⚓ Filet de sécurité « Soirée Houleuse / Stabilisateurs » actif : bascule instantanée au Palier 1 (Découpage 100 % pris en charge par le Précepteur) sans aucune remarque culpabilisante.',
    };
  }

  // Veille ou avant-veille de contrôle (J-1 ou J-2) avec énergie correcte -> Palier 4 (2 Fluos + Cache-Feuille)
  if (
    params.examProximityDays !== null &&
    Number.isFinite(params.examProximityDays) &&
    params.examProximityDays >= 0 &&
    params.examProximityDays <= 2 &&
    safeEnergy >= 0.55
  ) {
    return {
      activeTier: 4,
      descriptor: AUTONOMY_4_TIERS_CATALOG[4],
      wasDowngradedBySafetyNet: false,
      wasPromotedByEpsilonStretch: false,
      rationale: `🎒 Contrôle à J-${params.examProximityDays} : activation du Palier 4 (« Condition Contrôle sur Table : 2 Fluos + Cache-Feuille + Colonne de Sécurité »).`,
    };
  }

  // Quota Epsilon-Stretch = 15% en Haute Énergie (inferredEnergyScore >= 0.78)
  const roll =
    params.deterministicRoll0To1 !== undefined &&
    Number.isFinite(params.deterministicRoll0To1)
      ? params.deterministicRoll0To1
      : 0.5;
  if (safeEnergy >= 0.78 && params.baselineTier < 4 && roll < 0.15) {
    const stretchedTier = (params.baselineTier + 1) as AutonomyTier1To4;
    return {
      activeTier: stretchedTier,
      descriptor: AUTONOMY_4_TIERS_CATALOG[stretchedTier],
      wasDowngradedBySafetyNet: false,
      wasPromotedByEpsilonStretch: true,
      rationale: `🧗‍♀️ Exploration ε-Stretch (15 % en haute énergie) : essai bienveillant du Palier ${stretchedTier} (« ${AUTONOMY_4_TIERS_CATALOG[stretchedTier].title} »).`,
    };
  }

  return {
    activeTier: params.baselineTier,
    descriptor: AUTONOMY_4_TIERS_CATALOG[params.baselineTier],
    wasDowngradedBySafetyNet: false,
    wasPromotedByEpsilonStretch: false,
    rationale: `Palier nominal ${params.baselineTier} actif.`,
  };
}

/**
 * Évalue le repérage interactif des verbes d'action (Fluo Vert ✂️ ① ② ③) et des données utiles (Fluo Jaune 🖍️)
 * aux Paliers 2 et 3 (Tome 2 §2.1).
 */
export function evaluateChildCoSlicing(params: {
  tier: AutonomyTier1To4;
  expectedActionVerbs: string[];
  selectedActionVerbs: string[];
  expectedUsefulData: string[];
  selectedUsefulData: string[];
}): CoSlicingEvaluationResult {
  const normalizeVerbToken = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/-(?:en|y|le|la|les|lui|leur|toi|vous|nous)\b/g, '')
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}€%°]+$/gu, '')
      .trim();

  const normalizeDataToken = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/(\d)\s+(?=\d{3}(?:\b|\D))/g, '$1')
      .replace(/(\d)([a-z€%°])/gi, '$1 $2')
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}€%°]+$/gu, '')
      .replace(/\s+/g, ' ')
      .trim();

  const remainingSelectedVerbs = params.selectedActionVerbs
    .map(normalizeVerbToken)
    .filter(Boolean);
  const foundActionVerbs: string[] = [];
  const missedActionVerbs: string[] = [];

  for (const expectedVerb of params.expectedActionVerbs) {
    const normExp = normalizeVerbToken(expectedVerb);
    if (!normExp) continue;
    const expIsSingleWord = !normExp.includes(' ');
    const stem = normExp.length >= 5 ? normExp.slice(0, 5) : normExp;
    const matchIdx = remainingSelectedVerbs.findIndex((sel) => {
      if (sel === normExp) return true;
      const selIsSingleWord = !sel.includes(' ');
      if (expIsSingleWord && selIsSingleWord) {
        return stem.length >= 4 && sel.length >= 4 && sel.startsWith(stem);
      }
      return false;
    });
    if (matchIdx !== -1) {
      foundActionVerbs.push(expectedVerb);
      remainingSelectedVerbs.splice(matchIdx, 1);
    } else {
      missedActionVerbs.push(expectedVerb);
    }
  }

  const selectedDataSet = new Set(params.selectedUsefulData.map(normalizeDataToken));
  const foundUsefulData = params.expectedUsefulData.filter((d) =>
    selectedDataSet.has(normalizeDataToken(d))
  );

  const requiresVerbs = params.tier >= 2;
  const requiresData = params.tier >= 3;
  const verbsComplete = !requiresVerbs || missedActionVerbs.length === 0;
  const dataComplete =
    !requiresData ||
    params.expectedUsefulData.length === 0 ||
    foundUsefulData.length >= Math.max(1, params.expectedUsefulData.length - 1);
  const isComplete = verbsComplete && dataComplete;

  if (isComplete) {
    const displayedVerbs =
      foundActionVerbs.length > 0 ? foundActionVerbs : params.expectedActionVerbs;
    const verbsSummary =
      displayedVerbs.length > 0
        ? ` (${displayedVerbs
            .map((v, i) => `${['①', '②', '③', '④', '⑤'][i] ?? `(${i + 1})`} ${v}`)
            .join(' → ')})`
        : '';
    return {
      isComplete: true,
      foundActionVerbs: displayedVerbs,
      missedActionVerbs: [],
      foundUsefulData,
      feedbackMessageChild: `✅ Voie ouverte ! Tu as repéré toutes les prises${verbsSummary}. L’énoncé est découpé !`,
    };
  }

  if (missedActionVerbs.length > 0) {
    const firstMissed = missedActionVerbs[0];
    return {
      isComplete: false,
      foundActionVerbs,
      missedActionVerbs,
      foundUsefulData,
      feedbackMessageChild: `🔦 Bien vu pour le début ! Mais regarde bien la phrase : il reste une petite prise cachée (« ${firstMissed} ») à marquer au Fluo Vert ✂️.`,
    };
  }

  return {
    isComplete: false,
    foundActionVerbs,
    missedActionVerbs: [],
    foundUsefulData,
    feedbackMessageChild:
      '🖍️ Tous les verbes ① ② ③ sont prêts ! Touche maintenant les nombres/données utiles avec ton Fluo Jaune.',
  };
}

/**
 * Matrice des 4 Quadrants Anti-Surmâchage (Tome 3 §2.2) :
 * Croise la fluidité pendant l'exercice avec la réussite au Défi Flash de Validation de 15s
 * pour ajuster automatiquement le cran d'étayage (E1..E4) et détecter l'illusion de compétence.
 */
export function evaluateAntiSpoonfeedingQuadrant(params: {
  currentCran: IntraStepScaffoldingCran;
  wasExerciseFluid: boolean;
  wasFlash15sPassed: boolean;
  consecutiveAuthenticWinsAtCurrentCran: number;
  /** Présent pour tout Flash réel. La matrice historique sans ce champ sert au simulateur. */
  observationScope?: 'method' | 'disciplinary-check' | 'legacy-unverified';
}): AntiSpoonfeedingDecision {
  const { wasExerciseFluid, wasFlash15sPassed } = params;
  const cranOrder: IntraStepScaffoldingCran[] = ['E1', 'E2', 'E3', 'E4'];
  const rawIdx = cranOrder.indexOf(params.currentCran);
  const currentIdx = rawIdx >= 0 ? rawIdx : 3;
  const currentCran = cranOrder[currentIdx];

  if (params.observationScope) {
    const method = params.observationScope === 'method';
    return {
      quadrant: 'OBSERVATION_ONLY', previousCran: currentCran, nextCran: currentCran,
      rewardPenaltyScoreRt: 0, requireReflectiveProofClick: false,
      switchToMotorTelegraphOnly: false, switchToVisualOrPassionChannel: false,
      whyTraceParent: `Observation : ${method ? 'question de méthode' : 'vérification ponctuelle'}, ${wasFlash15sPassed ? 'réponse attendue choisie' : 'nouvel essai proposé'}. Cela ne démontre pas la maîtrise de la matière. Proposition : conserver les aides et vérifier sur une autre tâche.`,
      feedbackChild: wasFlash15sPassed
        ? (method ? 'Tu as retrouvé un réflexe utile pour relire ton travail.' : 'Ta réponse à cette question est correcte.')
        : 'On regarde l’explication, puis tu peux réessayer.',
    };
  }

  // QUADRANT 1 : Fluidité Haute + Défi Flash 15s RÉUSSI -> Apprentissage Authentique (Zone Optimale)
  if (wasExerciseFluid && wasFlash15sPassed) {
    const safeCurrentStreak = Number.isFinite(params.consecutiveAuthenticWinsAtCurrentCran)
      ? Math.max(0, Math.trunc(params.consecutiveAuthenticWinsAtCurrentCran))
      : 0;
    const nextStreak = safeCurrentStreak + 1;
    // Règle d'Autonomisation Progressive (Fading) : au bout de 3 réussites consécutives, E_k -> E_{k-1}
    const shouldFadeSupport = nextStreak >= 3 && currentIdx > 0;
    const nextCran = shouldFadeSupport ? cranOrder[currentIdx - 1] : currentCran;

    return {
      quadrant: 'QUADRANT_1_AUTHENTIC_LEARNING',
      previousCran: currentCran,
      nextCran,
      rewardPenaltyScoreRt: 1.0,
      requireReflectiveProofClick: false,
      switchToMotorTelegraphOnly: false,
      switchToVisualOrPassionChannel: false,
      whyTraceParent: `✅ [Simulation — Réponse correcte avec fluidité déclarée] Exercice fait sans hésiter et Défi Flash réussi : ${nextStreak} réussite${nextStreak > 1 ? 's' : ''} sur 3 au cran ${currentCran}${
        shouldFadeSupport
          ? ` → Proposition simulée de réduction de l’aide d'un cran (${currentCran} → ${nextCran}).`
          : '.'
      }`,
      feedbackChild: shouldFadeSupport
        ? `🧗‍♀️ 3 Défis Flash réussis de suite ! On essaie avec un peu moins d’aide.`
        : '✅ Bien vu ! Ta réponse à cette question est juste.',
    };
  }

  // QUADRANT 2 : Fluidité Haute (réponse rapide en E3/E4) + Défi Flash 15s ÉCHOUÉ -> 🚨 PIÈGE DU SUR-MÂCHAGE
  if (wasExerciseFluid && !wasFlash15sPassed) {
    return {
      quadrant: 'QUADRANT_2_SPOONFEEDING_TRAP_ILLUSION',
      previousCran: currentCran,
      nextCran: currentCran,
      rewardPenaltyScoreRt: -0.8,
      requireReflectiveProofClick: true,
      switchToMotorTelegraphOnly: false,
      switchToVisualOrPassionChannel: false,
      whyTraceParent: `🚨 [Simulation — Réponse incorrecte malgré une fluidité déclarée] L’exercice est allé vite (au cran ${currentCran}), mais le Défi Flash n’est pas réussi. Proposition simulée : repérer un indice dans la consigne. La cause de l’erreur reste inconnue.`,
      feedbackChild:
        '🔍 On peut chercher un indice dans la consigne. Avant de répondre, touche le mot de l’énoncé qui te met sur la piste.',
    };
  }

  // QUADRANT 3 : Fluidité Basse (lenteur, Backspace, fatigue) + Défi Flash 15s RÉUSSI -> Surcharge Mécanique Pure
  if (!wasExerciseFluid && wasFlash15sPassed) {
    return {
      quadrant: 'QUADRANT_3_PURE_MECHANICAL_OVERLOAD',
      previousCran: currentCran,
      nextCran: currentCran,
      rewardPenaltyScoreRt: 0.6,
      requireReflectiveProofClick: false,
      switchToMotorTelegraphOnly: true,
      switchToVisualOrPassionChannel: false,
      whyTraceParent:
        '⚙️ [Simulation — Réponse correcte avec fluidité basse déclarée] La cause de la lenteur est inconnue. Proposition simulée : essayer une saisie plus légère, sans conclure à une maîtrise de la notion.',
      feedbackChild:
        '💡 On garde le même défi, mais tu réponds autrement : avec quelques mots ou des étiquettes.',
    };
  }

  // QUADRANT 4 : Fluidité Basse + Défi Flash 15s ÉCHOUÉ -> Vrai Blocage Pédagogique & Surcharge
  const saferCran = currentIdx < cranOrder.length - 1 ? cranOrder[currentIdx + 1] : 'E4';
  return {
    quadrant: 'QUADRANT_4_TRUE_PEDAGOGICAL_BLOCK',
    previousCran: currentCran,
    nextCran: saferCran,
    rewardPenaltyScoreRt: -0.4,
    requireReflectiveProofClick: false,
    switchToMotorTelegraphOnly: true,
    switchToVisualOrPassionChannel: true,
    whyTraceParent: `🛟 [Simulation — Réponse incorrecte avec fluidité basse déclarée] L’exercice était difficile et le Défi Flash n’est pas réussi. Proposition simulée : changer de présentation, avec passage au cran d’aide ${saferCran}.`,
    feedbackChild:
      '⚓ On essaie autrement : moins de texte, un schéma, et une étape à la fois.',
  };
}

/**
 * Calcule la Vitesse d'Émancipation (grad S) et l'Indice de Dépendance Résiduelle aux Briques (Tome 7 Pilier 1 §1.3).
 */
export function computeEmancipationTelemetry(params: {
  initialTier: AutonomyTier1To4;
  currentTier: AutonomyTier1To4;
  elapsedWeeks: number;
  screenTier3SuccessRatePct: number;
  paperTier4SuccessRatePct: number;
  epsilonStretchTriggered: boolean;
}): EmancipationTelemetryMetrics {
  const weeks =
    Number.isFinite(params.elapsedWeeks) && params.elapsedWeeks > 0
      ? Math.max(1, params.elapsedWeeks)
      : 1;
  const emancipationVelocityGradS = Number(
    ((params.currentTier - params.initialTier) / weeks).toFixed(2)
  );
  const safeScreenPct = Number.isFinite(params.screenTier3SuccessRatePct)
    ? params.screenTier3SuccessRatePct
    : 0;
  const safePaperPct = Number.isFinite(params.paperTier4SuccessRatePct)
    ? params.paperTier4SuccessRatePct
    : 0;
  const residualBrickDependencyIndex = Math.max(
    0,
    Math.round(safeScreenPct - safePaperPct)
  );

  return {
    emancipationVelocityGradS,
    residualBrickDependencyIndex,
    epsilonStretchTriggered: params.epsilonStretchTriggered,
  };
}
