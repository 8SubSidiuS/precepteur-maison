import { prepareProviderInput } from '@/engines/delegation/contract';
import { parseProviderReply, validateReplyForContract } from '@/engines/delegation/tools';
import type { DelegationRequest, ProviderReply } from '@/engines/delegation/types';

export interface ParentClaudePairing { token: string; port: number }
export interface ConnectorStatus {
  status: 'ready' | 'busy' | 'quota' | 'expired'; model: 'claude-opus-5-5';
  calls: number; remainingCalls: number; expiresAt: number;
}
export interface ConnectorResult { status: string; reply?: ProviderReply }
export const CONNECTOR_MESSAGES: Record<string, string> = {
  stopped: 'Demande arrêtée. Si une réponse arrive, elle sera ignorée.',
  timeout: 'Claude n’a pas répondu à temps. La demande est arrêtée. Vous pouvez la relancer.',
  quota: 'La limite de demandes est atteinte : plus rien n’est envoyé à Claude. Si vous avez utilisé vos 6 demandes, relancez la commande dans le terminal. Sinon, attendez que la limite de votre abonnement Claude soit remise à zéro.',
  expired: 'Le lien a expiré. Relancez la commande dans le terminal, puis ouvrez le nouveau lien.',
  busy: 'Une demande est déjà en cours. Attendez sa réponse.',
  unauthenticated: 'Claude Code n’est pas connecté à votre abonnement. Tapez la commande claude auth login dans le terminal, puis réessayez.',
  'subscription-required': 'Il faut un abonnement Claude Pro ou Max. Les clés API ne sont pas acceptées ici.',
  'unsupported-cli': 'Cette version de Claude Code est trop ancienne. Mettez Claude Code à jour.',
  unauthorized: 'Ce lien a expiré ou est incorrect. Ouvrez le dernier lien affiché dans le terminal.',
  forbidden: 'L’adresse de ce site n’est pas celle de la commande lancée. Copiez de nouveau la commande affichée ici, puis relancez-la.',
  unavailable: 'Claude Code ne répond pas. Vérifiez que la commande tourne toujours dans le terminal, et que le navigateur a le droit d’accéder au réseau local.',
  invalid: 'Cette réponse est incorrecte ou répond à une autre demande. Elle a été écartée. Vous pouvez recommencer.',
  replayed: 'Cette demande a déjà été envoyée. Préparez-en une nouvelle.',
  limit: 'La réponse est trop longue. Elle a été écartée. Vous pouvez recommencer.',
};

/** The capability stays in this page's memory; no Anthropic credential crosses the browser. */
export function takeParentClaudePairing(location: Pick<Location, 'href'>, history: Pick<History, 'replaceState' | 'state'>): ParentClaudePairing | null {
  const url = new URL(location.href), fragment = new URLSearchParams(url.hash.slice(1));
  const token = fragment.get('claude-parent'), port = fragment.get('claude-port');
  if (token === null && port === null) return null;
  fragment.delete('claude-parent'); fragment.delete('claude-port');
  url.hash = fragment.toString();
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  if (!token || !/^[a-f0-9]{64}$/.test(token) || !port || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) return null;
  return { token, port: Number(port) };
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
async function readJson(response: Response): Promise<Record<string, unknown>> {
  if (!response.body) throw new Error('invalid');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, raw = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 24_000) { await reader.cancel(); throw new Error('invalid'); }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    raw += decoder.decode();
    const parsed: unknown = JSON.parse(raw);
    if (!object(parsed)) throw new Error('invalid');
    return parsed;
  } catch { throw new Error('invalid'); }
  finally { reader.releaseLock(); }
}

export class ParentClaudeClient {
  private base: string;
  private blocked = false;
  private active: (() => void) | null = null;
  constructor(private pairing: ParentClaudePairing, private fetcher: typeof fetch = fetch) {
    if (!/^[a-f0-9]{64}$/.test(pairing.token) || !Number.isInteger(pairing.port) || pairing.port < 1 || pairing.port > 65535) throw new Error('invalid');
    this.base = `http://127.0.0.1:${pairing.port}`;
  }
  private send(path: string, body?: unknown, signal?: AbortSignal) {
    return this.fetcher.call(globalThis, this.base + path, {
      method: body === undefined ? 'GET' : 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: { Authorization: `Bearer ${this.pairing.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal,
    });
  }
  async status(): Promise<ConnectorStatus> {
    const value = await readJson(await this.send('/status', undefined, AbortSignal.timeout(5000)));
    if (value.mode !== 'parent-fictional-lab' || value.includedUsageOnlyDeclared !== true || value.model !== 'claude-opus-5-5' || !['ready', 'busy', 'quota', 'expired'].includes(String(value.status)) || !Number.isInteger(value.calls) || Number(value.calls) < 0 || Number(value.calls) > 6 || !Number.isInteger(value.remainingCalls) || Number(value.remainingCalls) < 0 || Number(value.remainingCalls) > 6 || typeof value.expiresAt !== 'number' || !Number.isFinite(value.expiresAt)) {
      throw new Error(typeof value.status === 'string' && Object.hasOwn(CONNECTOR_MESSAGES, value.status) ? value.status : 'invalid');
    }
    if (value.status === 'quota' || value.status === 'expired' || value.remainingCalls === 0) this.blocked = true;
    return { status: this.blocked && value.status === 'ready' ? 'quota' : value.status, model: value.model, calls: value.calls, remainingCalls: this.blocked ? 0 : value.remainingCalls, expiresAt: value.expiresAt } as ConnectorStatus;
  }
  stop() { this.active?.(); }
  async run(request: DelegationRequest, timeoutMs = 125_000): Promise<ConnectorResult> {
    if (this.blocked) return { status: 'quota' };
    if (this.active) return { status: 'busy' };
    let snapshot: DelegationRequest, prepared: ReturnType<typeof prepareProviderInput>;
    try { snapshot = structuredClone(request); prepared = prepareProviderInput(snapshot); } catch { return { status: 'invalid' }; }
    if (prepared.kind !== 'ready') return { status: 'invalid' };
    // Also minimize the local transport, not just the provider projection.
    const payload = structuredClone(snapshot);
    payload.context.facts = payload.context.facts.filter(f => f.selected);
    payload.context.hypotheses = payload.context.hypotheses.filter(f => f.selected);
    if (!payload.context.shareSourceText) payload.context.sourceText = '';
    if (!payload.context.shareProgram) payload.context.program = { version: 1, blocks: [] };
    const controller = new AbortController();
    let stopped = false, deadline: ReturnType<typeof setTimeout>;
    let settleStop!: (result: ConnectorResult) => void;
    const cancellation = new Promise<ConnectorResult>(resolve => { settleStop = resolve; });
    const stop = (status = 'stopped') => {
      if (stopped) return;
      stopped = true; controller.abort();
      // A separate request is necessary: closing fetch alone cannot prove that the subprocess stopped.
      void this.send('/cancel', { requestId: snapshot.binding.requestId }, AbortSignal.timeout(5000)).catch(() => {});
      settleStop({ status });
    };
    const cancel = () => stop(); this.active = cancel;
    deadline = setTimeout(() => stop('timeout'), Math.min(125_000, Math.max(1, timeoutMs)));
    try {
      const execution = (async (): Promise<ConnectorResult> => {
        const value = await readJson(await this.send('/run', { request: payload }, controller.signal));
        if (stopped) return { status: 'stopped' };
        if (value.status === 'quota' || value.status === 'expired') this.blocked = true;
        if (typeof value.status !== 'string') return { status: 'invalid' };
        if (Object.hasOwn(CONNECTOR_MESSAGES, value.status)) return { status: value.status };
        const binding = value.binding;
        if (!object(binding) || Object.entries(snapshot.binding).some(([key, expected]) => binding[key] !== expected) || value.model !== 'claude-opus-5-5') return { status: 'invalid' };
        let reply: ProviderReply;
        try { reply = parseProviderReply(value.reply); validateReplyForContract(reply, prepared.input); } catch { return { status: 'invalid' }; }
        const expected = { 'program-proposal': 'proposed', message: 'message', clarification: 'clarification', refusal: 'refused', 'tool-call': 'invalid' }[reply.kind];
        if (expected === 'invalid' || value.status !== expected) return { status: 'invalid' };
        return { status: value.status, reply };
      })().catch((error): ConnectorResult => ({ status: stopped ? 'stopped' : error instanceof Error && error.message === 'invalid' ? 'invalid' : 'unavailable' }));
      return await Promise.race([execution, cancellation]);
    } catch { return { status: 'unavailable' }; }
    finally { clearTimeout(deadline); if (this.active === cancel) this.active = null; }
  }
}
