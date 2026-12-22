'use client';

/**
 * Client du coffre de la famille (`/api/sync/backup`) : liste, lecture, envoi et suppression des
 * sauvegardes de profils. Tout ce qui revient du réseau est revalidé (`parseRestorableBackup`), comme un
 * fichier choisi par un parent. Aucune erreur n'est affichée telle quelle : on rend un résultat net
 * (`ok`, `offline`…) et l'interface choisit ses mots.
 *
 * Le coffre est cloisonné par enfant : un appareil de l'enfant ne liste, ne lit et ne range que les copies de ses enfants ; chaque
 * envoi dit pour quel enfant il est (`childKey`, la clé des devoirs).
 */

import { useCallback, useEffect, useState } from 'react';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { noteSiteSignIn } from '@/ui/lib/siteGate';
import { classifyRefusal, timeoutSignal } from './client';
import { forgetVaultRecord, readVaultRecord } from './vaultRecord';
import {
  BACKUP_NAME_MAX_LENGTH,
  isIsoDateTime,
  utf8Length,
  PROFILE_ID_PATTERN,
} from '@/stores/backupFormat';
import { parseRestorableBackup, profileFromBackup, type RestorableBackup } from '@/stores/profileArchiveFormat';

export const VAULT_KEEPALIVE_MAX_BYTES = 60 * 1024;

/** Une version précédente d'une sauvegarde du coffre (appareils parents seulement). */
export interface VaultPreviousVersion {
  version: 1 | 2;
  savedAtUtc: string;
  bytes: number;
}

/** Une sauvegarde du coffre, telle que le serveur la décrit (sans son contenu). */
export interface VaultEntry {
  profileId: string;
  childName: string;
  savedAtUtc: string;
  /** Appareil qui a envoyé cette version (`null` : inconnu). */
  deviceId: string | null;
  deviceLabel: string;
  bytes: number;
  /** Enfant dont c'est la copie (clé des devoirs), `null` pour une copie d'avant le cloisonnement par enfant (réservée aux parents). */
  childKey?: string | null;
  previous: VaultPreviousVersion[];
  /** Le fichier courant est illisible : seule sa suppression est possible (les versions précédentes restent). */
  damaged: boolean;
}

function parsePrevious(raw: unknown): VaultPreviousVersion | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if ((item.version !== 1 && item.version !== 2) || !isIsoDateTime(item.savedAtUtc)) return null;
  return {
    version: item.version,
    savedAtUtc: item.savedAtUtc,
    bytes: typeof item.bytes === 'number' && Number.isFinite(item.bytes) ? item.bytes : 0,
  };
}

/** Entrée du coffre, ou `null` si elle ne respecte pas le contrat. */
export function parseVaultEntry(raw: unknown): VaultEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.profileId !== 'string' || !PROFILE_ID_PATTERN.test(entry.profileId)) return null;
  if (typeof entry.childName !== 'string' || !entry.childName.trim() || entry.childName.length > BACKUP_NAME_MAX_LENGTH) return null;
  if (!isIsoDateTime(entry.savedAtUtc)) return null;
  return {
    profileId: entry.profileId,
    childName: entry.childName,
    savedAtUtc: entry.savedAtUtc,
    deviceId: typeof entry.deviceId === 'string' ? entry.deviceId : null,
    deviceLabel: typeof entry.deviceLabel === 'string' && entry.deviceLabel.trim() ? entry.deviceLabel.trim() : 'Appareil',
    bytes: typeof entry.bytes === 'number' && Number.isFinite(entry.bytes) ? entry.bytes : 0,
    childKey: isSyncChildKey(entry.childKey) ? entry.childKey : null,
    previous: Array.isArray(entry.previous)
      ? entry.previous.map(parsePrevious).filter((item): item is VaultPreviousVersion => item !== null)
      : [],
    damaged: entry.damaged === true,
  };
}

/** Sauvegardes du coffre, ou `null` si le serveur ne répond pas ou refuse (synchro éteinte, appareil non associé). */
export async function fetchVaultList(): Promise<VaultEntry[] | null> {
  try {
    const res = await fetch('/api/sync/backup', { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { backups?: unknown[] };
    return (json.backups ?? []).map(parseVaultEntry).filter((entry): entry is VaultEntry => entry !== null);
  } catch {
    return null;
  }
}

/** `offline` : serveur muet, ou réponse qui ne passe pas la vérification (sauvegarde invalide, PDF altéré, autre profil). */
export type VaultFetchResult =
  | { ok: true; entry: VaultEntry | null; backup: RestorableBackup }
  | { ok: false; reason: 'not-found' | 'offline' | 'refused' | 'signed-out' | 'rate-limited'; retryAfterS?: number };

/**
 * La sauvegarde complète d'un profil (`version` 1 ou 2 : une précédente, appareils parents seulement).
 * Une réponse qui parle d'un autre profil que celui demandé est refusée.
 */
export async function fetchVaultBackup(profileId: string, version?: 1 | 2): Promise<VaultFetchResult> {
  try {
    const query = `profile=${encodeURIComponent(profileId)}${version ? `&version=${version}` : ''}`;
    const res = await fetch(`/api/sync/backup?${query}`, { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (res.status === 404) {
      const json = (await res.json().catch(() => null)) as { status?: unknown } | null;
      // 404 « synchronisation éteinte » n'est pas « pas de sauvegarde » : l'interface ne dit pas la même chose.
      return { ok: false, reason: json?.status === 'NOT_FOUND' ? 'not-found' : 'offline' };
    }
    if (!res.ok) {
      // La porte du site demande de se reconnecter : ni un coffre muet, ni un appareil à réassocier.
      if (noteSiteSignIn(res)) return { ok: false, reason: 'signed-out' };
      // Un refus (association perdue, version réservée aux parents) et un débit limité ne sont pas un serveur muet.
      const refusal = classifyRefusal(res, null);
      if (refusal.kind === 'rate-limited') return { ok: false, reason: 'rate-limited', ...(refusal.retryAfterS === null ? {} : { retryAfterS: refusal.retryAfterS }) };
      return { ok: false, reason: res.status === 401 || res.status === 403 ? 'refused' : 'offline' };
    }
    const json = (await res.json()) as { entry?: unknown; backup?: unknown };
    const backup = await parseRestorableBackup(json.backup);
    if (!backup || profileFromBackup(backup).profile.id !== profileId) return { ok: false, reason: 'offline' };
    const entry = parseVaultEntry(json.entry);
    if (entry && entry.profileId !== profileId) return { ok: false, reason: 'offline' };
    return { ok: true, entry, backup };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

/**
 * - `ok` : rangée ;
 * - `full` : le coffre compte déjà 12 profils ;
 * - `too-big` : profil ou cartable au-delà des limites du coffre ;
 * - `stale` : une version plus récente est déjà dans le coffre (409 `STALE_BASE`) ;
 * - `archive-required` : le coffre garde les PDF de ce profil, qu'un envoi sans eux effacerait (409 `ARCHIVE_REQUIRED`) ;
 * - `unpaired` : cet appareil n'est plus associé à la famille (401 : révoqué, code famille changé) ;
 * - `not-this-child` : cet appareil n'est pas rattaché à cet enfant (403 `NOT_THIS_CHILD`) : un parent doit le rattacher ;
 * - `rate-limited` : trop de demandes en peu de temps (429) ; `retryAfterS` dit combien attendre ;
 * - `refused` : synchro éteinte, appareil à réassocier, demande refusée ;
 * - `signed-out` : la porte du site demande de se reconnecter (rien n'est retenu contre ce contenu : l'envoi reprendra) ;
 * - `offline` : serveur injoignable ou en panne ;
 * - `cancelled` : l'appelant a annulé l'envoi (profil quitté, écran fermé).
 */
export type VaultSaveResult =
  | 'ok'
  | 'full'
  | 'too-big'
  | 'stale'
  | 'archive-required'
  | 'signed-out'
  | 'unpaired'
  | 'not-this-child'
  | 'rate-limited'
  | 'refused'
  | 'offline'
  | 'cancelled';

export interface VaultSaveOutcome {
  result: VaultSaveResult;
  /** Date de la version rangée par le serveur (`ok` seulement) : celle sur laquelle l'appareil se base ensuite. */
  savedAtUtc: string | null;
  /** Secondes à attendre quand le serveur a limité le débit et le dit (`rate-limited`). */
  retryAfterS?: number | null;
}

/**
 * Corps de l'envoi (à construire une fois : sa taille décide du `keepalive`). `base` : version du coffre sur
 * laquelle l'appareil se base ; `overwrite` : écraser, en connaissance de cause, une version plus récente ;
 * `childKey` : l'enfant dont c'est la copie (la clé de ses devoirs), `null` si le profil n'en a pas.
 */
export function vaultSaveBody(
  backup: RestorableBackup,
  options: { base?: string | null; overwrite?: boolean; childKey?: string | null } = {}
): string {
  const base = JSON.stringify(options.base ?? null);
  const childKey = JSON.stringify(options.childKey ?? null);
  return `{"backup":${JSON.stringify(backup)},"base":${base},"overwrite":${options.overwrite === true},"childKey":${childKey}}`;
}

/**
 * Délai d'un envoi que l'écran attend : une minute, plus le temps de faire passer le corps sur une connexion lente (64 Ko par seconde).
 * Une archive avec ses PDF (jusqu'à 36 Mo) n'est pas coupée en route ; un serveur muet ne retient pas « Envoi… » sans fin.
 */
function saveTimeoutMs(bytes: number): number {
  return 60_000 + Math.ceil(bytes / (64 * 1024)) * 1000;
}

/** L'envoi s'arrête au premier des deux : l'annulation demandée par l'appelant, ou le délai. */
function eitherSignal(caller: AbortSignal | undefined, timeout: AbortSignal | undefined): AbortSignal | undefined {
  if (!caller || !timeout) return caller ?? timeout;
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([caller, timeout]) : caller;
}

/** Envoie la sauvegarde d'un profil au coffre. Ne lève jamais d'erreur. */
export async function saveVaultBackup(body: string, options: { keepalive?: boolean; signal?: AbortSignal } = {}): Promise<VaultSaveOutcome> {
  const outcome = (result: VaultSaveResult, savedAtUtc: string | null = null, retryAfterS?: number | null): VaultSaveOutcome => ({
    result,
    savedAtUtc,
    ...(retryAfterS === undefined ? {} : { retryAfterS }),
  });
  try {
    if (options.signal?.aborted) return outcome('cancelled');
    const bytes = utf8Length(body);
    // Au départ de la page (`keepalive`, réservé aux corps de moins de 60 Ko), le navigateur gère l'envoi ; sinon un délai borne l'attente.
    const keepalive = options.keepalive === true && bytes < VAULT_KEEPALIVE_MAX_BYTES;
    const res = await fetch('/api/sync/backup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
      ...(keepalive
        ? { keepalive: true, signal: options.signal }
        : { signal: eitherSignal(options.signal, timeoutSignal(saveTimeoutMs(bytes))) }),
    });
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as { entry?: { savedAtUtc?: unknown } } | null;
      const savedAtUtc = json?.entry?.savedAtUtc;
      return outcome('ok', isIsoDateTime(savedAtUtc) ? savedAtUtc : null);
    }
    const json = (await res.json().catch(() => null)) as { status?: unknown } | null;
    if (res.status === 409) {
      return outcome(json?.status === 'STALE_BASE' ? 'stale' : json?.status === 'ARCHIVE_REQUIRED' ? 'archive-required' : 'full');
    }
    if (res.status === 413) return outcome('too-big');
    noteSiteSignIn(res);
    const refusal = classifyRefusal(res, json);
    switch (refusal.kind) {
      case 'signed-out':
        return outcome('signed-out');
      case 'unpaired':
        return outcome('unpaired');
      case 'not-this-child':
        return outcome('not-this-child');
      case 'rate-limited':
        return outcome('rate-limited', null, refusal.retryAfterS);
      case 'server':
        return outcome('offline');
      default:
        return outcome('refused');
    }
  } catch {
    return outcome(options.signal?.aborted ? 'cancelled' : 'offline');
  }
}

/** Efface un profil du coffre (droits parent seulement : confirmation parent ou compte d'un parent). `true` s'il n'y est plus, ou n'y était pas. */
export async function deleteVaultBackup(profileId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/sync/backup?profile=${encodeURIComponent(profileId)}`, { method: 'DELETE', signal: timeoutSignal(15_000) });
    if (res.ok) return true;
    if (res.status !== 404) return false;
    const json = (await res.json().catch(() => null)) as { status?: unknown } | null;
    return json?.status === 'NOT_FOUND';
  } catch {
    return false;
  }
}

/**
 * Sauvegardes du coffre quand il est disponible (`active` : synchro activée et appareil associé) :
 * `null` tant qu'elles ne sont pas lues, `'offline'` si le serveur ne les a pas données.
 */
export function useVaultList(active: boolean): {
  entries: VaultEntry[] | null | 'offline';
  refresh: () => Promise<VaultEntry[] | null>;
} {
  const [entries, setEntries] = useState<VaultEntry[] | null | 'offline'>(null);
  const refresh = useCallback(async () => {
    if (!active) return null;
    const next = await fetchVaultList();
    if (next) reconcileVaultRecords(next);
    setEntries(next ?? 'offline');
    return next;
  }, [active]);
  useEffect(() => {
    let alive = true;
    setEntries(null);
    if (active) {
      void fetchVaultList().then((next) => {
        if (next) reconcileVaultRecords(next);
        if (alive) setEntries(next ?? 'offline');
      });
    }
    return () => {
      alive = false;
    };
  }, [active]);
  return { entries, refresh };
}

/**
 * Le coffre ne contient plus une copie dont cet appareil se croit à jour : le serveur a été purgé (code famille changé, dossier
 * remis à zéro) ou la copie a été supprimée depuis un autre appareil. Le mémo (empreinte du dernier envoi réussi) disait « rien à
 * renvoyer » : l'enfant n'aurait plus jamais été sauvegardé tant que son contenu ne changeait pas. On l'oublie, le prochain envoi
 * repart de zéro. `entries` : ce que le serveur donne à CET appareil (un appareil de l'enfant ne voit que ses enfants).
 */
export function reconcileVaultRecords(entries: readonly VaultEntry[]): void {
  for (const profile of useFamilyStore.getState().profiles) {
    if (profile.demo) continue;
    if (!readVaultRecord(profile.id)?.serverSavedAt) continue;
    if (!entries.some((entry) => entry.profileId === profile.id && !entry.damaged)) forgetVaultRecord(profile.id);
  }
}
