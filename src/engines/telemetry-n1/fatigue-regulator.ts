/**
 * [TOME 5 DÉCISION D7 & TOME 3 §1.4]
 * Régulateur d'Énergie du Soir :
 * 1. Micro-Sprints Adaptatifs (8 à 12 minutes max, sauf si état de Flow protégé par F5)
 * 2. Pause Mouvement de 60 secondes Hors Écran (réoxygénation du cortex préfrontal)
 * 3. Disjoncteur de Soirée ("Mode Atterrissage Rapide" en 30s si effondrement exécutif après 20 min)
 */

import type { EnergyCheckinState } from '@/engines/data-intelligence/context-vector-ct';

export type EveningRegulationAction =
  | 'CONTINUE_SPRINT_NOMINAL'
  | 'FLOW_SANCTUARY_EXTENDED'
  | 'TRIGGER_60S_MOVEMENT_BREAK'
  | 'TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING';

export interface MovementBreakChallenge60s {
  id: string;
  title: string;
  durationSeconds: 60;
  instruction: string;
  neuroBenefit: string;
}

export interface EveningFatigueRegulationDecision {
  action: EveningRegulationAction;
  elapsedMinutes: number;
  recommendedSprintCapMinutes: number;
  shouldSwitchToVoiceOrBricks: boolean;
  movementBreakProposal: MovementBreakChallenge60s | null;
  fastLandingMessageChild: string | null;
  whyTraceParent: string;
}

/**
 * Ce qui est DÉCLARÉ de la soirée (le parent ou l'enfant l'a coché) et dont le régulateur tire sa décision quand rien n'a été mesuré
 * au clavier : l'énergie du jour, « après le sport », « contrôle aujourd'hui ». Rien de tout cela n'est une mesure de la frappe.
 */
export interface DeclaredEveningFacts {
  energyCheckin: EnergyCheckinState;
  afterSport: boolean;
  gradedTestToday: boolean;
}

/**
 * Les seuils que la déclaration pose à la place d'une mesure : « après le sport », la frappe est tenue pour ralentie de 38 % avec 28 %
 * d'effacements ; sinon 12 % et 14 % ; un contrôle compte pour 2 erreurs. Ce sont des SEUILS DE DÉCISION (ils règlent le moment où la
 * soirée se termine en douceur), jamais des chiffres à montrer : la phrase destinée au parent dit le motif (`declaredFacts`).
 */
export const DECLARED_FATIGUE_STAND_INS = {
  afterSport: { ikiSlowdownPct: 38, backspaceRatioPct: 28 },
  rested: { ikiSlowdownPct: 12, backspaceRatioPct: 14 },
  errorsAfterGradedTest: 2,
} as const;

export function declaredFatigueStandIns(facts: Pick<DeclaredEveningFacts, 'afterSport' | 'gradedTestToday'>): {
  ikiSlowdownPct: number;
  backspaceRatioPct: number;
  recentErrorsCount: number;
} {
  const motor = facts.afterSport ? DECLARED_FATIGUE_STAND_INS.afterSport : DECLARED_FATIGUE_STAND_INS.rested;
  return {
    ikiSlowdownPct: motor.ikiSlowdownPct,
    backspaceRatioPct: motor.backspaceRatioPct,
    recentErrorsCount: facts.gradedTestToday ? DECLARED_FATIGUE_STAND_INS.errorsAfterGradedTest : 0,
  };
}

/** En dessous : l'énergie est basse (bascule en voix) ; à ce niveau ou en dessous : la réserve est épuisée (disjoncteur). */
const ENERGY_LOW_BELOW = 0.42;
const ENERGY_COLLAPSED_AT_OR_BELOW = 0.38;

/** « a, b et c » */
function joinFr(parts: string[]): string {
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
}

/**
 * Les motifs, dans les mots du parent, d'une décision prise sur des faits déclarés. `reason` dit ce qui a fait basculer en voix et
 * briques (`motor`) ou fermer la soirée (`collapse`) ; seuls les faits qui comptent dans la décision sont nommés.
 */
function declaredCauses(facts: DeclaredEveningFacts, energy: number, reason: 'motor' | 'collapse'): string[] {
  const energyLow = energy < ENERGY_LOW_BELOW;
  const energyLabel = facts.energyCheckin === 'INFERRED_AUTO' ? 'journée sans doute fatigante' : 'fatigue déclarée';
  const causes: string[] = [];
  if (reason === 'motor') {
    if (energyLow) causes.push(energyLabel);
    if (facts.afterSport) causes.push('séance après le sport');
    return causes;
  }
  const byEnergy = energy <= ENERGY_COLLAPSED_AT_OR_BELOW;
  // Un contrôle compte pour des erreurs : il ferme la soirée avec une fatigue motrice, c'est-à-dire le sport ou une énergie basse.
  const byTest = facts.gradedTestToday && (facts.afterSport || energyLow);
  if (byEnergy || (byTest && energyLow)) causes.push(energyLabel);
  if (byTest && facts.afterSport) causes.push('séance après le sport');
  if (byTest) causes.push('contrôle aujourd’hui');
  return causes;
}

export const MOVEMENT_BREAK_CHALLENGES_60S: MovementBreakChallenge60s[] = [
  {
    id: 'break-balance-climb',
    title: 'Défi d’équilibre',
    durationSeconds: 60,
    instruction:
      'Lève-toi, loin de l’écran. Tiens 20 secondes en équilibre sur un pied, puis 20 secondes sur l’autre, en regardant un point au loin. Termine en secouant tes mains.',
    neuroBenefit:
      'Sollicite le cervelet proprioceptif et réoxygène le cortex préfrontal en 60 secondes.',
  },
  {
    id: 'break-captain-bridge',
    title: 'Dix grands pas',
    durationSeconds: 60,
    instruction:
      'Lève-toi et fais 10 grands pas dans ta chambre en roulant les épaules vers l’arrière. Bois une gorgée d’eau et respire profondément trois fois.',
    neuroBenefit:
      'Décharge la tension motrice statique et restaure la mémoire de travail.',
  },
];

/**
 * Évalue l'état de fatigue de la séance du soir et décide s'il faut poursuivre,
 * proposer la Pause Mouvement de 60s hors écran, ou déclencher le Disjoncteur de Soirée (Atterrissage Rapide 30s).
 */
export function evaluateEveningFatigueRegulation(params: {
  elapsedSessionMinutes: number;
  minutesSinceLastBreak?: number;
  optimalSprintMinutes?: number; // 8 à 12 min
  isFlowStateProtected: boolean;
  /** Mesures de la frappe, écrites telles quelles dans la phrase du parent. Ignorées si `declaredFacts` est donné. */
  ikiSlowdownPct?: number;
  backspaceRatioPct?: number;
  recentErrorsCount?: number;
  /**
   * Quand rien n'a été mesuré : ce qui est déclaré de la soirée. La décision se prend avec les seuils que cette déclaration pose
   * (`declaredFatigueStandIns`, les mêmes qu'avant), et la phrase du parent dit le motif (« fatigue déclarée », « après le sport »)
   * au lieu de recopier ces seuils comme si c'étaient des mesures de l'enfant.
   */
  declaredFacts?: DeclaredEveningFacts;
  inferredEnergyScore: number; // [0.0 - 1.0]
}): EveningFatigueRegulationDecision {
  const rawSprintCap =
    params.optimalSprintMinutes !== undefined &&
    Number.isFinite(params.optimalSprintMinutes)
      ? params.optimalSprintMinutes
      : 10;
  const sprintCap = Math.max(8, Math.min(12, rawSprintCap));
  const elapsed = Number.isFinite(params.elapsedSessionMinutes)
    ? Math.max(0, params.elapsedSessionMinutes)
    : 0;
  const sprintElapsed =
    params.minutesSinceLastBreak !== undefined &&
    Number.isFinite(params.minutesSinceLastBreak)
      ? Math.max(0, params.minutesSinceLastBreak)
      : elapsed;

  const declared = params.declaredFacts;
  const signals = declared
    ? declaredFatigueStandIns(declared)
    : {
        ikiSlowdownPct: params.ikiSlowdownPct,
        backspaceRatioPct: params.backspaceRatioPct,
        recentErrorsCount: params.recentErrorsCount,
      };
  const safeIkiSlowdown = Number.isFinite(signals.ikiSlowdownPct) ? (signals.ikiSlowdownPct as number) : 0;
  const safeBackspaceRatio = Number.isFinite(signals.backspaceRatioPct) ? (signals.backspaceRatioPct as number) : 0;
  const safeRecentErrors = Number.isFinite(signals.recentErrorsCount)
    ? Math.max(0, signals.recentErrorsCount as number)
    : 0;
  const safeEnergy = Number.isFinite(params.inferredEnergyScore)
    ? params.inferredEnergyScore
    : 0.7;

  const isMotorOrCognitiveFatigueHigh =
    safeIkiSlowdown >= 35 ||
    safeBackspaceRatio > 25 ||
    safeEnergy < ENERGY_LOW_BELOW;

  const isExecutiveReserveCollapsed =
    (isMotorOrCognitiveFatigueHigh && safeRecentErrors >= 1) ||
    (safeIkiSlowdown >= 40 && safeBackspaceRatio >= 28) ||
    safeEnergy <= ENERGY_COLLAPSED_AT_OR_BELOW;

  // 1. Disjoncteur de Soirée (Mode Atterrissage Rapide 30s — Tome 5 Décision D7.3) :
  // Si >= 20 min ET effondrement de la réserve exécutive (erreurs + fatigue motrice/énergétique)
  if (
    elapsed >= 20 &&
    !params.isFlowStateProtected &&
    isExecutiveReserveCollapsed
  ) {
    return {
      action: 'TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING',
      elapsedMinutes: elapsed,
      recommendedSprintCapMinutes: sprintCap,
      shouldSwitchToVoiceOrBricks: true,
      movementBreakProposal: null,
      fastLandingMessageChild:
        'Tu as bien travaillé ce soir. Pour la fin du devoir, je te guide étape par étape. Prends ton temps.',
      whyTraceParent: declared
        ? `🛑 [Disjoncteur de Soirée D7.3] Après ${elapsed} min de séance, mieux vaut alléger la fin du travail : ${joinFr(declaredCauses(declared, safeEnergy, 'collapse'))}. Cette proposition vient de ce qui a été déclaré pour la journée, pas de la façon de taper. La séance se termine en douceur : Précepteur aide davantage à chaque étape qui reste.`
        : `🛑 [Disjoncteur de Soirée D7.3] Après ${elapsed} min de séance, détection d’un effondrement de la réserve exécutive (ralentissement IKI +${safeIkiSlowdown}%, Backspace ${safeBackspaceRatio}%, énergie ${safeEnergy}). La séance se termine en douceur : Précepteur aide davantage à chaque étape qui reste.`,
    };
  }

  // 2. Si le Flow est actif et protégé (F5 ou hyperfocus fluide), on n'interrompt JAMAIS le sprint (Tome 5 D7.1)
  if (params.isFlowStateProtected) {
    return {
      action: 'FLOW_SANCTUARY_EXTENDED',
      elapsedMinutes: elapsed,
      recommendedSprintCapMinutes: sprintCap,
      shouldSwitchToVoiceOrBricks: false,
      movementBreakProposal: null,
      fastLandingMessageChild: null,
      whyTraceParent: `🔥 [Sanctuaire de Flow actif] Après ${elapsed} min de travail, Précepteur ne propose pas de pause, pour ne pas couper l’élan de l’enfant.`,
    };
  }

  // 3. Fin d'un Micro-Sprint (8 à 12 min) -> Pause Mouvement de 60 secondes Hors Écran (Tome 5 D7.2)
  if (sprintElapsed >= sprintCap) {
    const sprintCycleIdx =
      Math.floor(elapsed / Math.max(1, sprintCap)) %
      MOVEMENT_BREAK_CHALLENGES_60S.length;
    const breakChoice = MOVEMENT_BREAK_CHALLENGES_60S[sprintCycleIdx];
    return {
      action: 'TRIGGER_60S_MOVEMENT_BREAK',
      elapsedMinutes: elapsed,
      recommendedSprintCapMinutes: sprintCap,
      shouldSwitchToVoiceOrBricks: isMotorOrCognitiveFatigueHigh,
      movementBreakProposal: breakChoice,
      fastLandingMessageChild: null,
      whyTraceParent: `⚡ [Micro-Sprint ${sprintCap} min atteint] Au bout de ${sprintCap} min de travail, Précepteur propose de bouger une minute loin de l’écran (« ${breakChoice.title} »), puis de reprendre.`,
    };
  }

  return {
    action: 'CONTINUE_SPRINT_NOMINAL',
    elapsedMinutes: elapsed,
    recommendedSprintCapMinutes: sprintCap,
    shouldSwitchToVoiceOrBricks: isMotorOrCognitiveFatigueHigh,
    movementBreakProposal: null,
    fastLandingMessageChild: null,
    whyTraceParent: `✅ [Micro-Sprint en cours : ${sprintElapsed}/${sprintCap} min] Une pause est proposée au bout de ${sprintCap} min de travail${
      isMotorOrCognitiveFatigueHigh
        ? declared
          ? `. D’ici là, mieux vaut répondre à la voix ou avec des étiquettes (${joinFr(declaredCauses(declared, safeEnergy, 'motor'))}).`
          : '. D’ici là, mieux vaut répondre à la voix ou avec des étiquettes : la frappe ralentit ou demande plus de corrections.'
        : '.'
    }`,
  };
}

/**
 * Calcule un indice continu de fatigue du soir $K \in [0, 1]$ (utilisé par les moteurs Bayésiens et SDUI).
 */
export function computeEveningFatigueIndex(params: {
  elapsedMinutes: number;
  inferredEnergyScore: number;
  ikiSlowdownPct?: number;
  backspaceRatioPct?: number;
}): number {
  const safeElapsed = Number.isFinite(params.elapsedMinutes)
    ? Math.max(0, params.elapsedMinutes)
    : 0;
  const safeEnergy = Number.isFinite(params.inferredEnergyScore)
    ? params.inferredEnergyScore
    : 0.7;
  const safeIki =
    params.ikiSlowdownPct !== undefined && Number.isFinite(params.ikiSlowdownPct)
      ? params.ikiSlowdownPct
      : 0;
  const safeBackspace =
    params.backspaceRatioPct !== undefined &&
    Number.isFinite(params.backspaceRatioPct)
      ? params.backspaceRatioPct
      : 0;

  const timeFactor = Math.min(1, safeElapsed / 25);
  const energyDeficit = Math.min(1, Math.max(0, 1 - safeEnergy));
  const motorPenalty =
    Math.min(0.3, Math.max(0, safeIki / 150)) +
    Math.min(0.2, Math.max(0, safeBackspace / 100));
  return Number(
    Math.min(1, timeFactor * 0.35 + energyDeficit * 0.45 + motorPenalty).toFixed(
      2
    )
  );
}

