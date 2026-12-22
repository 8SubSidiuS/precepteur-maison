'use client';

/**
 * [TOME 6 — ARBORESCENCE] Store modulaire de la Séance & Directive SDUI active
 * Utilise `useShallow` de Zustand v5 pour éviter les boucles de rendu et expose les pipelines Jalons 2, 3 & 4.
 */

import { useShallow } from 'zustand/react/shallow';
import {
  usePrecepteurStore,
  type PrecepteurStoreState,
} from './usePrecepteurStore';

export const selectSessionSlice = (state: PrecepteurStoreState) => ({
  learnerName: state.learnerName,
  gradeLevel: state.gradeLevel,
  passions: state.passions,
  passionDosageMode: state.passionDosageMode,
  activeWorkspaceDirective: state.clinicalVerdict.workspaceMutationDirective,
  sduiLayoutDirective: state.sduiLayoutDirective,
  baselineAutonomyTier: state.baselineAutonomyTier,
  activeAutonomyTier: state.activeAutonomyTier,
  stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
  activeIntraStepCran: state.activeIntraStepCran,
  consecutiveAuthenticWinsAtCran: state.consecutiveAuthenticWinsAtCran,
  lastAntiSpoonfeedingDecision: state.lastAntiSpoonfeedingDecision,
  directModeTonightActive: state.directModeTonightActive,
  consecutivePassionFastSkips: state.consecutivePassionFastSkips,
  elapsedSessionMinutes: state.elapsedSessionMinutes,
  eveningFatigueDecision: state.eveningFatigueDecision,
  hoveredTerm: state.hoveredTerm,
  lastAiTurnTimestampMs: state.lastAiTurnTimestampMs,
  lastRemoteTrigger: state.lastRemoteTrigger,
  remoteTriggerHistory: state.remoteTriggerHistory,
  intentionalGlitchActive: state.intentionalGlitchActive,
  ferryHoldMissions: state.ferryHoldMissions,
  activeMissionId: state.activeMissionId,
  activeStepIndex: state.activeStepIndex,
  completedStepsMap: state.completedStepsMap,
  childDraftTracesMap: state.childDraftTracesMap,
  flashValidationPassedMap: state.flashValidationPassedMap,
  activeCollegeOutputMode: state.activeCollegeOutputMode,
  visualSpanCursorIndex: state.visualSpanCursorIndex,
  includeChildDraftInPap: state.includeChildDraftInPap,
  minTargetSizePx: state.minTargetSizePx,
  autoDigitsWithoutShift: state.autoDigitsWithoutShift,
  lastAutoConvertedDigitsCount: state.lastAutoConvertedDigitsCount,
  dualTaskArbitration: state.dualTaskArbitration,
  dojoTransferDecision: state.dojoTransferDecision,
  activeGenome: state.activeGenome,
  energyCheckin: state.energyCheckin,
  postClimbingActive: state.postClimbingActive,
  hadGradedTestToday: state.hadGradedTestToday,
  situationalContextCt: state.situationalContextCt,
  clinicalVerdict: state.clinicalVerdict,
  isSessionQuarantinedOutlier: state.isSessionQuarantinedOutlier,
  isAutonomyFrozenByParent: state.isAutonomyFrozenByParent,
  knowledgeGraphNodes: state.knowledgeGraphNodes,
  knowledgeGraphEdges: state.knowledgeGraphEdges,
  addPassion: state.addPassion,
  removePassion: state.removePassion,
  setPassionDosageMode: state.setPassionDosageMode,
  setHoveredTerm: state.setHoveredTerm,
  resetAiTurnTimer: state.resetAiTurnTimer,
  triggerRemoteKey: state.triggerRemoteKey,
  clearRemoteDirective: state.clearRemoteDirective,
  toggleIntentionalGlitch: state.toggleIntentionalGlitch,
  selectMissionFromHold: state.selectMissionFromHold,
  preOnboardNewHomeworkMission: state.preOnboardNewHomeworkMission,
  completeCurrentMonoconsigneStep: state.completeCurrentMonoconsigneStep,
  goToMonoconsigneStep: state.goToMonoconsigneStep,
  resetMissionProgress: state.resetMissionProgress,
  passFlashValidation15s: state.passFlashValidation15s,
  openCollegeOutputMode: state.openCollegeOutputMode,
  advanceVisualSpanCursor: state.advanceVisualSpanCursor,
  retreatVisualSpanCursor: state.retreatVisualSpanCursor,
  resetVisualSpanCursor: state.resetVisualSpanCursor,
  setVisualSpanCursorIndex: state.setVisualSpanCursorIndex,
  toggleIncludeChildDraftInPap: state.toggleIncludeChildDraftInPap,
  setBaselineAutonomyTier: state.setBaselineAutonomyTier,
  toggleStormyEveningSafetyNet: state.toggleStormyEveningSafetyNet,
  recordFlashAndExerciseFluidityForFading:
    state.recordFlashAndExerciseFluidityForFading,
  toggleDirectModeTonight: state.toggleDirectModeTonight,
  recordPassionFastSkipUnder2s: state.recordPassionFastSkipUnder2s,
  updateSessionElapsedMinutes: state.updateSessionElapsedMinutes,
  universal6DVector: state.universal6DVector,
  multiProfileToolkit: state.multiProfileToolkit,
  toggleNeuroArchetype: state.toggleNeuroArchetype,
  criticalSensorsInput: state.criticalSensorsInput,
  criticalSensorsReport: state.criticalSensorsReport,
  epistemicConfidenceIndexPct: state.epistemicConfidenceIndexPct,
  divergentNuggetsArchive: state.divergentNuggetsArchive,
  compiledJitWidgets: state.compiledJitWidgets,
  activeJitWidgetId: state.activeJitWidgetId,
  studioPostcards: state.studioPostcards,
  highSyntacticBaselinePct: state.highSyntacticBaselinePct,
  echo20sCatalog: state.echo20sCatalog,
  echo20sResultsMap: state.echo20sResultsMap,
  recordCriticalSensorObservation: state.recordCriticalSensorObservation,
  recordGlitchResolution: state.recordGlitchResolution,
  archiveDivergentNugget: state.archiveDivergentNugget,
  coDesignNewJitWidget: state.coDesignNewJitWidget,
  selectActiveJitWidget: state.selectActiveJitWidget,
  saveStudioCreationPostcard: state.saveStudioCreationPostcard,
  submitEcho20sAnswer: state.submitEcho20sAnswer,
  addEchoes: state.addEchoes,
  recordNewEpisodicBreakthroughNode: state.recordNewEpisodicBreakthroughNode,
  toggleSessionQuarantineOutlier: state.toggleSessionQuarantineOutlier,
  toggleAutonomyFreezeByParent: state.toggleAutonomyFreezeByParent,
  incrementAutoConvertedDigits: state.incrementAutoConvertedDigits,
  recordStatementPointerX: state.recordStatementPointerX,
});

export type SessionStoreSlice = ReturnType<typeof selectSessionSlice>;

export function useSessionStore(): SessionStoreSlice;
export function useSessionStore<T>(selector: (slice: SessionStoreSlice) => T): T;
export function useSessionStore<T = SessionStoreSlice>(
  selector?: (slice: SessionStoreSlice) => T
): T {
  return usePrecepteurStore(
    useShallow((state) => {
      const slice = selectSessionSlice(state);
      return selector ? selector(slice) : (slice as unknown as T);
    })
  );
}

useSessionStore.getState = (): SessionStoreSlice =>
  selectSessionSlice(usePrecepteurStore.getState());
useSessionStore.setState = usePrecepteurStore.setState;
useSessionStore.subscribe = usePrecepteurStore.subscribe;

