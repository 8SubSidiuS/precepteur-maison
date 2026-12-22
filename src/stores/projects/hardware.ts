import { z } from 'zod';
import { HARDWARE_COMPILER_VERSION, HARDWARE_ENGINE_VERSION, HARDWARE_LIGHT, HARDWARE_TARGET, hardwareProgramFingerprint, simulateHardware, validateHardwareInputs, validateHardwareProgram, type HardwareInputs, type HardwareProgram, type HardwareSimulation } from '@/engines/hardware';

export const HARDWARE_HISTORY_LIMITS = { simulations: 20, measurements: 50, transferReports: 50 } as const;
export type HardwareAuthor = 'child' | 'adult' | 'external';
type HardwareTrace = { id: string; createdAt: string; provenance: 'local' | 'external-history'; programSnapshot: HardwareProgram };
export type HardwareSimulationTrace = HardwareTrace & { prediction: string; result: HardwareSimulation };
type ObservedButton = { button: 'A' | 'B'; pressed: boolean };
export type HardwareMeasurementInput = { observedButton?: ObservedButton; reading: number | null; observedPattern: string | null; prediction: string; explanation: string; author: 'child' | 'adult' };
export type HardwareMeasurement = HardwareTrace & Omit<HardwareMeasurementInput, 'author'> & {
  inputsSnapshot: HardwareInputs;
  readingStatus: 'valid' | 'missing' | 'out-of-range';
  unit: typeof HARDWARE_LIGHT.unit;
  source: 'reported';
  author: HardwareAuthor;
};
export type HardwareTransferInput = {
  outcome: 'reported-success' | 'reported-failure' | 'reported-unknown';
  detail: 'absent' | 'permission-requested' | 'recognized' | 'transferring' | 'permission-denied' | 'disconnected' | 'unsupported-firmware' | 'unknown-board' | 'transferred' | 'observed' | 'other';
  note: string;
  config: { os: string; browser: string; firmware: string; makecodeVersion: string };
  author: 'child' | 'adult';
};
export type HardwareTransferReport = HardwareTrace & Omit<HardwareTransferInput, 'author'> & {
  source: 'reported';
  author: HardwareAuthor;
  compilerVersion: typeof HARDWARE_COMPILER_VERSION;
  target: typeof HARDWARE_TARGET;
  programFingerprint: string;
};
export type HardwareDraft = {
  program: HardwareProgram;
  inputs: HardwareInputs;
  simulations: HardwareSimulationTrace[];
  measurements: HardwareMeasurement[];
  transferReports: HardwareTransferReport[];
  pendingMeasurement?: { observedButton?: ObservedButton; readingText: string; observedPattern: string | null };
  pendingTransfer?: HardwareTransferInput;
};

export function createInitialHardwareDraft(program: HardwareProgram): HardwareDraft {
  return { program, inputs: { buttonA: false, buttonB: false, light: null }, simulations: [], measurements: [], transferReports: [] };
}

const id = z.string().min(1).max(160);
const text = z.string().max(4000);
const short = z.string().max(200);
const observedButton = z.object({ button: z.enum(['A', 'B']), pressed: z.boolean() }).strict().optional();
const pattern = z.string().length(25).regex(/^[01]{25}$/);
const program = z.custom<HardwareProgram>((value) => validateHardwareProgram(value).valid, 'Programme matériel invalide.');
const inputs = z.custom<HardwareInputs>((value) => validateHardwareInputs(value).valid, 'Entrées simulées invalides.');
const trace = {
  id, createdAt: z.string().datetime({ offset: true }), provenance: z.enum(['local', 'external-history']), programSnapshot: program,
};
const author = z.enum(['child', 'adult', 'external']);
const simulationResult = z.object({
  engineVersion: z.literal(HARDWARE_ENGINE_VERSION), programFingerprint: z.string().max(600), inputs, pattern, condition: z.boolean().nullable(),
}).strict();
const simulationSchema = z.object({ ...trace, prediction: text, result: simulationResult }).strict().superRefine((value, ctx) => {
  const replayed = simulateHardware(value.programSnapshot, value.result.inputs);
  if (!replayed.valid || value.result.pattern !== replayed.value.pattern || value.result.condition !== replayed.value.condition || value.result.programFingerprint !== replayed.value.programFingerprint) ctx.addIssue({ code: 'custom', message: 'Le résultat simulé ne correspond pas à son programme et à ses entrées.' });
});
export function hardwareReadingStatus(reading: number | null): HardwareMeasurement['readingStatus'] {
  return reading === null ? 'missing' : Number.isInteger(reading) && reading >= HARDWARE_LIGHT.min && reading <= HARDWARE_LIGHT.max ? 'valid' : 'out-of-range';
}
export const hardwareMeasurementInputSchema = z.object({
  observedButton, reading: z.number().finite().min(-1_000_000).max(1_000_000).nullable(), observedPattern: pattern.nullable(), prediction: text, explanation: text, author: z.enum(['child', 'adult']),
}).strict();
const measurementSchema = hardwareMeasurementInputSchema.omit({ author: true }).extend({
  ...trace, inputsSnapshot: inputs, readingStatus: z.enum(['valid', 'missing', 'out-of-range']), unit: z.literal(HARDWARE_LIGHT.unit), source: z.literal('reported'), author,
}).strict().superRefine((value, ctx) => {
  if (value.observedButton && (value.programSnapshot.mode !== 'button' || value.programSnapshot.button !== value.observedButton.button)) ctx.addIssue({ code: 'custom', message: 'Le bouton déclaré doit correspondre au programme de cet essai.' });
  if (value.readingStatus !== hardwareReadingStatus(value.reading)) ctx.addIssue({ code: 'custom', message: 'Une mesure absente ou hors plage ne peut devenir certaine.' });
  if ((value.provenance === 'external-history') !== (value.author === 'external')) ctx.addIssue({ code: 'custom', message: 'L’auteur de la mesure doit correspondre à sa provenance.' });
});
export const hardwareTransferInputSchema = z.object({
  outcome: z.enum(['reported-success', 'reported-failure', 'reported-unknown']),
  detail: z.enum(['absent', 'permission-requested', 'recognized', 'transferring', 'permission-denied', 'disconnected', 'unsupported-firmware', 'unknown-board', 'transferred', 'observed', 'other']),
  note: text, config: z.object({ os: short, browser: short, firmware: short, makecodeVersion: short }).strict(), author: z.enum(['child', 'adult']),
}).strict();
const transferSchema = hardwareTransferInputSchema.omit({ author: true }).extend({
  ...trace, source: z.literal('reported'), author, compilerVersion: z.literal(HARDWARE_COMPILER_VERSION), target: z.literal(HARDWARE_TARGET), programFingerprint: z.string().max(600),
}).strict().superRefine((value, ctx) => {
  if (!validateHardwareProgram(value.programSnapshot).valid || value.programFingerprint !== hardwareProgramFingerprint(value.programSnapshot)) ctx.addIssue({ code: 'custom', message: 'Le programme déclaré pour le transfert ne correspond pas à son empreinte.' });
  if ((value.provenance === 'external-history') !== (value.author === 'external')) ctx.addIssue({ code: 'custom', message: 'L’auteur du constat doit correspondre à sa provenance.' });
  if (['absent', 'permission-denied', 'disconnected', 'unsupported-firmware', 'unknown-board'].includes(value.detail) && value.outcome === 'reported-success') ctx.addIssue({ code: 'custom', message: 'Un appareil absent ou une erreur ne peuvent être déclarés comme un transfert réussi.' });
  if (['transferred', 'observed'].includes(value.detail) && value.outcome !== 'reported-success') ctx.addIssue({ code: 'custom', message: 'Un transfert ou un fonctionnement déclaré doit conserver une issue cohérente.' });
  if (['permission-requested', 'recognized', 'transferring'].includes(value.detail) && value.outcome !== 'reported-unknown') ctx.addIssue({ code: 'custom', message: 'Un état intermédiaire ne confirme ni le transfert ni le fonctionnement.' });
});
/** Strict bounded records. Reported observations are never promoted to device receipts. */
export const hardwareDraftSchema: z.ZodType<HardwareDraft> = z.object({
  program, inputs,
  simulations: z.array(simulationSchema).max(HARDWARE_HISTORY_LIMITS.simulations),
  measurements: z.array(measurementSchema).max(HARDWARE_HISTORY_LIMITS.measurements),
  transferReports: z.array(transferSchema).max(HARDWARE_HISTORY_LIMITS.transferReports),
  pendingMeasurement: z.object({ observedButton, readingText: z.string().max(40), observedPattern: pattern.nullable() }).strict().optional(),
  pendingTransfer: hardwareTransferInputSchema.optional(),
}).strict().superRefine((value, ctx) => {
  const ids = [...value.simulations, ...value.measurements, ...value.transferReports].map((item) => item.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Un identifiant d’essai matériel est répété.' });
});
