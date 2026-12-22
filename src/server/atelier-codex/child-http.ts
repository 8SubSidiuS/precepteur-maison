import { briefSchema } from '@/shared/piko-level';
import { resumeLongReply, startLongReply } from '@/server/long-reply';
import { sceneRequest } from '@/shared/piko-scene';
import { privateText } from '@/shared/privateText';
import path from 'node:path';
import { z } from 'zod';
import { pikoBudget } from './piko-budget';
import { ideaSchema } from '@/shared/piko';
import { ATELIER_ERRORS, type AtelierErrorCode } from '@/shared/atelier-codex-errors';
import { readJsonLimited, TEXT_BODY_BYTES } from '@/server/body';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { agentOrigin, familyChildren } from '@/server/agent/service';
import { readPorteAssertionKey, readPorteIdentity } from '@/server/famille/porte-assertion';
import { familyAccountById } from '@/server/famille/sharing';
import { crossOriginRefusal, jsonNoStore } from '@/server/sync/http';
import { isChildKey, readSyncConfig } from '@/server/sync/config';
import { childAuthorityKeys, getDeviceRegistry, isDeviceToken } from '@/server/sync/devices';
import { readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import { atelierGrants, reserveAtelierQuota, reserveSceneQuota, sceneAccess, type Workshop } from './consent';
import { atelierCodexConfigured, AtelierWorkerError, generateAtelierSource, generateLevel, generatePiko, generateScene, pikoConfigured } from './provider';

const requestSchema = z.object({
  child: z.string().refine(isChildKey),
  instruction: z.string().refine(value => value.length <= 1200 && value.trim().length > 0),
  source: z.string().refine(value => value.length <= 10000),
}).strict();
const pikoSchema = requestSchema.pick({ child: true }).extend({ idea: ideaSchema });
const levelSchema = requestSchema.pick({ child: true }).extend({ level: briefSchema });
const sceneBody = requestSchema.pick({ child: true }).extend({ scene: sceneRequest });
const receiptSchema = requestSchema.pick({ child: true }).extend({ receipt: z.string().uuid() });
const outputSchema = z.string().refine(value => value.length <= 10000 && value.trim().length > 0);

const privateJson = (value: object, status = 200) => jsonNoStore(value, { status, headers: { 'Cache-Control': 'private, no-store' } });

declare global {
  var __precepteurAtelierInFlight: Set<string> | undefined;
}

function refused(code: AtelierErrorCode) {
  const { message, status } = ATELIER_ERRORS[code];
  return { body: { code, message }, status };
}
function refusal(code: AtelierErrorCode) {
  const { body, status } = refused(code);
  return privateJson(body, status);
}
/** A receipt only works for the same child, device, consent and kind of request. */
const ownerOf = (kind: Workshop, child: string, { grantId, deviceId }: { grantId: string; deviceId: string }) =>
  ['atelier', kind, child, grantId, deviceId].join('/');
const availability = (available: boolean) => privateJson({ available });

function captureChild(request: Request) {
  const { code, dataDir, enabled } = readSyncConfig();
  const accountId = readPorteIdentity(request)?.accountId;
  const token = readCookie(request, SYNC_COOKIE);
  if (!enabled || !code || !isDeviceToken(token) || !accountId && readPorteAssertionKey()) return null;
  return { config: { code, dataDir: path.resolve(dataDir) }, token, accountId,
    generation: agentFamilyGeneration(), signal: request.signal };
}

type ChildRequest = NonNullable<ReturnType<typeof captureChild>>;

async function childAdmission(request: ChildRequest, child: string, kind: Workshop) {
  const { config, accountId, token, generation, signal } = request;
  const current = readSyncConfig();
  if (current.code !== config.code || path.resolve(current.dataDir) !== config.dataDir ||
      generation !== agentFamilyGeneration() || signal.aborted || !(kind === 'grants' ? atelierCodexConfigured() : pikoConfigured())) return null;
  // The gate authenticates the incoming HTTP request. Its short attestation is not a
  // grant for generation. Re-read the admitted account and current device records here.
  if (accountId) {
    const account = await familyAccountById(accountId);
    if (!account || account.kind === 'parent') return null;
  }
  if (!(await familyChildren()).some(member => member.key === child)) return null;
  const grant = kind === 'scenes' ? (await sceneAccess(config))(child)
    : (await atelierGrants(config, kind)).find(grant => grant.child === child);
  if (!grant) return null;
  const device = await getDeviceRegistry(config.dataDir, config.code).findByToken(token);
  // Shared parent accounts may have child-shaped compatibility records. They confer no child authority.
  // Shared devices: the device must receive this child (a former "parent" device never had child authority).
  if (!device || device.familyAccountId || !childAuthorityKeys(device).includes(child) ||
      signal.aborted || 'expiresAt' in grant && Number(grant.expiresAt) <= Date.now()) return null;
  return { grantId: grant.id, deviceId: device.id };
}

export const atelierChildStatus = (request: Request) => status(request, 'grants');
export const pikoStatus = (request: Request) => handlePiko(request, false, 'piko');
export const atelierChildGenerate = (request: Request) => generate(request, 'grants');
export const pikoGenerate = (request: Request) => handlePiko(request, true, 'piko');

export const levelStatus = (request: Request) => handlePiko(request, false, 'levels');
export const levelGenerate = (request: Request) => handlePiko(request, true, 'levels');

export const sceneStatus = (request: Request) => handlePiko(request, false, 'scenes');
export const sceneGenerate = (request: Request) => handlePiko(request, true, 'scenes');

function pause(seconds: number) {
  const response = refusal('busy');
  response.headers.set('Retry-After', String(seconds));
  return response;
}

async function handlePiko(request: Request, write: boolean, kind: Exclude<Workshop, 'grants'>) {
  const slot = pikoBudget().enter(request, write);
  if (!slot.leave) return pause(slot.wait);
  try {
    return await (write ? generate(request, kind) : status(request, kind));
  } finally { slot.leave(); }
}

async function status(request: Request, kind: Workshop) {
  try {
    const child = new URL(request.url).searchParams.get('child');
    if (!isChildKey(child) || crossOriginRefusal(request)) return availability(false);
    const admitted = captureChild(request);
    return await withAgentLifecycle(async () => availability(Boolean(admitted && await childAdmission(admitted, child, kind))));
  } catch {
    return availability(false);
  }
}

async function generate(request: Request, kind: Workshop) {
  try {
    if (crossOriginRefusal(request) || request.headers.get('origin') !== agentOrigin()) return refusal('unavailable');
    const admitted = captureChild(request);
    if (!admitted) return refusal('unavailable');
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return refusal('invalid');
    }
    const piko = kind !== 'grants';
    const read = await readJsonLimited(request, kind === 'scenes' ? 2048 : piko ? 512 : TEXT_BODY_BYTES, { fatal: true },
      piko ? AbortSignal.any([request.signal, AbortSignal.timeout(5000)]) : undefined);
    if (!read.ok && read.reason === 'too-large') return refusal('too_large');
    const receipt = piko && read.ok ? receiptSchema.safeParse(read.body) : undefined;
    if (receipt?.success) {
      const { child, receipt: id } = receipt.data;
      const holder = await withAgentLifecycle(() => childAdmission(admitted, child, kind));
      if (!holder) return refusal('unavailable');
      const next = await resumeLongReply(ownerOf(kind, child, holder), id, request.signal);
      return next?.status === 503 && !('code' in next.body) || !next ? refusal('temporary') : privateJson(next.body, next.status);
    }
    const parsed = (kind === 'scenes' ? sceneBody : kind === 'levels' ? levelSchema : piko ? pikoSchema : requestSchema).safeParse(read.ok ? read.body : null);
    if (!parsed.success) return refusal('invalid');
    const { child } = parsed.data;
    // A game request outlives the HTTP request that started it. The receipt decides when to give up.
    const work = new AbortController();
    const signal = piko ? work.signal : request.signal;
    const start = await withAgentLifecycle(async () => {
      const before = await childAdmission(admitted, child, kind);
      if (!before) return { refusal: refusal('unavailable') };
      const scene = 'scene' in parsed.data ? parsed.data.scene : undefined;
      // Refuse before any quota or upstream call. The sentence itself is never logged or saved.
      if (scene && privateText(scene.prompt, (await familyChildren()).map(member => member.name))) return { refusal: refusal('private') };
      const idea = 'level' in parsed.data ? parsed.data.level : 'idea' in parsed.data ? parsed.data.idea : undefined;
      const known = idea && pikoBudget().inspect(before.grantId, idea);
      const check = known ?? (scene && pikoBudget().delay());
      if (known?.reply) {
        const response = privateJson(known.reply);
        response.headers.set('X-Piko-Reused', '1');
        return { refusal: response };
      }
      if (check?.wait) return { refusal: pause(check.wait) };
      const active = (globalThis.__precepteurAtelierInFlight ??= new Set());
      const family = admitted.config.dataDir;
      if (active.has(family)) return { refusal: refusal('busy') };
      const restoreQuota = await (scene ? reserveSceneQuota(admitted.config, child) : reserveAtelierQuota(admitted.config));
      if (!restoreQuota) return { refusal: refusal(scene ? 'child_quota' : 'quota') };

      let started = false;
      try {
        const current = await childAdmission(admitted, child, kind);
        if (!current || current.grantId !== before.grantId || current.deviceId !== before.deviceId || request.signal.aborted) {
          return { refusal: refusal('unavailable') };
        }
        // Start under the lock, but let the parent revoke while the provider works.
        // Handle rejection immediately, including when the caller disconnects.
        active.add(family);
        started = true;
        if (check) pikoBudget().start();
        return { processing: { family, active, current, key: known?.key, paced: !!check, result: runProvider(parsed.data, signal) } };
      } finally {
        if (!started) await restoreQuota();
      }
    });
    if (start.refusal) return start.refusal;
    const { family, active, current: started, result, key, paced } = start.processing;
    const finish = async () => {
      try {
        const reply = await result;
        if (paced && 'error' in reply && reply.error !== 'adult' && !signal.aborted) pikoBudget().failed();
        return await withAgentLifecycle(async () => {
          const current = await childAdmission({ ...admitted, signal }, child, kind);
          if (!current || current.deviceId !== started.deviceId || current.grantId !== started.grantId) return refused('unavailable');
          if ('error' in reply) return refused(reply.error);
          if ('rule' in reply || 'rocks' in reply) {
            if (key) pikoBudget().remember(key, reply);
            return { body: reply, status: 200 };
          }
          if ('steps' in reply) {
            pikoBudget().succeeded();
            return { body: reply, status: 200 };
          }
          const output = outputSchema.safeParse(reply.source);
          return output.success ? { body: { source: output.data }, status: 200 } : refused('temporary');
        });
      } catch {
        return refused('temporary');
      } finally {
        active.delete(family);
      }
    };
    if (!piko) {
      const { body, status } = await finish();
      return privateJson(body, status);
    }
    let accepted = false;
    const { body, status } = await startLongReply(ownerOf(kind, child, started), request.signal, stop => {
      accepted = true;
      if (stop.aborted) work.abort();
      stop.addEventListener('abort', () => work.abort(), { once: true });
      return finish();
    });
    if (!accepted) {
      // Too many answers are already waiting. Stop this one and free the family's turn.
      work.abort();
      active.delete(family);
      return refusal('busy');
    }
    return privateJson(body, status);
  } catch {
    return refusal('temporary');
  }
}

async function runProvider(input: z.infer<typeof requestSchema> | z.infer<typeof pikoSchema> | z.infer<typeof levelSchema> | z.infer<typeof sceneBody>, signal: AbortSignal): Promise<
  Awaited<ReturnType<typeof generatePiko>> | Awaited<ReturnType<typeof generateLevel>> |
  Awaited<ReturnType<typeof generateScene>> | { source: string } | { error: 'adult' | 'busy' | 'temporary' }
> {
  try {
    if ('scene' in input) return await generateScene(input.scene, signal);
    if ('level' in input) return await generateLevel(input.level, signal);
    if ('idea' in input) return await generatePiko(input.idea, signal);
    const { instruction, source } = input;
    return { source: await generateAtelierSource({ instruction, source }, signal) };
  } catch (error) {
    return { error: error instanceof AtelierWorkerError ? error.code : 'temporary' };
  }
}
