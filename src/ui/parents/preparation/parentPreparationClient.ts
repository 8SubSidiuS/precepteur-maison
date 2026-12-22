import {
  parentPreparationRequestSchema, parseParentPreparationReply, PARENT_PREPARATION_PROMPT_VERSION,
  type ParentPreparationRequest, type ParentPreparationReply,
} from '@/engines/parent-preparation/contract';
import { CONNECTOR_MESSAGES, type ConnectorStatus, type ParentClaudePairing } from '../delegation/parentClaudeClient';

export interface PreparationResult { status: string; reply?: ParentPreparationReply; promptVersion?: string }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
async function read(response: Response): Promise<Record<string, unknown>> {
  if (!response.body) throw new Error('invalid');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 65_536) { await reader.cancel(); throw new Error('invalid'); }
      text += decoder.decode(part.value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    if (!object(value)) throw new Error('invalid');
    return value;
  } finally { reader.releaseLock(); }
}

/** No credentials or parent/child profile enter this transport; pairing is page-memory only. */
export class ParentPreparationClient {
  private blocked = false;
  private active: (() => void) | null = null;
  constructor(private pairing: ParentClaudePairing, private fetcher: typeof fetch = fetch) {
    if (!/^[a-f0-9]{64}$/.test(pairing.token) || !Number.isInteger(pairing.port) || pairing.port < 1 || pairing.port > 65535) throw new Error('invalid');
  }
  private send(path: string, body?: unknown, signal?: AbortSignal) {
    return this.fetcher.call(globalThis, `http://127.0.0.1:${this.pairing.port}${path}`, {
      method: body === undefined ? 'GET' : 'POST', credentials: 'omit', mode: 'cors', cache: 'no-store', redirect: 'error', signal,
      headers: { Authorization: `Bearer ${this.pairing.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  async status(): Promise<ConnectorStatus> {
    const value = await read(await this.send('/status', undefined, AbortSignal.timeout(5000)));
    if (typeof value.status === 'string' && Object.hasOwn(CONNECTOR_MESSAGES, value.status) && !['quota', 'expired', 'busy'].includes(value.status)) throw new Error(value.status);
    if (value.mode !== 'parent-fictional-lab' || !Array.isArray(value.capabilities) || !value.capabilities.includes('parent-preparation-text')) throw new Error('upgrade');
    if (value.includedUsageOnlyDeclared !== true || value.model !== 'claude-opus-5-5'
      || !['ready', 'busy', 'quota', 'expired'].includes(String(value.status))
      || !Number.isInteger(value.calls) || Number(value.calls) < 0 || Number(value.calls) > 6
      || !Number.isInteger(value.remainingCalls) || Number(value.remainingCalls) < 0 || Number(value.remainingCalls) > 6
      || typeof value.expiresAt !== 'number' || !Number.isFinite(value.expiresAt)) throw new Error('invalid');
    if (value.status === 'expired' || value.status === 'quota' || value.remainingCalls === 0) this.blocked = true;
    return { status: this.blocked && value.status === 'ready' ? 'quota' : value.status, model: value.model,
      calls: value.calls, remainingCalls: this.blocked ? 0 : value.remainingCalls, expiresAt: value.expiresAt } as ConnectorStatus;
  }
  stop() { this.active?.(); }
  async prepare(raw: ParentPreparationRequest, timeoutMs = 125_000): Promise<PreparationResult> {
    if (this.blocked) return { status: 'quota' };
    if (this.active) return { status: 'busy' };
    const parsed = parentPreparationRequestSchema.safeParse(raw);
    if (!parsed.success || parsed.data.context.schoolPolicy !== 'allowed') return { status: 'invalid' };
    const snapshot = parsed.data;
    const controller = new AbortController();
    let stopped = false;
    let resolveStop!: (value: PreparationResult) => void;
    const cancellation = new Promise<PreparationResult>(resolve => { resolveStop = resolve; });
    const stop = (status = 'stopped') => {
      if (stopped) return;
      stopped = true; controller.abort();
      void this.send('/cancel', { requestId: snapshot.requestId }, AbortSignal.timeout(5000)).catch(() => {});
      resolveStop({ status });
    };
    const cancel = () => stop(); this.active = cancel;
    const timer = setTimeout(() => stop('timeout'), Math.min(125_000, Math.max(1, timeoutMs)));
    try {
      const work = (async (): Promise<PreparationResult> => {
        let response: Response;
        try { response = await this.send('/prepare', { request: snapshot }, controller.signal); }
        catch { return { status: stopped ? 'stopped' : 'unavailable' }; }
        const value = await read(response);
        if (stopped) return { status: 'stopped' };
        if (value.status === 'quota' || value.status === 'expired') this.blocked = true;
        if (typeof value.status !== 'string') return { status: 'invalid' };
        if (Object.hasOwn(CONNECTOR_MESSAGES, value.status)) return { status: value.status };
        if (!object(value.binding) || value.binding.requestId !== snapshot.requestId || value.binding.draftId !== snapshot.draftId
          || value.binding.revision !== snapshot.revision || value.model !== 'claude-opus-5-5'
          || value.promptVersion !== PARENT_PREPARATION_PROMPT_VERSION) return { status: 'invalid' };
        const reply = parseParentPreparationReply(value.reply, snapshot.context);
        const expected = { draft: 'proposed', clarification: 'clarification', refusal: 'refused' }[reply.kind];
        return value.status === expected ? { status: value.status, reply, promptVersion: value.promptVersion } : { status: 'invalid' };
      })().catch((): PreparationResult => ({ status: stopped ? 'stopped' : 'invalid' }));
      return await Promise.race([work, cancellation]);
    } finally { clearTimeout(timer); if (this.active === cancel) this.active = null; }
  }
}

export function preparationMessage(status: string): string {
  if (status === 'upgrade') return 'Cette page a besoin d’une autre commande. Copiez celle qui est affichée ici, puis relancez-la dans le terminal.';
  return CONNECTOR_MESSAGES[status] ?? 'Claude n’a pas pu préparer le devoir. Votre brouillon est gardé. Vous pouvez réessayer.';
}
