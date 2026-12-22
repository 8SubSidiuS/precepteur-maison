'use client';

/**
 * [TOME 6 — ARBORESCENCE] Store modulaire de l'État du Périphérique Actif (Trackpad vs Souris, Clavier AZERTY)
 * Utilise `useShallow` de Zustand v5 pour éviter les boucles de rendu.
 */

import { useShallow } from 'zustand/react/shallow';
import {
  usePrecepteurStore,
  type PrecepteurStoreState,
} from './usePrecepteurStore';

export const selectHardwareSlice = (state: PrecepteurStoreState) => ({
  pointingDevice: state.pointingDevice,
  clickClickMagneticMode: state.clickClickMagneticMode,
  minTargetSizePx: state.minTargetSizePx,
  autoDigitsWithoutShift: state.autoDigitsWithoutShift,
  lastAutoConvertedDigitsCount: state.lastAutoConvertedDigitsCount,
  dualTaskArbitration: state.dualTaskArbitration,
  unlockedDojoLevels: state.unlockedDojoLevels,
  completedDojoSkills: state.completedDojoSkills,
  dojoTransferDecision: state.dojoTransferDecision,
  cartableFiles: state.cartableFiles,
  pointerSamplesBuffer: state.pointerSamplesBuffer,
  statementWiperXBuffer: state.statementWiperXBuffer,
  detectHardwareFromWheel: state.detectHardwareFromWheel,
  recordPointerMoveSample: state.recordPointerMoveSample,
  recordStatementPointerX: state.recordStatementPointerX,
  setPointingDeviceManual: state.setPointingDeviceManual,
  incrementAutoConvertedDigits: state.incrementAutoConvertedDigits,
  completeDojoSubSkill: state.completeDojoSubSkill,
  unlockDojoLevel: state.unlockDojoLevel,
  fileDocumentInBridgeCartable: state.fileDocumentInBridgeCartable,
});

export type HardwareStoreSlice = ReturnType<typeof selectHardwareSlice>;

export function useHardwareStore(): HardwareStoreSlice;
export function useHardwareStore<T>(
  selector: (slice: HardwareStoreSlice) => T
): T;
export function useHardwareStore<T = HardwareStoreSlice>(
  selector?: (slice: HardwareStoreSlice) => T
): T {
  return usePrecepteurStore(
    useShallow((state) => {
      const slice = selectHardwareSlice(state);
      return selector ? selector(slice) : (slice as unknown as T);
    })
  );
}

useHardwareStore.getState = (): HardwareStoreSlice =>
  selectHardwareSlice(usePrecepteurStore.getState());
useHardwareStore.setState = usePrecepteurStore.setState;
useHardwareStore.subscribe = usePrecepteurStore.subscribe;

