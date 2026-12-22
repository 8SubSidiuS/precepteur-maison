import { createHmac, randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { z } from 'zod';

export function invitationDeliveryConfigured() {
  return Boolean(process.env.PRECEPTEUR_PORTE_INVITATION_SOCKET && /^[0-9a-f]{64}$/i.test(process.env.PRECEPTEUR_PORTE_ASSERTION_KEY ?? ''));
}
export function invitationMailConfigured() {
  return Boolean(process.env.PRECEPTEUR_BREVO_API_KEY && process.env.PRECEPTEUR_MAIL_FROM);
}

/** Loopback-equivalent IPC. The gate's socket is mounted read-only; only this site's key can call it. */
export async function prepareInvitationAccount(input: { id: string; email: string; name: string }) {
  const socketPath = process.env.PRECEPTEUR_PORTE_INVITATION_SOCKET;
  const key = process.env.PRECEPTEUR_PORTE_ASSERTION_KEY;
  if (!socketPath || !key || !/^[0-9a-f]{64}$/i.test(key)) throw new Error('Invitation gate unavailable');
  const body = JSON.stringify({ email: input.email, name: input.name, returnTo: `/famille?invitation=${input.id}` });
  const stamp = Date.now().toString(), nonce = randomUUID();
  const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(`precepteur-invitation-ipc-v1\n${stamp}\n${nonce}\n${body}`).digest('hex');
  const result = await new Promise<unknown>((resolve, reject) => {
    const req = httpRequest({ socketPath, path: '/invitation', method: 'POST', headers: {
      'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
      'X-Invitation-Time': stamp, 'X-Invitation-Nonce': nonce, 'X-Invitation-Signature': signature,
    } }, res => {
      let raw = ''; res.setEncoding('utf8');
      res.on('data', (part: string) => { raw += part; if (raw.length > 16384) { req.destroy(); reject(new Error('Invalid gate response')); } });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('Invitation gate refused'));
        try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid gate response')); }
      });
    });
    const timer = setTimeout(() => req.destroy(new Error('Invitation gate timeout')), 5000);
    req.on('error', reject); req.on('close', () => clearTimeout(timer)); req.end(body);
  });
  return z.object({ accountId: z.string().uuid(), path: z.string().max(4096) }).strict().parse(result);
}

const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export function invitationMessage(input: { name: string; inviterName: string; url: string; expiresAt: number }) {
  const end = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' }).format(input.expiresAt);
  const subject = `${input.inviterName} vous invite à rejoindre Précepteur`;
  const lead = `${input.inviterName} vous invite à rejoindre sa famille sur Précepteur, une application pour les leçons et les devoirs.`;
  const rights = 'Vous aurez un accès parent : vous pourrez gérer les cours, les devoirs et les réglages. Si vous utilisez Claude, un assistant d’IA, vous pourrez aussi le relier. Deux choses vous resteront impossibles : inviter d’autres personnes et retirer le compte du responsable de la famille.';
  const textContent = `Bonjour ${input.name},\n\n${lead}\n\n${rights}\n\nRejoindre la famille : ${input.url}\n\nCe lien est personnel. L’invitation expire le ${end} (heure de Paris). À votre première connexion, vous choisirez votre mot de passe. Précepteur vous aidera ensuite à l’installer sur votre téléphone, votre tablette ou votre ordinateur.\n\nSi vous n’attendiez pas cette invitation, vous pouvez ignorer ce message.\n\nPrécepteur`;
  const htmlContent = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body style="margin:0;background:#faf7f0;color:#263238;font:16px/1.6 Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:28px"><p style="font-size:20px;font-weight:bold">Précepteur</p><h1 style="font-size:28px;line-height:1.2">Un adulte de plus pour les devoirs</h1><p>Bonjour ${escape(input.name)},</p><p>${escape(lead)}</p><p>${escape(rights)}</p><p style="margin:28px 0"><a href="${escape(input.url)}" style="display:inline-block;padding:14px 22px;border-radius:12px;background:#28564f;color:white;text-decoration:none;font-weight:bold">Rejoindre la famille</a></p><p>Ce lien est personnel. L’invitation expire le ${escape(end)} (heure de Paris).</p><p>À votre première connexion, vous choisirez votre mot de passe. Précepteur vous aidera ensuite à l’installer sur votre téléphone, votre tablette ou votre ordinateur.</p><p style="font-size:14px">Si vous n’attendiez pas cette invitation, vous pouvez ignorer ce message.</p></main></body></html>`;
  return { subject, textContent, htmlContent };
}

/** Transactional mail only, no marketing contact list. Ask Brevo to suppress tracking where supported. No automatic retry. */
export async function sendInvitationEmail(input: { id: string; email: string; name: string; inviterName: string; url: string; expiresAt: number }): Promise<'sent' | 'uncertain' | 'failed'> {
  if (!invitationMailConfigured()) return 'failed';
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: controller.signal,
      headers: { 'api-key': process.env.PRECEPTEUR_BREVO_API_KEY!, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Précepteur', email: process.env.PRECEPTEUR_MAIL_FROM },
        to: [{ email: input.email, name: input.name, contactPixelTrackingConsent: false, removeTrackingPixel: true }], ...invitationMessage(input),
        headers: { 'X-Mailin-custom': `precepteur-invitation:${input.id}` }, tags: ['precepteur-invitation'] }),
    });
    // The provider's response can contain an address: never log it or persist its body.
    if (response.status === 201) return 'sent';
    console.warn('[famille] invitation mail refused', { invitation: input.id, status: response.status });
    return response.status >= 500 ? 'uncertain' : 'failed';
  } catch {
    console.warn('[famille] invitation mail result unknown', { invitation: input.id });
    return 'uncertain';
  } finally { clearTimeout(timer); }
}
