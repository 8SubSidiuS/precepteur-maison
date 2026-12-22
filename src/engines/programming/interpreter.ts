import { DEFAULT_LIMITS, ENGINE_VERSION, type Condition, type Direction, type Execution, type ExecutionError, type ExecutionFrame, type ExecutionLimits, type GoalEvaluation, type Program, type Scene, type WorldState } from './types';
import { validateLimits, validateProgram, validateScene } from './validation';

const DIRECTIONS: Direction[] = ['north', 'east', 'south', 'west'];
const DIRECTION_LABELS: Record<Direction, string> = { north: 'le nord', east: 'l’est', south: 'le sud', west: 'l’ouest' };
const VECTOR: Record<Direction, readonly [number, number]> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
const FALLBACK_SCENE: Scene = {
  id: 'invalid-scene', width: 1, height: 1,
  initial: { x: 0, y: 0, direction: 'east', signal: false, variable: 0 },
  goal: { x: 0, y: 0 }, obstacles: [],
};

function blockedAt(scene: Scene, x: number, y: number): 'edge' | 'obstacle' | null {
  if (x < 0 || y < 0 || x >= scene.width || y >= scene.height) return 'edge';
  return scene.obstacles.some((obstacle) => obstacle.x === x && obstacle.y === y) ? 'obstacle' : null;
}

export function evaluateCondition(condition: Condition, state: WorldState, scene: Scene): boolean {
  switch (condition.kind) {
    case 'path-clear': {
      const [dx, dy] = VECTOR[state.direction];
      return blockedAt(scene, state.x + dx, state.y + dy) === null;
    }
    case 'signal-on': return state.signal;
    case 'at-goal': return state.x === scene.goal.x && state.y === scene.goal.y;
    case 'variable-at-least': return state.variable >= condition.value;
  }
}

/** Control frames are small (bounded depth); no loop is expanded into a huge instruction list. */
function normalizeFrames(frames: ExecutionFrame[]): void {
  while (frames.length) {
    const frame = frames[frames.length - 1];
    if (frame.index < frame.blocks.length) return;
    if (frame.remaining > 1 && frame.blocks.length) {
      frame.remaining -= 1;
      frame.index = 0;
      return;
    }
    frames.pop();
  }
}

export function createExecution(program: unknown, scene: unknown, overrides: Partial<ExecutionLimits> = {}): Execution {
  const checkedLimits = validateLimits(overrides);
  const checkedProgram = validateProgram(program, overrides);
  const checkedScene = validateScene(scene);
  const safeScene = checkedScene.valid ? checkedScene.value : { ...FALLBACK_SCENE, initial: { ...FALLBACK_SCENE.initial }, goal: { ...FALLBACK_SCENE.goal }, obstacles: [] };
  const safeProgram: Program = checkedProgram.valid ? checkedProgram.value : { version: 1, blocks: [] };
  const error = !checkedLimits.valid ? checkedLimits.error : !checkedProgram.valid ? checkedProgram.error : !checkedScene.valid ? checkedScene.error : null;
  return {
    engineVersion: ENGINE_VERSION,
    program: safeProgram,
    scene: safeScene,
    state: { ...safeScene.initial },
    status: error ? 'error' : 'ready',
    steps: 0,
    signalChanges: 0,
    currentBlockId: null,
    trace: null,
    error,
    frames: error ? [] : [{ blocks: safeProgram.blocks, index: 0, remaining: 1 }],
    limits: checkedLimits.valid ? checkedLimits.value : { ...DEFAULT_LIMITS },
  };
}

/** Exactly one block is dispatched per call; scene animations never drive execution. */
export function stepExecution(previous: Execution): Execution {
  if (previous.status === 'completed' || previous.status === 'error') return previous;
  const frames = previous.frames.map((frame) => ({ ...frame }));
  normalizeFrames(frames);
  if (!frames.length) return { ...previous, status: 'completed', frames };
  const frame = frames[frames.length - 1];
  const block = frame.blocks[frame.index];
  if (previous.steps >= previous.limits.maxSteps) {
    return { ...previous, frames, status: 'error', currentBlockId: block.id,
      error: { code: 'step-limit', blockId: block.id, message: `Arrêt après ${previous.limits.maxSteps} pas : ton programme est trop long. Enlève des répétitions.` } };
  }
  frame.index += 1;
  const before = { ...previous.state };
  const state = { ...before };
  let signalChanges = previous.signalChanges;
  let conditionResult: boolean | undefined;
  let message = '';
  let error: ExecutionError | null = null;
  switch (block.op) {
    case 'move': {
      const [dx, dy] = VECTOR[state.direction];
      let moved = 0;
      for (let i = 0; i < block.steps; i += 1) {
        const blocked = blockedAt(previous.scene, state.x + dx, state.y + dy);
        if (blocked) {
          error = { code: blocked === 'edge' ? 'grid-edge' : 'obstacle', blockId: block.id,
            message: `${moved} case${moved === 1 ? '' : 's'} parcourue${moved === 1 ? '' : 's'} sur ${block.steps} : ${blocked === 'edge' ? 'la prochaine case sort de la grille' : 'un obstacle occupe la prochaine case'}. Modifie la distance ou le trajet.` };
          break;
        }
        state.x += dx;
        state.y += dy;
        moved += 1;
      }
      message = error?.message ?? `Avancer de ${block.steps} case${block.steps > 1 ? 's' : ''}.`;
      break;
    }
    case 'turn': {
      const directionIndex = (DIRECTIONS.indexOf(state.direction) + block.angle / 90 + 4) % 4;
      state.direction = DIRECTIONS[directionIndex];
      message = `Tourner de ${Math.abs(block.angle)}° ${block.angle > 0 ? 'à droite' : 'à gauche'}. Nouvelle direction : ${DIRECTION_LABELS[state.direction]}.`;
      break;
    }
    case 'signal':
      if (state.signal !== block.on) signalChanges += 1;
      state.signal = block.on;
      message = block.on ? 'La lumière est allumée.' : 'La lumière est éteinte.';
      break;
    case 'set':
      state.variable = block.value;
      message = `Le compteur vaut maintenant ${state.variable}.`;
      break;
    case 'change': {
      const value = state.variable + block.value;
      if (value < -999 || value > 999) {
        error = { code: 'variable-limit', blockId: block.id, message: 'Le compteur va de −999 à 999. Il ne peut pas aller plus loin et garde sa dernière valeur.' };
        message = error.message;
      } else {
        state.variable = value;
        message = `Ajouter ${block.value} au compteur : il vaut ${state.variable}.`;
      }
      break;
    }
    case 'repeat':
      if (block.body.length) frames.push({ blocks: block.body, index: 0, remaining: block.count });
      message = `Répéter ce groupe ${block.count} fois.`;
      break;
    case 'if': {
      conditionResult = evaluateCondition(block.condition, state, previous.scene);
      const body = conditionResult ? block.then : block.else ?? [];
      if (body.length) frames.push({ blocks: body, index: 0, remaining: 1 });
      message = `La condition est ${conditionResult ? 'vraie' : 'fausse'} : ${!body.length ? 'ce groupe est vide, rien ne se passe' : conditionResult ? 'on suit le premier groupe' : 'on suit le groupe « Sinon »'}.`;
      break;
    }
  }
  normalizeFrames(frames);
  return {
    ...previous,
    state, frames, signalChanges,
    steps: previous.steps + 1,
    status: error ? 'error' : frames.length ? 'running' : 'completed',
    currentBlockId: block.id,
    error,
    trace: { blockId: block.id, op: block.op, before, after: { ...state }, message,
      ...(conditionResult !== undefined ? { conditionResult } : {}) },
  };
}

/** Useful for a reference test. Interfaces can schedule stepExecution and pause between calls. */
export function runExecution(program: unknown, scene: unknown, overrides: Partial<ExecutionLimits> = {}): Execution {
  let execution = createExecution(program, scene, overrides);
  while (execution.status === 'ready' || execution.status === 'running') execution = stepExecution(execution);
  return execution;
}

export function describeWorldState(state: WorldState): string {
  return `colonne ${state.x + 1}, ligne ${state.y + 1}, vers ${DIRECTION_LABELS[state.direction]}, lumière ${state.signal ? 'allumée' : 'éteinte'}, compteur à ${state.variable}`;
}

export function evaluateGoal(execution: Execution): GoalEvaluation {
  const { goal } = execution.scene;
  const expectedParts = [`colonne ${goal.x + 1}, ligne ${goal.y + 1}`];
  const differences: string[] = [];
  if (goal.direction !== undefined) expectedParts.push(`vers ${DIRECTION_LABELS[goal.direction]}`);
  if (goal.signal !== undefined) expectedParts.push(`lumière ${goal.signal ? 'allumée' : 'éteinte'}`);
  if (goal.variable !== undefined) expectedParts.push(`compteur à ${goal.variable}`);
  if (goal.signalChanges !== undefined) expectedParts.push(`${goal.signalChanges} changements de lumière`);
  if (execution.status !== 'completed') differences.push(execution.error?.message ?? 'Le programme n’est pas allé jusqu’au bout.');
  if (execution.steps === 0) differences.push('Le programme n’a encore utilisé aucun bloc.');
  if (execution.state.x !== goal.x || execution.state.y !== goal.y) differences.push('La case d’arrivée n’est pas celle qui était demandée.');
  if (goal.direction !== undefined && execution.state.direction !== goal.direction) differences.push('À la fin, la direction n’est pas celle qui était demandée.');
  if (goal.signal !== undefined && execution.state.signal !== goal.signal) differences.push(`À la fin, la lumière devait être ${goal.signal ? 'allumée' : 'éteinte'}.`);
  if (goal.variable !== undefined && execution.state.variable !== goal.variable) differences.push(`À la fin, le compteur devait être à ${goal.variable}.`);
  if (goal.signalChanges !== undefined && execution.signalChanges !== goal.signalChanges) differences.push(`La lumière a changé ${execution.signalChanges} fois au lieu de ${goal.signalChanges}.`);
  return {
    success: differences.length === 0,
    expected: expectedParts.join(', '),
    observed: `${describeWorldState(execution.state)} ; ${execution.signalChanges} changement${execution.signalChanges > 1 ? 's' : ''} de lumière ; ${execution.steps} pas`,
    differences,
  };
}
