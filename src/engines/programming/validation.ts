import { DEFAULT_LIMITS, type Block, type Condition, type Direction, type ExecutionError, type ExecutionLimits, type Program, type Scene, type ValidationResult } from './types';

const DIRECTIONS: readonly string[] = ['north', 'east', 'south', 'west'];
const ANGLES = [-270, -180, -90, 90, 180, 270];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 80 && !/[\u0000-\u001f]/.test(value);
const keysAllowed = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const failure = <T>(code: string, message: string, blockId?: string): ValidationResult<T> =>
  ({ valid: false, error: { code, message, ...(blockId ? { blockId } : {}) } });

/** Limits can be lowered for tests or a smaller activity, never made unbounded. */
export function validateLimits(overrides: Partial<ExecutionLimits> = {}): ValidationResult<ExecutionLimits> {
  if (!isRecord(overrides) || !keysAllowed(overrides, ['maxBlocks', 'maxDepth', 'maxSteps'])) {
    return failure('invalid-limits', 'Les limites de cette activité sont invalides.');
  }
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  if (!integer(limits.maxBlocks, 1, 1000) || !integer(limits.maxDepth, 1, 16) || !integer(limits.maxSteps, 1, 10000)) {
    return failure('invalid-limits', 'Il faut des limites entières et bornées pour les blocs, la profondeur et les pas.');
  }
  return { valid: true, value: limits };
}

/** Validation copies accepted data. Untrusted JSON never becomes executable JavaScript. */
export function validateProgram(input: unknown, overrides: Partial<ExecutionLimits> = {}): ValidationResult<Program> {
  const checkedLimits = validateLimits(overrides);
  if (!checkedLimits.valid) return checkedLimits;
  const limits = checkedLimits.value;
  if (!isRecord(input) || !keysAllowed(input, ['version', 'blocks']) || input.version !== 1 || !Array.isArray(input.blocks)) {
    return failure('invalid-program', 'Ce programme doit utiliser le format de blocs version 1.');
  }
  let count = 0;
  const ids = new Set<string>();
  let error: ExecutionError | null = null;
  const reject = (code: string, message: string, blockId?: string) => {
    error = { code, message, ...(blockId ? { blockId } : {}) };
    return null;
  };
  const parseCondition = (value: unknown, blockId: string): Condition | null => {
    if (!isRecord(value)) return reject('invalid-condition', 'Choisis une condition de scène connue.', blockId);
    if (value.kind === 'variable-at-least' && keysAllowed(value, ['kind', 'value']) && integer(value.value, -999, 999)) {
      return { kind: value.kind, value: value.value };
    }
    if (keysAllowed(value, ['kind']) && (value.kind === 'path-clear' || value.kind === 'signal-on' || value.kind === 'at-goal')) {
      return { kind: value.kind };
    }
    return reject('invalid-condition', 'Cette condition ou sa valeur est inconnue. Choisis une condition proposée.', blockId);
  };
  const parseList = (list: unknown, depth: number, parentId?: string): Block[] | null => {
    if (!Array.isArray(list)) return reject('invalid-body', 'Ce bloc doit contenir une liste d’actions.', parentId);
    if (list.length === 0) return [];
    if (depth > limits.maxDepth) return reject('depth-limit', `Il y a trop de groupes l’un dans l’autre : ${limits.maxDepth} au maximum. Enlève un groupe.`, parentId);
    const result: Block[] = [];
    for (const item of list) {
      if (!isRecord(item) || !identifier(item.id)) return reject('invalid-block', 'Chaque bloc doit avoir un identifiant court et une action connue.', parentId);
      const id = item.id;
      count += 1;
      if (count > limits.maxBlocks) return reject('block-limit', `Ton programme a trop de blocs : ${limits.maxBlocks} au maximum. Enlève quelques blocs.`, id);
      if (ids.has(id)) return reject('duplicate-id', 'Deux blocs ont le même identifiant. Chaque bloc doit rester repérable.', id);
      ids.add(id);
      switch (item.op) {
        case 'move':
          if (!keysAllowed(item, ['id', 'op', 'steps']) || !integer(item.steps, 1, 20)) return reject('invalid-argument', 'Choisis un nombre de cases de 1 à 20.', id);
          result.push({ id, op: 'move', steps: item.steps });
          break;
        case 'turn':
          if (!keysAllowed(item, ['id', 'op', 'angle']) || typeof item.angle !== 'number' || !ANGLES.includes(item.angle)) return reject('invalid-argument', 'Choisis un angle de −270°, −180°, −90°, 90°, 180° ou 270°.', id);
          result.push({ id, op: 'turn', angle: item.angle });
          break;
        case 'signal':
          if (!keysAllowed(item, ['id', 'op', 'on']) || typeof item.on !== 'boolean') return reject('invalid-argument', 'Le signal doit être allumé ou éteint.', id);
          result.push({ id, op: 'signal', on: item.on });
          break;
        case 'set':
        case 'change':
          if (!keysAllowed(item, ['id', 'op', 'value']) || !integer(item.value, -999, 999)) return reject('invalid-argument', 'Le compteur utilise un entier entre −999 et 999.', id);
          result.push({ id, op: item.op, value: item.value });
          break;
        case 'repeat': {
          if (!keysAllowed(item, ['id', 'op', 'count', 'body']) || !integer(item.count, 1, 20)) return reject('invalid-argument', 'Choisis un nombre de répétitions de 1 à 20.', id);
          const body = parseList(item.body, depth + 1, id);
          if (!body) return null;
          result.push({ id, op: 'repeat', count: item.count, body });
          break;
        }
        case 'if': {
          if (!keysAllowed(item, ['id', 'op', 'condition', 'then', 'else'])) return reject('invalid-argument', 'Le bloc de condition contient un paramètre inconnu.', id);
          const condition = parseCondition(item.condition, id);
          if (!condition) return null;
          const then = parseList(item.then, depth + 1, id);
          if (!then) return null;
          const otherwise = item.else === undefined ? undefined : parseList(item.else, depth + 1, id);
          if (otherwise === null) return null;
          result.push({ id, op: 'if', condition, then, ...(otherwise ? { else: otherwise } : {}) });
          break;
        }
        default:
          return reject('unknown-operation', 'Cette action n’appartient pas au langage de l’atelier.', id);
      }
    }
    return result;
  };
  const blocks = parseList(input.blocks, 1);
  return blocks === null
    ? { valid: false, error: error ?? { code: 'invalid-program', message: 'Programme invalide.' } }
    : { valid: true, value: { version: 1, blocks } };
}

export function validateScene(input: unknown): ValidationResult<Scene> {
  if (!isRecord(input) || !keysAllowed(input, ['id', 'width', 'height', 'initial', 'obstacles', 'goal']) || !identifier(input.id) ||
      !integer(input.width, 1, 20) || !integer(input.height, 1, 20) || !Array.isArray(input.obstacles)) {
    return failure('invalid-scene', 'La scène doit être une grille de 1 à 20 cases par côté.');
  }
  const { width, height } = input;
  const position = (value: unknown): value is Record<string, unknown> & { x: number; y: number } =>
    isRecord(value) && integer(value.x, 0, width - 1) && integer(value.y, 0, height - 1);
  const initial = input.initial;
  const goal = input.goal;
  if (!position(initial) || !keysAllowed(initial, ['x', 'y', 'direction', 'signal', 'variable']) ||
      typeof initial.direction !== 'string' || !DIRECTIONS.includes(initial.direction) || typeof initial.signal !== 'boolean' || !integer(initial.variable, -999, 999)) {
    return failure('invalid-scene', 'La position de départ, son orientation, son signal ou son compteur sont invalides.');
  }
  if (!position(goal) || !keysAllowed(goal, ['x', 'y', 'direction', 'signal', 'variable', 'signalChanges']) ||
      (goal.direction !== undefined && (typeof goal.direction !== 'string' || !DIRECTIONS.includes(goal.direction))) ||
      (goal.signal !== undefined && typeof goal.signal !== 'boolean') ||
      (goal.variable !== undefined && !integer(goal.variable, -999, 999)) ||
      (goal.signalChanges !== undefined && !integer(goal.signalChanges, 0, 10000))) {
    return failure('invalid-scene', 'Le quai et ses critères doivent être définis dans les limites de la scène.');
  }
  if (input.obstacles.length > width * height) return failure('invalid-scene', 'La scène contient trop d’obstacles.');
  const occupied = new Set<string>();
  const obstacles = [];
  for (const item of input.obstacles) {
    if (!position(item) || !keysAllowed(item, ['x', 'y'])) return failure('invalid-scene', 'Un obstacle se trouve hors de la grille.');
    const key = `${item.x},${item.y}`;
    if (occupied.has(key) || (item.x === initial.x && item.y === initial.y) || (item.x === goal.x && item.y === goal.y)) {
      return failure('invalid-scene', 'Un obstacle ne peut pas occuper deux fois une case, le départ ou le quai.');
    }
    occupied.add(key);
    obstacles.push({ x: item.x, y: item.y });
  }
  return { valid: true, value: {
    id: input.id, width, height,
    initial: { x: initial.x, y: initial.y, direction: initial.direction as Direction, signal: initial.signal, variable: initial.variable },
    goal: { x: goal.x, y: goal.y,
      ...(goal.direction !== undefined ? { direction: goal.direction as Direction } : {}),
      ...(goal.signal !== undefined ? { signal: goal.signal as boolean } : {}),
      ...(goal.variable !== undefined ? { variable: goal.variable as number } : {}),
      ...(goal.signalChanges !== undefined ? { signalChanges: goal.signalChanges as number } : {}),
    },
    obstacles,
  } };
}
