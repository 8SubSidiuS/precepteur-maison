'use client';

/**
 * Pont de réception sur l'appareil de l'enfant (Tome 6 §1) : s'il est associé à la famille, il
 * écoute le flux SSE et range chaque devoir préparé à distance dans la soute, puis confirme la
 * réception au serveur (le parent voit « arrivé »). Sans option serveur ou sans association, il
 * ne fait rien : l'appareil reste autonome.
 *
 * Il n'écoute que les devoirs de l'enfant actif : la clé de son prénom dans la liste famille
 * (`settleSyncChildKey`), jamais son identifiant de profil, propre à chaque appareil. Sans
 * destinataire (profil ajouté sur un appareil partagé, prénom inconnu de la liste), il n'écoute
 * rien. Il se reconnecte quand ce lien change ; ChildGate le remonte aussi à chaque changement d'enfant.
 * Il n'écoute pas non plus une clé que le serveur ne donne pas à cet appareil (Tome 10 §4.5 : un
 * appareil de l'enfant ne reçoit que ses clés, confirmées dans Réglages › Appareils).
 *
 * Si le flux SSE est indisponible (navigateur ancien, proxy qui le coupe), il rattrape les devoirs
 * par simple requête au retour sur l'onglet et toutes les 2 minutes. Avec le flux, le retour sur l'onglet
 * rattrape aussi : un onglet resté caché (téléphone en veille) a pu perdre sa connexion sans que le
 * navigateur le sache, et ce qui est arrivé pendant ce temps ne serait venu qu'à la prochaine coupure franche.
 *
 * Un devoir reçu que l'appareil ne sait pas lire n'est pas rangé : il est signalé (`unreadableHomework.ts`, Réglages ›
 * Appareils), jamais avalé en silence. Une réponse qui arrive après un changement d'enfant ne range rien : le pont se
 * reconstruit au changement, mais un instant plus tard, et la soute est celle de l'enfant suivi à ce moment-là.
 *
 * Réseau coupé : rien ne se perd et rien ne demande l'attention de l'enfant. Lancé sans réseau, le
 * pont retente toutes les minutes et dès que le navigateur signale le retour du réseau ; à ce
 * retour il rattrape aussi les devoirs manqués et renvoie les accusés de réception restés en route
 * (sinon le parent verrait « en attente »). Le flux SSE, lui, se reconnecte seul.
 */

import { useEffect } from 'react';
import { SlicedHomeworkMissionSchema } from '@/ai/schemas/monoconsigne.schema';
import { parseHomeworkReceipt, type HomeworkAcknowledgement } from '@/shared/homeworkSync';
import { refreshProgressBeforeDelivery } from '@/stores/childStorage';
import { readProgressionRecord } from '@/stores/progressionMerge';
import { DEFAULT_SYNC_CHILD_KEY, deviceMayReceive, firmSyncChildKey, isCurrentSyncLink, settleSyncChildKey, useActiveSyncLink } from '@/stores/syncRecipients';
import { browserLocalStorage, CHILD_STORAGE_KEYS, childStorageKey } from '@/stores/storageKeys';
import { subscribeStorageHealth, unwrittenValue } from '@/stores/storageHealth';
import { remoteHomeworkCursorFor, usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import {
  acknowledgeSyncedHomework,
  fetchSyncedHomeworkForReceipts,
  fetchSyncFamily,
  fetchSyncStatus,
  fetchSyncedHomeworkBatchSince,
  homeworkCursorQuery,
  parseHomeworkInboxId,
  parseLastSeq,
  parseSyncedHomework,
  unreadableSeq,
  type SyncedHomework,
} from './client';
import { createAckQueue, syncStartStep, type PendingHomeworkAcknowledgement, type ReceiptSource } from './reconnect';
import { noteUnreadableHomework } from './unreadableHomework';

const POLL_MS = 120_000;
/** Serveur injoignable au lancement : nouvel essai (le signal « réseau revenu » passe devant). */
const RETRY_MS = 60_000;

/** Accusés restés sans réponse (réseau coupé juste après l'arrivée) : renvoyés au retour du réseau. */
const unacknowledged = createAckQueue();
/** Un accusé refusé par le serveur (il redémarre : 503) est retenté, pas seulement au retour du réseau. */
const ACK_RETRY_MS = 60_000;
/** La boîte peut rattraper 200 devoirs d'un coup. La route limite le corps de chaque accusé à 16 Kio. */
const ACK_BATCH_SIZE = 100;
let ackRetryTimer: number | undefined;
let sendingAcknowledgements = false;
let acknowledgementsAdded = false;

/** Même après un échec réseau, seule la progression durable du profil d'origine peut justifier le renvoi. */
function savedAcknowledgements(source: ReceiptSource, candidates: PendingHomeworkAcknowledgement[]): PendingHomeworkAcknowledgement[] | null {
  if (unwrittenValue(source.profileKey) !== null) return null;
  try {
    const raw = browserLocalStorage()?.getItem(source.profileKey);
    if (raw === undefined) return null;
    if (raw === null) return [];
    const record = readProgressionRecord(raw);
    if (!record || (record.version ?? 0) > (usePrecepteurStore.persist.getOptions().version ?? 0)) return null;
    const state = record.state;
    if ((state.remoteHomeworkCursorKey !== undefined && typeof state.remoteHomeworkCursorKey !== 'string') ||
        (state.remoteHomeworkInboxId !== undefined && typeof state.remoteHomeworkInboxId !== 'string')) return null;
    // Le premier format synchronisé (v2) ne connaissait qu’un destinataire et enregistrait seulement son curseur.
    const singleRecipient = record.version === 2 && state.remoteHomeworkCursorKey === undefined &&
      state.remoteHomeworkInboxId === undefined && state.remoteHomeworkReceipts === undefined;
    const childKey = singleRecipient ? DEFAULT_SYNC_CHILD_KEY : state.remoteHomeworkCursorKey;
    if (childKey !== source.childKey || (state.remoteHomeworkInboxId ?? '') !== source.inboxId) return [];
    const cursor = parseLastSeq(state.remoteHomeworkCursor);
    if (cursor === null || !Array.isArray(state.ferryHoldMissions) ||
        (state.remoteHomeworkReceipts !== undefined && !Array.isArray(state.remoteHomeworkReceipts))) return null;
    const receipts = new Map<number, string>();
    for (const value of state.remoteHomeworkReceipts ?? []) {
      const receipt = parseHomeworkReceipt(value);
      if (receipt) receipts.set(receipt.seq, receipt.missionId);
    }
    // Les anciens profils peuvent avoir conservé le devoir sans avoir de liste de reçus.
    const legacy = new Set(candidates.filter(({ seq, requireSavedReceipt }) => !requireSavedReceipt && seq <= cursor && !receipts.has(seq)).map(receipt => receipt.missionId));
    const savedIds = new Set<string>();
    if (legacy.size) {
      for (const mission of state.ferryHoldMissions) {
        if (legacy.has(mission?.missionId) && SlicedHomeworkMissionSchema.safeParse(mission).success) savedIds.add(mission.missionId);
      }
    }
    return candidates.filter(({ seq, missionId, requireSavedReceipt }) =>
      seq <= cursor && (receipts.has(seq) ? receipts.get(seq) === missionId : !requireSavedReceipt && savedIds.has(missionId))
    );
  } catch {
    return null;
  }
}

async function flushAcknowledgements() {
  if (sendingAcknowledgements) {
    acknowledgementsAdded = true;
    return;
  }
  window.clearTimeout(ackRetryTimer);
  ackRetryTimer = undefined;
  sendingAcknowledgements = true;
  try {
    do {
      acknowledgementsAdded = false;
      for (const [source, receipts] of unacknowledged.snapshot()) {
        for (let offset = 0; offset < receipts.length; offset += ACK_BATCH_SIZE) {
          const batch = receipts.slice(offset, offset + ACK_BATCH_SIZE);
          const saved = savedAcknowledgements(source, batch);
          if (saved === null) continue;
          const valid = new Set(saved);
          unacknowledged.settle(source, batch.filter(receipt => !valid.has(receipt)));
          if (saved.length && await acknowledgeSyncedHomework(saved.map(({ seq }) => seq), source.childKey, saved)) {
            unacknowledged.settle(source, saved);
          }
        }
      }
    } while (acknowledgementsAdded);
  } finally {
    sendingAcknowledgements = false;
    if (unacknowledged.size > 0) {
      ackRetryTimer = window.setTimeout(() => void flushAcknowledgements(), ACK_RETRY_MS);
    }
  }
}

/**
 * Au démarrage de l'écoute : les devoirs que cet appareil a déjà rangés mais
 * que le serveur donne encore « en attente » sont accusés. La file des accusés vit en mémoire : un accusé perdu
 * (serveur indisponible) puis l'application fermée ne serait jamais renvoyé, le serveur ne redonnant que les
 * devoirs au-delà du curseur, et le parent lirait « En attente » pour un devoir déjà dans la soute de l'enfant.
 */
async function reacknowledgeKnown(
  childKey: string,
  canAcknowledge: () => boolean,
  acknowledge: (childKey: string, receipts: PendingHomeworkAcknowledgement[]) => void,
  receive: (entries: SyncedHomework[], childKey: string) => void,
) {
  const recent = await fetchSyncedHomeworkForReceipts(childKey);
  if (!recent || !canAcknowledge()) return false;
  const state = usePrecepteurStore.getState();
  const cursor = remoteHomeworkCursorFor(state, childKey);
  if (state.remoteHomeworkCursorKey !== childKey || recent.inboxId !== (state.remoteHomeworkInboxId || undefined) ||
    (!recent.inboxId && serverRestarted(recent.lastSeq, cursor))) return false;
  const received = new Set(state.remoteHomeworkReceipts.map(({ seq }) => seq));
  const missed: SyncedHomework[] = [];
  const candidates: HomeworkAcknowledgement[] = [];
  for (const entry of recent.entries) {
    if (entry.seq > cursor) continue;
    // Dans une boîte identifiée, un retrait local conserve son reçu. Un numéro sans reçu
    // peut avoir été dépassé par le curseur pendant que son contenu était illisible.
    if (recent.inboxId && received.size > 0 && !received.has(entry.seq)) {
      missed.push(entry);
    } else if (entry.receivedAtUtc === null) {
      candidates.push(receiptFor(entry));
    }
  }
  receive(missed, childKey);
  acknowledge(childKey, candidates);
  const unreadable = recent.unreadable.filter(seq => seq <= cursor);
  if (unreadable.length) noteUnreadableHomework(childKey, unreadable);
  return unreadable.length === 0;
}

/**
 * Le serveur en est à un numéro plus petit que le dernier que cet appareil a reçu : sa boîte d'arrivée a été
 * recréée (volume neuf, serveur réinstallé), les numéros repartent de 1. Sans y prendre garde, tous les nouveaux
 * devoirs passaient pour des rejeux déjà rangés, jusqu'à ce que le serveur rattrape l'ancien numéro, et le parent
 * lisait « En attente » pour chacun.
 */
function serverRestarted(lastSeq: number | null, observedCursor: number): boolean {
  return lastSeq !== null && lastSeq < observedCursor;
}

function receiptFor(entry: SyncedHomework): HomeworkAcknowledgement {
  return {
    seq: entry.seq,
    missionId: entry.mission.missionId,
    ...(entry.receiptToken ? { receiptToken: entry.receiptToken } : {}),
  };
}

export function HomeworkSyncBridge() {
  const link = useActiveSyncLink();
  const childName = useProfileStore((s) => s.childName);

  useEffect(() => {
    if (!link) return;
    let stopped = false;
    let source: EventSource | null = null;
    let pollTimer: number | undefined;
    let retryTimer: number | undefined;
    let listenedKey: string | null = null;
    let closedStreamKey: string | null = null;
    let starting = false;
    let again = false;
    const progressionKey = childStorageKey(CHILD_STORAGE_KEYS.progression, link.profileId);
    let inboxRevision = 0;
    let observedInbox: string | undefined;
    let observedCursor = 0;
    let reconciledCursor: number | undefined;
    let reconcilingRevision: number | undefined;

    // Cette réponse concerne-t-elle encore l'enfant suivi ? Au changement d'enfant la soute change aussitôt, le pont, lui, se
    // reconstruit au rendu suivant : une réponse arrivée entre les deux rangeait les devoirs de l'ancien enfant chez le nouveau.
    const stillHere = () => !stopped && isCurrentSyncLink(link, childName);
    const canAcknowledge = () => stillHere() && unwrittenValue(progressionKey) === null;
    const acknowledge = (childKey: string, receipts: PendingHomeworkAcknowledgement[]) => {
      if (receipts.length === 0) return;
      unacknowledged.add({ profileKey: progressionKey, childKey, inboxId: inboxId(childKey) }, receipts);
      void flushAcknowledgements();
    };
    const unsubscribeStorage = subscribeStorageHealth(() => {
      if (unacknowledged.size && canAcknowledge()) void flushAcknowledgements();
    });
    const receive = (entries: SyncedHomework[], childKey: string) => {
      if (entries.length === 0) return;
      usePrecepteurStore.getState().importRemoteHomework(entries, childKey);
      const state = usePrecepteurStore.getState();
      if (state.remoteHomeworkCursorKey !== childKey) return;
      observedCursor = state.remoteHomeworkCursor;
      const receipts = new Map(state.remoteHomeworkReceipts.map(({ seq, missionId }) => [seq, missionId]));
      const received = entries
        .filter(({ receivedAtUtc }) => receivedAtUtc === null)
        .map(receiptFor)
        .filter(({ seq, missionId }) => receipts.get(seq) === missionId);
      // Une restauration peut annuler l’écriture refusée. Seul le reçu individuel peut alors la confirmer.
      acknowledge(childKey, canAcknowledge() ? received : received.map(receipt => ({ ...receipt, requireSavedReceipt: true })));
    };
    const forgetAcknowledgements = () => {
      inboxRevision += 1;
      reconciledCursor = undefined;
      unacknowledged.drop(progressionKey);
    };
    const resetCursor = (childKey: string, id = '') => {
      forgetAcknowledgements();
      observedInbox = id;
      observedCursor = 0;
      usePrecepteurStore.setState({
        remoteHomeworkCursor: 0,
        remoteHomeworkCursorKey: childKey,
        remoteHomeworkInboxId: id,
        remoteHomeworkReceipts: [],
      });
    };
    const cursor = (childKey: string) => remoteHomeworkCursorFor(usePrecepteurStore.getState(), childKey);
    const inboxId = (childKey: string) => {
      const state = usePrecepteurStore.getState();
      return state.remoteHomeworkCursorKey === childKey ? state.remoteHomeworkInboxId : '';
    };
    const requestedInboxId = (childKey: string, since: number) => inboxId(childKey) || (since > 0 ? '' : undefined);
    const refreshInbox = (childKey: string) => {
      if (!stillHere()) return false;
      if (!refreshProgressBeforeDelivery()) {
        if (source) {
          source.close();
          source = null;
          startPolling();
        }
        return false;
      }
      const id = inboxId(childKey);
      const seq = cursor(childKey);
      // Un autre onglet peut avoir remplacé la boîte ou restauré une progression antérieure.
      if (observedInbox !== undefined && (id !== observedInbox || seq < observedCursor)) forgetAcknowledgements();
      observedInbox = id;
      observedCursor = seq;
      return true;
    };
    const reacknowledge = async (childKey: string) => {
      const revision = inboxRevision;
      const atCursor = cursor(childKey);
      if (reconciledCursor === atCursor || reconcilingRevision === revision || atCursor === 0) return;
      reconcilingRevision = revision;
      const completed = await reacknowledgeKnown(
        childKey,
        () => listenedKey === childKey && refreshInbox(childKey) && revision === inboxRevision && canAcknowledge(),
        acknowledge,
        receive,
      );
      if (revision === inboxRevision) {
        reconciledCursor = completed ? atCursor : undefined;
        reconcilingRevision = undefined;
      }
    };
    const catchUp = async () => {
      if (!listenedKey || !refreshInbox(listenedKey)) return;
      const childKey = listenedKey;
      const since = cursor(childKey);
      const revision = inboxRevision;
      const batch = await fetchSyncedHomeworkBatchSince(since, childKey, requestedInboxId(childKey, since));
      if (!batch || listenedKey !== childKey || !refreshInbox(childKey) || revision !== inboxRevision) return;
      if (batch.inboxId && batch.inboxId !== inboxId(childKey)) resetCursor(childKey, batch.inboxId);
      if (batch.unreadable.length > 0) noteUnreadableHomework(childKey, batch.unreadable);
      if (!batch.inboxId && serverRestarted(batch.lastSeq, since) && since === cursor(childKey)) {
        resetCursor(childKey);
        const resetRevision = inboxRevision;
        const again = await fetchSyncedHomeworkBatchSince(0, childKey);
        if (again && listenedKey === childKey && refreshInbox(childKey) && resetRevision === inboxRevision) {
          if (again.inboxId) resetCursor(childKey, again.inboxId);
          noteUnreadableHomework(childKey, again.unreadable);
          receive(again.entries, childKey);
        }
        return;
      }
      receive(batch.entries, childKey);
      void reacknowledge(childKey);
    };
    // Retour sur l'onglet : ce qui est arrivé pendant qu'il dormait est rattrapé, avec ou sans flux.
    const onVisible = () => {
      if (document.visibilityState === 'visible') resume();
    };
    const startPolling = () => {
      if (pollTimer !== undefined) return;
      pollTimer = window.setInterval(() => void catchUp(), POLL_MS);
      void catchUp();
    };
    const listen = (childKey: string) => {
      if (listenedKey) return;
      listenedKey = childKey;
      if (!refreshInbox(childKey)) {
        startPolling();
        return;
      }
      void reacknowledge(childKey);
      if (typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
      const since = cursor(childKey);
      const connection = new EventSource(`/api/sync-events?child=${encodeURIComponent(childKey)}${homeworkCursorQuery(since, inboxId(childKey))}`);
      source = connection;
      let streamRevision = inboxRevision;
      let streamInboxId = '';
      const reopen = () => {
        connection.close();
        source = null;
        listenedKey = null;
        listen(childKey);
      };
      const streamIsCurrent = () => {
        if (source !== connection || !refreshInbox(childKey)) return false;
        if (streamRevision !== inboxRevision) {
          reopen();
          return false;
        }
        return true;
      };
      connection.addEventListener('inbox', (event) => {
        if (!streamIsCurrent()) return;
        try {
          const raw = JSON.parse((event as MessageEvent<string>).data) as { inboxId?: unknown };
          const id = parseHomeworkInboxId(raw?.inboxId);
          if (!id) return;
          if (inboxId(childKey) !== id) resetCursor(childKey, id);
          streamRevision = inboxRevision;
          streamInboxId = id;
        } catch {
          // Message illisible.
        }
      });
      connection.addEventListener('homework', (event) => {
        if (!streamIsCurrent() || streamInboxId !== inboxId(childKey)) return;
        try {
          const raw: unknown = JSON.parse((event as MessageEvent<string>).data);
          const entry = parseSyncedHomework(raw);
          if (entry) {
            receive([entry], childKey);
            return;
          }
          // Un devoir dont l'appareil ne sait pas lire le contenu : signalé, pas avalé (le rattrapage le redonnera, sans le compter deux fois).
          const seq = unreadableSeq(raw);
          if (seq !== null) noteUnreadableHomework(childKey, [seq]);
        } catch {
          // message illisible : ignoré, le prochain rattrapage le reprendra
        }
      });
      connection.addEventListener('ready', (event) => {
        if (!streamIsCurrent()) return;
        if (streamInboxId) {
          void reacknowledge(childKey);
          return;
        }
        try {
          const ready = JSON.parse((event as MessageEvent<string>).data) as { lastSeq?: unknown; cursor?: unknown };
          const observed = parseLastSeq(ready.cursor) ?? cursor(childKey);
          if (!serverRestarted(parseLastSeq(ready.lastSeq), observed) || observed !== cursor(childKey)) return;
          // Le flux ouvert ne renverrait rien en dessous de l'ancien numéro : on le rouvre depuis zéro.
          resetCursor(childKey);
          reopen();
        } catch {
          // message illisible : ignoré, le prochain rattrapage le reprendra
        }
      });
      connection.onerror = () => {
        // Le navigateur se reconnecte seul ; s'il abandonne (refus du serveur), on passe en rattrapage simple.
        if (source === connection && connection.readyState === EventSource.CLOSED) {
          source = null;
          listenedKey = null;
          closedStreamKey = childKey;
          inboxRevision += 1;
          reconciledCursor = undefined;
          void start();
        }
      };
    };

    const begin = async () => {
      const status = await fetchSyncStatus();
      if (!stillHere() || again) return;
      const step = syncStartStep(status);
      if (closedStreamKey !== null) {
        const key = closedStreamKey;
        closedStreamKey = null;
        if (step === 'listen' && deviceMayReceive(status, key)) {
          listenedKey = key;
          startPolling();
          return;
        }
        if (step !== 'retry') {
          forgetAcknowledgements();
          return;
        }
      }
      if (step === 'retry') {
        // Pas de réseau (ou serveur injoignable) : ce n'est pas « pas de synchronisation », on retente.
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => void start(), RETRY_MS);
        return;
      }
      if (step === 'idle') return;
      const allowed = (key: string | null): key is string => key !== null && deviceMayReceive(status, key);
      const firm = firmSyncChildKey(link);
      if (firm !== undefined) {
        if (allowed(firm)) listen(firm);
        return;
      }
      // Jamais choisi, ou `default` hérité : la liste famille tranche. Sans elle, on n'écoute rien
      // (mieux vaut un devoir en retard qu'un devoir rangé chez un frère ou une sœur).
      const members = await fetchSyncFamily();
      if (!stillHere() || again) return;
      if (members === null) {
        retryTimer = window.setTimeout(() => void start(), POLL_MS);
        return;
      }
      // Un prénom retrouvé est retenu : le lien change et l'effet suivant l'écoutera.
      const { key, retained } = settleSyncChildKey(link, childName, members);
      if (allowed(key) && !retained) listen(key);
    };
    const start = async () => {
      if (listenedKey) return;
      if (starting) {
        // Le réseau est revenu pendant une tentative en cours (probablement perdue) : on la refera.
        again = true;
        return;
      }
      starting = true;
      try {
        await begin();
      } finally {
        starting = false;
      }
      if (again && !stopped && !listenedKey) {
        again = false;
        void start();
      }
    };
    // Le réseau est revenu, ou l'onglet redevient visible : écoute reprise, devoirs manqués rattrapés, accusés renvoyés.
    const resume = () => {
      if (listenedKey) {
        if (!refreshInbox(listenedKey)) return;
        void flushAcknowledgements();
        void reacknowledge(listenedKey);
        void catchUp();
        return;
      }
      void flushAcknowledgements();
      window.clearTimeout(retryTimer);
      void start();
    };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', onVisible);
    void start();

    return () => {
      stopped = true;
      unsubscribeStorage();
      window.removeEventListener('online', resume);
      source?.close();
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [link, childName]);

  return null;
}
