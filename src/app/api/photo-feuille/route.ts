import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
export { depositPhoto as POST } from '@/server/famille/paper-transfer';
export const dynamic = 'force-dynamic';

// Page autonome, sans cookies, scripts tiers ni navigation dans le cartable.
let script: string | undefined;
export async function GET() {
  const nonce = randomBytes(16).toString('base64');
  script ??= await readFile(join(process.cwd(), 'public', 'photo-feuille.js'), 'utf8');
  return new Response(
    `<!doctype html><html lang="fr"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#f5f3ea"><title>Ma feuille · Précepteur</title></head>
  <body><main></main><noscript>Cette page a besoin de JavaScript pour photographier la feuille. Demande à un adulte de l’activer dans les réglages du navigateur.</noscript>
  <script nonce="${nonce}">${script}</script></body></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
        'X-Robots-Tag': 'noindex, nofollow',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'nonce-" +
          nonce +
          "'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      },
    },
  );
}
