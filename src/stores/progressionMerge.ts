import { isRecord } from './persistedShape';

export type ProgressionRecord = {
  state: Record<string, unknown>;
  version?: number;
};

export function readProgressionRecord(raw: string): ProgressionRecord | null {
  try {
    const record: unknown = JSON.parse(raw);
    if (!isRecord(record) || !isRecord(record.state)) return null;
    const { version } = record;
    if (version === undefined) return { state: record.state };
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null;
    return { state: record.state, version };
  } catch {
    return null;
  }
}

const CONFLICT = Symbol('progression concurrente');
export type MergeScope = 'progression' | 'profil' | 'lecons' | 'outils';

export function unprojectedFields(record: ProgressionRecord, owned: ReadonlySet<string>): Record<string, unknown> | undefined {
  const extra = Object.entries(record.state).filter(([key]) => !owned.has(key));
  return extra.length > 0 ? Object.fromEntries(extra) : undefined;
}

export function appendUnprojectedFields(raw: string, extra: Record<string, unknown>, version?: number): string {
  const record = readProgressionRecord(raw);
  if (!record || record.version !== version) return raw;
  return JSON.stringify({ ...record, state: { ...extra, ...record.state } });
}

const LESSON_FIELDS = ['done', 'resume', 'maps', 'puzzles', 'roles', 'practice', 'resumeExamIds'] as const;

function recognizedWork(state: Record<string, unknown>, scope: MergeScope): boolean {
  if (scope === 'progression' || scope === 'profil') return true;
  if (scope === 'outils') return isRecord(state.drafts);
  if (!isRecord(state.done) || !isRecord(state.resume)) return false;
  if (!Object.values(state.done).every(entry => isRecord(entry) && typeof entry.count === 'number' &&
    Number.isInteger(entry.count) && entry.count > 0 && typeof entry.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(entry.lastDay))) return false;
  if (!Object.values(state.resume).every(value => value === 'carte' || value === 'ancrage' || value === 'anglais')) return false;
  return LESSON_FIELDS.every(field => state[field] === undefined || isRecord(state[field]));
}

function sameJson(left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

type Joined = { pending: unknown; projected: unknown };

function readOwn(value: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(value, key) ? value[key] : undefined;
}

function mergeValue(baseDisk: unknown, baseLocal: unknown, pending: unknown, disk: unknown, depth: number): Joined | typeof CONFLICT {
  if (sameJson(disk, baseDisk)) return { pending, projected: baseLocal };
  if (sameJson(pending, disk) || sameJson(pending, baseLocal)) return { pending: disk, projected: disk };
  // Arrays have no general element identity. Concurrent edits to the same array
  // must wait instead of guessing which order or deletion an editor intended.
  const previousDisk = baseDisk === undefined ? {} : baseDisk;
  const previousLocal = baseLocal === undefined ? {} : baseLocal;
  if (depth === 0 || !isRecord(previousDisk) || !isRecord(previousLocal) || !isRecord(pending) || !isRecord(disk)) return CONFLICT;
  const mergedEntries: Array<[string, unknown]> = [];
  const projectedEntries: Array<[string, unknown]> = [];
  for (const key of new Set([...Object.keys(previousDisk), ...Object.keys(previousLocal), ...Object.keys(pending), ...Object.keys(disk)])) {
    const entry = mergeValue(
      readOwn(previousDisk, key), readOwn(previousLocal, key), readOwn(pending, key), readOwn(disk, key), depth - 1,
    );
    if (entry === CONFLICT) return CONFLICT;
    if (entry.pending !== undefined) mergedEntries.push([key, entry.pending]);
    if (entry.projected !== undefined) projectedEntries.push([key, entry.projected]);
  }
  return { pending: Object.fromEntries(mergedEntries), projected: Object.fromEntries(projectedEntries) };
}

function lessonWorkById(state: Record<string, unknown>): Map<string, unknown[]> {
  const work = new Map<string, unknown[]>();
  for (const [index, field] of LESSON_FIELDS.entries()) {
    const values = state[field];
    if (!isRecord(values)) continue;
    for (const [id, value] of Object.entries(values)) {
      const checkpoints = work.get(id) ?? [];
      checkpoints[index] = value;
      work.set(id, checkpoints);
    }
  }
  return work;
}

function hasConflictingLesson(
  baseline: ProgressionRecord, hydrated: ProgressionRecord, pending: ProgressionRecord, disk: ProgressionRecord,
): boolean {
  const before = lessonWorkById(baseline.state);
  const loaded = lessonWorkById(hydrated.state);
  const local = lessonWorkById(pending.state);
  const remote = lessonWorkById(disk.state);
  for (const id of new Set([...before.keys(), ...loaded.keys(), ...local.keys(), ...remote.keys()])) {
    if (!sameJson(remote.get(id), before.get(id)) && !sameJson(local.get(id), loaded.get(id)) &&
        !sameJson(local.get(id), remote.get(id))) return true;
  }
  return false;
}

export function mergePendingProgression(
  baseline: ProgressionRecord,
  hydrated: ProgressionRecord,
  pending: ProgressionRecord,
  disk: ProgressionRecord,
  scope: MergeScope = 'progression',
  owned?: ReadonlySet<string>,
): { pending: string; projected: string; extra?: Record<string, unknown> } | null {
  if (baseline.version !== disk.version || hydrated.version !== pending.version) return null;
  if (!recognizedWork(disk.state, scope) || !recognizedWork(pending.state, scope)) return null;
  // Un signet et une fin de leçon peuvent se toucher dans des tables différentes.
  if (scope === 'lecons' && hasConflictingLesson(baseline, hydrated, pending, disk)) return null;
  // Un brouillon d’outil est une valeur opaque pour le store de stockage.
  const project = (record: ProgressionRecord) => owned
    ? Object.fromEntries(Object.entries(record.state).filter(([key]) => owned.has(key)))
    : record.state;
  const state = mergeValue(project(baseline), project(hydrated), project(pending), project(disk), scope === 'outils' ? 2 : Infinity);
  if (state === CONFLICT) return null;
  const extra = owned ? unprojectedFields(disk, owned) : undefined;
  return {
    pending: JSON.stringify({ ...pending, state: { ...extra, ...(state.pending as Record<string, unknown>) } }),
    projected: JSON.stringify({ ...hydrated, state: state.projected }),
    extra,
  };
}
