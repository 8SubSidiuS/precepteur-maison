import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { generate, readLimited } from './generation.mjs';

const key = readFileSync('/run/secrets/atelier_codex', 'utf8').trim();
if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Liaison invalide');
const expected = Buffer.from('Bearer ' + key);
const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (req, res) => {
  const send = (status, body = {}) => {
    if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  };
  if (req.method !== 'POST' || req.url !== '/proposer') return send(404);
  const received = Buffer.from(req.headers.authorization ?? '');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return send(403);
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return send(415);
  let input;
  try { input = await readLimited(req, 75_000); } catch { return send(400); }
  if (!input || typeof input !== 'object' || Object.keys(input).length !== 2 ||
      typeof input.instruction !== 'string' || !input.instruction.trim() || input.instruction.length > 1200 ||
      typeof input.source !== 'string' || input.source.length > 10_000) return send(400);
  if (res.destroyed) return;
  if (busy) return send(429);
  busy = true;
  const cancel = new AbortController();
  res.once('close', () => { if (!res.writableEnded) cancel.abort(); });
  try {
    const source = await generate(input, cancel.signal);
    if (source === null) send(422);
    else send(200, { source });
  } catch { send(503); } finally { busy = false; }
});
let busy = false;
server.listen(8788, '0.0.0.0');
