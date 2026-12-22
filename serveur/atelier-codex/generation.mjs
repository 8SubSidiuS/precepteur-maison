import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';

const model = 'qwen3:4b-instruct-2507-q4_K_M';
const maxReplyBytes = 96_000;
const instructions = await readFile(new URL('./consigne.md', import.meta.url), 'utf8');
const format = JSON.parse(await readFile(new URL('./schema.json', import.meta.url), 'utf8'));

export async function readLimited(stream, max) {
  const chunks = [];
  let size = 0;
  const webStream = typeof stream?.getReader === 'function';
  try {
    // Leaving a Web stream's default iterator would await the underlying cancel callback.
    for await (const chunk of webStream ? stream.values({ preventCancel: true }) : stream) {
      size += chunk.length;
      if (size > max) throw new RangeError('Taille dépassée');
      chunks.push(chunk);
    }
  } catch (error) {
    if (webStream) void stream.cancel().catch(() => undefined);
    throw error;
  }
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
  return JSON.parse(text);
}

export async function readModelResponse(response) {
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error('Modèle indisponible');
  }
  return readLimited(response.body, maxReplyBytes);
}

// Codex uses Responses. Translate its single user message to native Ollama structured
// output. Only plain assistant text can travel back; there is no tool-call channel.
export function modelRelay(prompt, signal) {
  let called = false;
  return createServer(async (req, res) => {
    const connection = new AbortController();
    const requestSignal = AbortSignal.any([signal, connection.signal]);
    res.once('close', () => { if (!res.writableEnded) connection.abort(); });
    try {
      if (req.method !== 'POST' || req.url !== '/v1/responses' || called) {
        res.writeHead(404).end(); return;
      }
      const body = await readLimited(req, 300_000);
      const last = Array.isArray(body.input) ? body.input.at(-1) : null;
      if (body.model !== model || last?.role !== 'user' ||
          !last.content?.some(item => item.type === 'input_text' && item.text === prompt)) {
        res.writeHead(400).end(); return;
      }
      if (res.destroyed) return;
      requestSignal.throwIfAborted();
      if (called) { res.writeHead(409).end(); return; }
      called = true;
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      let sequence = 0;
      const emit = (type, fields) => res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, sequence_number: sequence++, ...fields }) + '\n\n');
      const response = { id: 'resp_atelier', object: 'response', model, created_at: Math.floor(Date.now() / 1000), output: [] };
      emit('response.created', { response: { ...response, status: 'in_progress' } });
      const result = await fetch('http://modele:11434/api/chat', {
        method: 'POST', redirect: 'error', signal: requestSignal, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, stream: false, think: false, format, messages: [
          { role: 'system', content: instructions }, { role: 'user', content: prompt },
        ], options: { temperature: 0.25, num_predict: 1100, num_ctx: 8192, num_thread: 3 } }),
      });
      const generated = await readModelResponse(result);
      requestSignal.throwIfAborted();
      const text = generated.message?.content;
      if (!generated.done || generated.done_reason === 'length' || typeof text !== 'string') throw new Error('Réponse incomplète');
      const item = { id: 'msg_atelier', type: 'message', role: 'assistant', status: 'completed',
        content: [{ type: 'output_text', text, annotations: [] }] };
      emit('response.output_item.added', { output_index: 0, item: { ...item, status: 'in_progress', content: [] } });
      emit('response.output_text.delta', { output_index: 0, item_id: item.id, content_index: 0, delta: text });
      emit('response.output_item.done', { output_index: 0, item });
      emit('response.completed', { response: { ...response, status: 'completed', output: [item] } });
      res.end();
    } catch {
      if (res.destroyed) return;
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  });
}

async function runCodex(prompt, dir, port, signal) {
  const args = ['exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check',
    '--sandbox', 'read-only', '--color', 'never', '--output-last-message', dir + '/reponse',
    '--output-schema', '/srv/atelier/schema.json', '-m', model,
    '-c', 'model_provider="famille"', '-c', 'model_providers.famille.name="Famille"',
    '-c', 'model_providers.famille.base_url="http://127.0.0.1:' + port + '/v1"',
    '-c', 'model_providers.famille.wire_api="responses"', '-c', 'model_providers.famille.request_max_retries=0',
    '-c', 'model_providers.famille.stream_max_retries=0', '-c', 'approval_policy="never"',
    '-c', 'web_search="disabled"', '--disable', 'shell_tool', '--disable', 'multi_agent', '--disable', 'hooks', '-'];
  signal.throwIfAborted();
  await new Promise((resolve, reject) => {
    const child = spawn('/usr/local/bin/codex', args, { cwd: dir, detached: true,
      env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: dir, CODEX_HOME: dir, RUST_LOG: 'off' },
      stdio: ['pipe', 'ignore', 'ignore'] });
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
    signal.addEventListener('abort', kill, { once: true });
    if (signal.aborted) kill();
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
    child.once('error', reject);
    child.once('close', code => {
      signal.removeEventListener('abort', kill);
      if (code === 0 && !signal.aborted) resolve();
      else reject(new Error('Codex indisponible'));
    });
  });
}

export async function generate(input, signal) {
  const dir = await mkdtemp(join(tmpdir(), 'atelier-'));
  const prompt = JSON.stringify({ instruction: input.instruction, source: input.source });
  const cancel = new AbortController();
  const lifetime = AbortSignal.any([signal, cancel.signal, AbortSignal.timeout(110_000)]);
  const relay = modelRelay(prompt, lifetime);
  try {
    await new Promise((resolve, reject) => { relay.once('error', reject); relay.listen(0, '127.0.0.1', resolve); });
    await runCodex(prompt, dir, relay.address().port, lifetime);
    const reply = await readLimited(createReadStream(dir + '/reponse', { signal: lifetime }), maxReplyBytes);
    lifetime.throwIfAborted();
    if (reply.statut === 'adulte') return null;
    if (reply.statut !== 'ok' || typeof reply.source !== 'string' || !reply.source.trim() || reply.source.length > 10_000) {
      throw new Error('Programme incomplet');
    }
    new Script(reply.source); // Parse only. The isolated browser preview owns evaluation.
    return reply.source;
  } finally {
    cancel.abort();
    relay.close();
    relay.closeAllConnections();
    await rm(dir, { recursive: true, force: true });
  }
}
