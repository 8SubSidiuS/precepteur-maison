'use client';

/**
 * [TOME 6 — ARBORESCENCE] Store modulaire du Vecteur de Contexte Situationnel C(t) en cours
 * Utilise `useShallow` de Zustand v5 pour éviter les boucles de rendu.
 */

import { useShallow } from 'zustand/react/shallow';
import {
  usePrecepteurStore,
  type PrecepteurStoreState,
} from './usePrecepteurStore';

export const selectContextSlice = (state: PrecepteurStoreState) => ({
  energyCheckin: state.energyCheckin,
  postClimbingActive: state.postClimbingActive,
  hadGradedTestToday: state.hadGradedTestToday,
  situationalContextCt: state.situationalContextCt,
  latestTelemetrySample: state.latestTelemetrySample,
  clinicalVerdict: state.clinicalVerdict,
  isSessionQuarantinedOutlier: state.isSessionQuarantinedOutlier,
  sduiLayoutDirective: state.sduiLayoutDirective,
  baselineAutonomyTier: state.baselineAutonomyTier,
  activeAutonomyTier: state.activeAutonomyTier,
  stormyEveningSafetyNetActive: state.stormyEveningSafetyNetActive,
  setBaselineAutonomyTier: state.setBaselineAutonomyTier,
  toggleStormyEveningSafetyNet: state.toggleStormyEveningSafetyNet,
  setEnergyCheckin: state.setEnergyCheckin,
  togglePostClimbing: state.togglePostClimbing,
  toggleHadGradedTestToday: state.toggleHadGradedTestToday,
  simulateClinicalContextScenario: state.simulateClinicalContextScenario,
  rectifyContextAsFresh: state.rectifyContextAsFresh,
  toggleSessionQuarantineOutlier: state.toggleSessionQuarantineOutlier,
  activeGenome: state.activeGenome,
  genomeHistory: state.genomeHistory,
  lastQuarantineNotice: state.lastQuarantineNotice,
  knowledgeGraphNodes: state.knowledgeGraphNodes,
  knowledgeGraphEdges: state.knowledgeGraphEdges,
  gradedExamCopies: state.gradedExamCopies,
  horizonExams: state.horizonExams,
  echo20sCatalog: state.echo20sCatalog,
  echo20sResultsMap: state.echo20sResultsMap,
  isAutonomyFrozenByParent: state.isAutonomyFrozenByParent,
  lastNightlyDreamReport: state.lastNightlyDreamReport,
  toolingGapRfcs: state.toolingGapRfcs,
  recordNewEpisodicBreakthroughNode: state.recordNewEpisodicBreakthroughNode,
  addGradedExamCopy: state.addGradedExamCopy,
  addHorizonExam: state.addHorizonExam,
  toggleHorizonStopover: state.toggleHorizonStopover,
  submitEcho20sAnswer: state.submitEcho20sAnswer,
  addEchoes: state.addEchoes,
  toggleAutonomyFreezeByParent: state.toggleAutonomyFreezeByParent,
  runNightlyConsolidationDream: state.runNightlyConsolidationDream,
  runFullNightlyDreamPipeline: state.runFullNightlyDreamPipeline,
  rollbackGenomeToVersion: state.rollbackGenomeToVersion,
  updateToolingGapRfcStatus: state.updateToolingGapRfcStatus,
  submitToolingGapClusterRfc: state.submitToolingGapClusterRfc,
});

export type ContextStoreSlice = ReturnType<typeof selectContextSlice>;

export function useContextStore(): ContextStoreSlice;
export function useContextStore<T>(
  selector: (slice: ContextStoreSlice) => T
): T;
export function useContextStore<T = ContextStoreSlice>(
  selector?: (slice: ContextStoreSlice) => T
): T {
  return usePrecepteurStore(
    useShallow((state) => {
      const slice = selectContextSlice(state);
      return selector ? selector(slice) : (slice as unknown as T);
    })
  );
}

useContextStore.getState = (): ContextStoreSlice =>
  selectContextSlice(usePrecepteurStore.getState());
useContextStore.setState = usePrecepteurStore.setState;
useContextStore.subscribe = usePrecepteurStore.subscribe;

