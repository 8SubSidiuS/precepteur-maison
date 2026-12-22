import { z } from 'zod';
import { isIsoDay } from '@/engines/daily-life/day-clock';
import { defaults, END, MIN, parentDefaults, START } from '@/shared/reminders';
import { familyFile, readFamilyFile } from '@/server/famille/child-accounts';
import { writeFileAtomically } from '@/server/sync/atomic';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { hash } from '@/server/agent/storage';
import { readSyncConfig } from '@/server/sync/config';

const token = z.string().regex(/^[a-zA-Z0-9_-]{32}$/);
const day = z.string().refine(isIsoDay);
const minute = z
  .number()
  .int()
  .min(START)
  .max(END - 1);
const time = z.number().int().nonnegative();
export const subscription = z
  .object({
    endpoint: z.string().url().max(2048),
    keys: z
      .object({ auth: z.string().regex(/^[a-zA-Z0-9_-]{22}$/), p256dh: z.string().regex(/^[a-zA-Z0-9_-]{87}$/) })
      .strict(),
  })
  .strict();
const preferences = z
  .object({ help: z.boolean(), evening: z.boolean(), challenge: z.boolean(), at: minute })
  .strict();
const schedule = z
  .object({
    style: z.enum(['normal', 'chosen', 'backup']),
    hours: z.array(minute.nullable()).length(7),
    pauseUntil: z.union([day, z.literal('')]),
  })
  .strict()
  .refine((s) => s.style !== 'backup' || s.hours.every((h) => h === null || h + 15 < END));
const motive = z.enum(['help', 'start', 'instruction', 'check', 'material']);
const id = z.string().min(1).max(255);
const fingerprint = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const request = z.object({
  id: z.string().uuid(),
  created: time,
  work: id,
  tipDigest: fingerprint.optional(),
  delayed: z.boolean().optional(),
  step: z.number().int().min(1).max(200).optional(),
  owner: id.optional(),
  ownerScope: id.optional(),
  reason: motive,
  eta: time.optional(),
});
const booking = z.object({ token, day, at: minute, requested: z.boolean().optional() }).strict();
const family = z.object({
  settings: schedule,
  elsewhere: z.array(z.object({ token, day })).max(150),
  feedback: z.array(z.object({ day, from: minute, to: minute })).max(30),
  muted: z.string().optional(),
  taken: z.array(time),
  postponed: z.array(time),
  skipped: z.array(time),
  later: booking.optional(),
  pc: z.object({ token, day }).optional(),
  asked: z.array(time),
  request: request.optional(),
  shared: z.object({ token, day, at: time }).optional(),
  lastSuggestion: z.string().optional(),
});
const entry = z.object({
  account: id,
  person: z.enum(['child', 'parent']),
  child: id.optional(),
  scope: id,
  sub: subscription.optional(),
  vapid: fingerprint.optional(),
  prefs: preferences,
  lastTest: time.optional(),
  testTag: z.string().regex(/^[A-Za-z0-9_-]{24}$/).optional(),
});
const delivery = z.object({
  key: id,
  endpoint: id,
  scope: id.optional(),
  child: id.optional(),
  token: token.optional(),
  at: time,
  attempts: z.number().int(),
  retry: time.optional(),
});
const schema = z.object({
  version: z.literal(1),
  children: z.record(z.string(), family),
  accounts: z.array(entry),
  deliveries: z.array(delivery),
});
export type Records = z.infer<typeof schema>;
export type Family = z.infer<typeof family>;
export type Entry = z.infer<typeof entry>;
export type Subscription = z.infer<typeof subscription>;

export const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('settings'), settings: schedule, previous: schedule }),
  z.strictObject({ action: z.literal('prefs'), prefs: preferences, previous: preferences }),
  z.strictObject({ action: z.literal('subscribe'), sub: subscription, previous: fingerprint.optional() }),
  z.strictObject({ action: z.literal('unsubscribe'), endpointId: fingerprint }),
  z.strictObject({ action: z.literal('test'), endpointId: fingerprint }),
  z.strictObject({ action: z.literal('presence'), working: z.boolean() }),
  z.strictObject({
    action: z.literal('ask'),
    work: id,
    step: z.number().int().positive().max(200).optional(),
    instruction: fingerprint.optional(),
    reason: motive,
  }),
  z.strictObject({
    action: z.literal('claim'),
    id: z.string().uuid(),
    minutes: z.union([z.literal(0), z.literal(10)]),
  }),
  z.strictObject({ action: z.literal('close'), id: z.string().uuid() }),
  z.strictObject({ action: z.literal('book'), previous: booking.optional(), token, day, at: minute }),
  z.strictObject({ action: z.literal('postpone'), previous: booking.optional(), token }),
  z.strictObject({ action: z.literal('cancelBook'), booking }),
  z.strictObject({ action: z.literal('pc'), previous: booking.optional(), token }),
  z.strictObject({ action: z.literal('elsewhere'), token }),
  z.strictObject({ action: z.literal('undo'), token }),
  z.strictObject({ action: z.literal('quiet'), previous: booking.optional() }),
  z.strictObject({ action: z.literal('share'), token }),
  z.strictObject({ action: z.literal('dismiss'), previous: schedule }),
]);
export type Command = z.infer<typeof command>;
export const payload = z
  .object({ child: id, person: z.enum(['child', 'parent']), context: z.string().length(43), command })
  .strict();
export const endpointId = (sub: Subscription) => hash(sub.endpoint);
export function childRecord(data: Records, child: string) {
  return (data.children[child] ??= {
    settings: structuredClone(defaults),
    elsewhere: [],
    feedback: [],
    asked: [],
    taken: [],
    skipped: [],
    postponed: [],
  });
}
export function entryFor(data: Records, account: string, scope: string, child?: string) {
  // Une nouvelle invitation ne reprend jamais l’abonnement d’un ancien accès.
  data.accounts = data.accounts.filter((a) => a.account !== account || a.scope === scope);
  const match = data.accounts.find((a) => a.account === account && a.scope === scope && a.child === child);
  if (match) return match;
  const entry: Entry = { account, scope, person: child ? 'child' : 'parent', child, prefs: { ...parentDefaults } };
  data.accounts.push(entry);
  return entry;
}
export async function removeDevice(account: string, person: Entry['person']) {
  // La révocation du compte reste prioritaire si le fichier des rappels est illisible.
  // Le distributeur vérifie aussi le droit courant avant chaque envoi.
  try {
    const data = await readRecords();
    const accounts = data.accounts.filter((s) => s.account !== account || s.person !== person);
    if (accounts.length !== data.accounts.length) {
      for (const family of Object.values(data.children)) {
        if (family.request?.owner === account) releaseOwner(family.request);
      }
      await save({ ...data, accounts });
    }
  } catch {
    console.warn('[Précepteur] Nettoyage des rappels incomplet après retrait de l’accès.');
  }
}
export function releaseOwner(r: NonNullable<Family['request']>) {
  delete r.owner;
  delete r.ownerScope;
  delete r.eta;
  delete r.delayed;
}
export function expire(f: Family, now: number) {
  if (f.request && Math.max(f.request.created + 30 * MIN, (f.request.eta ?? 0) + 5 * MIN) <= now) delete f.request;
  f.asked = f.asked.filter((t) => now - t < 60 * MIN);
  for (const key of ['taken', 'skipped', 'postponed'] as const)
    f[key] = f[key].filter((t) => now - t < 7 * 1440 * MIN);
}
// Toutes les mutations, y compris les réservations d'envoi, passent par withAgentLifecycle.
// Un seul écrivain dans l'instance Next de la famille. Aucun contenu scolaire dans ce fichier.
export const readRecords = () =>
  readFamilyFile<Records>(familyFile('reminders.json'), schema, {
    version: 1,
    children: {},
    accounts: [],
    deliveries: [],
  });
export async function save(data: Records) {
  for (const family of Object.values(data.children)) expire(family, Date.now());
  data.deliveries = data.deliveries.filter((s) => Date.now() - s.at < 48 * 60 * MIN);
  await writeFileAtomically(familyFile('reminders.json'), JSON.stringify(schema.parse(data)));
}

declare global {
  var __precepteurActiveStudy: Map<string, { until: number; worked: number }> | undefined;
}
function activityKey(child: string) {
  const { code, dataDir } = readSyncConfig();
  return hash([code, dataDir, child, agentFamilyGeneration()].join('/'));
}
// Aucun journal de présence, ni frappe, ni page enregistrée.
export function presence(child: string, now: number, working?: boolean) {
  const active = (globalThis.__precepteurActiveStudy ??= new Map());
  const key = activityKey(child);
  const old = active.get(key);
  if (working !== undefined)
    active.set(key, { until: now + 150 * 1000, worked: working ? now : (old?.worked ?? 0) });
  return active.get(key);
}
