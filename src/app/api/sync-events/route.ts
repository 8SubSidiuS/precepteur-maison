import { subscribeDeviceChanged, subscribeHomework } from '@/server/sync/bus';
import { parseChildKey, parseSeq } from '@/server/sync/config';
import { getHomeworkInbox, type HomeworkInboxEntry } from '@/server/sync/homework-inbox';
import { requireChildAccess, requirePairedDevice } from '@/server/sync/http';
import { withAgentLifecycle } from '@/server/agent/lifecycle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 25_000;

/**
 * [TOME 6 §1] Flux Server-Sent Events parent → enfant.
 * L'appareil de l'enfant s'abonne avec `?since=N` (dernier devoir reçu). Le flux envoie d'abord
 * les devoirs en attente, puis chaque nouveau devoir dès qu'un parent le dépose. À la reconnexion
 * automatique, le navigateur renvoie `Last-Event-ID` : rien n'est perdu ni reçu deux fois.
 *
 * Événements : `inbox` (identité de la boîte, avant tout devoir), `homework` (une entrée) et
 * `ready` (rattrapage terminé, avec le dernier numéro envoyé et le dernier numéro attribué).
 *
 * Un appareil ne s'abonne qu'aux enfants qu'il reçoit (Tome 10 §4.5), même avec les droits parent : le flux
 * dure, une confirmation parent non (elle expire ou se ferme). Si l'appareil est révoqué ou ne reçoit plus cet
 * enfant pendant que le flux est ouvert, le flux se ferme.
 */
export async function GET(request: Request) {
  return withAgentLifecycle(async () => {
    const paired = await requirePairedDevice(request);
    if ('refusal' in paired) return paired.refusal;

    const url = new URL(request.url);
    const childKey = parseChildKey(url.searchParams.get('child'));
    const access = await requireChildAccess(paired, request, childKey, { exchangeLegacy: true, receiveOnly: true });
    if ('refusal' in access) return access.refusal;
    const requestedInboxId = url.searchParams.get('inboxId') ?? undefined;
    const lastEventId = request.headers.get('last-event-id');
    // Le navigateur garde l'URL d'origine à la reconnexion. Son dernier événement identifie aussi la boîte.
    const [eventSeq, eventInboxId] = (lastEventId ?? '').split('/');
    const since = parseSeq(eventSeq || url.searchParams.get('since'));
    const inbox = getHomeworkInbox(access.config.dataDir);
    const deviceId = access.principal.device?.id ?? null;
    const encoder = new TextEncoder();
    let cleanup = () => {};

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        let cursor = since;
        let lastSeq = 0;
        let caughtUp = false;
        let inboxId: string | undefined;
        const pending: HomeworkInboxEntry[] = [];

        const send = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            cleanup();
          }
        };
        const sendEntry = (entry: HomeworkInboxEntry) => {
          if (entry.inboxId && entry.inboxId !== inboxId) {
            // La prochaine connexion rattrapera la nouvelle boîte depuis le début.
            cleanup();
            return;
          }
          if (entry.seq <= cursor) return;
          cursor = entry.seq;
          lastSeq = Math.max(lastSeq, entry.seq);
          const eventId = requestedInboxId === undefined ? entry.seq : `${entry.seq}/${inboxId}`;
          send(`id: ${eventId}\nevent: homework\ndata: ${JSON.stringify(entry)}\n\n`);
        };

        // Abonnement avant la lecture du fichier : un devoir déposé pendant le rattrapage n'est pas perdu.
        const unsubscribe = subscribeHomework(childKey, (entry) => {
          if (caughtUp) sendEntry(entry);
          else pending.push(entry);
        });
        const heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS);
        // Close synchronously on any permission change. Reconnection checks the current rights;
        // waiting for a file read here could deliver a new child's homework after family reset.
        const unwatchDevice = deviceId ? subscribeDeviceChanged(deviceId, () => cleanup()) : () => {};
        const onAbort = () => cleanup();
        cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          unwatchDevice();
          request.signal.removeEventListener('abort', onAbort);
          try {
            controller.close();
          } catch {
            // flux déjà fermé par le client
          }
        };
        // Le client a pu couper pendant les vérifications d'accès : le signal est alors déjà abandonné et
        // l'événement `abort` ne viendra plus, les écouteurs et le minuteur resteraient à vie.
        if (request.signal.aborted) cleanup();
        else request.signal.addEventListener('abort', onAbort, { once: true });

        send('retry: 5000\n\n');
        try {
          const batch = await inbox.readBatch(childKey, { since, inboxId: eventInboxId || requestedInboxId });
          inboxId = batch.inboxId;
          cursor = batch.cursor;
          lastSeq = batch.lastSeq;
          send(`event: inbox\ndata: ${JSON.stringify({ inboxId })}\n\n`);
          for (const entry of batch.entries) sendEntry(entry);
        } catch {
          send('event: unavailable\ndata: {}\n\n');
          // La reconnexion reprendra au dernier numéro confirmé dans le flux.
          // Livrer les nouveaux devoirs maintenant ferait sauter ceux qui n'ont pas pu être relus.
          cleanup();
          return;
        }
        caughtUp = true;
        for (const entry of pending.sort((a, b) => a.seq - b.seq)) sendEntry(entry);
        send(`event: ready\ndata: ${JSON.stringify({ cursor, lastSeq })}\n\n`);
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...access.headers,
      },
    });
  });
}
