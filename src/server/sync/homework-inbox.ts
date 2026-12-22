/**
 * Boîte d'arrivée des devoirs pré-embarqués à distance (D13 + Tome 6 §1).
 *
 * Stockage volontairement minimal : un fichier JSON par serveur, écrit de façon atomique
 * (fichier temporaire puis renommage) et une écriture à la fois. Il suffit pour une famille sur
 * un VPS ; l'interface (`HomeworkInbox`) permet de le remplacer plus tard par PostgreSQL/Prisma.
 *
 * Chaque boîte possède un identifiant stable et numérote les devoirs dans l'ordre. L'appareil de l'enfant
 * retient le dernier numéro reçu pour cette boîte. Les devoirs sont gardés 30 jours au plus.
 */

import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { HomeworkReceiptProof } from '@/shared/homeworkSync';
import { writeFileAtomically } from './atomic';

export interface HomeworkInboxEntry {
  seq: number;
  inboxId?: string;
  receiptToken?: string;
  childKey: string;
  postedAtUtc: string;
  /** Moment où l'appareil de l'enfant a confirmé l'avoir rangé dans sa soute. */
  receivedAtUtc: string | null;
  mission: SlicedHomeworkMission;
}

interface InboxFile {
  version: 1;
  inboxId?: string;
  lastSeq: number;
  entries: HomeworkInboxEntry[];
}

export interface HomeworkInboxQuery {
  since?: number;
  inboxId?: string;
  limit?: number;
}

export interface HomeworkInbox {
  append(childKey: string, mission: SlicedHomeworkMission, now?: Date): Promise<HomeworkInboxEntry>;
  listSince(childKey: string, sinceSeq: number, now?: Date): Promise<HomeworkInboxEntry[]>;
  listRecent(childKey: string, limit: number, now?: Date): Promise<HomeworkInboxEntry[]>;
  readBatch(childKey: string, query: HomeworkInboxQuery, now?: Date): Promise<{
    inboxId: string;
    lastSeq: number;
    cursor: number;
    entries: HomeworkInboxEntry[];
  }>;
  markReceived(childKey: string, seqs: number[], now?: Date, proofs?: ReadonlyMap<number, HomeworkReceiptProof>): Promise<number>;
  purge(childKey: string): Promise<number>;
  /** Efface les devoirs de tous les enfants (liste famille effacée). */
  purgeAll(): Promise<number>;
  /**
   * Dernier numéro attribué (0 : boîte neuve). Il ne recule jamais, sauf si le fichier disparaît (volume recréé) :
   * un appareil qui en a déjà reçu un plus grand le voit et repart de zéro (`HomeworkSyncBridge`).
   */
  lastSeq(): Promise<number>;
}

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES_PER_CHILD = 200;
export const INBOX_FILENAME = 'homework-inbox.json';

/**
 * Numéro de départ d'une boîte neuve (aucun numéro encore attribué) : les secondes écoulées depuis 1970, pas 0. Si le
 * volume est recréé (serveur réinstallé), les nouveaux numéros dépassent ceux d'avant : l'ordinateur de l'enfant, qui a
 * retenu le dernier numéro reçu, ne prend pas les premiers nouveaux devoirs pour des rejeux. Une boîte déjà numérotée
 * continue sa suite.
 */
function firstSeqOf(data: InboxFile, now: Date): number {
  return data.lastSeq > 0 ? data.lastSeq : Math.floor(now.getTime() / 1000);
}

function entriesFor(data: InboxFile, childKey: string, query: HomeworkInboxQuery, now: Date) {
  const entries = withinRetention(data.entries, now)
    .filter((entry) => entry.childKey === childKey && entry.seq > (query.since ?? 0))
    .sort((a, b) => a.seq - b.seq);
  return query.limit === undefined ? entries : entries.reverse().slice(0, Math.max(0, query.limit));
}

function receiptToken(inboxId: string, entry: HomeworkInboxEntry): string | undefined {
  if (typeof entry.mission?.missionId !== 'string') return undefined;
  return createHash('sha256').update(JSON.stringify([inboxId, entry.seq, entry.mission.missionId])).digest('base64url');
}

function entryWithReceiptToken(entry: HomeworkInboxEntry, inboxId: string): HomeworkInboxEntry {
  return { ...entry, inboxId, receiptToken: receiptToken(inboxId, entry) };
}

function matchesReceipt(proof: HomeworkReceiptProof | undefined, entry: HomeworkInboxEntry, inboxId?: string): boolean {
  if (!proof) return false;
  return 'receiptToken' in proof
    ? !!inboxId && proof.receiptToken === receiptToken(inboxId, entry)
    : proof.missionId === entry.mission?.missionId;
}

function emptyInbox(): InboxFile {
  return { version: 1, lastSeq: 0, entries: [] };
}

/** Les devoirs de moins de 30 jours (ceux qui restent « en attente » au-delà ne sont plus servis). */
function withinRetention(entries: readonly HomeworkInboxEntry[], now: Date): HomeworkInboxEntry[] {
  const cutoff = now.getTime() - RETENTION_MS;
  return entries.filter((entry) => Date.parse(entry.postedAtUtc) >= cutoff);
}

function prune(data: InboxFile, now: Date): InboxFile {
  const fresh = withinRetention(data.entries, now);
  const perChild = new Map<string, number>();
  // Du plus récent au plus ancien : on garde les 200 derniers devoirs de chaque enfant.
  const kept = [...fresh]
    .sort((a, b) => b.seq - a.seq)
    .filter((entry) => {
      const count = (perChild.get(entry.childKey) ?? 0) + 1;
      perChild.set(entry.childKey, count);
      return count <= MAX_ENTRIES_PER_CHILD;
    })
    .reverse();
  return { ...data, entries: kept };
}

export function createFileHomeworkInbox(dataDir: string): HomeworkInbox {
  const file = path.join(dataDir, INBOX_FILENAME);
  let writeQueue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<InboxFile> {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<InboxFile>;
      if (parsed?.version !== 1 || !Array.isArray(parsed.entries)) return emptyInbox();
      return {
        version: 1,
        inboxId: typeof parsed.inboxId === 'string' && parsed.inboxId ? parsed.inboxId : undefined,
        lastSeq: Number.isSafeInteger(parsed.lastSeq) ? (parsed.lastSeq as number) : 0,
        entries: parsed.entries,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return emptyInbox();
      throw error;
    }
  }

  async function save(data: InboxFile): Promise<void> {
    await writeFileAtomically(file, JSON.stringify(data));
  }

  /** Une seule écriture à la fois : lecture, modification et sauvegarde ne s'entremêlent jamais. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => undefined);
    return run;
  }

  async function identifiedInbox() {
    const current = await load();
    if (current.inboxId) return { ...current, inboxId: current.inboxId };
    return exclusive(async () => {
      const data = await load();
      const identified = { ...data, inboxId: data.inboxId ?? randomUUID() };
      if (!data.inboxId) await save(identified);
      return identified;
    });
  }

  return {
    append(childKey, mission, now = new Date()) {
      return exclusive(async () => {
        const data = await load();
        const inboxId = data.inboxId ?? randomUUID();
        const entry: HomeworkInboxEntry = {
          seq: firstSeqOf(data, now) + 1,
          childKey,
          postedAtUtc: now.toISOString(),
          receivedAtUtc: null,
          mission,
        };
        // L'élagage se fait après l'ajout : avant, il laissait 200 devoirs puis ajoutait le 201e.
        await save(prune({ ...data, inboxId, lastSeq: entry.seq, entries: [...data.entries, entry] }, now));
        return entryWithReceiptToken(entry, inboxId);
      });
    },

    async listSince(childKey, sinceSeq, now = new Date()) {
      // La rétention vaut aussi à la lecture : le fichier n'est élagué qu'à l'ajout d'un devoir, un mois sans envoi
      // ne doit pas faire resservir des devoirs vieux de plusieurs mois.
      return entriesFor(await load(), childKey, { since: sinceSeq }, now);
    },

    async listRecent(childKey, limit, now = new Date()) {
      return entriesFor(await load(), childKey, { limit }, now);
    },

    async readBatch(childKey, query, now = new Date()) {
      const data = await identifiedInbox();
      const cursor = query.inboxId === undefined || data.inboxId === query.inboxId ? (query.since ?? 0) : 0;
      return {
        inboxId: data.inboxId,
        lastSeq: data.lastSeq,
        cursor,
        entries: entriesFor(data, childKey, { ...query, since: cursor }, now).map((entry) => entryWithReceiptToken(entry, data.inboxId)),
      };
    },

    markReceived(childKey, seqs, now = new Date(), proofs) {
      const wanted = new Set(seqs);
      return exclusive(async () => {
        const data = await load();
        let updated = 0;
        const entries = data.entries.map((entry) => {
          if (entry.childKey !== childKey || !wanted.has(entry.seq) || entry.receivedAtUtc) return entry;
          if (proofs && !matchesReceipt(proofs.get(entry.seq), entry, data.inboxId)) return entry;
          updated += 1;
          return { ...entry, receivedAtUtc: now.toISOString() };
        });
        if (updated > 0) await save({ ...data, entries });
        return updated;
      });
    },

    purge(childKey) {
      return exclusive(async () => {
        const data = await load();
        const entries = data.entries.filter((entry) => entry.childKey !== childKey);
        const removed = data.entries.length - entries.length;
        // `lastSeq` est conservé : un appareil déjà à jour ne recevra jamais deux fois un numéro.
        if (removed > 0) await save({ ...data, entries });
        return removed;
      });
    },

    purgeAll() {
      return exclusive(async () => {
        const data = await load();
        if (data.entries.length > 0) await save({ ...data, entries: [] });
        return data.entries.length;
      });
    },

    async lastSeq() {
      return (await load()).lastSeq;
    },
  };
}

declare global {
  var __precepteurHomeworkInboxes: Map<string, HomeworkInbox> | undefined;
}

/** Une boîte par dossier, partagée par toutes les routes du processus (et conservée au rechargement à chaud). */
export function getHomeworkInbox(dataDir: string): HomeworkInbox {
  const inboxes = (globalThis.__precepteurHomeworkInboxes ??= new Map());
  let inbox = inboxes.get(dataDir);
  if (!inbox) {
    inbox = createFileHomeworkInbox(dataDir);
    inboxes.set(dataDir, inbox);
  }
  return inbox;
}
