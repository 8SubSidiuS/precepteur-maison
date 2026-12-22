import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { assertDelegationJson, delegationRequestSchema, prepareProviderInput } from '@/engines/delegation/contract';
import type { ProviderInput, ProviderReply } from '@/engines/delegation/types';
import { parentPreparationRequestSchema, prepareParentPreparationInput, PARENT_PREPARATION_PROMPT_VERSION, type ParentPreparationContext, type ParentPreparationReply } from '@/engines/parent-preparation/contract';
import { runParentClaude, runParentClaudePreparation } from './runner';
import type { ParentClaudeBaseResult, ParentClaudePreparationResult, ParentClaudeResult } from './types';

const MAX_BODY_BYTES = 16_384;
const MAX_PREPARATION_BODY_BYTES = 32_768;
const MAX_CALLS = 6;
const MAX_IDS = 128;
const SESSION_MS = 30 * 60_000;
const RUN_MS = 120_000;
const MODEL = 'claude-opus-5-5';
type Runner = (input: ProviderInput, options: { signal: AbortSignal }) => Promise<ParentClaudeResult>;
type PreparationRunner = (input: ParentPreparationContext, options: { signal: AbortSignal }) => Promise<ParentClaudePreparationResult>;
type BridgeResult = ParentClaudeBaseResult<ProviderReply | ParentPreparationReply>;
export interface ParentClaudeBridgeOptions {
  origin: string;
  includedUsageOnlyDeclared: true;
  port?: number;
  run?: Runner;
  prepare?: PreparationRunner;
  /** Test seams may shorten, never extend, production limits. */
  sessionDurationMs?: number;
  runTimeoutMs?: number;
}

export function validateParentOrigin(value: string): string {
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error('Une origine HTTP locale ou HTTPS exacte est nécessaire.'); }
  if (parsed.origin !== value || parsed.username || parsed.password
    || !((parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) || parsed.protocol === 'https:')) {
    throw new Error('Utilisez une origine exacte, sans chemin, identifiants, paramètres ni fragment. HTTP est limité à localhost.');
  }
  return value;
}

function respond(response: ServerResponse, code: number, value: unknown): void {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(value));
}

class BodyError extends Error {
  constructor(readonly status: number) { super('Corps de requête JSON invalide.'); }
}

async function readJson(request: IncomingMessage, maximumBytes = MAX_BODY_BYTES): Promise<unknown> {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json'
    || request.headers['content-encoding'] || request.headers['transfer-encoding'] && request.headers['content-length']) throw new BodyError(415);
  const length = request.headers['content-length'];
  if (length && (!/^\d+$/.test(length) || Number(length) > maximumBytes)) throw new BodyError(413);
  const chunks: Buffer[] = []; let bytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > maximumBytes) throw new BodyError(413);
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new BodyError(400); }
}

/** Personal loopback companion. It never reads Claude credentials or writes a child project. */
export async function startParentClaudeBridge(options: ParentClaudeBridgeOptions) {
  const origin = validateParentOrigin(options.origin);
  if (options.includedUsageOnlyDeclared !== true) throw new Error('Confirmez que les crédits supplémentaires sont désactivés avant le démarrage.');
  const port = options.port ?? 4319;
  if (!Number.isInteger(port) || (port !== 0 && (port < 1024 || port > 65_535))) throw new Error('Port local invalide.');
  const shorten = (value: number | undefined, maximum: number) => value === undefined ? maximum : Number.isInteger(value) && value >= 1 && value <= maximum ? value : (() => { throw new Error('Limite locale invalide.'); })();
  const sessionMs = shorten(options.sessionDurationMs, SESSION_MS), runMs = shorten(options.runTimeoutMs, RUN_MS);
  const token = randomBytes(32).toString('hex');
  const expiresAt = Date.now() + sessionMs;
  const run = options.run ?? runParentClaude;
  const prepare = options.prepare ?? runParentClaudePreparation;
  const ids = new Set<string>();
  let calls = 0, quota = false, closing = false;
  let active: { id: string; controller: AbortController } | null = null;
  let activeCompletion: Promise<BridgeResult> | null = null;
  let boundPort = port;
  const expired = () => closing || Date.now() >= expiresAt;
  const quotaReached = () => quota || calls >= MAX_CALLS || ids.size >= MAX_IDS;
  const status = () => ({
    status: expired() ? 'expired' : quotaReached() ? 'quota' : active ? 'busy' : 'ready',
    mode: 'parent-fictional-lab', model: MODEL, includedUsageOnlyDeclared: true,
    capabilities: ['fictional-lab', 'parent-preparation-text'],
    calls, remainingCalls: quotaReached() ? 0 : MAX_CALLS - calls, expiresAt,
    ...(active ? { activeRequestId: active.id } : {}),
  });
  const server = createServer((request, response) => { void handle(request, response); });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 1_000;
  server.maxHeadersCount = 30;

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // DNS rebinding, cross-site forms and URL-carried tokens are rejected before
    // reading body bytes or reaching a subprocess.
    if (request.headers.host !== `127.0.0.1:${boundPort}` || request.headers.origin !== origin) {
      respond(response, 403, { status: 'forbidden' }); return;
    }
    if (!['/status', '/run', '/prepare', '/cancel'].includes(request.url ?? '')) { respond(response, 404, { status: 'invalid' }); return; }
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    if (request.method === 'OPTIONS') {
      const headers = String(request.headers['access-control-request-headers'] ?? '').toLowerCase().split(',').map(h => h.trim()).filter(Boolean);
      const method = request.headers['access-control-request-method'];
      const expectedMethod = request.url === '/status' ? 'GET' : 'POST';
      if (method !== expectedMethod || headers.some(h => !['authorization', 'content-type'].includes(h))) { respond(response, 403, { status: 'forbidden' }); return; }
      response.setHeader('Access-Control-Allow-Methods', expectedMethod);
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      if (request.headers['access-control-request-private-network'] === 'true') response.setHeader('Access-Control-Allow-Private-Network', 'true');
      response.setHeader('Cache-Control', 'no-store'); response.writeHead(204); response.end(); return;
    }
    const supplied = Buffer.from(request.headers.authorization ?? ''), expected = Buffer.from(`Bearer ${token}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) { respond(response, 401, { status: 'unauthorized' }); return; }
    if (request.headers.cookie) { respond(response, 403, { status: 'forbidden' }); return; }
    if (request.method === 'GET' && request.url === '/status') { respond(response, 200, status()); return; }
    if (request.method !== 'POST' || request.url === '/status') { respond(response, 405, { status: 'invalid' }); return; }
    if (expired()) { respond(response, 410, { status: 'expired' }); return; }
    try {
      const maximumBytes = request.url === '/prepare' ? MAX_PREPARATION_BODY_BYTES : MAX_BODY_BYTES;
      const body = await readJson(request, maximumBytes);
      if (expired()) { respond(response, 410, { status: 'expired' }); return; }
      assertDelegationJson(body, maximumBytes);
      if (request.url === '/cancel') {
        const parsed = z.object({ requestId: z.string().min(1).max(160) }).strict().safeParse(body);
        if (!parsed.success) { respond(response, 400, { status: 'invalid' }); return; }
        const id = parsed.data.requestId;
        if (!ids.has(id) && ids.size >= MAX_IDS) { respond(response, 429, { status: 'quota' }); return; }
        ids.add(id);
        if (active?.id === id) active.controller.abort('stopped');
        respond(response, 200, { status: 'stopped' }); return;
      }
      let requestId: string, binding: unknown;
      let invoke: ((signal: AbortSignal) => Promise<BridgeResult>) | undefined;
      let localResult: BridgeResult | undefined;
      const metadata = request.url === '/prepare' ? { promptVersion: PARENT_PREPARATION_PROMPT_VERSION } : {};
      if (request.url === '/prepare') {
        const parsed = z.object({ request: parentPreparationRequestSchema }).strict().safeParse(body);
        if (!parsed.success) { respond(response, 400, { status: 'invalid' }); return; }
        const prepared = prepareParentPreparationInput(parsed.data.request);
        binding = prepared.binding; requestId = prepared.binding.requestId;
        if (prepared.kind !== 'ready') {
          localResult = { status: 'refused', reply: { kind: 'refusal', reason: prepared.reason }, model: MODEL };
        } else invoke = signal => prepare(prepared.input, { signal });
      } else {
        const parsed = z.object({ request: delegationRequestSchema }).strict().safeParse(body);
        if (!parsed.success) { respond(response, 400, { status: 'invalid' }); return; }
        const data = parsed.data.request;
        if (data.binding.ownerId !== 'fictional-adult-lab' || data.binding.projectId !== 'fictional-quay'
          || !data.binding.versionId.startsWith('fictional-') || data.activityId !== 'cap-quai-sequence'
          || data.contract.situation !== 'project' || data.contract.action !== 'propose-program') {
          respond(response, 403, { status: 'forbidden' }); return;
        }
        binding = data.binding; requestId = data.binding.requestId;
        const prepared = prepareProviderInput(data);
        if (prepared.kind !== 'ready') {
          localResult = { status: prepared.kind, reply: prepared.kind === 'refused' ? { kind: 'refusal', reason: prepared.reason } : prepared, model: MODEL };
        } else invoke = signal => run({ ...prepared.input, tools: [] }, { signal });
      }
      if (ids.has(requestId)) { respond(response, 409, { status: 'replayed' }); return; }
      if (active) { respond(response, 409, { status: 'busy' }); return; }
      if (quotaReached()) { respond(response, 429, { status: 'quota' }); return; }
      if (localResult) { respond(response, 200, { ...localResult, binding, ...metadata }); return; }
      if (!invoke) { respond(response, 400, { status: 'invalid' }); return; }
      const execute = invoke;
      ids.add(requestId); calls++;
      const controller = new AbortController(); active = { id: requestId, controller };
      const onClose = () => { if (!response.writableEnded) controller.abort('stopped'); };
      response.on('close', onClose);
      const timeout = setTimeout(() => controller.abort('timeout'), runMs);
      let result: BridgeResult;
      let runnerSettled = false;
      const aborted = new Promise<BridgeResult>(resolve => {
        controller.signal.addEventListener('abort', () => resolve({ status: controller.signal.reason === 'timeout' ? 'timeout' : 'stopped', model: MODEL }), { once: true });
      });
      const providerPromise = Promise.resolve().then(() => controller.signal.aborted
        ? { status: 'stopped' as const, model: MODEL as 'claude-opus-5-5' }
        : execute(controller.signal))
        .finally(() => { runnerSettled = true; if (active?.controller === controller) active = null; if (activeCompletion === providerPromise) activeCompletion = null; });
      activeCompletion = providerPromise;
      try {
        result = await Promise.race([providerPromise, aborted]);
        // A late result cannot win a stop/expiry, even if the provider ignored its signal.
        if (controller.signal.aborted || expired()) result = { status: controller.signal.reason === 'timeout' ? 'timeout' : 'stopped', model: MODEL };
        if (result.status === 'quota') quota = true;
      } catch { result = { status: controller.signal.aborted ? 'stopped' : 'unavailable', model: MODEL }; }
      finally {
        clearTimeout(timeout); response.off('close', onClose);
        // Retain the busy slot until subprocess cleanup completes. An ignoring
        // runner cannot create concurrent requests after an early stop response.
        if (runnerSettled && active?.controller === controller) active = null;
      }
      respond(response, 200, { ...result, binding, ...metadata });
    } catch (error) {
      respond(response, error instanceof BodyError ? error.status : 400, { status: 'invalid' });
    }
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Adresse locale indisponible.');
  boundPort = address.port;
  const sessionTimeout = setTimeout(() => active?.controller.abort('expired'), sessionMs);
  sessionTimeout.unref();
  return {
    server, token, port: boundPort, origin, expiresAt,
    pairingUrl: `${origin}/parents/labo/delegation#claude-parent=${token}&claude-port=${boundPort}`,
    preparationPairingUrl: `${origin}/parents/devoirs/preparer#claude-parent=${token}&claude-port=${boundPort}`,
    async close() {
      if (closing) return;
      closing = true; clearTimeout(sessionTimeout); active?.controller.abort('stopped');
      await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
      // The launcher exits after this promise. Leave time for the runner's
      // SIGTERM → SIGKILL escalation and reaping before terminating that loop.
      const completion = activeCompletion;
      if (completion) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try { await Promise.race([completion.catch(() => undefined), new Promise<void>(resolve => { timer = setTimeout(resolve, 1500); })]); }
        finally { clearTimeout(timer); }
      }
    },
  };
}
