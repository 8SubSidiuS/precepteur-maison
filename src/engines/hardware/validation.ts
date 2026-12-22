import { type HardwareInputs, type HardwareProgram, type HardwareResult } from './types';

export const hardwareOk = <T>(value: T): HardwareResult<T> => ({ valid: true, value });
export const hardwareError = (code: string, message: string): HardwareResult<never> => ({ valid: false, error: { code, message } });
export function isHardwareRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}
export function hasExactHardwareKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}
export const isLedPattern = (value: unknown): value is string => typeof value === 'string' && value.length === 25 && /^[01]{25}$/.test(value);

/** Reject unknown operations and parameters instead of silently dropping them. */
export function validateHardwareProgram(value: unknown): HardwareResult<HardwareProgram> {
  if (!isHardwareRecord(value) || value.version !== 1) return hardwareError('program-version', 'Ce format de programme matériel n’est pas pris en charge.');
  switch (value.mode) {
    case 'display':
      if (!hasExactHardwareKeys(value, ['version', 'mode', 'pattern']) || !isLedPattern(value.pattern)) return hardwareError('display-pattern', 'L’affichage doit contenir exactement 25 lumières allumées ou éteintes, sans commande supplémentaire.');
      return hardwareOk({ version: 1, mode: 'display', pattern: value.pattern });
    case 'button':
      if (!hasExactHardwareKeys(value, ['version', 'mode', 'button', 'onPattern', 'offPattern']) || (value.button !== 'A' && value.button !== 'B') || !isLedPattern(value.onPattern) || !isLedPattern(value.offPattern)) return hardwareError('button-program', 'Choisis le bouton A ou B et deux dessins de 25 lumières. Les autres commandes ne sont pas prises en charge.');
      return hardwareOk({ version: 1, mode: 'button', button: value.button as 'A' | 'B', onPattern: value.onPattern, offPattern: value.offPattern });
    case 'light-threshold':
      if (!hasExactHardwareKeys(value, ['version', 'mode', 'threshold', 'onPattern', 'offPattern']) || !Number.isInteger(value.threshold) || Number(value.threshold) < 0 || Number(value.threshold) > 255 || !isLedPattern(value.onPattern) || !isLedPattern(value.offPattern)) return hardwareError('threshold-program', 'Le seuil de lumière doit être un entier de 0 à 255, avec deux dessins de 25 lumières.');
      return hardwareOk({ version: 1, mode: 'light-threshold', threshold: value.threshold as number, onPattern: value.onPattern, offPattern: value.offPattern });
    default:
      return hardwareError('unsupported-operation', 'Ce programme utilise une commande non prise en charge. Seuls l’affichage, un bouton et un seuil de lumière sont disponibles.');
  }
}

export function validateHardwareInputs(value: unknown): HardwareResult<HardwareInputs> {
  if (!isHardwareRecord(value) || !hasExactHardwareKeys(value, ['buttonA', 'buttonB', 'light']) || typeof value.buttonA !== 'boolean' || typeof value.buttonB !== 'boolean') return hardwareError('invalid-inputs', 'Indique si chaque bouton est appuyé ou relâché.');
  if (value.light !== null && (typeof value.light !== 'number' || !Number.isInteger(value.light) || value.light < 0 || value.light > 255)) return hardwareError('invalid-light', 'La lumière doit être un indice entier de 0 à 255. Une valeur inconnue reste manquante.');
  return hardwareOk({ buttonA: value.buttonA, buttonB: value.buttonB, light: value.light as number | null });
}

/** Exact canonical identity, not a cryptographic attestation or a device receipt. */
export function hardwareProgramFingerprint(program: HardwareProgram): string {
  const checked = validateHardwareProgram(program);
  if (!checked.valid) throw new Error(checked.error.message);
  return `microbit-led-v1:${JSON.stringify(checked.value)}`;
}
