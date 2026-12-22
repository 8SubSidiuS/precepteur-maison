/**
 * [TOME 1] Arbitre de la Double Tâche & Disjoncteur d'Urgence ("Loi d'Invariance de la Charge Globale")
 * Formule clinique : Charge_Scolaire(t) + Charge_Motrice(t) <= Seuil_Capacité(C(t))
 * Règles du Tome 1 :
 * 1) Section 1.1.1 : Au-delà de 8 secondes d'immobilité au démarrage (`initiationLatencyMs > 8000`), déclenchement automatique d'une amorce 1-clic.
 * 2) Section 1.3 (Disjoncteur Anti-Double Tâche) : Si l'enfant met > 15s pour taper 3 mots OU efface > 3 fois de suite le même mot,
 *    bascule immédiate en mode "Cordée" (Voix + Étiquettes) avec le message bienveillant réglementaire.
 */

export type InputModalityMode =
  | 'VOICE_AND_MAGNETIC_BRICKS' // Coût moteur minimal (0.15)
  | 'ASSISTED_AZERTY_COPILOT'   // Coût moteur modéré avec auto-chiffres & radar (0.45)
  | 'FULL_KEYBOARD_AND_PAPER';  // Coût moteur complet pour entraînement Palier 4 (0.80)

export interface DualTaskArbitrationResult {
  recommendedModality: InputModalityMode;
  maxAllowedMotorLoad: number;
  autoDigitsWithoutShift: boolean;
  clickClickMagneticActive: boolean;
  preFilledRatio: number;
  arbitrationReason: string;
}

export interface EmergencyCircuitBreakerResult {
  circuitBreakerTriggered: boolean;
  initiation8sPromptTriggered: boolean;
  downgradedModality?: InputModalityMode;
  childCordeeMessage?: string;
}

export function arbitrateDualTaskLoad(params: {
  scholasticTaskDifficulty: number; // [0.0 - 1.0] (0.0 = Dojo PC pur, 0.85 = Problème 6e nouveau)
  availableCapacityThreshold: number; // [0.3 - 1.0] issu du vecteur de contexte C(t)
  expectedFingerFatigue: number; // [0.0 - 1.0] (ex: 0.75 au retour de l'escalade)
}): DualTaskArbitrationResult {
  const safeDifficulty = Number.isFinite(params.scholasticTaskDifficulty)
    ? Math.max(0, Math.min(1, params.scholasticTaskDifficulty))
    : 0.65;
  const safeCapacity = Number.isFinite(params.availableCapacityThreshold)
    ? Math.max(0.1, Math.min(1, params.availableCapacityThreshold))
    : 0.7;
  const safeFatigue = Number.isFinite(params.expectedFingerFatigue)
    ? Math.max(0, Math.min(1, params.expectedFingerFatigue))
    : 0.2;

  const rawRemainingMotorBudget =
    safeCapacity - safeDifficulty - safeFatigue * 0.5;
  const maxAllowedMotorLoad = Math.max(0.1, Math.min(1.0, Number(rawRemainingMotorBudget.toFixed(2))));

  if (maxAllowedMotorLoad <= 0.32 || safeFatigue >= 0.6) {
    return {
      recommendedModality: 'VOICE_AND_MAGNETIC_BRICKS',
      maxAllowedMotorLoad,
      autoDigitsWithoutShift: true,
      clickClickMagneticActive: true,
      preFilledRatio: 0.6,
      arbitrationReason:
        safeFatigue >= 0.6
          ? 'Fatigue motrice des doigts détectée (retour d’escalade / fin de journée) : neutralisation du clavier au profit de la Voix et des Briques Clic-Clic.'
          : 'Charge conceptuelle 6e élevée : délestage mécanique complet pour réserver 100 % de la mémoire de travail au raisonnement.',
    };
  }

  if (maxAllowedMotorLoad <= 0.65) {
    return {
      recommendedModality: 'ASSISTED_AZERTY_COPILOT',
      maxAllowedMotorLoad,
      autoDigitsWithoutShift: true,
      clickClickMagneticActive: true,
      preFilledRatio: 0.5,
      arbitrationReason:
        'Équilibre optimal : saisie assistée avec traduction directe des chiffres AZERTY sans Maj, Clavier-Radar F/J et amorçage à 50 %.',
    };
  }

  return {
    recommendedModality: 'FULL_KEYBOARD_AND_PAPER',
    maxAllowedMotorLoad,
    autoDigitsWithoutShift: true,
    clickClickMagneticActive: true,
    preFilledRatio: 0.25,
    arbitrationReason:
      'Réservoir exécutif élevé et notion maîtrisée : ouverture du défi d’autonomie (Palier 3/4 ou quota ε-Stretch de 15 %).',
  };
}

/**
 * Évalue le Disjoncteur Anti-Double Tâche en cours d'exercice (Tome 1 Section 1.1.1 & Section 1.3).
 */
export function evaluateEmergencyCircuitBreaker(params: {
  initiationLatencyMs: number;
  threeWordsTypingDurationMs: number;
  consecutiveSameWordDeletes: number;
}): EmergencyCircuitBreakerResult {
  const safeInitMs = Number.isFinite(params.initiationLatencyMs)
    ? params.initiationLatencyMs
    : 0;
  const safeThreeWordsMs = Number.isFinite(params.threeWordsTypingDurationMs)
    ? params.threeWordsTypingDurationMs
    : 0;
  const safeDeletes = Number.isFinite(params.consecutiveSameWordDeletes)
    ? params.consecutiveSameWordDeletes
    : 0;

  const initiation8sPromptTriggered = safeInitMs > 8000;
  const circuitBreakerTriggered =
    safeThreeWordsMs > 15000 || safeDeletes > 3;

  if (circuitBreakerTriggered) {
    return {
      circuitBreakerTriggered: true,
      initiation8sPromptTriggered,
      downgradedModality: 'VOICE_AND_MAGNETIC_BRICKS',
      childCordeeMessage:
        '⚓ Passons en mode Cordée pour aller plus vite : dis-moi ton idée ou clique sur les étiquettes, je m’occupe du reste de la phrase !',
    };
  }

  return {
    circuitBreakerTriggered: false,
    initiation8sPromptTriggered,
  };
}
