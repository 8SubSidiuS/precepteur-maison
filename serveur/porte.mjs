// Ce service interne ne reçoit que le nom de compte vérifié par Caddy.
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';

export function attestation(accounts, key, headers, now = Date.now()) {
  const who = headers['x-compte'];
  const uri = headers['x-forwarded-uri'];
  const method = headers['x-forwarded-method'];
  if (!Object.hasOwn(accounts, who) || !/^[0-9a-f]{64}$/.test(key) ||
      !/^\/(?!\/)/.test(uri) || !/^(GET|HEAD|POST|DELETE|PUT|PATCH|OPTIONS)$/.test(method)) return;
  const path = new URL(uri, 'https://famille.invalid').pathname;
  const id = accounts[who];
  const expires = now + 20000;
  const message = ['porte-assertion-v1', id, '0', expires, method, path].join('\n');
  const mac = createHmac('sha256', Buffer.from(key, 'hex')).update(message).digest('hex');
  return ['v1', id, '0', expires, mac].join('.');
}

if (import.meta.main) {
  const accounts = JSON.parse(process.env.COMPTES);
  createServer((req, res) => {
    try {
      const token = req.method === 'GET' && req.url.split('?')[0] === '/verifier' &&
        attestation(accounts, process.env.CLE, req.headers);
      if (token) return res.writeHead(204, { 'X-Porte-Assertion': token }).end();
    } catch { /* En cas de doute, l’accès reste fermé. */ }
    res.writeHead(403).end();
  }).listen(8793, '0.0.0.0');
}
