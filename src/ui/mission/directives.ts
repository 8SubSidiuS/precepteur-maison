'use client';

/**
 * Lit les sources qui adaptent l'écran en direct et les résume en indicateurs simples :
 * - la télécommande (F1 à F6, `lastRemoteTrigger`) ;
 * - le verdict contextuel (fatigue des doigts, loupe…) ;
 * - la directive d'espace de travail (taille des cibles, raccourcis, interlignage…) ;
 * - le cran pédagogique, uniquement lorsque son sens est connu.
 */

import { useMemo } from 'react';
import type { IntraStepScaffoldingCran } from '@/engines/scaffolding-6e/fading-4-stages';
import { isComfortNeedEnabled } from '@/engines/telemetry-n1/universal-vector-6d';
import { CURRENT_CRAN_SEMANTICS } from '@/stores/cranSemantics';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';

export interface StepDirectives {
  /** Intensité pédagogique connue. Absente/nulle : conserver le comportement historique, sans le réinterpréter. */
  pedagogicalCran?: IntraStepScaffoldingCran | null;
  /** F1 « Trop de blabla » : consigne réduite à 1 ligne. */
  compressed: boolean;
  /** F2 « Change d’angle » : schéma visuel. */
  visualSchema: boolean;
  /** F3 « Lance-moi » : amorce + duel A/B en 1 clic. */
  duel: boolean;
  /** F4 « Ma main fatigue » : voix + étiquettes seulement, le champ clavier est masqué. */
  voiceBricksOnly: boolean;
  /** F5 « Laisse-moi gérer » : aucune bulle, aucune aide proactive. */
  sanctuary: boolean;
  /** Fatigue des doigts détectée : étiquettes et voix d'abord, le clavier reste accessible. */
  voiceFirst: boolean;
  /** Mode calme : on retire le secondaire (accroche, À vue de nez). */
  zen: boolean;
  /** Obstacle repéré sur la notion : un coup de pouce est ouvert d'emblée. */
  metaphor: boolean;
  /** Loupe : tout s'estompe sauf l'étape en cours. */
  spotlight: boolean;
  dimOpacity: number;
  /** Plan B : amorce plus longue, étiquettes, consigne courte. */
  planB: boolean;
  /** Hauteur minimale des cibles cliquables (px), taille de base × échelle de la directive. */
  hitboxPx: number;
  showShortcuts: boolean;
  lineHeight: number;
  letterSpacingEm: number;
  boldData: boolean;
  /** Choix de confort du parent, appliqués à l’interface du devoir. */
  literalPhrasing?: boolean;
  predictableTimeline?: boolean;
  calmPresentation?: boolean;
}

type State = ReturnType<typeof usePrecepteurStore.getState>;
/** Same real store inputs for rendering and synchronous source checks; no authority. */
export function stepSourceMode(input: {
  remote: NonNullable<State['lastRemoteTrigger']>['uiMutationDirective'] | null;
  verdict: State['clinicalVerdict']['workspaceMutationDirective'];
  energy: State['energyCheckin']; postClimbing: boolean; stormy: boolean;
  motorInputMode: State['sduiLayoutDirective']['motorInputMode'];
}) {
  const { remote, verdict, energy, postClimbing, stormy, motorInputMode } = input;
  const compressed = remote === 'COMPRESS_TEXT_1_LINE';
  return { compressed, planB: energy === 'BIVOUAC_LOW' || postClimbing || stormy || compressed
    || remote === 'ENABLE_VOICE_AND_CLICK_BRICKS' || motorInputMode === 'CAPTAIN_100_PCT_CLICK_VOICE'
    || verdict === 'MUTATE_TO_BIVOUAC_LOW_CONSUMPTION' };
}

export function useStepDirectives(): StepDirectives {
  const remote = usePrecepteurStore((s) => s.lastRemoteTrigger?.uiMutationDirective ?? null);
  const verdict = usePrecepteurStore((s) => s.clinicalVerdict.workspaceMutationDirective);
  const sdui = usePrecepteurStore((s) => s.sduiLayoutDirective);
  const energy = usePrecepteurStore((s) => s.energyCheckin);
  const postClimbing = usePrecepteurStore((s) => s.postClimbingActive);
  const stormy = usePrecepteurStore((s) => s.stormyEveningSafetyNetActive);
  const minTargetPx = usePrecepteurStore((s) => s.minTargetSizePx);
  const cran = usePrecepteurStore((s) => s.activeIntraStepCran);
  const cranSemantics = usePrecepteurStore((s) => s.cranSemantics);
  const toolkit = usePrecepteurStore((s) => s.multiProfileToolkit);

  return useMemo(() => {
    const { compressed, planB } = stepSourceMode({ remote, verdict, energy, postClimbing, stormy, motorInputMode: sdui.motorInputMode });
    const voiceBricksOnly =
      remote === 'ENABLE_VOICE_AND_CLICK_BRICKS' || sdui.motorInputMode === 'CAPTAIN_100_PCT_CLICK_VOICE';
    const voiceFirst =
      !voiceBricksOnly &&
      (verdict === 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS' || sdui.motorInputMode === 'VOICE_AND_MAGNETIC_BRICKS');
    const duel = remote === 'PREFILL_50_PERCENT_AND_DUEL';
    const spotlight =
      verdict === 'MUTATE_TO_VISUAL_ISOLATION_LOUPE' || sdui.visualFocusMode === 'COGNITIVE_LOUPE_SPOTLIGHT';
    const predictability = isComfortNeedEnabled(toolkit, 'DEROULE_PREVISIBLE') &&
      !toolkit.pendingConfirmation.includes('DEROULE_PREVISIBLE');
    return {
      pedagogicalCran: cranSemantics === CURRENT_CRAN_SEMANTICS ? cran : null,
      compressed,
      visualSchema: remote === 'SWITCH_TO_VISUAL_SCHEMA',
      duel,
      voiceBricksOnly,
      sanctuary: remote === 'ENGAGE_FLOW_SANCTUARY',
      voiceFirst,
      zen: sdui.densityLayoutMode === 'MONO_FOCUS_ZEN',
      metaphor: verdict === 'ACTIVATE_CONCEPTUAL_METAPHOR_SCAFFOLD',
      spotlight,
      dimOpacity: spotlight ? Math.max(sdui.backdropDimOpacity, 0.5) : 0,
      planB,
      hitboxPx: Math.round(minTargetPx * sdui.targetHitboxScale),
      showShortcuts: sdui.showNumericShortcuts123 || voiceFirst || voiceBricksOnly || duel,
      lineHeight: sdui.lineHeightMultiplier,
      letterSpacingEm: sdui.letterSpacingEm,
      boldData: sdui.highlightPivotWordsBold,
      literalPhrasing: predictability && toolkit.predictabilitySupport.strictLiteralPhrasing,
      predictableTimeline: predictability && toolkit.predictabilitySupport.predictableStepTimeline,
      calmPresentation: predictability && toolkit.predictabilitySupport.maximalSensorySobriety,
    };
  }, [remote, verdict, sdui, energy, postClimbing, stormy, minTargetPx, cran, cranSemantics, toolkit]);
}
