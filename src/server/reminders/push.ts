import webpush from 'web-push';
import { createECDH, ECDH } from 'node:crypto';
import { pushText, type PushKind } from '@/shared/reminders';
import { hash } from '@/server/agent/storage';
import type { Entry, Subscription } from './store';

export const enabled = () => process.env.PRECEPTEUR_NOTIFICATIONS === '1';
function vapid() {
  const subject = process.env.PRECEPTEUR_VAPID_SUBJECT;
  const publicKey = process.env.PRECEPTEUR_VAPID_PUBLIC;
  const privateKey = process.env.PRECEPTEUR_VAPID_PRIVATE;
  if (!enabled() || !subject || !publicKey || !privateKey || !/^(mailto:|https:\/\/)/.test(subject)) return;
  try {
    const contact = new URL(subject);
    if (
      (contact.protocol === 'mailto:' && !/^[^\s@]+@[^\s@]+$/.test(contact.pathname)) ||
      contact.username ||
      contact.password
    )
      return;
    const key = createECDH('prime256v1');
    const bytes = Buffer.from(privateKey, 'base64url');
    if (bytes.length !== 32 || bytes.toString('base64url') !== privateKey) return;
    key.setPrivateKey(bytes);
    if (key.getPublicKey().toString('base64url') === publicKey) return { subject, publicKey, privateKey };
  } catch {
    /* L'application reste utilisable sans clés. */
  }
}
export const publicKey = () => vapid()?.publicKey;
export function currentDevice(entry: Entry | undefined, key: string | undefined) {
  return !!key && !!entry?.sub && entry.vapid === hash(key);
}
export function validSubscription(sub: Subscription) {
  try {
    const u = new URL(sub.endpoint);
    if (
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      u.hash ||
      u.pathname === '/' ||
      u.href !== sub.endpoint
    )
      return false;
    const hosts = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
    if (!hosts.includes(u.hostname) && !/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)) return false;
    const bytes = Buffer.from(sub.keys.p256dh, 'base64url');
    return (
      bytes.equals(Buffer.from(ECDH.convertKey(bytes, 'prime256v1'))) &&
      Buffer.from(sub.keys.auth, 'base64url').length === 16
    );
  } catch {
    return false;
  }
}
export type Message = { kind: PushKind; role: 'child' | 'parent'; tag: string; ttl: number };
export async function send(sub: Subscription, msg: Message): Promise<'accepted' | 'expired' | 'retry' | 'unknown'> {
  const vapidDetails = vapid();
  if (!vapidDetails || !validSubscription(sub)) return 'unknown';
  try {
    const data = JSON.stringify({ role: msg.role, kind: msg.kind, body: pushText[msg.kind], tag: msg.tag });
    const details = webpush.generateRequestDetails(sub, data, {
      vapidDetails,
      TTL: msg.ttl,
      topic: msg.tag,
      // L’essai est demandé à l’instant par la personne qui attend le résultat.
      urgency: msg.kind === 'test' || msg.kind === 'help' ? 'high' : 'normal',
      contentEncoding: 'aes128gcm',
    });
    const response = await fetch(sub.endpoint, {
      method: 'POST',
      headers: details.headers as Record<string, string>,
      body: new Uint8Array(details.body!),
      signal: AbortSignal.timeout(7000),
      redirect: 'error',
      cache: 'no-store',
    });
    await response.body?.cancel().catch(() => {});
    if (response.ok) return 'accepted';
    if (response.status === 410 || response.status === 404) return 'expired';
    if (response.status === 503 && !response.headers.has('retry-after')) return 'retry';
    return 'unknown';
  } catch {
    return 'unknown';
  } // Une réponse perdue ne prouve pas l'absence de livraison.
}
