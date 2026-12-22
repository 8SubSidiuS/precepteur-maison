import { HARDWARE_COMPILER_VERSION, HARDWARE_TARGET, HARDWARE_TICK_MS, type GeneratedHardwareSource, type HardwareResult } from './types';
import { hardwareOk, hardwareProgramFingerprint, validateHardwareProgram } from './validation';

function draw(pattern: string, indentation: string): string[] {
  return [...pattern].map((bit, index) => `${indentation}led.${bit === '1' ? 'plot' : 'unplot'}(${index % 5}, ${Math.floor(index / 5)})`);
}

/** Builds only fixed MakeCode statements; no supplied strings become executable code. */
export function generateHardwareSource(program: unknown): HardwareResult<GeneratedHardwareSource> {
  const checked = validateHardwareProgram(program);
  if (!checked.valid) return checked;
  const value = checked.value;
  const lines = [
    '// Précepteur — micro:bit V2, affichage autonome.',
    '// Le navigateur ne pilote pas les lumières pendant cette exécution.',
  ];
  if (value.mode === 'light-threshold') lines.push(
    '// La première lecture initialise le capteur ; son zéro est écarté.',
    'input.lightLevel()',
    `basic.pause(${HARDWARE_TICK_MS})`,
  );
  lines.push('basic.forever(function () {');
  if (value.mode === 'display') lines.push(...draw(value.pattern, '    '));
  else {
    lines.push(value.mode === 'button'
      ? `    let condition = input.buttonIsPressed(Button.${value.button})`
      : `    let light = input.lightLevel()\n    serial.writeValue("lumiere", light)\n    let condition = light >= ${value.threshold}`);
    lines.push('    if (condition) {', ...draw(value.onPattern, '        '), '    } else {', ...draw(value.offPattern, '        '), '    }');
  }
  lines.push(`    basic.pause(${HARDWARE_TICK_MS})`, '})', '');
  return hardwareOk({
    compilerVersion: HARDWARE_COMPILER_VERSION,
    target: HARDWARE_TARGET,
    programFingerprint: hardwareProgramFingerprint(value),
    files: {
      'main.ts': lines.join('\n'),
      'pxt.json': JSON.stringify({ name: 'precepteur-microbit', description: 'Atelier lumineux autonome de Précepteur', dependencies: { core: '*' }, files: ['main.ts'], preferredEditor: 'tsprj' }, null, 2),
    },
  });
}

export const generateMakeCodeProject = generateHardwareSource;

export function generateMakeCodeSource(program: unknown): HardwareResult<string> {
  const result = generateHardwareSource(program);
  return result.valid ? hardwareOk(result.value.files['main.ts']) : result;
}
