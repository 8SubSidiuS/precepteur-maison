import { createHmac } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { readSyncConfig } from '@/server/sync/config';
import { codeFingerprintFor } from '@/server/sync/devices';
import { writeFileAtomically } from '@/server/sync/atomic';
import { getAdultRegistry, isDesignatedOwner } from './adults';
import { readPorteIdentity } from './porte-assertion';

export const INVITATION_LIFETIME_MS = 72 * 60 * 60 * 1000;
export const MAX_PENDING_INVITATIONS = 10;
export const MAX_DAILY_INVITATIONS = 20;
const id = z.string().uuid();
const keys = z.array(z.string().regex(/^(?:default|dest-[a-z0-9]{6,40})$/)).min(1).max(13);
const name = z.string().min(1).max(40).refine(s => !/[\p{Cc}\p{Cf}]/u.test(s));
const invitation = z.object({
  id, requestId: id, childKeys: keys, name, inviterName: name,
  emailHash: z.string().optional(), emailMasked: z.string().max(100).optional(),
  accountId: id.optional(), createdAt: z.number().int(), expiresAt: z.number().int(),
  status: z.enum(['preparing', 'sent', 'uncertain', 'failed', 'accepted', 'revoked', 'expired']),
  acceptedAt: z.number().int().optional(),
}).strict();
const grant = z.object({
  id, invitationId: id, accountId: id, childKeys: keys, name,
  createdAt: z.number().int(), revokedAt: z.number().int().optional(),
}).strict();
const fileSchema = z.object({ version: z.literal(1), fingerprint: z.string(), invitations: z.array(invitation), grants: z.array(grant) }).strict();
export type FamilyInvitation = z.infer<typeof invitation>;
export type FamilyGrant = z.infer<typeof grant>;
type SharingFile = z.infer<typeof fileSchema>;

declare global { var __precepteurSharingQueues: Map<string, Promise<unknown>> | undefined }

/** No raw email, activation URL, password or family code is written to this registry. */
export async function sharingTransaction<T>(run: (data: SharingFile) => T | Promise<T>, write = true): Promise<T> {
  const config = readSyncConfig();
  if (!config.enabled || !config.code) throw new Error('Family sharing is disabled');
  const fingerprint = codeFingerprintFor(config.code);
  const file = path.join(config.dataDir, 'family-sharing.json');
  const queues = globalThis.__precepteurSharingQueues ??= new Map();
  const task = (queues.get(file) ?? Promise.resolve()).then(async () => {
    let data: SharingFile = { version: 1, fingerprint, invitations: [], grants: [] };
    try {
      const parsed = fileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
      if (parsed.fingerprint === fingerprint) data = parsed;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const now = Date.now();
    let scrubbed = false;
    for (const invite of data.invitations) {
      if (['preparing', 'sent', 'uncertain'].includes(invite.status) && invite.expiresAt <= now) { invite.status = 'expired'; scrubbed = true; }
      if (['accepted', 'revoked', 'expired', 'failed'].includes(invite.status) && (invite.emailHash || invite.emailMasked)) {
        delete invite.emailHash; delete invite.emailMasked; scrubbed = true;
      }
    }
    const result = await run(data);
    if (write || scrubbed) await writeFileAtomically(file, JSON.stringify(fileSchema.parse(data)));
    return result;
  });
  const tail = task.catch(() => undefined); queues.set(file, tail);
  void tail.finally(() => { if (queues.get(file) === tail) queues.delete(file); });
  return task;
}

export function cleanInvitationEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(email) ? email : null;
}
export const invitationEmailHash = (email: string) => createHmac('sha256', readSyncConfig().code!).update(`precepteur-invite-v1\n${email}`).digest('hex');
export const maskedInvitationEmail = (email: string) => `${email[0]}…@${email.split('@')[1]}`;

export async function revokeFamilySharingForReset() {
  try { await stat(path.join(readSyncConfig().dataDir, 'family-sharing.json')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  await sharingTransaction(data => {
    for (const grant of data.grants) grant.revokedAt ??= Date.now();
    for (const invite of data.invitations) {
      if (invite.status !== 'accepted') invite.status = 'revoked';
      delete invite.emailHash; delete invite.emailMasked;
    }
  });
}

export type FamilyAccount =
  | { kind: 'responsible'; accountId: string; name: string }
  | { kind: 'parent'; accountId: string; name: string; childKeys: string[]; grantIds: string[] }
  | { kind: 'unclaimed' | 'uninvited'; accountId: string };

/** The account is attested by the private gate; a browser-supplied role is never trusted. */
export async function familyAccount(request: Request): Promise<FamilyAccount | null> {
  const identity = readPorteIdentity(request);
  return identity ? familyAccountById(identity.accountId) : null;
}

/** Server-owned account references only (gate assertion, credential or OAuth grant). */
export async function familyAccountById(accountId: string): Promise<FamilyAccount | null> {
  const config = readSyncConfig();
  if (!id.safeParse(accountId).success || !config.enabled || !config.code) return null;
  const identity = { accountId };
  const adults = await getAdultRegistry(config.dataDir, config.code).read();
  if (!adults.responsibleAccountId) return { kind: isDesignatedOwner(accountId) ? 'unclaimed' : 'uninvited', ...identity };
  if (adults.responsibleAccountId === identity.accountId)
    return { kind: 'responsible', ...identity, name: adults.adults.find(a => a.accountId === identity.accountId)!.name };
  const grants = await sharingTransaction(data => data.grants.filter(g => g.accountId === identity.accountId && g.revokedAt === undefined), false);
  if (!grants.length) return { kind: 'uninvited', ...identity };
  // An accepted invitation creates a family parent, with the same child access as
  // the responsible parent. Only inviting adults and deleting the responsible
  // account remain reserved. Historical child selections remain audit metadata.
  const { familyChildren } = await import('@/server/agent/service');
  return { kind: 'parent', ...identity, name: grants[0].name,
    childKeys: (await familyChildren()).map(child => child.key), grantIds: grants.map(g => g.id) };
}

export async function activeFamilyParent(accountId: string, grantId?: string): Promise<boolean> {
  const account = await familyAccountById(accountId);
  // Before the first responsible account is claimed, the existing code/passkey
  // bootstrap remains valid; this reader never grants a session by itself.
  if (account?.kind === 'parent') return typeof grantId === 'string' && account.grantIds.includes(grantId);
  return grantId === undefined && (account?.kind === 'responsible' || account?.kind === 'unclaimed');
}
