/**
 * [TOME 7 §4.1.A & TOME 3 §1.4]
 * Moteur de Poste Polymorphe Temps Réel (AI-Driven Server-Driven UI / `WorkspaceLayoutDirective`) :
 * Reconfigure dynamiquement l'interface de l’enfant en moins de 50 ms sur 3 axes :
 * 1. Mutation Motrice Automatique : si Z_contextuel(Backspace_Voisinage) > +1.8 ou fatigue post-escalade,
 *    transforme les champs de saisie en Briques Magnétiques Cliquables + canal vocal Push-to-Talk.
 * 2. Mutation Visuo-Spatiale Automatique : si le capteur d'essuie-glace souris détecte une errance visuelle,
 *    active la Loupe Cognitive Dynamique (estompage 80% d'opacité + espacement inter-lignes +25%).
 * 3. Mutation de Densité Informationnelle : si l'énergie descend en Mode Bivouac, masque la barre latérale
 *    pour un affichage Mono-Focus Zen (1 seule micro-étape visible à la fois).
 */

import {
  WorkspaceLayoutDirectiveSchema,
  type WorkspaceLayoutDirective,
} from '@/ai/schemas/sdui.schema';
import type { SituationalContextVectorCt } from './context-vector-ct';
import { measuredValue, type ContextualSenseMakingVerdict } from './contextual-zscore';

export interface PolymorphicSduiComputationInput {
  contextVectorCt: SituationalContextVectorCt;
  clinicalVerdict: ContextualSenseMakingVerdict;
  /** Les mesures de la séance sont facultatives : absentes, elles ne sont ni comptées ni écrites (voir `TelemetryObservationSample`). */
  backspaceMotorNeighborCount?: number;
  backspaceRatioPct?: number;
  ikiSlowdownPct?: number;
  /**
   * Les motifs, en clair, d'une fatigue de saisie qui ne vient pas d'une mesure du clavier (« après le sport », « 28 minutes de
   * travail », « exercice laborieux »). Elle allège la saisie comme une fatigue mesurée (mêmes seuils d'activation), mais la phrase du
   * parent écrit ces motifs au lieu d'un « Backspace 28 %, IKI +38 % » que personne n'a relevé.
   */
  declaredWrittenFatigueReasons?: string[];
  pointerWiperSweeps?: number;
  overshootRatePct?: number;
  /** Le parent demande des cibles plus grandes indépendamment du résultat de pointage. */
  declaredInputSupport?: boolean;
  functionalReadingSpeedWpm?: number;
  /**
   * L'aide « Lecture accompagnée » est cochée par le parent : l'écran se règle comme pour une lecture sous 90 mots par minute, sans que
   * la vitesse de lecture (qu'aucun écran ne chronomètre) soit un chiffre de la phrase.
   */
  declaredDecodingSupport?: boolean;
  activeRemoteKeyOverride?: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | null;
  stormyEveningSafetyNetActive?: boolean;
  activeAutonomyTier?: 1 | 2 | 3 | 4;
}

/**
 * Calcule le Z-Score contextuel des fautes de voisinage clavier AZERTY :
 * Z_contextuel(Backspace_Voisinage) = (count - mu) / sigma
 */
export function computeNeighborBackspaceContextualZScore(
  backspaceMotorNeighborCount: number,
  ct: SituationalContextVectorCt
): number {
  const safeCount = Number.isFinite(backspaceMotorNeighborCount)
    ? Math.max(0, backspaceMotorNeighborCount)
    : 0;
  const safeSeds = Number.isFinite(ct?.schoolExecutiveDebtSeds)
    ? Math.max(0, ct.schoolExecutiveDebtSeds)
    : 0;
  const hardwareBase = ct?.inputHardware === 'TRACKPAD_INTERNAL' ? 1.4 : 1.1;
  const baselineMean = hardwareBase + safeSeds * 0.25;
  const baselineStd = 1.25;
  return Number(((safeCount - baselineMean) / baselineStd).toFixed(2));
}

/**
 * Génère et valide par schéma Zod le descripteur `WorkspaceLayoutDirective` qui mute le poste de travail à chaud.
 */
export function computePolymorphicWorkspaceDirective(
  input: PolymorphicSduiComputationInput
): WorkspaceLayoutDirective {
  const { contextVectorCt: ct, clinicalVerdict } = input;
  // Sans compte de fautes de voisinage mesuré, pas de Z-score (0 : neutre, jamais écrit dans une phrase).
  const measuredNeighbors = measuredValue(input.backspaceMotorNeighborCount);
  const measuredWipers = measuredValue(input.pointerWiperSweeps);
  const neighborZScore =
    measuredNeighbors === null ? 0 : computeNeighborBackspaceContextualZScore(measuredNeighbors, ct);

  const measuredBackspacePct = measuredValue(input.backspaceRatioPct);
  const measuredIkiSlowdown = measuredValue(input.ikiSlowdownPct);
  const backspacePct = measuredBackspacePct ?? 0;
  const ikiSlowdown = measuredIkiSlowdown ?? 0;
  const overshootPct =
    input.overshootRatePct !== undefined && Number.isFinite(input.overshootRatePct)
      ? input.overshootRatePct
      : 0;
  const readingWpm =
    input.functionalReadingSpeedWpm !== undefined &&
    Number.isFinite(input.functionalReadingSpeedWpm)
      ? input.functionalReadingSpeedWpm
      : 105;
  const isSlowReading = readingWpm < 90 || Boolean(input.declaredDecodingSupport);

  const activeMutationsList: string[] = [];
  const isFlowSanctuaryF5 = input.activeRemoteKeyOverride === 'F5';

  // --- CAS PRIORITAIRE : SANCTUAIRE DE FLOW F5 (« 🔥 Laisse-moi finir seul ! ») ---
  if (isFlowSanctuaryF5) {
    activeMutationsList.push(
      'Sanctuaire de Flow F5 (« 🔥 Laisse-moi finir seul ! ») : les aides ne s’ouvrent plus toutes seules et l’écran est plus calme'
    );
    const f5Candidate: WorkspaceLayoutDirective = {
      directiveId: `sdui-f5-${Date.now()}`,
      generatedAtUtc: new Date().toISOString(),
      motorInputMode: 'HYBRID_KEYBOARD_NOMINAL',
      enablePushToTalkAuto: false,
      showMagneticWordBricks: false,
      prePriming50PctActive: false,
      targetHitboxScale: ct.inputHardware === 'TRACKPAD_INTERNAL' ? 1.25 : 1.0,
      showNumericShortcuts123: false,
      visualFocusMode: 'STANDARD_CALM_BUBBLE',
      backdropDimOpacity: 0,
      lineHeightMultiplier: 1.0,
      letterSpacingEm: 0,
      highlightPivotWordsBold: false,
      enableReadingRulerOverlay: false,
      densityLayoutMode: 'MONO_FOCUS_ZEN',
      hideSecondarySidebars: true,
      maxVisibleActionVerbs: 1,
      neighborBackspaceContextualZScore: neighborZScore,
      activeMutationsList,
      whyTraceChildBanner: '🔥 Sanctuaire de Flow actif : je me tais et je te laisse finir à ton rythme !',
      whyTraceParentAudit: `🔥 [SDUI Sanctuaire de Flow F5] Aucune aide ne s’ouvre toute seule, pour laisser l’enfant finir sans être interrompu.`,
    };
    return WorkspaceLayoutDirectiveSchema.parse(f5Candidate);
  }

  // --- AXE 1 : MUTATION MOTRICE AUTOMATIQUE ---
  const isMotorFatigueDetected =
    neighborZScore > 1.8 ||
    clinicalVerdict.diagnosisType === 'CAS_A_FATIGUE_MOTRICE_POST_ESCALADE' ||
    clinicalVerdict.workspaceMutationDirective === 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS' ||
    input.activeRemoteKeyOverride === 'F4';

  const declaredWrittenReasons = (input.declaredWrittenFatigueReasons ?? []).filter(
    (reason) => typeof reason === 'string' && reason.trim() !== ''
  );
  const isModerateWrittenFatigue = backspacePct > 25 || ikiSlowdown > 35 || declaredWrittenReasons.length > 0;

  let motorInputMode: WorkspaceLayoutDirective['motorInputMode'] = 'HYBRID_KEYBOARD_NOMINAL';
  let enablePushToTalkAuto = false;
  let showMagneticWordBricks = false;

  if (input.activeRemoteKeyOverride === 'F4') {
    motorInputMode = 'CAPTAIN_100_PCT_CLICK_VOICE';
    enablePushToTalkAuto = true;
    showMagneticWordBricks = true;
    activeMutationsList.push(
      'Mutation Motrice F4 : la réponse se donne à la voix ou avec des étiquettes à toucher, sans clavier'
    );
  } else if (isMotorFatigueDetected) {
    motorInputMode = 'VOICE_AND_MAGNETIC_BRICKS';
    enablePushToTalkAuto = true;
    showMagneticWordBricks = true;
    // L'écart de voisinage n'est écrit que s'il a été calculé sur des fautes comptées ET qu'il passe vraiment le seuil. Sans cela (le
    // sport déclaré suffit à alléger la saisie), « Z_voisinage = +0 > +1,8 » serait un écart inventé, faux deux fois.
    activeMutationsList.push(
      measuredNeighbors !== null && neighborZScore > 1.8
        ? `Mutation Motrice Auto (Z_voisinage = ${neighborZScore >= 0 ? '+' : ''}${neighborZScore} > +1,8) : Champs transformés en Briques Magnétiques Cliquables + Push-to-Talk`
        : `Mutation Motrice Auto (${
            measuredNeighbors === null ? 'après une activité sportive, aucune frappe mesurée' : 'mains fatiguées, d’après le contexte'
          }) : la réponse se donne avec des étiquettes à toucher, ou à la voix`
    );
  } else if (isModerateWrittenFatigue) {
    motorInputMode = 'TELEGRAPH_KEYWORDS_ASSISTED';
    enablePushToTalkAuto = true;
    showMagneticWordBricks = true;
    // Seules les mesures reçues sont écrites : « Backspace 0 % » n'est pas une mesure quand on n'a rien relevé. Une fatigue déclarée
    // dit son motif à la place.
    const figures = [
      measuredBackspacePct === null ? null : `Backspace ${backspacePct}%`,
      measuredIkiSlowdown === null ? null : `IKI +${ikiSlowdown}%`,
      ...declaredWrittenReasons,
    ].filter((part): part is string => part !== null);
    activeMutationsList.push(
      `Mutation Télégraphe Proactive${figures.length > 0 ? ` (${figures.join(', ')})` : ''} : Saisie abrégée 3 mots + Briques activées`
    );
  }

  // Cibles élargies (+40 % sur la taille de base) sur demande ou si le dépassement dépasse 20 %.
  const enlargedTargets = Boolean(input.declaredInputSupport) || overshootPct > 20;
  const needsEnlargedTargets = enlargedTargets || ct.inputHardware === 'TRACKPAD_INTERNAL';
  const targetHitboxScale = enlargedTargets ? 1.4 : needsEnlargedTargets ? 1.25 : 1.0;
  if (enlargedTargets) {
    activeMutationsList.push(
      `Mutation Loi de Fitts (${
        input.declaredInputSupport ? 'aide Saisie allégée cochée' : `Overshoot ${overshootPct}% > 20%`
      }) : les boutons sont 40 % plus grands, et les touches 1, 2 et 3 du clavier choisissent une étiquette`
    );
  }

  // --- AXE 2 : MUTATION VISUO-SPATIALE AUTOMATIQUE (LOUPE COGNITIVE DYNAMIQUE) ---
  const isVisualErranceDetected =
    (measuredWipers ?? 0) >= 4 ||
    clinicalVerdict.diagnosisType === 'CAS_C_SURCHARGE_VISUO_SPATIALE_FICHE_PROF' ||
    clinicalVerdict.workspaceMutationDirective === 'MUTATE_TO_VISUAL_ISOLATION_LOUPE' ||
    ct.extrinsicDocumentLoadTcli >= 0.72;

  let visualFocusMode: WorkspaceLayoutDirective['visualFocusMode'] = 'STANDARD_CALM_BUBBLE';
  let backdropDimOpacity = 0;
  let lineHeightMultiplier = 1.0;
  let letterSpacingEm = 0;
  let enableReadingRulerOverlay = false;

  if (isVisualErranceDetected) {
    visualFocusMode = 'COGNITIVE_LOUPE_SPOTLIGHT';
    backdropDimOpacity = 0.8; // Estompage à 80 % d'opacité hors phrase active (Tome 7 §4.1.A)
    lineHeightMultiplier = 1.25; // +25 % d'espacement inter-lignes (Tome 7 §4.1.A)
    letterSpacingEm = 0.03;
    enableReadingRulerOverlay = true;
    activeMutationsList.push(
      `Mutation Visuo-Spatiale Auto (${measuredWipers === null ? '' : `${measuredWipers} balayages essuie-glace, `}TCLI ${ct.extrinsicDocumentLoadTcli}) : Loupe sur la phrase en cours, le reste du texte est estompé et les lignes sont plus espacées`
    );
  } else if (isSlowReading || input.activeRemoteKeyOverride === 'F2') {
    visualFocusMode = 'BICOLOR_ACTION_HIGHLIGHT';
    lineHeightMultiplier = 1.25;
    letterSpacingEm = 0.04;
    enableReadingRulerOverlay = true;
    if (input.activeRemoteKeyOverride === 'F2') {
      activeMutationsList.push(
        'Mutation Télécommande F2 (« 🔄 Dis-le autrement ») : les verbes et les données sont en couleur, les lignes sont plus espacées et les mots-clés sont en gras'
      );
    } else {
      activeMutationsList.push(
        input.declaredDecodingSupport && !(readingWpm < 90)
          ? 'Mutation Décodage Lecture (aide Lecture accompagnée cochée) : les lignes sont plus espacées et les mots-clés sont en gras'
          : `Mutation Décodage Lecture (${readingWpm} mots/min < 90) : Interligne +25 %, règle de lecture suivie et mots-pivots en gras`
      );
    }
  }

  // --- AXE 3 : MUTATION DE DENSITÉ INFORMATIONNELLE (MONO-FOCUS ZEN) ---
  const isBivouacLowEnergy =
    ct.energyCheckin === 'BIVOUAC_LOW' ||
    ct.inferredEnergyScore < 0.45 ||
    clinicalVerdict.diagnosisType === 'CAS_B_DETTE_EXECUTIVE_SCOLAIRE_BIVOUAC' ||
    clinicalVerdict.workspaceMutationDirective === 'MUTATE_TO_BIVOUAC_LOW_CONSUMPTION' ||
    Boolean(input.stormyEveningSafetyNetActive) ||
    input.activeRemoteKeyOverride === 'F1';

  let densityLayoutMode: WorkspaceLayoutDirective['densityLayoutMode'] =
    'FULL_COCKPIT_BALANCED';
  let hideSecondarySidebars = false;

  if (isBivouacLowEnergy) {
    densityLayoutMode = 'MONO_FOCUS_ZEN';
    hideSecondarySidebars = true;
    showMagneticWordBricks = true;
    activeMutationsList.push(
      input.stormyEveningSafetyNetActive
        ? 'Mutation Filet de Sécurité « Soirée Houleuse » : une seule étape à l’écran, des étiquettes à toucher et un début de réponse'
        : input.activeRemoteKeyOverride === 'F1'
          ? 'Mutation Télécommande F1 (« ✂️ Trop long ! ») : la consigne tient en une ligne, et une seule étape s’affiche'
          : 'Mutation Densité Bivouac : une seule étape s’affiche à la fois'
    );
  } else if (isMotorFatigueDetected || isVisualErranceDetected) {
    densityLayoutMode = 'COMPACT_GUIDED_CORDÉE';
  }

  if (input.activeRemoteKeyOverride === 'F3') {
    activeMutationsList.push(
      'Mutation Télécommande F3 (« 🧗‍♀️ 1re dégaine ») : un début de réponse est proposé'
    );
  } else if (input.activeRemoteKeyOverride === 'F6') {
    activeMutationsList.push(
      'Mutation Télécommande F6 (« 🚨 Détective d’Aberration ») : l’enfant a signalé un mot ou un résultat étrange, à vérifier'
    );
  }

  const whyTraceChildBanner =
    activeMutationsList.length > 0
      ? clinicalVerdict.whyTraceChild
      : '🧭 Poste de travail ajusté à ton rythme : cap dégagé !';

  const whyTraceParentAudit =
    activeMutationsList.length > 0
      ? `⚡ [SDUI Polymorphe Actif] ${activeMutationsList.join(' | ')}`
      : '✅ [SDUI Nominal] Aucune déformation d’interface requise (fluidité motrice, visuelle et énergétique nominale).';

  const tierAllowsAutoPriming = (input.activeAutonomyTier ?? 1) <= 2;

  const prePriming50PctActive =
    isBivouacLowEnergy ||
    isMotorFatigueDetected ||
    input.activeRemoteKeyOverride === 'F3' ||
    (tierAllowsAutoPriming && ct.inferredEnergyScore <= 0.85);

  const highlightPivotWordsBold =
    isVisualErranceDetected ||
    isSlowReading ||
    input.activeRemoteKeyOverride === 'F2' ||
    ct.extrinsicDocumentLoadTcli >= 0.45;

  const maxVisibleActionVerbs =
    isBivouacLowEnergy || isVisualErranceDetected ? 1 : 2;

  const candidate: WorkspaceLayoutDirective = {
    directiveId: `sdui-${Date.now()}`,
    generatedAtUtc: new Date().toISOString(),
    motorInputMode,
    enablePushToTalkAuto,
    showMagneticWordBricks,
    prePriming50PctActive,
    targetHitboxScale,
    showNumericShortcuts123: needsEnlargedTargets || showMagneticWordBricks,
    visualFocusMode,
    backdropDimOpacity,
    lineHeightMultiplier,
    letterSpacingEm,
    highlightPivotWordsBold,
    enableReadingRulerOverlay,
    densityLayoutMode,
    hideSecondarySidebars,
    maxVisibleActionVerbs,
    neighborBackspaceContextualZScore: neighborZScore,
    activeMutationsList,
    whyTraceChildBanner,
    whyTraceParentAudit,
  };

  return WorkspaceLayoutDirectiveSchema.parse(candidate);
}
