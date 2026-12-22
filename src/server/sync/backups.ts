/**
 * Coffre de la famille (option, éteinte par défaut) : une copie des profils d'enfants sur le serveur de
 * la famille, jamais ailleurs. Elle s'appuie sur la synchronisation : sans code famille, rien n'est stocké.
 *
 * Magasin de fichiers dans `<dataDir>/backups/` :
 * - `<profileId>.json` : la sauvegarde courante, `<profileId>.1.json` et `<profileId>.2.json` : les deux
 *   versions précédentes ;
 * - `<profileId>.meta.json` : de quoi dresser la liste sans relire les sauvegardes (jusqu'à 12 profils de
 *   36 Mo la liste lirait 432 Mo) ; reconstruit tout seul s'il manque ;
 * - `.code` : empreinte du code famille sous lequel les sauvegardes ont été rangées, comme `devices.ts` :
 *   un code changé efface les sauvegardes de l'ancien.
 *
 * Même principe que `devices.ts` : une écriture à la fois, fichier temporaire (créé en `wx`) puis
 * renommage (le fichier courant est toujours complet), mode 0600. Au plus 12 profils lisibles (au-delà :
 * « plein »), 1 Mo par profil v1 ou 36 Mo par archive avec PDF. Les fichiers temporaires restés d'un arrêt brutal sont nettoyés.
 *
 * Plusieurs appareils sur le même profil : chaque envoi dit sur quelle version il se base (`base`). Si une
 * version plus récente est là, l'archive v2 est refusée (`stale`) tant que le parent n'a pas
 * choisi explicitement d'écraser (`overwrite`). Les clients v1 gardent cette protection entre appareils. La version courante ne passe en « précédente » que si elle a
 * plus d'une heure (ou vient d'un autre appareil), pour que les deux versions couvrent un vrai historique.
 *
 * Un fichier courant illisible n'efface rien : il est exposé comme « abîmé » (supprimable par un parent), ne
 * compte pas dans les 12 profils et ne masque pas les versions précédentes.
 *
 * Cloisonnement par enfant : chaque entrée porte la clé de l'enfant (`childKey`, la même que pour les devoirs)
 * dont elle est la copie. Un appareil de l'enfant n'envoie que pour ses clés (`allowedChildKeys`) et n'écrase
 * jamais l'entrée d'un autre enfant ; lister et lire est filtré par la route avec la même clé. Une entrée sans
 * clé (rangée avant ce cloisonnement) n'est lisible que par un appareil parent, jusqu'à ce que l'appareil de
 * l'enfant la renvoie avec la sienne. Un envoi sans clé (appareil parent) garde celle de l'entrée en place.
 * Une remise à zéro famille change atomiquement la génération des liaisons : les archives et leurs versions
 * restent intactes, mais leurs anciennes clés ne donnent plus accès à un enfant créé après cette remise à zéro.
 */

import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BACKUP_MAX_BYTES,
  BACKUP_NAME_MAX_LENGTH,
  isIsoDateTime,
  PROFILE_ID_PATTERN,
  utf8Length,
} from '@/stores/backupFormat';
import {
  isProfileArchive,
  parseRestorableBackup,
  profileFromBackup,
  PROFILE_ARCHIVE_MAX_BYTES,
  restorableBackupBytes,
  sameRestorableBackupContent,
  type RestorableBackup,
} from '@/stores/profileArchiveFormat';
import { isChildKey } from './config';
import { codeFingerprintFor } from './devices';

export const BACKUPS_DIRNAME = 'backups';
export const MAX_BACKUP_PROFILES = 12;
/** Versions gardées en plus de la courante (`1` : la précédente, `2` : l'avant-dernière). */
export const KEPT_PREVIOUS_VERSIONS = 2;
/** La version courante ne devient « précédente » qu'après une heure (ou si un autre appareil la remplace). */
export const VERSION_MIN_AGE_MS = 60 * 60 * 1000;
/** Un fichier temporaire plus ancien est un reste d'arrêt brutal : il est effacé au premier accès. */
const ORPHAN_TEMP_AGE_MS = 5 * 60 * 1000;

/** 0 : la sauvegarde courante ; 1 et 2 : les précédentes. */
export type BackupVersion = 0 | 1 | 2;

export interface BackupEntry {
  profileId: string;
  childName: string;
  /** Enfant dont c'est la copie ; sans clé ou après remise à zéro famille, réservée aux parents. */
  childKey?: string;
  savedAtUtc: string;
  /** Appareil qui a envoyé cette version (`null` : inconnu). */
  deviceId: string | null;
  deviceLabel: string;
  bytes: number;
}

/** Une version précédente, telle que la liste la décrit (sans son contenu). */
export interface PreviousBackupInfo {
  version: 1 | 2;
  savedAtUtc: string;
  bytes: number;
}

export interface BackupListing extends BackupEntry {
  previous: PreviousBackupInfo[];
  /** Le fichier courant est illisible : il ne reste qu'à le supprimer (les versions précédentes restent là). */
  damaged: boolean;
}

export interface StoredBackup {
  entry: BackupEntry;
  backup: RestorableBackup;
}

export interface PutBackupInput {
  backup: RestorableBackup;
  deviceId: string | null;
  deviceLabel: string;
  /** `savedAtUtc` de la version sur laquelle l'appareil se base (celle qu'il a restaurée ou envoyée en dernier). */
  base?: string | null;
  /** L'appareil a choisi d'écraser une version plus récente d'un autre appareil. */
  overwrite?: boolean;
  /** Enfant dont c'est la copie (clé des devoirs). Absente : l'entrée en place garde la sienne. */
  childKey?: string | null;
  /**
   * Clés d'enfant que l'appareil a le droit de ranger (appareil de l'enfant : ses `childKeys`). `null` ou absent :
   * aucune limite (appareil parent).
   */
  allowedChildKeys?: readonly string[] | null;
  now?: Date;
}

export type PutBackupResult =
  | { entry: BackupEntry }
  | { full: true }
  | { tooBig: true }
  | { invalid: true }
  /** L'appareil n'a pas le droit de ranger cet enfant (clé absente, hors de ses clés, ou entrée d'un autre enfant en place). */
  | { forbidden: true }
  /** Un ancien client ne doit pas supprimer les PDF en envoyant le seul profil v1. */
  | { archiveRequired: true }
  /** Une version plus récente est là : voici celle-ci. */
  | { stale: BackupEntry };

export interface BackupStore {
  /** Sauvegardes courantes, la plus récente d'abord, sans leur contenu. */
  list(): Promise<BackupListing[]>;
  /** Une sauvegarde complète (`version` 0 : courante), ou `null` si elle n'existe pas ou est illisible. */
  get(profileId: string, version?: BackupVersion): Promise<StoredBackup | null>;
  /** Range une sauvegarde ; l'ancienne devient la version précédente selon les règles ci-dessus. */
  put(input: PutBackupInput): Promise<PutBackupResult>;
  /** Efface un profil, ses versions précédentes et ses métadonnées (même abîmé) ; `false` s'il n'y en avait pas. */
  remove(profileId: string): Promise<boolean>;
  /** Réserve atomiquement toutes les anciennes versions aux parents avant de réutiliser les clés famille. */
  clearChildKeys(): Promise<void>;
}

interface BackupFile {
  version: 1;
  /** Une génération absente désigne les liaisons antérieures à la première remise à zéro. */
  recipientEpoch?: string;
  entry: BackupEntry;
  /** Début de la version courante (dernier passage en « précédente »). */
  sinceUtc?: string;
  backup: RestorableBackup;
}

interface BackupMeta {
  version: 1;
  recipientEpoch?: string;
  entry: BackupEntry;
  sinceUtc: string;
  previous: PreviousBackupInfo[];
  damaged: boolean;
}

const CURRENT_FILE = /^(enfant-[a-z0-9]{6,20})\.json$/;

function isEntry(raw: unknown): raw is BackupEntry {
  if (!raw || typeof raw !== 'object') return false;
  const entry = raw as Record<string, unknown>;
  return (
    typeof entry.profileId === 'string' &&
    PROFILE_ID_PATTERN.test(entry.profileId) &&
    typeof entry.childName === 'string' &&
    (entry.childKey === undefined || isChildKey(entry.childKey)) &&
    entry.childName.length > 0 &&
    entry.childName.length <= BACKUP_NAME_MAX_LENGTH &&
    isIsoDateTime(entry.savedAtUtc) &&
    (entry.deviceId === null || typeof entry.deviceId === 'string') &&
    typeof entry.deviceLabel === 'string' &&
    typeof entry.bytes === 'number' &&
    Number.isSafeInteger(entry.bytes) &&
    entry.bytes > 0 &&
    entry.bytes <= PROFILE_ARCHIVE_MAX_BYTES
  );
}

function isPreviousInfo(raw: unknown): raw is PreviousBackupInfo {
  if (!raw || typeof raw !== 'object') return false;
  const info = raw as Record<string, unknown>;
  return (
    (info.version === 1 || info.version === 2) &&
    isIsoDateTime(info.savedAtUtc) &&
    typeof info.bytes === 'number' &&
    Number.isSafeInteger(info.bytes) &&
    info.bytes > 0
  );
}

function isMeta(raw: unknown, profileId: string): raw is BackupMeta {
  if (!raw || typeof raw !== 'object') return false;
  const meta = raw as Record<string, unknown>;
  return (
    meta.version === 1 &&
    isEntry(meta.entry) &&
    meta.entry.profileId === profileId &&
    isIsoDateTime(meta.sinceUtc) &&
    Array.isArray(meta.previous) &&
    meta.previous.every(isPreviousInfo) &&
    typeof meta.damaged === 'boolean'
  );
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

/** Contenu d'un fichier du coffre : `null` s'il n'existe pas ou n'est pas ce qu'on y a écrit. */
async function readJson(file: string): Promise<Record<string, unknown> | null> {
  // Une archive invalide sur disque ne doit pas forcer une lecture sans borne.
  try {
    if ((await stat(file)).size > PROFILE_ARCHIVE_MAX_BYTES + 4096) return null;
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
  const text = await readText(file);
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

interface FullRead extends StoredBackup {
  recipientEpoch: string;
  sinceUtc: string | null;
}

/**
 * Le fichier en entier, la sauvegarde revalidée : un fichier abîmé, trafiqué, ou qui parle d'un autre
 * profil que celui demandé n'est jamais servi.
 */
function scopedEntry(entry: BackupEntry, storedEpoch: unknown, currentEpoch: string): BackupEntry {
  if ((storedEpoch ?? '') === currentEpoch) return entry;
  const { childKey: _oldKey, ...parentOnly } = entry;
  return parentOnly;
}

async function readFull(file: string, profileId: string, recipientEpoch: string): Promise<FullRead | null> {
  const json = await readJson(file);
  if (json?.version !== 1 || !isEntry(json.entry) || json.entry.profileId !== profileId) return null;
  // Les migrations du profil peuvent changer sa taille à la lecture. L'entrée décrit les octets
  // enregistrés, pas ceux de la représentation normalisée renvoyée au nouvel appareil.
  if (json.entry.bytes !== utf8Length(JSON.stringify(json.backup))) return null;
  const backup = await parseRestorableBackup(json.backup);
  if (!backup || profileFromBackup(backup).profile.id !== profileId) return null;
  if (json.entry.childName !== profileFromBackup(backup).childName) return null;
  return { entry: scopedEntry(json.entry, json.recipientEpoch, recipientEpoch), recipientEpoch: typeof json.recipientEpoch === 'string' ? json.recipientEpoch : '', backup, sinceUtc: isIsoDateTime(json.sinceUtc) ? json.sinceUtc : null };
}

/** `codeFingerprint` : empreinte du code famille (`codeFingerprintFor`) ; `null` : pas de contrôle (tests). */
export function createFileBackupStore(dataDir: string, codeFingerprint: string | null = null): BackupStore {
  const dir = path.join(dataDir, BACKUPS_DIRNAME);
  const codeFile = path.join(dir, '.code');
  const recipientEpochFile = path.join(dir, '.recipient-epoch.json');
  let recipientEpoch = '';
  let writeQueue: Promise<unknown> = Promise.resolve();
  let ready: Promise<void> | null = null;
  let markerWritten = false;

  const currentFile = (id: string) => path.join(dir, `${id}.json`);
  const previousFile = (id: string, version: 1 | 2) => path.join(dir, `${id}.${version}.json`);
  const metaFile = (id: string) => path.join(dir, `${id}.meta.json`);
  const fileOf = (id: string, version: BackupVersion) => (version === 0 ? currentFile(id) : previousFile(id, version));
  const tempFile = (target: string) => `${target}.${process.pid}.${Date.now()}.${randomBytes(3).toString('hex')}.tmp`;

  /** Une seule écriture à la fois : le compte des profils et la rotation des versions ne s'entremêlent jamais. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => undefined);
    return run;
  }

  async function writeAtomically(target: string, content: string): Promise<void> {
    const tmp = tempFile(target);
    try {
      await writeFile(tmp, content, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      await rename(tmp, target);
    } catch (error) {
      await unlink(tmp).catch(() => undefined);
      throw error;
    }
  }

  async function writeMarker(): Promise<void> {
    if (!codeFingerprint) return;
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeAtomically(codeFile, codeFingerprint);
    markerWritten = true;
  }

  /** Efface toutes les sauvegardes (code famille changé). */
  async function purgeAll(): Promise<void> {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      if (missing(error)) return;
      throw error;
    }
    for (const name of names.filter((n) => /\.(json|tmp)$/.test(n))) {
      await unlink(path.join(dir, name)).catch((error) => {
        if (!missing(error)) throw error;
      });
    }
  }

  /** Fichiers temporaires d'un arrêt brutal : plus personne ne les écrit. */
  async function removeOrphanTemps(): Promise<void> {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      if (missing(error)) return;
      throw error;
    }
    for (const name of names.filter((n) => n.endsWith('.tmp'))) {
      const file = path.join(dir, name);
      try {
        if (Date.now() - (await stat(file)).mtimeMs > ORPHAN_TEMP_AGE_MS) await unlink(file);
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
  }

  /** Au premier accès : sauvegardes d'un autre code famille effacées, fichiers temporaires orphelins nettoyés. */
  async function prepare(): Promise<void> {
    if (codeFingerprint) {
      const marker = await readText(codeFile);
      if (marker !== null && marker.trim() !== codeFingerprint) {
        await purgeAll();
        await writeMarker();
      } else if (marker !== null) {
        markerWritten = true;
      }
    }
    const epochText = await readText(recipientEpochFile);
    if (epochText !== null) {
      const epoch: unknown = JSON.parse(epochText);
      if (!epoch || typeof epoch !== 'object' || !('version' in epoch) || epoch.version !== 1
        || !('value' in epoch) || typeof epoch.value !== 'string' || !/^[a-f0-9]{32}$/.test(epoch.value)) {
        throw new Error('Invalid backup recipient epoch');
      }
      recipientEpoch = epoch.value;
    }
    await removeOrphanTemps();
  }

  /** À attendre avant toute autre opération (pas dans la file : la file attend les opérations, pas ceci). */
  function whenReady(): Promise<void> {
    ready ??= prepare().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  }

  async function profileIds(): Promise<string[]> {
    try {
      return (await readdir(dir)).map((name) => CURRENT_FILE.exec(name)?.[1]).filter((id): id is string => Boolean(id));
    } catch (error) {
      if (missing(error)) return [];
      throw error;
    }
  }

  async function writeMeta(meta: BackupMeta): Promise<void> {
    await writeAtomically(metaFile(meta.entry.profileId), JSON.stringify(meta));
  }

  /** Reconstruit les métadonnées d'un profil depuis ses fichiers (métadonnées perdues). `null` : pas de fichier courant. */
  async function rebuildMeta(id: string): Promise<BackupMeta | null> {
    let info;
    try {
      info = await stat(currentFile(id));
    } catch (error) {
      if (missing(error)) return null;
      throw error;
    }
    const previous: PreviousBackupInfo[] = [];
    for (const version of [1, 2] as const) {
      const older = await readFull(previousFile(id, version), id, recipientEpoch);
      if (older) previous.push({ version, savedAtUtc: older.entry.savedAtUtc, bytes: older.entry.bytes });
    }
    const full = await readFull(currentFile(id), id, recipientEpoch);
    const meta: BackupMeta = full
      ? { version: 1, recipientEpoch: full.recipientEpoch, entry: full.entry, sinceUtc: full.sinceUtc ?? full.entry.savedAtUtc, previous, damaged: false }
      : {
          version: 1,
          // Sans version lisible, une ancienne entrée ne retrouve jamais des droits enfant.
          recipientEpoch: '',
          entry: {
            profileId: id,
            childName: 'Sauvegarde illisible',
            savedAtUtc: new Date(info.mtimeMs).toISOString(),
            deviceId: null,
            deviceLabel: '',
            bytes: Math.min(Math.max(info.size, 1), PROFILE_ARCHIVE_MAX_BYTES),
          },
          sinceUtc: new Date(info.mtimeMs).toISOString(),
          previous,
          damaged: true,
        };
    await writeMeta(meta).catch(() => undefined);
    return meta;
  }

  /** Les métadonnées valides d'un profil, sans rien reconstruire ni écrire (lisible hors de la file). */
  async function readMeta(id: string): Promise<BackupMeta | null> {
    const json = await readJson(metaFile(id));
    return json && isMeta(json, id)
      ? { ...json, entry: scopedEntry(json.entry, json.recipientEpoch, recipientEpoch) }
      : null;
  }

  /** Les métadonnées, reconstruites (donc écrites) si elles manquent : À APPELER DANS `exclusive` seulement. */
  async function loadMeta(id: string): Promise<BackupMeta | null> {
    return (await readMeta(id)) ?? rebuildMeta(id);
  }

  /** Les profils lisibles : un fichier abîmé ne bloque pas un emplacement. */
  async function healthyCount(ids: readonly string[]): Promise<number> {
    let healthy = 0;
    for (const id of ids) {
      const meta = await loadMeta(id);
      if (meta && !meta.damaged) healthy += 1;
    }
    return healthy;
  }

  /** La sauvegarde courante est illisible : on le retient dans les métadonnées, pour que la liste le dise. */
  function flagDamaged(id: string): Promise<void> {
    return exclusive(async () => {
      if (await readFull(currentFile(id), id, recipientEpoch)) return;
      const meta = await loadMeta(id);
      if (meta && !meta.damaged) await writeMeta({ ...meta, damaged: true }).catch(() => undefined);
    });
  }

  return {
    async list() {
      await whenReady();
      const listing: BackupListing[] = [];
      for (const id of await profileIds()) {
        // Des métadonnées perdues se reconstruisent dans la file des écritures : une reconstruction faite à côté d'un
        // envoi en cours pouvait écraser les métadonnées neuves par celles, périmées, qu'elle venait de calculer.
        const meta = (await readMeta(id)) ?? (await exclusive(() => loadMeta(id)));
        if (!meta) continue;
        let damaged = meta.damaged;
        if (!damaged) {
          // Un fichier plus court que ce qu'on y a écrit a été tronqué : sans le relire, on le sait.
          try {
            damaged = (await stat(currentFile(id))).size < meta.entry.bytes;
          } catch (error) {
            if (missing(error)) continue;
            throw error;
          }
        }
        listing.push({ ...meta.entry, previous: meta.previous, damaged });
      }
      return listing.sort((a, b) => Date.parse(b.savedAtUtc) - Date.parse(a.savedAtUtc));
    },

    async get(profileId, version = 0) {
      if (!PROFILE_ID_PATTERN.test(profileId)) return null;
      await whenReady();
      const found = await readFull(fileOf(profileId, version), profileId, recipientEpoch);
      if (!found && version === 0) await flagDamaged(profileId);
      return found ? { entry: found.entry, backup: found.backup } : null;
    },

    put(input) {
      return exclusive(async () => {
        const {
          deviceId,
          deviceLabel,
          base = null,
          overwrite = false,
          childKey = null,
          allowedChildKeys = null,
          now = new Date(),
        } = input;
        const inputBytes = restorableBackupBytes(input.backup);
        const maxBytes = isProfileArchive(input.backup) ? PROFILE_ARCHIVE_MAX_BYTES : BACKUP_MAX_BYTES;
        if (inputBytes > maxBytes) return { tooBig: true } as const;
        // Le magasin est aussi une frontière de validation : un appel interne ne contourne pas le SHA-256.
        const backup = await parseRestorableBackup(input.backup);
        if (!backup) return { invalid: true } as const;
        const bytes = restorableBackupBytes(backup);
        const profile = profileFromBackup(backup);
        await whenReady();
        const id = profile.profile.id;
        await mkdir(dir, { recursive: true, mode: 0o700 });
        if (!markerWritten) await writeMarker();

        const ids = await profileIds();
        const known = ids.includes(id);
        if (!known && (await healthyCount(ids)) >= MAX_BACKUP_PROFILES) return { full: true } as const;
        const meta = known ? await loadMeta(id) : null;
        const current = meta ? await readFull(currentFile(id), id, recipientEpoch) : null;

        // Clé de l'enfant déjà rangée pour ce profil (les métadonnées la gardent même si le fichier courant est abîmé).
        const heldKey = current?.entry.childKey ?? meta?.entry.childKey;
        if (allowedChildKeys) {
          // Une archive détachée par remise à zéro reste au parent : ce n'est pas une ancienne
          // entrée migrable. Refuser avant toute réponse sur sa version ou son contenu.
          if (meta && (meta.recipientEpoch ?? '') !== recipientEpoch) return { forbidden: true } as const;
          // Un appareil de l'enfant ne range que pour ses clés, et jamais par-dessus l'entrée d'un autre enfant. Une entrée sans clé
          // (rangée avant le cloisonnement) peut être reprise : il la renvoie avec la sienne. Refusé AVANT de dire quoi que ce soit
          // d'une version plus récente (`stale` nomme l'autre appareil).
          if (childKey === null || !allowedChildKeys.includes(childKey)) return { forbidden: true } as const;
          if (heldKey !== undefined && !allowedChildKeys.includes(heldKey)) return { forbidden: true } as const;
        }
        // Un envoi sans clé (appareil parent) ne retire pas celle de l'entrée en place.
        const nextKey = childKey ?? heldKey;
        // Modifier le contenu sans désigner de destinataire ne réactive jamais
        // l'adoption d'une ancienne archive détachée par remise à zéro.
        const nextEpoch = meta && nextKey === undefined
          ? current?.recipientEpoch ?? meta.recipientEpoch ?? ''
          : recipientEpoch;

        // Même une demande explicite d'écrasement d'un ancien client ne peut effacer des PDF inconnus.
        if (current && isProfileArchive(current.backup) && current.backup.cartable.documents.length > 0 && !isProfileArchive(backup)) {
          return { archiveRequired: true } as const;
        }

        // Exactement le même contenu : rien à ranger, et surtout pas de nouvelle date ni de nouvel appareil. Réécrire l'entrée faisait
        // croire aux autres appareils (qui se basent sur sa date) qu'une version plus récente était arrivée : un conflit pour rien.
        // Même d'un appareil qui ne se base pas sur la version courante : il n'y a rien à écraser, il s'y base désormais.
        if (current && meta && sameRestorableBackupContent(current.backup, backup)) {
          if (nextKey === current.entry.childKey) return { entry: current.entry };
          // Seule l'étiquette change (entrée d'avant le cloisonnement reprise par l'appareil de l'enfant) : date et appareil restent.
          const tagged: BackupEntry = { ...current.entry, ...(nextKey ? { childKey: nextKey } : {}) };
          const retagged: BackupFile = { version: 1, recipientEpoch: nextEpoch, entry: tagged, sinceUtc: meta.sinceUtc, backup: current.backup };
          await writeAtomically(currentFile(id), JSON.stringify(retagged));
          await writeMeta({ ...meta, recipientEpoch: nextEpoch, entry: tagged, damaged: false }).catch(() => unlink(metaFile(id)).catch(() => undefined));
          return { entry: tagged };
        }

        // Une version plus récente n'est écrasée qu'en connaissance de cause. Les archives complètes peuvent préparer plusieurs Mo
        // en parallèle (manuel, automatique, plusieurs onglets) : même sur le même appareil, leur base ne doit pas être dépassée.
        // Les clients v1 conservent leur contrat historique pour leurs propres envois (seul un autre appareil est un conflit).
        if (current && !overwrite && (isProfileArchive(backup) || current.entry.deviceId !== deviceId) && base !== current.entry.savedAtUtc) {
          return { stale: current.entry } as const;
        }

        const startedAt = Date.parse(meta?.sinceUtc ?? current?.entry.savedAtUtc ?? now.toISOString());
        const rotating = current !== null && (current.entry.deviceId !== deviceId || now.getTime() - startedAt > VERSION_MIN_AGE_MS);

        const entry: BackupEntry = {
          profileId: id,
          childName: profile.childName,
          ...(nextKey ? { childKey: nextKey } : {}),
          // Cette date sert aussi de version : deux écritures dans la même milliseconde restent distinctes.
          savedAtUtc: new Date(Math.max(now.getTime(), current ? Date.parse(current.entry.savedAtUtc) + 1 : 0)).toISOString(),
          deviceId,
          deviceLabel: deviceLabel.slice(0, 60) || 'Appareil',
          bytes,
        };
        // La version précédente sert de version 2 si elle est lisible ; sinon la version 2 en place reste.
        const olderFirst = rotating ? await readFull(previousFile(id, 1), id, recipientEpoch) : null;
        let sinceUtc: string;
        let previous: PreviousBackupInfo[];
        if (rotating && current) {
          sinceUtc = now.toISOString();
          previous = [
            { version: 1, savedAtUtc: current.entry.savedAtUtc, bytes: current.entry.bytes },
            ...(olderFirst
              ? [{ version: 2 as const, savedAtUtc: olderFirst.entry.savedAtUtc, bytes: olderFirst.entry.bytes }]
              : (meta?.previous ?? []).filter((info) => info.version === 2)),
          ];
        } else if (current && meta) {
          sinceUtc = meta.sinceUtc;
          previous = meta.previous;
        } else {
          // Nouveau profil, ou fichier courant illisible : les versions précédentes restent telles quelles.
          sinceUtc = now.toISOString();
          previous = meta?.previous ?? [];
        }

        const file: BackupFile = { version: 1, recipientEpoch: nextEpoch, entry, sinceUtc, backup };
        const temps: string[] = [];
        try {
          const written = tempFile(currentFile(id));
          temps.push(written);
          await writeFile(written, JSON.stringify(file), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
          if (rotating) {
            // Tout se copie d'abord : un disque plein s'arrête ici, sans que la version 2 ait été touchée.
            const nextFirst = tempFile(previousFile(id, 1));
            temps.push(nextFirst);
            await copyFile(currentFile(id), nextFirst, constants.COPYFILE_EXCL);
            let nextSecond: string | null = null;
            if (olderFirst) {
              nextSecond = tempFile(previousFile(id, 2));
              temps.push(nextSecond);
              await copyFile(previousFile(id, 1), nextSecond, constants.COPYFILE_EXCL);
            }
            // Puis les renommages, qui ne demandent plus de place.
            if (nextSecond) await rename(nextSecond, previousFile(id, 2));
            await rename(nextFirst, previousFile(id, 1));
          }
          await rename(written, currentFile(id));
        } catch (error) {
          for (const temp of temps) await unlink(temp).catch(() => undefined);
          throw error;
        }
        // Les métadonnées se reconstruisent : si elles ne s'écrivent pas, la sauvegarde est bien rangée quand même.
        await writeMeta({ version: 1, recipientEpoch: nextEpoch, entry, sinceUtc, previous, damaged: false }).catch(() =>
          unlink(metaFile(id)).catch(() => undefined)
        );
        return { entry };
      });
    },

    clearChildKeys() {
      return exclusive(async () => {
        await whenReady();
        await mkdir(dir, { recursive: true, mode: 0o700 });
        if (!markerWritten) await writeMarker();
        const nextEpoch = randomBytes(16).toString('hex');
        // Un renommage durable invalide d'un coup toutes les anciennes liaisons,
        // même les versions historiques et métadonnées reconstruites, sans réécrire les PDF.
        await writeAtomically(recipientEpochFile, JSON.stringify({ version: 1, value: nextEpoch }));
        recipientEpoch = nextEpoch;
      });
    },

    remove(profileId) {
      return exclusive(async () => {
        if (!PROFILE_ID_PATTERN.test(profileId)) return false;
        await whenReady();
        let existed = true;
        await unlink(currentFile(profileId)).catch((error) => {
          if (!missing(error)) throw error;
          existed = false;
        });
        for (const target of [previousFile(profileId, 1), previousFile(profileId, 2), metaFile(profileId)]) {
          await unlink(target).catch((error) => {
            if (!missing(error)) throw error;
          });
        }
        return existed;
      });
    },
  };
}

declare global {
  var __precepteurBackupStores: Map<string, BackupStore> | undefined;
}

/** Un coffre par dossier et par code, partagé par toutes les routes du processus (comme les appareils). */
export function getBackupStore(dataDir: string, code: string): BackupStore {
  const stores = (globalThis.__precepteurBackupStores ??= new Map());
  const fingerprint = codeFingerprintFor(code);
  const key = `${dataDir}\u0000${fingerprint}`;
  let store = stores.get(key);
  if (!store) {
    store = createFileBackupStore(dataDir, fingerprint);
    stores.set(key, store);
  }
  return store;
}
