import { bodyAsObject, readJsonLimited, SMALL_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { parseChildKey, parseSeq } from '@/server/sync/config';
import { getHomeworkInbox } from '@/server/sync/homework-inbox';
import { jsonNoStore, requireChildAccess, requirePairedDevice } from '@/server/sync/http';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { parseHomeworkReceiptProof, type HomeworkReceiptProof } from '@/shared/homeworkSync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RECENT_LIMIT = 20;

/**
 * Devoirs envoyés à un enfant (`?child=`), pour un appareil qui reçoit cet enfant ou avec les droits parent.
 * - `?since=N` : ceux qui suivent le numéro N (rattrapage de l'appareil de l'enfant, sans SSE).
 * - sans `since` : les 20 derniers, avec leur état de réception (vue « Envoyés » du parent).
 * Avec `inboxId`, le curseur est appliqué seulement à la boîte qui l'a attribué.
 */
export async function GET(request: Request) {
  return withAgentLifecycle(async () => {
    const paired = await requirePairedDevice(request);
    if ('refusal' in paired) return paired.refusal;
    const url = new URL(request.url);
    const childKey = parseChildKey(url.searchParams.get('child'));
    const access = await requireChildAccess(paired, request, childKey, { exchangeLegacy: true });
    if ('refusal' in access) return access.refusal;
    const inbox = getHomeworkInbox(access.config.dataDir);
    const { entries, lastSeq, inboxId } = await inbox.readBatch(childKey, url.searchParams.has('since')
      ? { since: parseSeq(url.searchParams.get('since')), inboxId: url.searchParams.get('inboxId') ?? undefined }
      : { limit: url.searchParams.has('reconcile') ? undefined : RECENT_LIMIT });
    return jsonNoStore({ status: 'OK', entries, lastSeq, inboxId }, { headers: access.headers });
  });
}

/** L'appareil de l'enfant confirme avoir rangé ces devoirs dans sa soute (`{ child, receivedSeqs }`). */
export async function POST(request: Request) {
  const generation = agentFamilyGeneration();
  const read = await readJsonLimited(request, SMALL_BODY_BYTES);
  if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
  const body = bodyAsObject(read) as { child?: unknown; receivedSeqs?: unknown; receivedMissions?: unknown };
  return withAgentLifecycle(async () => {
    if (generation !== agentFamilyGeneration()) return familyChanged();
    const paired = await requirePairedDevice(request);
    if ('refusal' in paired) return paired.refusal;
    const proofs = body.receivedMissions === undefined ? undefined : new Map<number, HomeworkReceiptProof>();
    if (proofs && Array.isArray(body.receivedMissions)) {
      for (const value of body.receivedMissions.slice(0, 200)) {
        const receipt = parseHomeworkReceiptProof(value);
        if (receipt) proofs.set(receipt.seq, receipt);
      }
    }
    const seqs = proofs ? [...proofs.keys()] : Array.isArray(body.receivedSeqs)
      ? body.receivedSeqs
          .map(parseSeq)
          .filter((seq) => seq > 0)
          .slice(0, 200)
      : [];
    if (seqs.length === 0) {
      return jsonNoStore({ status: 'ERROR', message: 'Aucun devoir à confirmer.' }, { status: 400 });
    }
    const childKey = parseChildKey(body.child);
    const access = await requireChildAccess(paired, request, childKey, { exchangeLegacy: true });
    if ('refusal' in access) return access.refusal;
    const updated = await getHomeworkInbox(access.config.dataDir).markReceived(childKey, seqs, undefined, proofs);
    return jsonNoStore({ status: 'OK', updated }, { headers: access.headers });
  });
}

/** Effacer du serveur les devoirs de cet enfant : avec les droits parent, ou depuis un appareil qui reçoit cet enfant. */
export async function DELETE(request: Request) {
  const generation = agentFamilyGeneration();
  return withAgentLifecycle(async () => {
    if (generation !== agentFamilyGeneration()) return familyChanged();
    const paired = await requirePairedDevice(request);
    if ('refusal' in paired) return paired.refusal;
    const childKey = parseChildKey(new URL(request.url).searchParams.get('child'));
    const access = await requireChildAccess(paired, request, childKey);
    if ('refusal' in access) return access.refusal;
    const removed = await getHomeworkInbox(access.config.dataDir).purge(childKey);
    return jsonNoStore({ status: 'OK', removed });
  });
}

function familyChanged() {
  return jsonNoStore(
    {
      status: 'FAMILY_CHANGED',
      message: 'La famille a changé pendant cette demande. Vérifiez les destinataires puis réessayez.',
    },
    { status: 409 },
  );
}
