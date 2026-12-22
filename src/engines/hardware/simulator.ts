import { HARDWARE_ENGINE_VERSION, type HardwareResult, type HardwareSimulation } from './types';
import { hardwareError, hardwareOk, hardwareProgramFingerprint, validateHardwareInputs, validateHardwareProgram } from './validation';

/** One deterministic observation of explicitly supplied simulated inputs. */
export function simulateHardware(program: unknown, inputs: unknown): HardwareResult<HardwareSimulation> {
  const checkedProgram = validateHardwareProgram(program);
  if (!checkedProgram.valid) return checkedProgram;
  const checkedInputs = validateHardwareInputs(inputs);
  if (!checkedInputs.valid) return checkedInputs;
  const value = checkedProgram.value, readings = checkedInputs.value;
  let pattern: string, condition: boolean | null = null;
  if (value.mode === 'display') pattern = value.pattern;
  else {
    if (value.mode === 'button') condition = value.button === 'A' ? readings.buttonA : readings.buttonB;
    else {
      if (readings.light === null) return hardwareError('missing-light', 'Il manque une mesure de lumière : choisis d’abord un éclairage (de 0 à 255) pour voir quel dessin s’allume.');
      condition = readings.light >= value.threshold;
    }
    pattern = condition ? value.onPattern : value.offPattern;
  }
  return hardwareOk({ engineVersion: HARDWARE_ENGINE_VERSION, programFingerprint: hardwareProgramFingerprint(value), inputs: readings, pattern, condition });
}
