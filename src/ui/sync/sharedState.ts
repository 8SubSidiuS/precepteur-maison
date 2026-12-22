/**
 * État partagé de l'enfant : le même sur tous les appareils de la famille, quel que soit l'appareil ou le membre de la famille qui
 * s'en sert (réglages de l'enfant, progression, leçons terminées, archivées ou supprimées, reprises, journal, carnet…).
 *
 * Le serveur garde un document par enfant de la liste famille (`/api/famille/etat`) ; l'appareil garde sa copie (les magasins de
 * l'enfant) et la dernière version du serveur qu'il a fondue dedans (la base, `sharedStateBase.ts`). Une synchronisation :
 *   1. lit le document de l'enfant (rien à relire s'il n'a pas bougé) ;
 *   2. fusionne, valeur par valeur (`sharedStateMerge.ts`) : base, appareil, serveur ;
 *   3. écrit sur l'appareil ce qu'il reçoit, si l'enfant n'a rien changé entre-temps (sinon elle recommence) ;
 *   4. envoie le résultat, à condition que le serveur n'ait pas bougé (sinon elle refusionne avec la nouvelle version).
 *
 * Sans base (premier passage d'un profil qui existait déjà, document recréé), la fusion est une réunion qui ne retire rien ; l'état
 * de l'appareil est d'abord mis de côté. Elle n'a lieu qu'avec le même enfant : même prénom que l'état du serveur ou, s'il n'en a
 * pas, que la liste famille. Un profil rattaché au mauvais enfant ne mélange jamais deux enfants. Une restauration est un changement
 * de cet appareil : elle l'emporte sur ce que les autres n'ont pas touché depuis, sans effacer ce qu'ils ont fait, et ce qu'elle a
 * en commun avec le serveur ne compte qu'une fois.
 *
 * Reste sur l'appareil : quel enfant est suivi, le code parent, les champs propres à l'appareil (`DEVICE_LOCAL_FIELDS`), et ce qui
 * n'est pas dans les magasins de l'enfant (PDF du cartable, projets, Cosmos, Atelier).
 */

import { packSharedBackup, SCHOOL_KEY, unpackSharedBackup } from '@/stores/sharedDocuments';
import { addSharedChildProfile, keepCopyBeforeSharedMerge, snapshotProfileResult } from '@/stores/backup';
import { BACKUP_FORMAT, BACKUP_KEYS, BACKUP_VERSION, parseProfileBackup, type ProfileBackup } from '@/stores/backupFormat';
import { adoptChildKeyFromOtherWindow, childStoreHandles, withChildWritesSuspended } from '@/stores/childStorage';
import { PERSISTED_STATE_KEYS, RETIRED_STATE_KEYS } from '@/stores/persistedKeys';
import { isRecord } from '@/stores/persistedShape';
import { forgetSharedBase, readSharedRecord, writeSharedRecord, type SharedBase } from '@/stores/sharedStateBase';
import {
  mergeSharedData, sameSharedData, stripDeviceFields, withDeviceFields, type SharedData, type SharedMergeResult, type StoreVersions,
} from '@/stores/sharedStateMerge';
import { unwrittenValue } from '@/stores/storageHealth';
import { browserLocalStorage, CHILD_STORAGE_KEYS, childStorageKey, SHARED_LEASE_KEY } from '@/stores/storageKeys';
import { isSyncChildKey, sameChildName, setProfileSyncRecipient } from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';

/* ---------- Échanges avec le serveur ---------- */

export interface RemoteState {
  /** Identifiant du document (vide : il n'existe pas encore). */
  state: string;
  revision: number;
  backup: ProfileBackup | null;
  /** Rien n'a bougé depuis la version connue (`backup` vaut alors `null`). */
  unchanged?: boolean;
  /**
   * Ce qu'est devenu l'envoi en attente de cet appareil : la version qu'il a produite, `null` s'il n'est pas arrivé, `unknown` quand le
   * serveur ne le sait plus ; absent quand rien n'était en attente.
   */
  sentRevision?: number | null | 'unknown';
  /** Le document porte des champs que cette version de Précepteur ne connaît pas : elle attend sa mise à jour. */
  newer?: boolean;
}

export interface RemoteChildren {
  /** `placeholder` : le prénom provisoire d'une famille qui n'a pas encore de liste. */
  children: { key: string; name: string; revision: number | null; placeholder?: boolean }[];
  /** L'enfant du compte connecté, si c'est le compte d'un enfant. */
  pupil: string | null;
}

/**
 * Pourquoi l'échange n'a pas eu lieu : `disabled` (installation sans synchronisation), `refused` (ni compte de la famille ni
 * appareil associé, ou enfant hors de portée), `offline` (réseau, serveur indisponible : on réessaiera).
 */
export type SharedStateRefusal = 'disabled' | 'refused' | 'offline';

export interface SharedStateTransport {
  children(signal?: AbortSignal): Promise<RemoteChildren | SharedStateRefusal>;
  /** `sent` : l'envoi en attente de cet appareil (sa marque, la version dont il partait), dont le serveur dit ce qu'il est devenu. */
  read(child: string, known: { state: string; revision: number } | null, sent: { writer: string; from: number } | null,
    signal?: AbortSignal): Promise<RemoteState | SharedStateRefusal>;
  /** `expected` : le document et la version dont la fusion part (vide et 0 : aucun). */
  write(child: string, expected: { state: string; revision: number }, backup: ProfileBackup, writer: string, signal?: AbortSignal):
    Promise<{ state: string; revision: number } | { stale: RemoteState } | SharedStateRefusal>;
}

/** Un signal qui s'arrête avec `signal` ou au bout de `ms` (sans `AbortSignal.any`, absent des Safari d'avant 17.4). */
export function signalWithin(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, ms);
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });
  return {
    signal: controller.signal,
    release: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    },
  };
}

async function call(path: string, init: RequestInit, signal?: AbortSignal): Promise<{ status: number; body: Record<string, unknown> | null } | 'offline'> {
  const within = signalWithin(signal, 15_000);
  try {
    const response = await fetch(`/api/famille/etat${path}`, { cache: 'no-store', ...init, signal: within.signal });
    const body = await response.json().catch(() => null);
    return { status: response.status, body: isRecord(body) && !Array.isArray(body) ? body : null };
  } catch {
    return 'offline';
  } finally {
    within.release();
  }
}

function refusalOf(result: Awaited<ReturnType<typeof call>>): SharedStateRefusal | null {
  if (result === 'offline') return 'offline';
  if (result.body?.status === 'SYNC_DISABLED') return 'disabled';
  if ([401, 403, 404].includes(result.status)) return 'refused';
  if (result.status === 200 || (result.status === 409 && result.body?.status === 'STALE')) return result.body ? null : 'offline';
  return 'offline';
}

/**
 * Le document porte-t-il un magasin ou un champ que cette version ne connaît pas ? Elle les perdrait en le relisant
 * (`parseProfileBackup` ne garde que ce qu'elle connaît), puis les retirerait chez tous en envoyant. Un champ qu'une version
 * précédente enregistrait (`RETIRED_STATE_KEYS`) n'est pas « inconnu » : il disparaît au prochain envoi.
 */
export function newerThanThisVersion(raw: unknown): boolean {
  if (!isRecord(raw) || !isRecord(raw.data)) return false;
  for (const [key, value] of Object.entries(raw.data)) {
    if (key === SCHOOL_KEY) continue;
    if (!BACKUP_KEYS.includes(key)) return true;
    const allowed = PERSISTED_STATE_KEYS[key];
    if (!allowed || typeof value !== 'string') continue;
    const retired = RETIRED_STATE_KEYS[key] ?? [];
    try {
      const state = (JSON.parse(value) as { state?: unknown } | null)?.state;
      if (isRecord(state) && Object.keys(state).some((field) => !allowed.includes(field) && !retired.includes(field))) return true;
    } catch {
      // Illisible : la validation le refusera.
    }
  }
  return false;
}

async function remoteStateOf(body: Record<string, unknown>): Promise<RemoteState | null> {
  const revision = body.revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) return null;
  const sent = body.sentUnknown === true ? 'unknown' : body.sentRevision;
  const remote: RemoteState = {
    state: typeof body.state === 'string' ? body.state : '',
    revision,
    backup: null,
    ...(sent === 'unknown' || sent === null || (typeof sent === 'number' && Number.isSafeInteger(sent)) ? { sentRevision: sent } : {}),
  };
  if (body.unchanged === true) return { ...remote, unchanged: true };
  if (body.backup === null || body.backup === undefined) return remote;
  if (newerThanThisVersion(body.backup)) return { ...remote, newer: true };
  const backup = await unpackSharedBackup(body.backup);
  return backup ? { ...remote, backup } : null;
}

export const httpSharedStateTransport: SharedStateTransport = {
  async children(signal) {
    const result = await call('', {}, signal);
    const refusal = refusalOf(result);
    if (refusal || result === 'offline' || !result.body) return refusal ?? 'offline';
    const { children, pupil } = result.body;
    if (!Array.isArray(children)) return 'offline';
    return {
      children: children.flatMap((entry: unknown) => isRecord(entry) && typeof entry.key === 'string' && typeof entry.name === 'string'
        ? [{
          key: entry.key,
          name: entry.name,
          revision: typeof entry.revision === 'number' ? entry.revision : null,
          ...(entry.placeholder === true ? { placeholder: true } : {}),
        }]
        : []),
      pupil: typeof pupil === 'string' ? pupil : null,
    };
  },
  async read(child, known, sent, signal) {
    const query = new URLSearchParams({ child });
    if (known) {
      query.set('state', known.state);
      query.set('since', String(known.revision));
    }
    if (sent) {
      query.set('sent', sent.writer);
      query.set('sentFrom', String(sent.from));
    }
    const result = await call(`?${query}`, {}, signal);
    const refusal = refusalOf(result);
    if (refusal || result === 'offline' || !result.body) return refusal ?? 'offline';
    return (await remoteStateOf(result.body)) ?? 'offline';
  },
  async write(child, expected, backup, writer, signal) {
    const result = await call('', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ child, ifRevision: expected.revision, ifState: expected.state, backup, writer }),
    }, signal);
    const refusal = refusalOf(result);
    if (refusal || result === 'offline' || !result.body) return refusal ?? 'offline';
    if (result.status === 409) {
      const stale = await remoteStateOf(result.body);
      return stale ? { stale } : 'offline';
    }
    const { state, revision } = result.body;
    return typeof state === 'string' && typeof revision === 'number' ? { state, revision } : 'offline';
  },
};

/* ---------- Côté appareil ---------- */

interface LocalCopy {
  backup: ProfileBackup;
  /** Les données sans les champs propres à l'appareil : ce qui se partage. */
  data: SharedData;
}

const profileExists = (profileId: string) =>
  useFamilyStore.getState().profiles.some((profile) => profile.id === profileId && !profile.demo);

/** Ce que l'appareil a de cet enfant, ou `null` : profil inconnu, de démonstration, sans prénom, trop gros, écriture refusée. */
function readLocal(profileId: string): LocalCopy | null {
  const snapshot = snapshotProfileResult(profileId, 'file');
  if ('failure' in snapshot) return null;
  // Le navigateur a refusé d'écrire une partie de l'état (stockage plein) : la page montre plus que le disque, on n'écrit rien par-dessus.
  if (BACKUP_KEYS.some((key) => unwrittenValue(childStorageKey(key, profileId)) !== null)) return null;
  return { backup: snapshot.backup, data: stripDeviceFields(snapshot.backup.data) };
}

let applying = 0;

/** Vrai pendant que la synchronisation écrit ce que l'appareil reçoit (les magasins relus ne sont pas un changement de l'enfant). */
export function isApplyingSharedState(): boolean {
  return applying > 0;
}

/** Un magasin retiré du disque : la mémoire repart de son état de départ (relire une clé absente garderait l'état d'avant). */
function forgetStoreInMemory(full: string, profileId: string): void {
  for (const handle of childStoreHandles()) {
    if (childStorageKey(handle.name, profileId) !== full) continue;
    withChildWritesSuspended(() => {
      handle.reset();
      handle.rehydrate();
    });
  }
}

/**
 * Écrit sur l'appareil les magasins qui changent (et retire ceux que la fusion retire), en gardant ses champs propres, puis fait
 * relire ceux de l'enfant suivi. `changed` : l'enfant a changé quelque chose depuis la lecture (rien n'est écrit) ; `storage` : le
 * stockage refuse (tout est remis comme avant).
 */
function applyLocally(profileId: string, local: LocalCopy, merged: SharedData): 'ok' | 'changed' | 'storage' {
  const storage = browserLocalStorage();
  if (!storage) return 'storage';
  const now = readLocal(profileId);
  if (!now || !profileExists(profileId) || !sameSharedData(now.backup.data, local.backup.data)) return 'changed';
  const previous = new Map<string, string | null>();
  const written: [string, string | null][] = [];
  let failed = false;
  withChildWritesSuspended(() => {
    try {
      for (const key of new Set([...Object.keys(merged), ...Object.keys(local.data)])) {
        if (merged[key] === local.data[key]) continue;
        const full = childStorageKey(key, profileId);
        const before = storage.getItem(full);
        previous.set(full, before);
        if (merged[key] === undefined) {
          storage.removeItem(full);
          written.push([full, null]);
        } else {
          const value = withDeviceFields(key, merged[key], before);
          storage.setItem(full, value);
          written.push([full, value]);
        }
      }
    } catch {
      failed = true;
      for (const [full, value] of previous) {
        try {
          if (value === null) storage.removeItem(full);
          else storage.setItem(full, value);
        } catch {
          // Le stockage ne répond plus : on a fait ce qu'on pouvait.
        }
      }
    }
  });
  if (failed) return 'storage';
  if (useFamilyStore.getState().activeProfileId === profileId) {
    applying += 1;
    try {
      for (const [full, value] of written) {
        if (value === null) forgetStoreInMemory(full, profileId);
        else adoptChildKeyFromOtherWindow(full, value);
      }
    } finally {
      applying -= 1;
    }
  }
  return 'ok';
}

function childNameOf(data: SharedData): string | null {
  try {
    const name = (JSON.parse(data[CHILD_STORAGE_KEYS.profil] ?? 'null') as { state?: { childName?: unknown } } | null)?.state?.childName;
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

function backupOf(local: LocalCopy, data: SharedData): ProfileBackup | null {
  const childName = childNameOf(data);
  if (!childName) return null;
  return parseProfileBackup({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    profile: local.backup.profile,
    childName,
    data,
  }, 'file');
}

type SharedStoreKey = Exclude<
  (typeof CHILD_STORAGE_KEYS)[keyof typeof CHILD_STORAGE_KEYS],
  typeof CHILD_STORAGE_KEYS.rencontre | typeof CHILD_STORAGE_KEYS.passionsPoint
>;

/**
 * Le module de chaque magasin partagé. Sa version et sa migration ne sont connues qu'une fois le magasin créé, et plusieurs ne le
 * sont qu'avec leur page (carnet, outils, Dojo, hors-piste, astuces) : chargé à la demande, quand les versions d'un magasin diffèrent
 * entre l'appareil, le serveur et la base. Sans lui, la fusion croirait plus récente que l'appareil une copie qu'il n'a pas encore
 * relue depuis sa mise à jour.
 */
export const SHARED_STORE_MODULES = {
  [CHILD_STORAGE_KEYS.profil]: () => import('@/stores/useProfileStore'),
  [CHILD_STORAGE_KEYS.progression]: () => import('@/stores/usePrecepteurStore'),
  [CHILD_STORAGE_KEYS.lecons]: () => import('@/ui/lecons/useLessonProgress'),
  [CHILD_STORAGE_KEYS.astuces]: () => import('@/ui/copie/useKeptTips'),
  [CHILD_STORAGE_KEYS.horsPiste]: () => import('@/ui/hors-piste/progression'),
  [CHILD_STORAGE_KEYS.carnet]: () => import('@/ui/carnet/useStampBook'),
  [CHILD_STORAGE_KEYS.journal]: () => import('@/stores/useJournalStore'),
  [CHILD_STORAGE_KEYS.outils]: () => import('@/ui/outils/useToolDraft'),
  [CHILD_STORAGE_KEYS.dojoEssais]: () => import('@/ui/dojo/attempts'),
} satisfies Record<SharedStoreKey, () => Promise<unknown>>;

function isSharedStoreKey(key: string): key is SharedStoreKey {
  return Object.hasOwn(SHARED_STORE_MODULES, key);
}

/** Versions et migrations des magasins chargés ; ceux qu'il faudrait charger sont notés dans `missing`. */
function storeVersions(missing: Set<SharedStoreKey>): StoreVersions {
  const handleOf = (key: string) => {
    const handle = childStoreHandles().find((candidate) => candidate.name === key);
    if (!handle && isSharedStoreKey(key)) missing.add(key);
    return handle;
  };
  return {
    current: (key) => handleOf(key)?.version,
    migrate: (key, state, from) => {
      const handle = handleOf(key);
      if (!handle?.migrate || from >= handle.version) return null;
      const migrated = handle.migrate(JSON.parse(JSON.stringify(state)) as unknown, from);
      return isRecord(migrated) && !Array.isArray(migrated) ? JSON.parse(JSON.stringify(migrated)) as Record<string, unknown> : null;
    },
  };
}

/** La fusion, après avoir chargé les magasins dont elle a besoin de la version ou de la migration. */
async function mergeWithStores(base: SharedData | null, local: SharedData, remote: SharedData, restored: boolean):
  Promise<SharedMergeResult> {
  const missing = new Set<SharedStoreKey>();
  const result = mergeSharedData(base, local, remote, { versions: storeVersions(missing), restored });
  if (missing.size === 0) return result;
  await Promise.allSettled([...missing].map((key) => SHARED_STORE_MODULES[key]()));
  return mergeSharedData(base, local, remote, { versions: storeVersions(new Set()), restored });
}

/**
 * Enfant de la liste famille que suit ce profil : celui qu'un parent a choisi ; sinon celui qui porte son prénom (retenu ensuite,
 * comme le fait la réception des devoirs) ; « aucun » choisi par un parent : seulement sur le compte de l'enfant lui-même (comme la
 * progression des leçons). `null` : aucun.
 */
async function childOf(profileId: string, childName: string, transport: SharedStateTransport, signal?: AbortSignal):
  Promise<string | null | SharedStateRefusal> {
  const entry = useFamilyStore.getState().profiles.find((profile) => profile.id === profileId);
  if (!entry || entry.demo) return null;
  if (isSyncChildKey(entry.syncChildKey)) return entry.syncChildKey;
  const list = await transport.children(signal);
  if (typeof list === 'string') return list;
  if (entry.syncChildKey === null) {
    const pupil = list.children.find((child) => child.key === list.pupil);
    return pupil && sameChildName(pupil.name, childName) ? pupil.key : null;
  }
  const named = list.children.filter((child) => sameChildName(child.name, childName));
  if (named.length !== 1) return null;
  const current = useFamilyStore.getState().profiles.find((profile) => profile.id === profileId);
  if (current?.syncChildKey === undefined) setProfileSyncRecipient(profileId, named[0].key);
  return named[0].key;
}

/**
 * Avant une réunion sans état du serveur à qui comparer le prénom : la liste famille porte-t-elle un autre prénom pour cette clé ?
 * Une clé retenue pour un autre enfant (famille remise à zéro puis recomposée dans un autre ordre) n'y mène jamais l'état de celui-ci.
 * Le prénom provisoire d'une famille sans liste ne dit rien.
 */
async function listedUnderAnotherName(child: string, childName: string, transport: SharedStateTransport, signal?: AbortSignal):
  Promise<boolean | SharedStateRefusal> {
  const list = await transport.children(signal);
  if (typeof list === 'string') return list;
  const entry = list.children.find((candidate) => candidate.key === child);
  return entry !== undefined && !entry.placeholder && !sameChildName(entry.name, childName);
}

/**
 * Résultat d'une synchronisation :
 * - `synced` : l'appareil et le serveur ont le même état ;
 * - `no-child` : le profil ne suit aucun enfant de la famille ;
 * - `other-child` : le serveur (ou la liste famille) a un autre prénom pour cet enfant, rien n'est mélangé ;
 * - `unavailable` : rien à partager (voir `readLocal`), ou un état fusionné trop gros pour être gardé ;
 * - `busy` : une autre synchronisation est en cours pour ce profil ;
 * - `local-changed` : l'enfant a changé quelque chose pendant l'échange, à refaire bientôt ;
 * - `storage` : le navigateur refuse d'écrire ;
 * - `outdated` : le serveur a été écrit par une version plus récente de Précepteur ;
 * - `no-safety-copy` : la copie d'avant une réunion n'a pas pu être faite ;
 * - ou un refus.
 */
export type SharedSyncOutcome =
  | 'synced' | 'no-child' | 'other-child' | 'unavailable' | 'busy' | 'local-changed' | 'storage' | 'outdated' | 'no-safety-copy'
  | SharedStateRefusal;

const MAX_ATTEMPTS = 4;
const running = new Set<string>();

function writerMark(): string {
  const random = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  return random.toLowerCase().slice(0, 32);
}

async function runSync(profileId: string, transport: SharedStateTransport, signal?: AbortSignal): Promise<SharedSyncOutcome> {
  const first = readLocal(profileId);
  if (!first) return 'unavailable';
  const child = await childOf(profileId, first.backup.childName, transport, signal);
  if (child === null) {
    // Ne suit plus aucun enfant (« aucun » choisi par un parent) : ce qu'il retenait de l'état partagé ne vaut plus.
    forgetSharedBase(profileId);
    return 'no-child';
  }
  if (child === 'disabled' || child === 'refused' || child === 'offline') return child;

  const record = readSharedRecord(profileId);
  let base: SharedBase | null = record.base?.child === child ? record.base : null;
  const pending = record.pending?.child === child ? record.pending : null;
  // Restauré depuis la base : vaut pour la première fusion, celle qui fond l'état restauré dans celui du serveur.
  let restored = record.restored;
  let remote = await transport.read(child, base, pending && { writer: pending.writer, from: pending.from }, signal);
  if (typeof remote === 'string') return remote;
  // Le dernier envoi de cet appareil, dont la réponse s'est perdue. Arrivé : ce qu'il portait est la base, à la version qu'il a
  // produite. Pas arrivé : la base reste, ce qu'il portait repartira. Le serveur ne le sait plus : la base est oubliée, la fusion est
  // une réunion, qui ne compte rien deux fois.
  if (pending) {
    if (typeof remote.sentRevision === 'number' && remote.state) {
      base = { child, state: remote.state, revision: remote.sentRevision, data: pending.data };
    } else if (remote.sentRevision !== null) {
      base = null;
    }
  }
  let listChecked = false;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (signal?.aborted) return 'offline';
    if (remote.newer) return 'outdated';
    if (!profileExists(profileId)) return 'unavailable';

    // La base ne vaut que pour le même document, à une version qu'il a eue.
    const usable = base && base.state === remote.state && base.revision <= remote.revision ? base : null;
    if (remote.unchanged && !usable) {
      // « Rien n'a bougé » depuis une base qui ne vaut plus : on relit le document en entier.
      const full = await transport.read(child, null, null, signal);
      if (typeof full === 'string') return full;
      remote = full;
      continue;
    }
    const remoteData = remote.unchanged && usable ? usable.data : remote.backup ? stripDeviceFields(remote.backup.data) : null;

    // Une réunion n'a lieu qu'avec le même enfant : le prénom de l'état du serveur ou, s'il n'en a pas, celui de la liste famille.
    if (!usable && !remote.backup && !listChecked) {
      const another = await listedUnderAnotherName(child, first.backup.childName, transport, signal);
      if (typeof another === 'string') return another;
      if (another) return 'other-child';
      listChecked = true;
    }
    const local = readLocal(profileId);
    if (!local) return 'unavailable';
    if (!usable && remote.backup && !sameChildName(remote.backup.childName, local.backup.childName)) return 'other-child';
    if (!usable && !remote.backup && !sameChildName(first.backup.childName, local.backup.childName)) return 'local-changed';

    let merged = local.data;
    if (remoteData !== null) {
      const result = await mergeWithStores(usable?.data ?? null, local.data, remoteData, restored);
      if ('outdated' in result) return 'outdated';
      merged = result.data;
    }
    if (signal?.aborted) return 'offline';
    // Une seule révision. Valider le profil déplié, puis le budget réseau avant toute écriture.
    const backup = backupOf(local, merged);
    if (!backup) return 'unavailable';
    const unchanged = remoteData !== null && remote.revision > 0 && sameSharedData(merged, remoteData);
    const outgoing = unchanged ? backup : await packSharedBackup(backup);
    if (!outgoing) return 'unavailable';
    if (signal?.aborted) return 'offline';
    if (!profileExists(profileId)) return 'unavailable';

    // 1. Ce que l'appareil reçoit.
    if (!sameSharedData(merged, local.data)) {
      if (!usable && !keepCopyBeforeSharedMerge(profileId)) return 'no-safety-copy';
      const applied = applyLocally(profileId, local, merged);
      if (applied === 'changed') return 'local-changed';
      if (applied === 'storage') return 'storage';
    }
    // Ce que l'appareil a désormais en commun avec le serveur : la version reçue, fondue dans la sienne. Une version 0 (rien, ou la
    // copie du coffre) n'est jamais une base.
    base = remoteData !== null && remote.revision > 0 ? { child, state: remote.state, revision: remote.revision, data: remoteData } : null;
    if (!profileExists(profileId)) return 'unavailable';
    writeSharedRecord(profileId, { base });
    restored = false;

    // 2. Ce que le serveur reçoit.
    if (unchanged) return 'synced';
    const writer = writerMark();
    // Ce qui part vraiment (tel que le serveur le gardera).
    const sent = stripDeviceFields(backup.data);
    // Sans envoi en attente gardé, une réponse perdue ferait prendre cet envoi pour celui d'un autre : la base est alors oubliée.
    if (!writeSharedRecord(profileId, { base, pending: { child, writer, from: remote.revision, data: sent } })) base = null;
    const written = await transport.write(child, { state: remote.state, revision: remote.revision }, outgoing, writer, signal);
    if (typeof written === 'string') return written;
    if (!profileExists(profileId)) {
      forgetSharedBase(profileId);
      return 'unavailable';
    }
    if ('stale' in written) {
      // Refusé : rien n'a été écrit, l'envoi n'est plus en attente.
      writeSharedRecord(profileId, { base });
      remote = written.stale;
      continue;
    }
    writeSharedRecord(profileId, { base: { child, state: written.state, revision: written.revision, data: sent } });
    return 'synced';
  }
  return 'busy';
}

const LEASE_MS = 60_000;
const LEASE_RENEW_MS = 20_000;
/** Marque de cet onglet pour le bail (voir `withLease`). */
const tabMark = writerMark();

/**
 * Sans `navigator.locks` (Safari d'avant 15.4) : un bail dans le stockage, pour qu'un seul onglet échange à la fois. Deux onglets
 * qui enverraient le même état à la fois feraient compter deux fois ce qu'il porte (l'envoi refusé de l'un serait refusionné avec
 * celui de l'autre). Pris s'il est libre ou échu, puis relu un instant plus tard : de deux onglets qui le prennent ensemble, seul le
 * dernier écrit le garde. Renouvelé tant que l'échange dure ; un onglet fermé en plein échange le laisse échoir.
 */
async function withLease<T>(profileId: string, busy: T, run: () => Promise<T>): Promise<T> {
  const storage = browserLocalStorage();
  if (!storage) return run();
  const key = childStorageKey(SHARED_LEASE_KEY, profileId);
  const holder = (): string | null => {
    try {
      const lease = JSON.parse(storage.getItem(key) ?? 'null') as { owner?: unknown; until?: unknown } | null;
      return lease && typeof lease.owner === 'string' && typeof lease.until === 'number' && lease.until > Date.now() ? lease.owner : null;
    } catch {
      return null;
    }
  };
  const take = () => storage.setItem(key, JSON.stringify({ owner: tabMark, until: Date.now() + LEASE_MS }));
  const owner = holder();
  if (owner !== null && owner !== tabMark) return busy;
  try {
    take();
  } catch {
    // Stockage plein : l'échange ne pourra de toute façon presque rien écrire ; il a lieu sans bail.
    return run();
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  if (holder() !== tabMark) return busy;
  const renew = setInterval(() => {
    try {
      if (holder() === tabMark) take();
    } catch {
      // Le bail échoira : au pire, un autre onglet échange aussi.
    }
  }, LEASE_RENEW_MS);
  try {
    return await run();
  } finally {
    clearInterval(renew);
    try {
      if (holder() === tabMark) storage.removeItem(key);
    } catch {
      // Le bail échoira de lui-même.
    }
  }
}

/** Synchronise l'état partagé de ce profil avec celui de la famille (une seule à la fois par profil, même entre onglets). */
export async function syncSharedState(
  profileId: string,
  transport: SharedStateTransport = httpSharedStateTransport,
  signal?: AbortSignal,
): Promise<SharedSyncOutcome> {
  if (running.has(profileId)) return 'busy';
  running.add(profileId);
  try {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks?.request) return await withLease<SharedSyncOutcome>(profileId, 'busy', () => runSync(profileId, transport, signal));
    return await locks.request(`precepteur-partage@${profileId}`, { ifAvailable: true },
      (lock) => (lock ? runSync(profileId, transport, signal) : 'busy'));
  } finally {
    running.delete(profileId);
  }
}

/**
 * Un enfant de la famille arrive sur cet appareil (appareil vierge, cache effacé) : son état partagé est repris en entier dans un
 * nouveau profil, aussitôt suivi. `existing` : l'appareil a déjà son profil (rien n'est fait) ; `empty` : le serveur n'a rien de
 * lui ou n'a pas répondu à temps (à l'appelant d'ouvrir un profil à son prénom, que la synchronisation complétera).
 *
 * Le prénom de l'état repris peut différer de celui de la liste (l'enfant l'a changé dans ses réglages) : c'est le sien. Un état d'un
 * autre enfant ne peut pas se trouver sous sa clé (voir `listedUnderAnotherName`, et la remise à zéro de la famille efface les états).
 */
export async function adoptSharedChild(
  child: { key: string },
  transport: SharedStateTransport = httpSharedStateTransport,
  signal?: AbortSignal,
): Promise<'existing' | 'adopted' | 'empty'> {
  const known = () => useFamilyStore.getState().profiles.some((profile) => !profile.demo && profile.syncChildKey === child.key);
  if (known()) return 'existing';
  const within = signalWithin(signal, 8_000);
  let remote: RemoteState | SharedStateRefusal;
  try {
    remote = await transport.read(child.key, null, null, within.signal);
  } finally {
    within.release();
  }
  // Pendant l'attente, un autre onglet a pu l'ouvrir.
  if (known()) return 'existing';
  if (typeof remote === 'string' || !remote.backup || remote.newer || within.signal.aborted) return 'empty';
  const data = stripDeviceFields(remote.backup.data);
  try {
    const profileId = addSharedChildProfile({ ...remote.backup, data }, child.key);
    if (remote.revision > 0) {
      writeSharedRecord(profileId, { base: { child: child.key, state: remote.state, revision: remote.revision, data } });
    }
    return 'adopted';
  } catch {
    return 'empty';
  }
}
