import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { canStart } from './capacity.mjs';
import { createQueue } from './queue.mjs';
import { keepWarm } from './warm.mjs';
import { validPairs, validPaper } from './correction.mjs';
import { validScene } from './scene.mjs';
import { correct, correctPaper, generate, valid, validLevel } from './generate.mjs';

const key = readFileSync('/run/secrets/piko', 'utf8').trim();
if (!/^[a-f0-9]{64}$/.test(key)) throw Error('Liaison manquante');
const expected = Buffer.from('Bearer ' + key);
const enter = createQueue();
// Mesures seulement : jamais de consigne, de réponse ou d'avis dans les journaux.
const log = entry => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));
keepWarm(log);

const server = createServer({ requestTimeout: 6000, headersTimeout: 4000, connectionsCheckingInterval: 1000,
  maxHeaderSize: 4096, keepAliveTimeout: 2000 }, async (req, res) => {
  const send = (status, data = {}) => {
    if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));
  };
  const paper = req.url === '/feuille';
  const review = req.url === '/corriger';
  if (req.method !== 'POST' || (!paper && !review && req.url !== '/proposer')) return send(404);
  const auth = Buffer.from(req.headers.authorization ?? '');
  if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) return send(403);
  if (req.headers['content-type'] !== 'application/json') return send(415);
  let idea;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > (paper ? 580_000 : review ? 120_000 : 2048)) return send(413);
      chunks.push(chunk);
    }
    idea = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (!(paper ? validPaper(idea) : review ? validPairs(idea) : valid(idea) || validLevel(idea) || validScene(idea))) return send(400);
  } catch { return send(400); }
  if (res.destroyed) return;
  const cancel = new AbortController();
  res.once('close', () => { if (!res.writableEnded) cancel.abort(); });
  const kind = paper ? 'feuille' : review ? idea[0].intent ?? 'relire' : 'jeu';
  const asked = Date.now();
  const release = await enter(paper || review, cancel.signal);
  if (!release) {
    log({ event: 'refus', kind, reason: cancel.signal.aborted ? 'annule' : 'file', wait_ms: Date.now() - asked });
    return send(429, { reason: 'file' });
  }
  const started = Date.now();
  let reason;
  try {
    if (!await canStart()) { reason = 'capacite'; return send(503, { reason }); }
    if (cancel.signal.aborted) { reason = 'annule'; return; }
    const reply = await (paper ? correctPaper : review ? correct : generate)(idea, cancel.signal);
    send(200, reply);
  }
  catch (error) {
    reason = error?.reason ?? 'interne';
    send(503, { reason });
  }
  finally {
    release();
    log({ event: 'codex', kind, ok: !reason, ...(reason && { reason }), wait_ms: started - asked, ms: Date.now() - started });
  }
});
server.maxConnections = 12;
server.listen(8791, '0.0.0.0');
