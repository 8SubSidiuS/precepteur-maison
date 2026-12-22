/**
 * État partagé de chaque enfant : la source de vérité de ce que tous les appareils de la famille montrent de lui (réglages,
 * progression, leçons et leur étagère, journal, carnet…). Un document par enfant, rangé sous sa clé de la liste famille
 * (`default`, `dest-…`), avec un numéro de version qui monte à chaque écriture.
 *
 * Le contenu est celui d'une sauvegarde de profil (`ProfileBackup`, 1 Mo au plus), validé comme un fichier venu de l'extérieur
 * (`parseProfileBackup`) : seuls les champs que les magasins enregistrent, sans code parent ni lien de synchronisation. Les
 * appareils fusionnent eux-mêmes (`src/stores/sharedStateMerge.ts`) ; le serveur ne fait que garder la dernière version et
 * refuser une écriture qui ne part pas d'elle (`ifRevision`), en rendant la version courante pour que l'appareil refusionne.
 *
 * Rangé avec les autres fichiers de la famille (`familyFile`) : un code famille changé ou une remise à zéro de la famille
 * (`clearPublishedLessonPermissions`) l'efface avec eux, avant qu'une clé d'enfant puisse désigner un autre enfant. Une
 * écriture à la fois par enfant, fichier temporaire puis renommage (mode 0600).
 */

import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeFileAtomically } from '@/server/sync/atomic';
import { isChildKey } from '@/server/sync/config';
import { hasSchoolDocuments, unpackSharedBackup } from '@/stores/sharedDocuments';
import { isIsoDateTime, type ProfileBackup } from '@/stores/backupFormat';
import { isRecord } from '@/stores/persistedShape';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { sanitizeDone, sanitizeShelf } from '@/stores/lessonShelf';
import { familyFile } from './child-accounts';

export interface SharedChildState {
  /**
   * Identifiant du document, tiré à sa création : un appareil qui garde la version d'un document effacé depuis (remise à zéro de la
   * famille, puis nouvelles écritures) ne la prend pas pour celle du nouveau, même si les numéros se rejoignent.
   */
  id: string;
  /** Monte de 1 à chaque écriture (1 pour la première). */
  revision: number;
  updatedAtUtc: string;
  backup: ProfileBackup;
  /**
   * Les dernières écritures (`WRITERS_KEPT`), la plus récente en dernier : la marque tirée par l'appareil et la version qu'elle a
   * produite. Un appareil dont la réponse s'est perdue (réseau coupé, page figée) apprend ainsi si son envoi est arrivé, même si
   * d'autres ont écrit depuis, et ne compte pas deux fois ce qu'il venait d'envoyer (voir `sentOutcome`).
   */
  writers: { writer: string; revision: number }[];
}

/** Ce qu'il faut d'un document pour répondre sans valider l'état lui-même : liste des enfants, « rien n'a bougé », envoi arrivé. */
export type SharedChildStateHeader = Pick<SharedChildState, 'id' | 'revision' | 'writers'>;

export const WRITERS_KEPT = 200;

export type WriteSharedChildStateResult =
  | { id: string; revision: number }
  /** L'écriture ne part pas de la version courante : la voici (`null` : il n'y en a pas encore). */
  | { stale: SharedChildState | null };

interface StoredFile {
  version: 1;
  id: string;
  revision: number;
  updatedAtUtc: string;
  backup: unknown;
  writers?: unknown;
}

declare global {
  var __precepteurChildStateQueues: Map<string, Promise<unknown>> | undefined;
}

/** Identifiant d'un document d'état (voir `SharedChildState.id`). */
export function isSharedStateId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-f0-9]{16}$/.test(raw);
}

/** Marque d'écriture d'un appareil (voir `SharedChildState.writers`). */
export function isWriterMark(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-z0-9]{8,40}$/.test(raw);
}

function stateFile(child: string): string {
  if (!isChildKey(child)) throw new Error('Clé d’enfant invalide');
  return familyFile(path.join('etat-enfants', `${child}.json`));
}

async function readStoredFile(child: string, strict = false): Promise<Partial<StoredFile> | null> {
  let raw: string;
  try {
    raw = await readFile(stateFile(child), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed)) return parsed as Partial<StoredFile>;
  } catch {
    // Une lecture ordinaire autorise la réparation au prochain envoi.
  }
  if (strict) throw new Error('Dossier illisible');
  return null;
}

function headerOf(parsed: Partial<StoredFile>): SharedChildStateHeader | null {
  if (parsed.version !== 1 || !isSharedStateId(parsed.id) || !Number.isSafeInteger(parsed.revision) || (parsed.revision ?? 0) < 1 ||
      !isIsoDateTime(parsed.updatedAtUtc)) return null;
  const writers = Array.isArray(parsed.writers)
    ? parsed.writers.filter((entry): entry is { writer: string; revision: number } =>
      isWriterMark(entry?.writer) && Number.isSafeInteger(entry?.revision)).map(({ writer, revision }) => ({ writer, revision }))
    : [];
  return { id: parsed.id, revision: parsed.revision as number, writers };
}

/**
 * L'identifiant, la version et les dernières marques du document de cet enfant, sans valider l'état qu'il porte : de quoi répondre à
 * une relève qui n'a rien de neuf ou dresser la liste des enfants sans relire un mégaoctet par enfant.
 */
export async function readSharedChildStateHeader(child: string): Promise<SharedChildStateHeader | null> {
  const parsed = await readStoredFile(child);
  return parsed ? headerOf(parsed) : null;
}

/**
 * Lecture seule pour le cartable. Aucune réponse, date, fiche privée ou note ne sort du dossier.
 * Une sauvegarde illisible ne doit jamais être interprétée comme une étagère vide.
 */
export async function readSharedLessonIndex(child: string) {
  const file = await readStoredFile(child, true);
  if (!file) return null;
  const backup = headerOf(file) && await unpackSharedBackup(file.backup);
  if (!backup) throw new Error('Dossier scolaire illisible');
  function stateOf(raw?: string): Record<string, unknown> {
    if (raw === undefined) return {};
    const envelope: unknown = JSON.parse(raw);
    if (!isRecord(envelope) || !isRecord(envelope.state)) throw new Error('État illisible');
    return envelope.state;
  }
  const state = stateOf(backup.data[CHILD_STORAGE_KEYS.lecons]);
  const shelf = sanitizeShelf(state.shelf);
  const done = sanitizeDone(state.done);
  for (const [raw, clean] of [[state.shelf, shelf], [state.done, done]] as const) {
    if (raw !== undefined && (!isRecord(raw) || Object.keys(raw).length !== Object.keys(clean).length)) {
      throw new Error('Classement illisible');
    }
  }
  const { importedLessons } = stateOf(backup.data[CHILD_STORAGE_KEYS.progression]);
  if (importedLessons !== undefined && !Array.isArray(importedLessons)) throw new Error('Liste illisible');
  const importedIds = (importedLessons ?? []).map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.lessonId !== 'string' || !entry.lessonId) throw new Error('Leçon illisible');
    return entry.lessonId;
  });
  return { shelf, done: new Set(Object.keys(done)), importedIds };
}

/** Le document de cet enfant, ou `null` s'il n'en a pas (ou s'il est illisible : il sera réécrit par le prochain envoi). */
export async function readSharedChildState(child: string, format: 'stored' | 'unpacked' = 'stored'): Promise<SharedChildState | null> {
  const parsed = await readStoredFile(child);
  const header = parsed ? headerOf(parsed) : null;
  const checked = header ? await unpackSharedBackup(parsed?.backup) : null;
  if (header && hasSchoolDocuments(parsed?.backup) && !checked) throw new Error('Dossier scolaire illisible');
  if (!header || !checked) return null;
  // Pour une lecture pédagogique locale, réutiliser la copie déjà décompressée par la validation.
  const backup = format === 'stored' && hasSchoolDocuments(parsed?.backup) ? parsed?.backup as unknown as ProfileBackup : checked;
  return { ...header, updatedAtUtc: parsed?.updatedAtUtc as string, backup };
}

/**
 * Ce qu'est devenu l'envoi qui portait cette marque, parti de la version `from`. L'écriture étant conditionnelle, il ne pouvait
 * produire que la version `from + 1` : arrivé, c'est elle ; `null`, il n'est pas arrivé (une autre marque l'a produite, ou le document
 * n'y est pas encore) ; `unknown`, la trace de cette version n'est plus gardée (plus de `WRITERS_KEPT` écritures depuis) : l'appareil
 * ne peut plus savoir ce qu'il a déjà envoyé et refait une réunion, qui ne compte rien deux fois.
 */
export function sentOutcome(state: SharedChildStateHeader | null, writer: string, from: number): number | null | 'unknown' {
  const produced = from + 1;
  const entry = state?.writers.find((candidate) => candidate.revision === produced);
  if (entry) return entry.writer === writer ? produced : null;
  if (!state || state.revision < produced) return null;
  return 'unknown';
}

/** Une opération à la fois par enfant (lecture de la version courante, puis écriture). */
function serialized<T>(child: string, run: () => Promise<T>): Promise<T> {
  const queues = globalThis.__precepteurChildStateQueues ??= new Map();
  const key = stateFile(child);
  const task = (queues.get(key) ?? Promise.resolve()).then(run);
  const tail = task.catch(() => undefined);
  queues.set(key, tail);
  void tail.finally(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return task;
}

/**
 * Range le nouvel état de cet enfant s'il part de la version courante (`ifRevision` : 0 quand l'appareil n'en connaissait
 * aucune) du même document (`ifState`, vide quand il n'y en avait pas : un document effacé puis recréé entre la lecture et l'envoi
 * n'est pas remplacé par une fusion faite sur l'ancien). Sinon, rend la version courante sans rien écrire. La sauvegarde doit déjà
 * être validée (`parseProfileBackup`). `writer` : la marque de cet envoi (voir `sentOutcome`).
 */
export function writeSharedChildState(
  child: string,
  ifRevision: number,
  backup: ProfileBackup,
  options: { writer?: string; ifState?: string; now?: Date } = {},
): Promise<WriteSharedChildStateResult> {
  const { writer, ifState, now = new Date() } = options;
  return serialized(child, async () => {
    const current = await readSharedChildState(child);
    const currentRevision = current?.revision ?? 0;
    if (ifRevision !== currentRevision || (ifState !== undefined && ifState !== (current?.id ?? ''))) return { stale: current };
    const revision = currentRevision + 1;
    const id = current?.id ?? randomBytes(8).toString('hex');
    const writers = [...(current?.writers ?? []), ...(writer ? [{ writer, revision }] : [])].slice(-WRITERS_KEPT);
    const file: StoredFile = { version: 1, id, revision, updatedAtUtc: now.toISOString(), backup, writers };
    await writeFileAtomically(stateFile(child), JSON.stringify(file));
    return { id, revision };
  });
}
