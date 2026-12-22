/**
 * Reprise de la synchronisation au retour du réseau (appareil de l'enfant). Deux petites règles
 * pures, testables sans navigateur, que `HomeworkSyncBridge` applique :
 *  - un serveur injoignable au démarrage n'est PAS un « pas de synchronisation » : on retente ;
 *  - un accusé de réception perdu (réseau coupé juste après l'arrivée d'un devoir) est renvoyé
 *    plus tard, sinon le parent verrait « en attente » indéfiniment.
 */

import type { SyncStatus } from './client';
import { sameHomeworkReceipt, type HomeworkAcknowledgement } from '@/shared/homeworkSync';

export type SyncStartStep = 'retry' | 'idle' | 'listen';

/**
 * Que faire après avoir lu l'état de la synchronisation ?
 * - `retry` : le serveur n'a pas répondu (Wi-Fi coupé au lancement) : on réessaie, et au retour du réseau ;
 * - `idle` : option éteinte sur le serveur, ou appareil non associé : l'appareil reste autonome ;
 * - `listen` : tout est prêt, on écoute les devoirs.
 */
export function syncStartStep(status: SyncStatus): SyncStartStep {
  if (!status.reachable) return 'retry';
  if (!status.enabled || !status.paired) return 'idle';
  return 'listen';
}

export interface ReceiptSource {
  profileKey: string;
  childKey: string;
  inboxId: string;
}

export interface PendingHomeworkAcknowledgement extends HomeworkAcknowledgement {
  /** Après un refus d’écriture, seule la présence du reçu individuel confirme son enregistrement. */
  requireSavedReceipt?: true;
}

/** Un profil ne garde qu’une boîte active dans sa progression. */
export function createAckQueue() {
  const pending = new Map<string, { source: ReceiptSource; entries: Map<number, PendingHomeworkAcknowledgement> }>();
  const sameInbox = (a: ReceiptSource, b: ReceiptSource) => a.childKey === b.childKey && a.inboxId === b.inboxId;
  return {
    add(source: ReceiptSource, receipts: PendingHomeworkAcknowledgement[]) {
      if (receipts.length === 0) return;
      let group = pending.get(source.profileKey);
      if (!group || !sameInbox(group.source, source)) {
        group = { source, entries: new Map() };
        pending.set(source.profileKey, group);
      }
      for (const receipt of receipts) {
        const previous = group.entries.get(receipt.seq);
        const keepRequirement = previous?.requireSavedReceipt && sameHomeworkReceipt(previous, receipt);
        group.entries.set(receipt.seq, keepRequirement ? { ...receipt, requireSavedReceipt: true } : receipt);
      }
    },
    /** À renvoyer : pour chaque enfant, les numéros encore sans accusé confirmé. */
    snapshot(): Array<[ReceiptSource, PendingHomeworkAcknowledgement[]]> {
      return [...pending.values()].map(({ source, entries }) => [source, [...entries.values()].sort((a, b) => a.seq - b.seq)]);
    },
    /** Les numéros d'un enfant ne valent plus rien (le serveur a repris sa numérotation) : rien à renvoyer. */
    drop(profileKey: string) {
      pending.delete(profileKey);
    },
    /** Accusé confirmé (ou refusé définitivement) : on n'y revient plus. */
    settle(source: ReceiptSource, receipts: PendingHomeworkAcknowledgement[]) {
      const group = pending.get(source.profileKey);
      if (!group || !sameInbox(group.source, source)) return;
      const { entries } = group;
      for (const receipt of receipts) {
        const current = entries.get(receipt.seq);
        if (current && sameHomeworkReceipt(current, receipt) && current.receiptToken === receipt.receiptToken &&
            current.requireSavedReceipt === receipt.requireSavedReceipt) entries.delete(receipt.seq);
      }
      if (entries.size === 0) pending.delete(source.profileKey);
    },
    get size() {
      return [...pending.values()].reduce((total, group) => total + group.entries.size, 0);
    },
  };
}
