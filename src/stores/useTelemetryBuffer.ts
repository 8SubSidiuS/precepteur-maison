'use client';

/**
 * [TOME 6 SECTION 3 & JALON 4] Buffer Circulaire Haute Fréquence (< 16 ms) pour Télémétrie & Vecteur 6D (useTelemetryBuffer)
 */
import { useShallow } from 'zustand/react/shallow';
import {
  usePrecepteurStore,
  type PrecepteurStoreState,
} from './usePrecepteurStore';

export const selectTelemetrySlice = (state: PrecepteurStoreState) => ({
  latestTelemetrySample: state.latestTelemetrySample,
  pointerSamplesBuffer: state.pointerSamplesBuffer,
  statementWiperXBuffer: state.statementWiperXBuffer,
  onboardingNeutralIkiMs: state.onboardingNeutralIkiMs,
  onboardingFittsOvershootRatePct: state.onboardingFittsOvershootRatePct,
  onboardingCompleted: state.onboardingCompleted,
  isOnboardingModalOpen: state.isOnboardingModalOpen,
  onboardingF1CrashTestPassed: state.onboardingF1CrashTestPassed,
  universal6DVector: state.universal6DVector,
  multiProfileToolkit: state.multiProfileToolkit,
  recordPointerMoveSample: state.recordPointerMoveSample,
  recordStatementPointerX: state.recordStatementPointerX,
  openOnboardingModal: state.openOnboardingModal,
  closeOnboardingModal: state.closeOnboardingModal,
  completeOnboardingCalibration: state.completeOnboardingCalibration,
  applyBayesian6DCalibrationObservation:
    state.applyBayesian6DCalibrationObservation,
  toggleNeuroArchetype: state.toggleNeuroArchetype,
  criticalSensorsInput: state.criticalSensorsInput,
  criticalSensorsReport: state.criticalSensorsReport,
  epistemicConfidenceIndexPct: state.epistemicConfidenceIndexPct,
  elapsedSessionMinutes: state.elapsedSessionMinutes,
  eveningFatigueDecision: state.eveningFatigueDecision,
  recordCriticalSensorObservation: state.recordCriticalSensorObservation,
  recordGlitchResolution: state.recordGlitchResolution,
  updateSessionElapsedMinutes: state.updateSessionElapsedMinutes,
});

export type TelemetryStoreSlice = ReturnType<typeof selectTelemetrySlice>;

export function useTelemetryBuffer(): TelemetryStoreSlice;
export function useTelemetryBuffer<T>(
  selector: (slice: TelemetryStoreSlice) => T
): T;
export function useTelemetryBuffer<T = TelemetryStoreSlice>(
  selector?: (slice: TelemetryStoreSlice) => T
): T {
  return usePrecepteurStore(
    useShallow((state) => {
      const slice = selectTelemetrySlice(state);
      return selector ? selector(slice) : (slice as unknown as T);
    })
  );
}

useTelemetryBuffer.getState = (): TelemetryStoreSlice =>
  selectTelemetrySlice(usePrecepteurStore.getState());
useTelemetryBuffer.setState = usePrecepteurStore.setState;
useTelemetryBuffer.subscribe = usePrecepteurStore.subscribe;

