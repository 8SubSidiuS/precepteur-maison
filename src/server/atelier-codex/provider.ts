import { levelResponse, validLayout, type Brief } from '@/shared/piko-level';
import { readScene, type SceneRequest } from '@/shared/piko-scene';
import { paperFeedback } from '@/shared/paper';
import { readSuggestion, type CorrectionPair } from '@/shared/correction';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { matches, proposalSchema, type Idea } from '@/shared/piko';

// The only upstream is a private Compose service. The browser supplies neither its URL nor its credentials.
const endpoint = 'http://atelier-codex:8788/proposer';
const proposal = z.object({ source: z.string().refine(value => value.length <= 10_000 && value.trim().length > 0) }).strict();

function liaison(piko = false) {
  if ((piko ? process.env.PRECEPTEUR_PIKO_CODEX : process.env.PRECEPTEUR_ATELIER_CODEX) !== '1') return null;
  try {
    const value = readFileSync(piko ? '/run/secrets/piko' : '/run/secrets/atelier_codex', 'utf8').trim();
    return /^[a-f0-9]{64}$/.test(value) ? value : null;
  } catch { return null; }
}

export function atelierCodexConfigured() {
  return liaison() !== null;
}

export class AtelierWorkerError extends Error {
  constructor(readonly code: 'busy' | 'adult' | 'temporary') {
    super('La proposition n’est pas disponible.');
  }
}

export async function generateAtelierSource(input: { source: string; instruction: string }, signal?: AbortSignal): Promise<string> {
  const reply = await propose({ instruction: input.instruction, source: input.source }, false, signal);
  return proposal.parse(reply).source;
}

export function pikoConfigured() { return liaison(true) !== null; }

export async function generatePiko(idea: Idea, signal: AbortSignal) {
  const reply = proposalSchema.parse(await propose(idea, true, signal));
  if (!matches(reply.rule, idea)) throw new AtelierWorkerError('temporary');
  return reply;
}

export async function generateLevel(level: Brief, signal: AbortSignal) {
  const reply = levelResponse.parse(await propose({ level }, true, signal));
  if (!validLayout(level, reply)) throw new AtelierWorkerError('temporary');
  return reply;
}

export async function generateScene(scene: SceneRequest, signal: AbortSignal) {
  const reply = readScene(await propose({ scene }, true, signal), scene);
  if (reply === 'worry') throw new AtelierWorkerError('adult');
  return reply;
}

export async function correctPractice(pairs: CorrectionPair[], signal: AbortSignal) {
  const result = z.object({
    model: z.literal('gpt-6.3-astra'),
    feedback: z.array(z.unknown()).length(pairs.length),
  }).strict().parse(await propose(pairs, true, signal, true));
  return result.feedback.map((value, i) => readSuggestion(value, pairs[i].answer, pairs[i].intent));
}

export async function correctPaper(input: { instruction: string; jpeg: string }, signal: AbortSignal) {
  return z.object({ model: z.literal('gpt-6.3-astra'), feedback: paperFeedback }).strict()
    .parse(await propose(input, true, signal, 'paper')).feedback;
}

async function propose(input: object, piko: boolean, signal?: AbortSignal, correction: boolean | 'paper' = false): Promise<unknown> {
  const key = liaison(piko);
  if (!key) throw new Error('Atelier indisponible.');
  const timeout = AbortSignal.timeout(correction ? 100_000 : piko ? 80_000 : 120_000);
  const response = await fetch(correction === 'paper' ? 'http://piko-codex:8791/feuille' : correction ? 'http://piko-codex:8791/corriger' : piko ? 'http://piko-codex:8791/proposer' : endpoint, {
    method: 'POST', redirect: 'error', cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new AtelierWorkerError(response.status === 422 ? 'adult' : response.status === 429 ? 'busy' : 'temporary');
  }
  // The private worker also caps its reply. Bound reads here independently of Content-Length.
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Réponse vide.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > (correction ? 16_384 : piko ? 8192 : 65_536)) {
        void reader.cancel().catch(() => undefined);
        throw new Error('Réponse trop longue.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const texte = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
  return JSON.parse(texte);
}
