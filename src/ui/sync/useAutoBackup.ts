'use client';

/**
 * Envoi automatique du profil actif au coffre de la famille. Actif seulement si le parent a allumé le
 * coffre sur CET appareil (`serverBackup`, éteint par défaut) ET si la synchronisation est activée sur le
 * serveur ET si l'appareil est associé. Sinon, ce module ne fait rien : ni requête, ni écoute.
 *
 * Cadence :
 * - 20 secondes après le dernier changement d'un store d'enfant (3 minutes au plus après le premier, pour
 *   qu'un enfant qui travaille sans pause soit tout de même sauvegardé) ;
 * - au plus un envoi toutes les 3 minutes (davantage d'attente après un échec, jusqu'à 30 minutes) ;
 * - au passage en arrière-plan (`visibilitychange`, `pagehide`) : envoi immédiat, avec `keepalive` quand le
 *   corps fait moins de 60 Ko (limite des requêtes qui survivent à la page). Ce dernier envoi n'attend pas les
 *   15 secondes qui suivent un essai quand quelque chose a changé depuis : c'est le dernier moment pour le faire ;
 * - quitter l'espace de l'enfant (la page de l'enfant se ferme dans l'application, ex. vers l'Espace Parents) avec des
 *   changements pas encore envoyés : un dernier envoi part, si le coffre est toujours allumé. Sans lui, ces changements
 *   attendaient la prochaine ouverture de l'espace de l'enfant, et une page fermée entre-temps les perdait pour le coffre. Au plus un tel
 *   envoi toutes les 30 secondes par profil (l'espace se ferme aussi en passant d'un groupe de pages à l'autre) ;
 * - rien n'est envoyé si l'empreinte du contenu n'a pas changé depuis le dernier envoi réussi (retenue, avec
 *   la date, sous `precepteur-coffre@<profil>`, clé que la sauvegarde ignore) ;
 * - jamais pour le profil de démonstration ; les échecs sont silencieux, un nouvel essai viendra.
 *
 * Plusieurs appareils sur le même profil : chaque envoi dit sur quelle version du coffre il se base. Si un autre
 * appareil a sauvegardé plus récent, le serveur refuse (409) : l'envoi automatique s'arrête alors pour ce
 * profil, sans rien montrer à l'enfant, jusqu'à ce qu'un parent choisisse dans Réglages › Sauvegarde.
 *
 * Le coffre est cloisonné par enfant : chaque envoi dit pour quel enfant il est (la clé de ses devoirs, `vaultChildKey.ts`).
 * Quand le serveur répond « plein » ou « refusé » (coffre à 12 profils, demande refusée, appareil pas rattaché à cet enfant),
 * un nouvel essai ne changerait rien : l'envoi s'arrête POUR CE CONTENU (`blocked` dans le mémo) et ne reprend que si le
 * contenu change, ou si un parent agit (« Sauvegarder maintenant »). Réglages › Sauvegarde le dit. Un serveur muet, un débit limité
 * (le délai annoncé est attendu) ou une association perdue (l'état est relu) se réessaient avec davantage de patience.
 *
 * Au premier passage de chaque ouverture de l'espace, si rien n'est à envoyer mais que le mémo se croit à jour, la liste du coffre
 * est lue une fois : une copie disparue du serveur (purge, suppression ailleurs) fait oublier le mémo, et le profil est renvoyé.
 *
 * Ce qui part est l'archive complète du profil, PDF du cartable compris (`snapshotProfileArchive`) : un PDF ajouté seul relance un
 * envoi, et une lecture incomplète du cartable n'envoie rien (aucun repli vers le profil seul). Chaque étape asynchrone vérifie que le
 * profil, le choix du parent et l'écran sont toujours les mêmes (`guardProfileSend`) : une requête devenue obsolète est annulée.
 */

import { useEffect } from 'react';
import { utf8Length } from '@/stores/backupFormat';
import { profileFromBackup, restorableBackupFingerprint, type RestorableBackup } from '@/stores/profileArchiveFormat';
import { ProfileArchiveError, snapshotProfileArchive } from '@/stores/profileArchive';
import { CartableStorageError, subscribeCartableChanges } from '@/stores/cartable';
import { snapshotProfileResult } from '@/stores/backup';
import { childStoreHandles } from '@/stores/childStorage';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { fetchSyncStatus } from './client';
import {
  fetchVaultList,
  reconcileVaultRecords,
  saveVaultBackup,
  vaultSaveBody,
  VAULT_KEEPALIVE_MAX_BYTES,
  type VaultSaveOutcome,
  type VaultSaveResult,
} from './backupClient';
import { firmVaultChildKey, resolveVaultChildKey } from './vaultChildKey';
import {
  clearVaultBlock,
  markVaultBlocked,
  markVaultConflict,
  patchVaultRecord,
  readVaultRecord,
  type VaultBlockReason,
  type VaultRecord,
} from './vaultRecord';

export { readVaultRecord, type VaultRecord } from './vaultRecord';

export const AUTO_BACKUP_QUIET_MS = 20_000;
export const AUTO_BACKUP_MIN_GAP_MS = 3 * 60 * 1000;
const MAX_RETRY_GAP_MS = 30 * 60 * 1000;
/** Une requête `keepalive` ne doit pas dépasser 64 Kio (somme de toutes celles en cours) : on s'arrête à 60 Ko. */
export const KEEPALIVE_MAX_BYTES = VAULT_KEEPALIVE_MAX_BYTES;
/** Plusieurs passages en arrière-plan de suite (onglets, iOS) ne relancent pas un envoi coup sur coup. */
const FLUSH_MIN_GAP_MS = 15_000;
/**
 * Quitter l'espace de l'enfant envoie une dernière fois, mais pas plus d'une fois toutes les 30 secondes pour un même profil : l'espace
 * de l'enfant se ferme aussi en passant d'un groupe de pages à l'autre (Bulle, base), et chaque retour relance l'envoi de toute façon
 * 20 secondes plus tard. Sans cette borne, un enfant qui passe de l'un à l'autre enverrait une copie complète à chaque passage.
 */
const LEAVE_FLUSH_MIN_GAP_MS = 30_000;
const lastLeaveFlush = new Map<string, number>();
/** L'état de la synchronisation est relu au plus toutes les 10 minutes (2 minutes quand elle n'était pas prête). */
const STATUS_TTL_MS = 10 * 60 * 1000;
const STATUS_RETRY_MS = 2 * 60 * 1000;

/* ---------- Un envoi ---------- */

interface PreparedSend {
  backup: RestorableBackup;
  fingerprint: string;
  /** Version observée avant la lecture asynchrone du profil et des PDF. */
  base: string | null;
  recordToken: string;
}

/**
 * La copie de ce profil est-elle à renvoyer alors que son contenu n'a pas changé ? Le coffre est cloisonné par enfant : une copie
 * envoyée sans que la clé de l'enfant soit retenue (mémo d'avant le cloisonnement, copie restaurée) repart une fois avec la sienne ;
 * de même si le parent a changé l'enfant que ce profil reçoit depuis.
 */
function keyNeedsSending(profileId: string, record: VaultRecord): boolean {
  if (record.childKey === undefined) return true;
  const firm = firmVaultChildKey(profileId);
  return firm !== undefined && firm !== record.childKey;
}

/**
 * Prépare l'envoi d'un profil, PDF du cartable compris : `'nothing'` (démonstration, sans prénom), `'too-big'` (profil ou cartable
 * au-delà des limites : à dire au parent, ce n'est pas « rien à envoyer »), `'unchanged'` (même empreinte que le dernier envoi
 * réussi, avec la clé d'enfant à jour, sauf `force`), `'archive-unavailable'` (lecture incomplète du cartable : aucun repli vers le
 * profil seul), `'cancelled'` (le mémo a changé pendant la lecture), sinon l'archive et son empreinte.
 */
export async function prepareVaultSend(
  profileId: string,
  options: { force?: boolean } = {}
): Promise<PreparedSend | 'nothing' | 'too-big' | 'unchanged' | 'archive-unavailable' | 'cancelled'> {
  const record = readVaultRecord(profileId);
  const recordToken = JSON.stringify(record);
  const sameRecord = () => JSON.stringify(readVaultRecord(profileId)) === recordToken;
  const snapshot = snapshotProfileResult(profileId);
  if ('failure' in snapshot) return snapshot.failure === 'too-big' ? 'too-big' : 'nothing';
  try {
    const backup = await snapshotProfileArchive(profileId);
    if (!sameRecord()) return 'cancelled';
    const fingerprint = restorableBackupFingerprint(backup);
    if (!options.force && record?.fingerprint === fingerprint && !keyNeedsSending(profileId, record)) return 'unchanged';
    return { backup, fingerprint, base: record?.serverSavedAt ?? null, recordToken };
  } catch (error) {
    if (!sameRecord()) return 'cancelled';
    return (error instanceof CartableStorageError || error instanceof ProfileArchiveError) && error.code === 'quota' ? 'too-big' : 'archive-unavailable';
  }
}

/** Les refus qu'un nouvel essai, avec le même contenu, ne ferait pas changer : l'envoi automatique s'arrête pour ce contenu. */
const BLOCKING: ReadonlySet<VaultSaveResult> = new Set(['full', 'too-big', 'refused', 'not-this-child']);

export interface VaultSendOptions {
  isCurrent?: () => boolean;
  signal?: AbortSignal;
}

/**
 * Envoie ce qui a été préparé, en disant sur quelle version du coffre l'appareil se base et pour quel enfant. Si le serveur a rangé
 * la sauvegarde, l'empreinte, la date, la version rangée et la clé sont retenues ; s'il refuse parce qu'une version plus récente est
 * là (`stale`), ou parce que le coffre garde des PDF qu'un ancien envoi effacerait (`archive-required`), le conflit est retenu
 * (`overwrite` : écraser en connaissance de cause) ; s'il refuse pour une raison qui ne changera pas (`BLOCKING`), l'arrêt est retenu
 * pour ce contenu.
 *
 * Chaque étape asynchrone vérifie encore le profil, le choix du parent et la vie de l'écran (`cancelled` sinon, rien n'est retenu).
 *
 * `quick` (départ de la page) : pas le temps de demander la liste famille. La clé est celle que le parent a choisie, à défaut celle du
 * dernier envoi ; sans l'une ni l'autre, rien ne part (envoyer sans clé depuis un appareil de l'enfant serait refusé et retenu à tort).
 * Une liste famille illisible n'envoie rien non plus (`offline`).
 */
export async function deliverVaultSend(
  profileId: string,
  prepared: PreparedSend,
  options: VaultSendOptions & { keepalive?: boolean; overwrite?: boolean; quick?: boolean } = {}
): Promise<VaultSaveOutcome> {
  const cancelled: VaultSaveOutcome = { result: 'cancelled', savedAtUtc: null };
  const current = () => !options.signal?.aborted && (!options.isCurrent || options.isCurrent()) &&
    JSON.stringify(readVaultRecord(profileId)) === prepared.recordToken;
  const profile = profileFromBackup(prepared.backup);
  if (!current() || profile.profile.id !== profileId) return cancelled;
  const base = prepared.base;
  const record = readVaultRecord(profileId);
  let childKey = await resolveVaultChildKey(profileId, profile.childName, { allowNetwork: options.quick !== true });
  if (!current()) return cancelled;
  if (childKey === undefined && options.quick) childKey = record?.childKey;
  if (childKey === undefined) return { result: 'offline', savedAtUtc: null };
  const body = vaultSaveBody(prepared.backup, { base, overwrite: options.overwrite, childKey });
  const keepalive = options.keepalive === true && utf8Length(body) < KEEPALIVE_MAX_BYTES;
  const outcome = await saveVaultBackup(body, { keepalive, signal: options.signal });
  if (!current()) return cancelled;
  const { result, savedAtUtc } = outcome;
  if (result === 'ok') {
    patchVaultRecord(profileId, {
      fingerprint: prepared.fingerprint,
      sentAt: new Date().toISOString(),
      serverSavedAt: savedAtUtc ?? base,
      childKey,
      conflict: false,
      blocked: null,
    });
  } else if (result === 'stale' || result === 'archive-required') {
    markVaultConflict(profileId);
  } else if (BLOCKING.has(result)) {
    markVaultBlocked(profileId, result as VaultBlockReason, prepared.fingerprint);
  }
  return outcome;
}

export type ProfileSendOutcome = 'sent' | 'unchanged' | 'nothing' | 'archive-unavailable' | Exclude<VaultSaveResult, 'ok'>;

/**
 * Capture un choix de profil : le quitter puis y revenir ne réactive pas une requête annulée. `leaving` : le dernier envoi d'un
 * profil qu'on quitte (l'espace de l'enfant se ferme, ou suit un autre enfant) ne dépend pas du profil actif, seulement de ce profil
 * et du coffre.
 */
function guardProfileSend(profileId: string, options: VaultSendOptions = {}, scope: { leaving?: boolean } = {}) {
  const initial = useFamilyStore.getState();
  const entry = initial.profiles.find(profile => profile.id === profileId);
  const controller = new AbortController();
  const valid = () => {
    const state = useFamilyStore.getState();
    return Boolean(entry && !entry.demo && (scope.leaving === true || state.activeProfileId === initial.activeProfileId) &&
      state.serverBackup === initial.serverBackup &&
      state.profiles.some(profile => profile.id === entry.id && profile.createdAt === entry.createdAt && !profile.demo));
  };
  const abort = () => controller.abort();
  const unsubscribe = useFamilyStore.subscribe(() => { if (!valid()) abort(); });
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted || !valid()) abort();
  return {
    signal: controller.signal,
    isCurrent: () => !controller.signal.aborted && valid() && (!options.isCurrent || options.isCurrent()),
    dispose: () => { unsubscribe(); options.signal?.removeEventListener('abort', abort); },
  };
}

/**
 * Prépare une archive complète puis l'envoie, même quand seul un PDF du cartable a changé. `force` ignore l'empreinte (bouton
 * « Sauvegarder maintenant ») ; `overwrite` écrase une version plus récente (« Garder la version de cet appareil », confirmé par un
 * parent). Un envoi voulu par un parent (`force`) lève l'arrêt retenu pour ce profil : le prochain essai dira si le serveur accepte
 * désormais.
 */
export async function sendProfileToVault(
  profileId: string,
  options: VaultSendOptions & { force?: boolean; overwrite?: boolean } = {}
): Promise<ProfileSendOutcome> {
  return (await sendProfileToVaultWithDelay(profileId, options)).outcome;
}

/** Comme `sendProfileToVault`, et dit combien attendre quand le serveur a limité le débit et le dit (`rate-limited`). */
export async function sendProfileToVaultWithDelay(
  profileId: string,
  options: VaultSendOptions & { force?: boolean; overwrite?: boolean } = {}
): Promise<{ outcome: ProfileSendOutcome; retryAfterS: number | null }> {
  const done = (outcome: ProfileSendOutcome, retryAfterS: number | null = null) => ({ outcome, retryAfterS });
  const initial = snapshotProfileResult(profileId);
  if ('failure' in initial) return done(initial.failure === 'too-big' ? 'too-big' : 'nothing');
  const guard = guardProfileSend(profileId, options);
  try {
    if (!guard.isCurrent()) return done('cancelled');
    let prepared = await prepareVaultSend(profileId, options);
    if (!guard.isCurrent()) return done('cancelled');
    if (typeof prepared === 'string') return done(prepared);
    if (options.force && readVaultRecord(profileId)?.blocked) {
      clearVaultBlock(profileId);
      // Le mémo vient de changer, par ce même envoi : il ne doit pas le faire passer pour obsolète.
      prepared = { ...prepared, recordToken: JSON.stringify(readVaultRecord(profileId)) };
    }
    const { result, retryAfterS } = await deliverVaultSend(profileId, prepared, { ...guard, overwrite: options.overwrite });
    return done(result === 'ok' ? 'sent' : result, retryAfterS ?? null);
  } finally {
    guard.dispose();
  }
}

/* ---------- Le régulateur ---------- */

type AttemptReason = 'timer' | 'hidden' | 'online';

/**
 * Arrête l'envoi automatique d'un profil. `flush: true` (on quitte l'espace de l'enfant, coffre toujours allumé) : si des changements
 * n'ont pas encore été envoyés, un dernier envoi part avant l'arrêt. Sans option : arrêt simple (coffre éteint, test).
 */
export type AutoBackupStop = (options?: { flush?: boolean }) => void;

/**
 * Démarre l'envoi automatique de ce profil ; renvoie la fonction qui l'arrête (minuteries et écoutes comprises).
 * Un profil en conflit avec le coffre (un autre appareil a sauvegardé plus récent) ne démarre pas.
 */
export function startAutoBackup(profileId: string): AutoBackupStop {
  if (readVaultRecord(profileId)?.conflict) return () => undefined;
  const guard = guardProfileSend(profileId);
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let failures = 0;
  let lastAttemptAt = 0;
  let lastChangeAt = 0;
  /** Le serveur a limité le débit et dit quand réessayer : rien ne part avant ce moment. */
  let retryNotBefore = 0;
  /** La liste du coffre a été lue dans cette ouverture de l'espace (voir `reconcileVaultRecords`). */
  let reconciled = false;
  /** Moment du premier changement pas encore envoyé (`null` : rien en attente). */
  let dirtySince: number | null = null;
  let status: { ok: boolean; at: number } | null = null;

  const disarm = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  /** Attente minimale entre deux essais : 3 minutes, davantage après des échecs de suite. */
  const gap = () => (failures === 0 ? AUTO_BACKUP_MIN_GAP_MS : Math.min(AUTO_BACKUP_MIN_GAP_MS * 2 ** failures, MAX_RETRY_GAP_MS));

  const schedule = () => {
    if (stopped || !guard.isCurrent() || dirtySince === null) return;
    const quiet = Math.min(lastChangeAt + AUTO_BACKUP_QUIET_MS, dirtySince + AUTO_BACKUP_MIN_GAP_MS);
    const at = Math.max(quiet, lastAttemptAt + (lastAttemptAt === 0 ? 0 : gap()), retryNotBefore);
    disarm();
    timer = setTimeout(() => void attempt('timer'), Math.max(0, at - Date.now()));
  };

  const failed = () => {
    if (stopped || !guard.isCurrent()) return;
    failures += 1;
    dirtySince = Date.now();
    schedule();
  };

  /**
   * Le serveur permet-il le coffre à cet appareil ? À l'arrière-plan on ne perd pas de temps à le demander.
   * Un serveur injoignable n'apprend rien : ce « non » n'est pas retenu, et le retour du réseau relit l'état.
   */
  const vaultReady = async (reason: AttemptReason): Promise<boolean> => {
    if (reason === 'hidden') return status?.ok !== false;
    const fresh =
      reason === 'timer' && status !== null && Date.now() - status.at < (status.ok ? STATUS_TTL_MS : STATUS_RETRY_MS);
    if (fresh) return status?.ok === true;
    const next = await fetchSyncStatus();
    const ok = next.reachable && next.enabled && next.paired;
    if (stopped || !guard.isCurrent()) return false;
    status = next.reachable ? { ok, at: Date.now() } : null;
    return ok;
  };

  const sendController = new AbortController();
  const unsubscribers: Array<() => void> = [];
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') void attempt('hidden');
  };
  const onPageHide = () => void attempt('hidden');
  const onOnline = () => {
    if (failures > 0) void attempt('online');
  };

  /** Plus rien ne part : minuteries et écoutes sont retirées. */
  const shutdown = () => {
    stopped = true;
    sendController.abort();
    guard.dispose();
    disarm();
    for (const unsubscribe of unsubscribers) unsubscribe();
    unsubscribers.length = 0;
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('online', onOnline);
  };

  /** Ce contenu a déjà été refusé pour une raison qu'un nouvel essai ne change pas ? */
  const refusedAlready = (prepared: PreparedSend) => readVaultRecord(profileId)?.blocked?.fingerprint === prepared.fingerprint;

  /** Ce que le serveur a répondu à un envoi automatique : la suite à donner. */
  const settle = ({ result, retryAfterS }: VaultSaveOutcome) => {
    if (result === 'ok') {
      failures = 0;
      retryNotBefore = 0;
    } else if (result === 'stale' || result === 'archive-required') {
      // Une version plus récente, ou des PDF que cet envoi effacerait : le conflit est retenu, l'envoi s'arrête, en silence.
      shutdown();
    } else if (BLOCKING.has(result)) {
      // Plein, refusé, pas rattaché à cet enfant : réessayer ne change rien. L'arrêt est retenu pour ce contenu (Réglages › Sauvegarde le
      // dit) ; un autre contenu, ou un parent qui agit, relance un essai.
      failures = 0;
    } else {
      if (result === 'unpaired') status = null; // l'état de l'association sera relu au prochain essai
      if (result === 'rate-limited' && retryAfterS) retryNotBefore = Date.now() + retryAfterS * 1000;
      failed();
    }
  };

  /** Ce qu'une préparation sans envoi demande ensuite : une lecture du cartable impossible ou trop lourde se réessaie plus tard. */
  const settlePreparation = (prepared: Awaited<ReturnType<typeof prepareVaultSend>>, startedAt: number) => {
    if (prepared === 'archive-unavailable' || prepared === 'too-big') {
      lastAttemptAt = startedAt;
      failed();
    }
  };

  async function attempt(reason: AttemptReason): Promise<void> {
    if (stopped || !guard.isCurrent() || inFlight) return;
    // Au départ de la page il n'y a pas le temps de demander la liste famille : sans clé connue (choisie par le parent, ou retenue au
    // dernier envoi), rien ne part et rien n'est compté comme un échec, la minuterie en attente fera l'envoi.
    if (reason === 'hidden' && firmVaultChildKey(profileId) === undefined && readVaultRecord(profileId)?.childKey === undefined) return;
    if (reason !== 'timer') {
      // Un passage en arrière-plan ne relance pas un essai qui vient d'avoir lieu (onglets, iOS), sauf si quelque chose a changé
      // depuis et que rien n'a échoué : c'est alors le dernier moment pour l'envoyer.
      if (Date.now() - lastAttemptAt < FLUSH_MIN_GAP_MS && (dirtySince === null || failures > 0)) return;
      if (Date.now() < retryNotBefore) return;
    }
    disarm();
    dirtySince = null;
    inFlight = true;
    const attemptStartedAt = Date.now();
    try {
      // D'abord en local : rien de changé, rien à demander au réseau.
      let prepared = await prepareVaultSend(profileId);
      if (stopped || !guard.isCurrent()) return;
      // Rien à envoyer, mais le mémo se croit à jour : une fois par ouverture de l'espace, on s'assure que la copie est bien dans le coffre.
      const checking = prepared === 'unchanged' && !reconciled && reason === 'timer' && Boolean(readVaultRecord(profileId)?.serverSavedAt);
      if (typeof prepared === 'string' && !checking) return settlePreparation(prepared, attemptStartedAt);
      if (typeof prepared !== 'string' && refusedAlready(prepared)) return;
      lastAttemptAt = attemptStartedAt;
      if (!(await vaultReady(reason))) return failed();
      if (stopped || !guard.isCurrent()) return;
      if (checking) {
        const entries = await fetchVaultList();
        if (stopped || !guard.isCurrent()) return;
        if (!entries) return failed();
        reconciled = true;
        reconcileVaultRecords(entries);
        prepared = await prepareVaultSend(profileId);
        if (stopped || !guard.isCurrent()) return;
      }
      if (typeof prepared === 'string') return settlePreparation(prepared, attemptStartedAt);
      const outcome = await deliverVaultSend(profileId, prepared, {
        keepalive: reason === 'hidden',
        quick: reason === 'hidden',
        signal: sendController.signal,
        isCurrent: () => !stopped && guard.isCurrent(),
      });
      if (stopped || !guard.isCurrent()) return;
      settle(outcome);
    } catch {
      failed();
    } finally {
      inFlight = false;
      schedule();
    }
  }

  /**
   * On quitte l'espace de l'enfant avec des changements pas encore envoyés : un dernier envoi part, sans attendre la minuterie. Il ne
   * dépend plus du profil actif (on vient peut-être d'en suivre un autre), mais s'annule si ce profil disparaît ou si le coffre s'éteint.
   */
  async function sendOnLeave(): Promise<void> {
    // Le serveur a dit que le coffre n'est pas disponible pour cet appareil (synchronisation éteinte, appareil dissocié) : rien à tenter.
    if (status?.ok === false) return;
    const leaving = guardProfileSend(profileId, {}, { leaving: true });
    try {
      if (!leaving.isCurrent()) return;
      const prepared = await prepareVaultSend(profileId);
      if (!leaving.isCurrent() || typeof prepared === 'string' || refusedAlready(prepared)) return;
      await deliverVaultSend(profileId, prepared, { keepalive: true, signal: leaving.signal, isCurrent: leaving.isCurrent });
    } catch {
      // le prochain passage dans l'espace de l'enfant réessaiera
    } finally {
      leaving.dispose();
    }
  }

  /** Arrête l'envoi ; avec `flush`, un dernier envoi part si des changements attendent encore (au plus un toutes les 30 secondes). */
  const stop: AutoBackupStop = (options) => {
    const unsent = options?.flush === true && !stopped && !inFlight && dirtySince !== null && Date.now() >= retryNotBefore;
    shutdown();
    if (!unsent || Date.now() - (lastLeaveFlush.get(profileId) ?? -Infinity) < LEAVE_FLUSH_MIN_GAP_MS) return;
    lastLeaveFlush.set(profileId, Date.now());
    void sendOnLeave();
  };

  /** Le profil suivi change (un autre enfant, plus d'enfant) : le dernier envoi a encore un sens si ce profil existe et le coffre est allumé. */
  const leaveFlushAllowed = () => {
    const state = useFamilyStore.getState();
    return state.serverBackup && state.profiles.some((profile) => profile.id === profileId && !profile.demo);
  };

  const noteChange = () => {
    if (stopped || !guard.isCurrent()) return;
    const now = Date.now();
    lastChangeAt = now;
    dirtySince ??= now;
    schedule();
  };
  for (const handle of childStoreHandles()) unsubscribers.push(handle.subscribe(noteChange));
  unsubscribers.push(subscribeCartableChanges(noteChange));
  // Plus le même profil, ni le même choix du parent : l'envoi s'arrête (un dernier envoi part si l'on suit simplement un autre enfant).
  unsubscribers.push(useFamilyStore.subscribe(() => { if (!stopped && !guard.isCurrent()) stop({ flush: leaveFlushAllowed() }); }));
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('online', onOnline);

  // Au démarrage : des changements ont pu rester sans envoi (onglet fermé, réseau coupé). Un contrôle local
  // le dira dans 20 secondes ; sans rien de nouveau, aucune requête ne part.
  noteChange();

  return stop;
}

/** À monter dans l'espace enfant : envoie le profil actif au coffre de la famille, s'il est allumé sur cet appareil. */
export function useAutoBackup(): void {
  const enabled = useFamilyStore((s) => s.serverBackup);
  const profileId = useFamilyStore((s) => s.activeProfileId);
  const demo = useFamilyStore((s) => Boolean(selectActiveProfile(s)?.demo));
  useEffect(() => {
    if (!enabled || !profileId || demo) return;
    const stop = startAutoBackup(profileId);
    // Quitter l'espace de l'enfant (ou en suivre un autre) avec des changements en attente : un dernier envoi, si le coffre est
    // toujours allumé. Éteint par le parent, il n'envoie plus rien.
    return () => stop({ flush: useFamilyStore.getState().serverBackup });
  }, [enabled, profileId, demo]);
}

/** Composant sans rendu qui porte `useAutoBackup` (monté par `ChildGate` quand l'espace de l'enfant est prêt). */
export function AutoBackup() {
  useAutoBackup();
  return null;
}
