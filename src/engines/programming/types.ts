/** JSON-only language: no source code, expression evaluation or browser dependency. */
export const ENGINE_VERSION = 'cap-grid-1' as const;
export const PROGRAM_VERSION = 1 as const;

export type Direction = 'north' | 'east' | 'south' | 'west';
export type Condition =
  | { kind: 'path-clear' | 'signal-on' | 'at-goal' }
  | { kind: 'variable-at-least'; value: number };
export type Block =
  | { id: string; op: 'move'; steps: number }
  | { id: string; op: 'turn'; angle: number }
  | { id: string; op: 'signal'; on: boolean }
  | { id: string; op: 'repeat'; count: number; body: Block[] }
  | { id: string; op: 'if'; condition: Condition; then: Block[]; else?: Block[] }
  | { id: string; op: 'set' | 'change'; value: number };
export type Program = { version: 1; blocks: Block[] };
export type Position = { x: number; y: number };
export type WorldState = Position & { direction: Direction; signal: boolean; variable: number };
export type Scene = {
  id: string;
  width: number;
  height: number;
  initial: WorldState;
  obstacles: Position[];
  goal: Position & { direction?: Direction; signal?: boolean; variable?: number; signalChanges?: number };
};
export type ExecutionError = { code: string; message: string; blockId?: string };
export type ValidationResult<T> = { valid: true; value: T } | { valid: false; error: ExecutionError };
export type ExecutionLimits = { maxBlocks: number; maxDepth: number; maxSteps: number };
export const DEFAULT_LIMITS: Readonly<ExecutionLimits> = { maxBlocks: 100, maxDepth: 4, maxSteps: 1000 };
export type ExecutionFrame = { blocks: Block[]; index: number; remaining: number };
export type ExecutionTrace = {
  blockId: string;
  op: Block['op'];
  before: WorldState;
  after: WorldState;
  conditionResult?: boolean;
  message: string;
};
export type Execution = {
  engineVersion: typeof ENGINE_VERSION;
  program: Program;
  scene: Scene;
  state: WorldState;
  status: 'ready' | 'running' | 'completed' | 'error';
  steps: number;
  signalChanges: number;
  currentBlockId: string | null;
  trace: ExecutionTrace | null;
  error: ExecutionError | null;
  frames: ExecutionFrame[];
  limits: ExecutionLimits;
};
export type GoalEvaluation = { success: boolean; expected: string; observed: string; differences: string[] };
export type ProgrammingActivity = {
  id: string;
  contentVersion: 1;
  engineVersion: typeof ENGINE_VERSION;
  title: string;
  instruction: string;
  objectives: string[];
  competencies: string[];
  prerequisites: string[];
  allowedOps: Block['op'][];
  scene: Scene;
  starterProgram: Program;
  exampleProgram: Program;
  constraints: string[];
  successCriteria: string[];
  testRefs: string[];
  hints: string[];
  errorExplanations: string[];
  expressionModes: string[];
  availableAids: string[];
  modificationVariant: string;
  delayedVariantId: string;
  dataRules: string[];
  networkRequired: false;
  hardwareRequired: false;
  modelLimits: string[];
  limits: ExecutionLimits;
  reviewStatus: 'software-verified-human-review-pending';
};
