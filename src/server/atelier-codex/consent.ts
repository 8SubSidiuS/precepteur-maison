import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { isChildKey } from '@/server/sync/config';
import { writeFileAtomically } from '@/server/sync/atomic';

const filename = 'atelier-codex-access.json';
const grant = z.object({
  id: z.string().uuid(),
  child: z.string().refine(isChildKey),
  expiresAt: z.number().int().positive(),
});
const stateSchema = z.object({
  version: z.literal(1),
  family: z.string(),
  grants: z.array(grant).max(13),
  piko: z.array(grant).max(13).default([]),
  levels: z.array(grant).max(13).default([]),
  // Unlike the grants, a choice about sentences has no end date and outlives a new family code: a refusal must never wear off.
  sceneChoices: z.record(z.string(), z.object({ id: z.string().uuid(), enabled: z.boolean() })).default({}),
  sceneQuota: z.object({ day: z.string(), counts: z.record(z.string(), z.number().int().nonnegative()) }).optional(),
  quota: z.object({ day: z.string(), count: z.number().int().nonnegative() }).nullable(),
});
type State = z.infer<typeof stateSchema>;
type Family = { dataDir: string; code: string };

export const ATELIER_GRANT_DAYS = 30;
export const ATELIER_DAILY_LIMIT = 10;
export const SCENE_DAILY_LIMIT = 20;

const file = (family: Family) => path.join(family.dataDir, filename);
const fingerprint = ({ code }: Family) => createHash('sha256').update(code).digest('hex');
const save = (family: Family, state: State) => writeFileAtomically(file(family), JSON.stringify(state));

/** Every caller holds the app's family lifecycle lock. Fail closed on a damaged file. */
async function load(family: Family): Promise<State> {
  const owner = fingerprint(family);
  try {
    const state = stateSchema.parse(JSON.parse(await readFile(file(family), 'utf8')));
    return state.family === owner ? state : { ...state, family: owner, grants: [], piko: [], levels: [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { version: 1, family: owner, grants: [], piko: [], levels: [], sceneChoices: {}, quota: null };
  }
}

export type Workshop = 'grants' | 'piko' | 'levels' | 'scenes';
type Granted = Exclude<Workshop, 'scenes'>;
const activeGrants = (state: State, kind: Granted, now = Date.now()) => state[kind].filter(grant => grant.expiresAt > now);

export async function atelierGrants(family: Family, kind: Granted = 'grants') {
  return activeGrants(await load(family), kind);
}

export async function setAtelierGrant(family: Family, child: string, enabled: boolean, kind: Granted = 'grants') {
  const state = await load(family);
  const grants = activeGrants(state, kind).filter(grant => grant.child !== child);
  if (enabled) grants.push({ id: randomUUID(), child, expiresAt: Date.now() + ATELIER_GRANT_DAYS * 86_400_000 });
  await save(family, { ...state, [kind]: grants });
}

export async function clearAtelierGrants(family: Family) {
  const state = await load(family);
  if (state.grants.length || state.piko.length || state.levels.length) await save(family, { ...state, grants: [], piko: [], levels: [] });
}

/**
 * The person who installs Précepteur decides whether children may write to Codex before a parent has chosen.
 * Without this variable, a parent must switch it on.
 */
const scenesByDefault = () => process.env.PRECEPTEUR_PIKO_ECRITURE === '1';

/** The id changes with every choice, so an answer started before a refusal is never delivered. */
export async function sceneAccess(family: Family) {
  const { sceneChoices } = await load(family);
  return (child: string): { id: string } | null => {
    const choice = Object.hasOwn(sceneChoices, child) ? sceneChoices[child] : { id: 'defaut', enabled: scenesByDefault() };
    return choice.enabled ? { id: choice.id } : null;
  };
}

export async function setSceneAccess(family: Family, child: string, enabled: boolean) {
  const state = await load(family);
  await save(family, { ...state, sceneChoices: { ...state.sceneChoices, [child]: { id: randomUUID(), enabled } } });
}

/** The caller may undo this reservation under the same lifecycle lock, before starting the provider. */
export async function reserveAtelierQuota(family: Family) {
  const state = await load(family);
  const day = new Date().toISOString().slice(0, 10);
  const count = state.quota && state.quota.day >= day ? state.quota.count : 0;
  if (count >= ATELIER_DAILY_LIMIT) return false;
  await save(family, { ...state, quota: { day: state.quota && state.quota.day > day ? state.quota.day : day, count: count + 1 } });
  return () => save(family, state);
}

/** Trying again is the point of the exercise, so each child has their own daily count for sentences. */
export async function reserveSceneQuota(family: Family, child: string) {
  const state = await load(family);
  const today = new Date().toISOString().slice(0, 10);
  const { day, counts } = state.sceneQuota && state.sceneQuota.day >= today ? state.sceneQuota : { day: today, counts: {} };
  const count = Object.hasOwn(counts, child) ? counts[child] : 0;
  if (count >= SCENE_DAILY_LIMIT) return false;
  await save(family, { ...state, sceneQuota: { day, counts: { ...counts, [child]: count + 1 } } });
  return () => save(family, state);
}
