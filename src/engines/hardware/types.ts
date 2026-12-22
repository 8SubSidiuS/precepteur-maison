/** Only the on-board display, buttons and ambient light sensor are supported. */
export const HARDWARE_ENGINE_VERSION = 'microbit-led-v1' as const;
export const HARDWARE_COMPILER_VERSION = 'makecode-led-v1' as const;
export const HARDWARE_TARGET = 'microbit-v2' as const;
/** Minimum pause between readings, not a guaranteed real-time sampling period. */
export const HARDWARE_TICK_MS = 100 as const;
export const HARDWARE_LIGHT = { min: 0, max: 255, unit: 'indice relatif (0–255)' } as const;
export type LedPattern = string;
export type HardwareProgram =
  | { version: 1; mode: 'display'; pattern: LedPattern }
  | { version: 1; mode: 'button'; button: 'A' | 'B'; onPattern: LedPattern; offPattern: LedPattern }
  | { version: 1; mode: 'light-threshold'; threshold: number; onPattern: LedPattern; offPattern: LedPattern };
export type HardwareInputs = { buttonA: boolean; buttonB: boolean; light: number | null };
export type HardwareError = { code: string; message: string };
export type HardwareResult<T> = { valid: true; value: T } | { valid: false; error: HardwareError };
export type HardwareSimulation = {
  engineVersion: typeof HARDWARE_ENGINE_VERSION;
  programFingerprint: string;
  inputs: HardwareInputs;
  pattern: LedPattern;
  /** null means that this display-only program has no condition. */
  condition: boolean | null;
};
export type MakeCodeFiles = { 'main.ts': string; 'pxt.json': string };
export type GeneratedHardwareSource = {
  compilerVersion: typeof HARDWARE_COMPILER_VERSION;
  target: typeof HARDWARE_TARGET;
  programFingerprint: string;
  files: MakeCodeFiles;
};
