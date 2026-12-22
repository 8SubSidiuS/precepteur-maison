import { z } from 'zod';
import { hash, secret } from '@/server/agent/storage';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { readJsonLimited } from '@/server/body';
import { takeRateLimit } from '@/server/rate-limit';
import { jsonNoStore } from '@/server/sync/http';
import { agentOrigin } from '@/server/agent/service';
import { paperInput } from '@/shared/paper';

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const transferInput = paperInput.omit({ submission: true }).extend({
  transfer: z.union([
    z.object({ action: z.enum(['create', 'pair']) }).strict(),
    z.object({ action: z.literal('close'), reader: token }).strict(),
    z
      .object({
        action: z.literal('receive'),
        reader: token,
        ticket: token.optional(),
        paired: z.literal(true).optional(),
      })
      .strict(),
    z.object({ action: z.enum(['next', 'pause']), reader: token, ticket: token }).strict(),
  ]),
});
const parcel = {
  confirmed: z.literal(true),
  encrypted: z
    .string()
    .min(128)
    .max(493000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
};
const upload = z.union([
  z.object({ writer: token }).strict(),
  z.object({ writer: token, ...parcel }).strict(),
  z.object({ writer: token, claim: token }).strict(),
  z.object({ claim: token, after: token.nullable() }).strict(),
  z.object({ claim: token, ticket: token, ...parcel }).strict(),
]);

// Une seule fenêtre de dépôt par ordinateur. Le lecteur privé, le QR initial et le
// secret généré sur le téléphone au premier scan sont trois droits distincts.
type Homework = { scope: string; step: number; edition: string };
type Link = Homework & {
  ticket: string;
  claimHash?: string;
  paused: boolean;
  wake?: () => void;
};
type Slot = {
  owner: string;
  writerHash: string;
  expires: number;
  generation: number;
  packet?: string;
  wake?: () => void;
  timeout?: NodeJS.Timeout;
  link?: Link;
};
declare global {
  var __precepteurPhotoSlots: Map<string, Slot> | undefined;
}
const slots = () => (globalThis.__precepteurPhotoSlots ??= new Map<string, Slot>());
const ttl = 5 * 60_000;
const homeworkTtl = 2 * 60 * 60_000;
const reply = (status: number, body: object = {}) =>
  jsonNoStore(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

function discard(id: string) {
  const item = slots().get(id);
  if (!item) return;
  slots().delete(id);
  clearTimeout(item.timeout);
  item.packet = undefined;
  item.wake?.();
  item.link?.wake?.();
}
function arm(id: string, item: Slot, duration: number) {
  clearTimeout(item.timeout);
  item.expires = Date.now() + duration;
  item.timeout = setTimeout(() => discard(id), duration);
  item.timeout.unref();
}
function active(id: string, item: Slot) {
  if (slots().get(id) !== item) return false;
  if (Date.now() >= item.expires || agentFamilyGeneration() !== item.generation) {
    discard(id);
    return false;
  }
  return true;
}
function wait(listener: { wake?: () => void }, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      if (listener.wake === done) listener.wake = undefined;
      resolve();
    };
    const timer = setTimeout(done, 10000);
    listener.wake = done;
    signal.addEventListener('abort', done, { once: true });
    if (signal.aborted) done();
  });
}

export async function paperTransfer(
  request: Request,
  action: z.infer<typeof transferInput>['transfer'],
  owner: string | undefined,
  homework: Homework | undefined,
  recheck: () => Promise<boolean>,
) {
  if (!owner) {
    // Une autorisation retirée invalide aussi la page en attente, sans livrer la photo.
    if ('reader' in action && homework) {
      const id = hash(action.reader);
      if (slots().get(id)?.link?.scope === homework.scope) discard(id);
    }
    return reply(403);
  }
  if (action.action === 'create' || action.action === 'pair') {
    if (action.action === 'pair' && !homework) return reply(403);
    if (slots().size >= 16 || !takeRateLimit('photo-create', request, { limit: 12, windowMs: 60000 }).allowed)
      return reply(429);
    const writer = secret(),
      reader = secret(),
      id = hash(reader);
    const link =
      action.action === 'pair' && homework ? { ...homework, ticket: secret(), paused: false } : undefined;
    const item: Slot = {
      owner,
      writerHash: hash(writer),
      generation: agentFamilyGeneration(),
      expires: 0,
      link,
    };
    slots().set(id, item);
    arm(id, item, ttl);
    return reply(200, { writer, reader, ttl, ticket: link?.ticket });
  }
  if (!('reader' in action)) return reply(400);
  const id = hash(action.reader);
  const item = slots().get(id);
  if (!item || !active(id, item)) return reply(410);
  const link = item.link;
  if (link ? link.scope !== homework?.scope : item.owner !== owner) return reply(410);
  if (action.action === 'close') {
    discard(id);
    return reply(200);
  }
  if (link && link.edition !== homework?.edition) {
    discard(id);
    return reply(410);
  }
  if (action.action === 'next') {
    if (!link?.claimHash || !homework || link.ticket !== action.ticket) return reply(410);
    // Changer le ticket avant de réveiller les deux attentes, même en cas de nouvel essai
    // du même exercice. Un accusé tardif ne peut alors fermer le nouvel envoi.
    link.ticket = secret();
    link.step = homework.step;
    link.paused = false;
    item.owner = owner;
    item.packet = undefined;
    arm(id, item, homeworkTtl);
    item.wake?.();
    link.wake?.();
    return reply(200, { ticket: link.ticket });
  }
  if (item.owner !== owner || link?.ticket !== action.ticket || link?.paused) return reply(410);
  if (action.action === 'pause' && link) {
    link.paused = true;
    item.packet = undefined;
    item.wake?.();
    link.wake?.();
    return reply(200);
  }
  if (action.action !== 'receive') return reply(400);
  if (item.wake) return reply(409);
  const current = () =>
    active(id, item) && !request.signal.aborted && link?.ticket === action.ticket && !link?.paused;
  if (!item.packet && !(link?.claimHash && !action.paired)) await wait(item, request.signal);
  if (!current()) return reply(410);
  if (!item.packet) return reply(200, { waiting: true, paired: link ? !!link.claimHash : undefined });
  const allowed = await recheck();
  if (!current()) return reply(410);
  if (!allowed) {
    discard(id);
    return reply(403);
  }
  return reply(200, { encrypted: item.packet, paired: link ? true : undefined });
}

// Seul le numéro de l'étape ouverte est visible sur le téléphone. Pas de consigne,
// de nom, de droit de lecture des images ni de déclenchement direct de Codex.
export async function depositPhoto(request: Request) {
  try {
    if (
      request.headers.get('origin') !== agentOrigin() ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json'
    )
      return reply(403);
    if (!takeRateLimit('photo-deposit', request, { limit: 25, windowMs: 60000 }).allowed) return reply(429);
    const raw = await readJsonLimited(request, 494000);
    if (!raw.ok) return reply(raw.reason === 'too-large' ? 413 : 400);
    const parsed = upload.safeParse(raw.body);
    if (!parsed.success) return reply(400);
    const data = parsed.data;
    const claimHash = 'claim' in data ? hash(data.claim) : undefined;
    const writerHash = 'writer' in data ? hash(data.writer) : undefined;
    for (const [id, item] of slots()) {
      if (!active(id, item)) continue;
      const link = item.link;
      if (link) {
        if (!claimHash) continue;
        if ('writer' in data) {
          if (writerHash !== item.writerHash || (link.claimHash && link.claimHash !== claimHash)) continue;
          if (!link.claimHash) {
            link.claimHash = claimHash;
            arm(id, item, homeworkTtl);
            item.wake?.();
          }
        }
        if (link.claimHash !== claimHash) continue;
        if (!('encrypted' in data)) {
          const ticket = () => (link.paused || item.packet ? null : link.ticket);
          if ('after' in data && ticket() === data.after) {
            if (link.wake) return reply(409);
            await wait(link, request.signal);
          }
          if (!active(id, item) || request.signal.aborted) return reply(410);
          return reply(200, { ticket: ticket(), step: ticket() ? link.step : undefined });
        }
        if (!('ticket' in data) || link.ticket !== data.ticket || link.paused || item.packet)
          return reply(409);
      } else if (claimHash || writerHash !== item.writerHash || item.packet) continue;
      if ('encrypted' in data) {
        item.packet = data.encrypted;
        item.wake?.();
        link?.wake?.();
      }
      return reply(200);
    }
    return reply(410);
  } catch {
    return reply(503);
  }
}
