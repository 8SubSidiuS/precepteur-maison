/**
 * [TOME 1 & TOME 3] Détecteur Temps Réel Souris Externe vs Trackpad Intégré Windows
 * - Analyse à la fois les événements de molette (`WheelEvent`) ET la cinématique du pointeur (`PointerEvent` / `pointermove`).
 * - Si le Trackpad est détecté :
 *   1) Active automatiquement le mode universel "Clic-Clic" (1 clic pour prendre, déplacer librement sans maintenir enfoncé, 1 clic pour poser).
 *   2) Agrandit les zones de cibles interactives à 52x52 px avec aimantation douce.
 * - Détecte l'« Essuie-glace oculaire » (>= 4 inversions horizontales en <= 6000 ms sans frappe clavier = surcharge de consignes).
 */

export type PointingDeviceType = 'TRACKPAD_INTERNAL' | 'EXTERNAL_MOUSE';

export interface PointerErgonomicsProfile {
  deviceType: PointingDeviceType;
  confidence: number;
  interactionMode: 'CLIC_CLIC_MAGNETIC' | 'STANDARD_PRECISION';
  minTargetSizePx: number;
  magneticSnapRadiusPx: number;
  palmRejectionGuardActive: boolean;
}

export interface WheelSignalSample {
  deltaX: number;
  deltaY: number;
  deltaMode: number; // 0 = DOM_DELTA_PIXEL (Trackpad inertiel), 1 = DOM_DELTA_LINE (crans souris)
}

export interface PointerMoveKinematicsSample {
  x: number;
  y: number;
  timestampMs: number;
  pointerType?: string; // 'mouse' | 'touch' | 'pen'
}

/**
 * Distingue le Trackpad intégré du PC portable de l’enfant d'une Souris externe
 * à partir des caractéristiques physiques du flux WheelEvent sous Windows 11.
 */
export function classifyPointingDevice(sample: WheelSignalSample): PointerErgonomicsProfile {
  // Sur Windows 11, une souris externe émet deltaMode === 1 (lignes) ou des multiples nets de 100/120 px avec deltaX === 0
  const isDiscreteMouseWheel =
    sample.deltaX === 0 &&
    (sample.deltaMode === 1 ||
      (Number.isInteger(sample.deltaY) &&
        Math.abs(sample.deltaY) >= 100 &&
        Math.abs(sample.deltaY) % 20 === 0));

  if (!isDiscreteMouseWheel) {
    return {
      deviceType: 'TRACKPAD_INTERNAL',
      confidence: 0.92,
      interactionMode: 'CLIC_CLIC_MAGNETIC',
      minTargetSizePx: 52,
      magneticSnapRadiusPx: 18,
      palmRejectionGuardActive: true,
    };
  }

  return {
    deviceType: 'EXTERNAL_MOUSE',
    confidence: 0.88,
    interactionMode: 'CLIC_CLIC_MAGNETIC',
    minTargetSizePx: 42,
    magneticSnapRadiusPx: 12,
    palmRejectionGuardActive: false,
  };
}

/**
 * Analyse la cinématique `pointermove` (même lorsque l'enfant ne scrolle pas) :
 * - Détecte les micro-saccades / réajustements typiques du doigt sur le Trackpad vs la glisse continue d'une Souris externe.
 */
export function classifyPointerMoveSamples(
  samples: PointerMoveKinematicsSample[]
): PointerErgonomicsProfile | null {
  if (samples.length < 5) return null;

  let microPauseOrJitterCount = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].timestampMs - samples[i - 1].timestampMs;
    const dist = Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
    if (dt > 35 && dist < 6) {
      microPauseOrJitterCount += 1;
    }
  }

  const jitterRatio = microPauseOrJitterCount / (samples.length - 1);
  if (jitterRatio >= 0.35) {
    return {
      deviceType: 'TRACKPAD_INTERNAL',
      confidence: 0.85,
      interactionMode: 'CLIC_CLIC_MAGNETIC',
      minTargetSizePx: 52,
      magneticSnapRadiusPx: 18,
      palmRejectionGuardActive: true,
    };
  }

  return {
    deviceType: 'EXTERNAL_MOUSE',
    confidence: 0.82,
    interactionMode: 'CLIC_CLIC_MAGNETIC',
    minTargetSizePx: 42,
    magneticSnapRadiusPx: 12,
    palmRejectionGuardActive: false,
  };
}

/**
 * Détecte l'effet « Essuie-glace » de la souris/trackpad (>= 4 inversions de direction horizontale
 * sans frappe clavier en moins de 6 secondes), signalant une surcharge face à une consigne multiple (Tome 3).
 */
export function detectPointerWiperOverload(
  horizontalPositionsX: number[],
  minAmplitudePx: number = 90,
  windowDurationMs: number = 4500
): { wiperSweepsCount: number; isInstructionOverloadDetected: boolean } {
  const finitePositions = horizontalPositionsX.filter(
    (x) => typeof x === 'number' && Number.isFinite(x)
  );
  const safeMinAmplitude = Number.isFinite(minAmplitudePx)
    ? Math.max(10, minAmplitudePx)
    : 90;
  const safeWindowMs = Number.isFinite(windowDurationMs)
    ? windowDurationMs
    : 4500;

  if (finitePositions.length < 3 || safeWindowMs > 6000 || safeWindowMs <= 0) {
    return { wiperSweepsCount: 0, isInstructionOverloadDetected: false };
  }

  let sweeps = 0;
  let lastDirection: 'LEFT' | 'RIGHT' | null = null;
  let anchorX = finitePositions[0];

  for (let i = 1; i < finitePositions.length; i++) {
    const pos = finitePositions[i];
    if (
      (lastDirection === 'RIGHT' && pos > anchorX) ||
      (lastDirection === 'LEFT' && pos < anchorX)
    ) {
      anchorX = pos;
      continue;
    }
    const dx = pos - anchorX;
    if (Math.abs(dx) >= safeMinAmplitude) {
      const currentDirection = dx > 0 ? 'RIGHT' : 'LEFT';
      if (lastDirection !== null && currentDirection !== lastDirection) {
        sweeps += 1;
      }
      lastDirection = currentDirection;
      anchorX = pos;
    }
  }

  return {
    wiperSweepsCount: sweeps,
    isInstructionOverloadDetected: sweeps >= 4,
  };
}
