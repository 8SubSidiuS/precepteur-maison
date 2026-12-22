'use client';

/**
 * Client de la synchronisation parent → enfant (`/api/sync/*`, `/api/sync-events`).
 * Tout ce qui arrive du réseau est revalidé (schéma Zod du devoir) avant d'entrer dans la soute.
 */

import { useCallback, useEffect, useState } from 'react';
import { SlicedHomeworkMissionSchema, type SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { browserLocalStorage } from '@/stores/storageKeys';
import { isSyncChildKey, type SyncFamilyMemberLike } from '@/stores/syncRecipients';
import { parseHomeworkReceiptToken, type HomeworkAcknowledgement } from '@/shared/homeworkSync';
import { clearSiteSignIn, isSiteSignInRequired, noteSiteSignIn } from '@/ui/lib/siteGate';

// La clé d'enfant (`child`) n'est plus fixe : celle du profil actif (`settleSyncChildKey`) côté
// enfant, celle du destinataire choisi dans la liste famille côté parent.

export interface SyncStatus {
  /** Le serveur a répondu. */
  reachable: boolean;
  /** L'option de synchronisation est activée sur le serveur. */
  enabled: boolean;
  /** Cet appareil est associé à la famille. */
  paired: boolean;
  /**
   * Droits parent de ce navigateur maintenant (envoyer des devoirs, gérer les appareils, tout le coffre, effacer). Appareils
   * partagés : un appareil n'a plus de rôle ; ces droits viennent de la confirmation parent ouverte sur ce navigateur (clé d'accès
   * ou code de connexion parent, huit heures), ou d'un appareil associé par le compte d'un parent invité. Jamais du code parent à
   * quatre chiffres, qui ne protège que l'écran.
   */
  parentRights: boolean;
  /**
   * D'où viennent ces droits : `confirmation` (qui expire) ou `account` (parent invité connecté), `null` sans droits.
   * `device` : serveur d'avant les appareils partagés, qui les donnait d'après le rôle choisi à l'association (rien à confirmer ici).
   */
  parentRightsVia: 'confirmation' | 'account' | 'device' | null;
  /** Enfants dont cet appareil reçoit les devoirs, les leçons et les copies du coffre, d'après le serveur. */
  childKeys: string[];
  /**
   * Associé autrefois comme « appareil d'un parent » : il reçoit encore tous les enfants (`childKeys`) tant que ses destinataires
   * ne sont pas confirmés, mais ne parle au nom d'aucun enfant (demandes de relecture).
   */
  formerParent: boolean;
  deviceId: string | null;
  /** Associé avant la mise à jour de sécurité : sa clé sera celle qu'il écoutera en premier. */
  awaitingFirstKey: boolean;
  /** Associé avant la mise à jour de sécurité (ancien cookie, échangé ou non). */
  legacy: boolean;
  /** Ancienne association refusée : l'ancien cookie a déjà été échangé par un autre appareil. */
  legacyRefused: boolean;
  /** Un code famille est réglé sur le serveur, mais trop court : la synchronisation reste éteinte. */
  codeTooShort: boolean;
  codeMinLength: number;
  /**
   * Cet appareil était associé à la famille et ne l'est plus, sans qu'on l'ait dissocié : un parent l'a révoqué, le code famille
   * a changé sur le serveur (ce qui dissocie tous les appareils), le serveur a été remis à zéro ou le navigateur a effacé le cookie.
   * Calculé ici d'après un petit mémo local, jamais envoyé par le serveur.
   */
  lost: boolean;
}

export interface SyncedHomework {
  seq: number;
  postedAtUtc: string;
  receivedAtUtc: string | null;
  mission: SlicedHomeworkMission;
  receiptToken?: string;
}

/** Enfant de la liste famille du serveur : son prénom et la clé partagée par ses appareils. */
export type SyncFamilyMember = SyncFamilyMemberLike;

/** Longueur minimale du code famille (`SYNC_CODE_MIN_LENGTH` côté serveur). */
export const SYNC_CODE_MIN_LENGTH = 16;

export const OFFLINE_STATUS: SyncStatus = {
  reachable: false,
  enabled: false,
  paired: false,
  parentRights: false,
  parentRightsVia: null,
  childKeys: [],
  formerParent: false,
  deviceId: null,
  awaitingFirstKey: false,
  legacy: false,
  legacyRefused: false,
  codeTooShort: false,
  codeMinLength: SYNC_CODE_MIN_LENGTH,
  lost: false,
};

/** Réponse de `/api/sync/status`, revalidée champ par champ. */
export function parseSyncStatus(raw: unknown): SyncStatus {
  const json = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const paired = json.paired === true;
  // Un serveur d'avant les appareils partagés ne dit que `role` : son « parent » valait alors droits parent.
  const parentRights = paired && (json.parentRights === true || (json.parentRights === undefined && json.role === 'parent'));
  const via =
    json.parentRights === undefined ? 'device' : json.parentRightsVia === 'account' ? 'account' : 'confirmation';
  return {
    reachable: true,
    enabled: json.enabled === true,
    paired,
    parentRights,
    parentRightsVia: parentRights ? via : null,
    childKeys: Array.isArray(json.childKeys) ? json.childKeys.filter(isSyncChildKey) : [],
    formerParent: paired && json.formerParent === true,
    deviceId: typeof json.deviceId === 'string' ? json.deviceId : null,
    awaitingFirstKey: json.awaitingFirstKey === true,
    legacy: json.legacy === true,
    legacyRefused: json.legacyRefused === true,
    codeTooShort: json.codeTooShort === true,
    codeMinLength:
      typeof json.codeMinLength === 'number' && Number.isSafeInteger(json.codeMinLength)
        ? json.codeMinLength
        : SYNC_CODE_MIN_LENGTH,
    lost: false,
  };
}

/* ---------- Une association perdue se dit ---------- */

/**
 * Mémo local « cet appareil a été associé » (`precepteur-association`, effacé avec les données de l'appareil). Sans lui, un appareil
 * révoqué ou dont le code famille a changé retrouvait le formulaire d'association comme au premier jour : rien ne disait que le
 * coffre et les devoirs s'étaient arrêtés parce que l'association était perdue.
 */
const ASSOCIATION_MEMO_KEY = 'precepteur-association';

function withAssociationMemo(status: SyncStatus): SyncStatus {
  const storage = browserLocalStorage();
  // Serveur sans synchronisation : on ne sait rien de l'association, elle n'est pas « perdue » pour autant.
  if (!storage || !status.enabled) return status;
  try {
    if (status.paired) {
      if (storage.getItem(ASSOCIATION_MEMO_KEY) === null) storage.setItem(ASSOCIATION_MEMO_KEY, 'paired');
      return status;
    }
    if (storage.getItem(ASSOCIATION_MEMO_KEY) !== null) return { ...status, lost: true };
  } catch {
    // stockage indisponible : l'état du serveur reste la seule vérité
  }
  return status;
}

/** Cet appareil a été dissocié exprès : ce n'est pas une association perdue. */
export function forgetAssociation(): void {
  try {
    browserLocalStorage()?.removeItem(ASSOCIATION_MEMO_KEY);
  } catch {
    // rien à oublier
  }
}

/* ---------- Ce que le serveur répond quand il refuse ---------- */

/**
 * Pourquoi le serveur n'a pas fait ce qu'on lui demandait (un réseau coupé ou un délai dépassé restent « offline » : là, le serveur
 * ne répond vraiment pas). Chacun a son propre texte (`messages.ts`) : un refus n'est pas un serveur muet.
 */
export type SyncRefusalKind =
  | 'disabled' // 404 : la synchronisation n'est pas (ou plus) activée sur ce serveur
  | 'signed-out' // 401 de la porte du site (`siteGate.ts`) : se reconnecter au site ; l'association n'est pas en cause
  | 'unpaired' // 401 : cet appareil n'est plus associé (révoqué, code famille changé)
  | 'repair' // 403 REPAIR_NEEDED : associé avant la mise à jour de sécurité
  | 'parent-only' // 403 PARENT_ONLY
  | 'not-this-child' // 403 NOT_THIS_CHILD : l'appareil n'est pas rattaché à cet enfant
  | 'rate-limited' // 429
  | 'too-large' // 413
  | 'refused' // autre refus (autre origine, demande mal formée…)
  | 'server'; // 5xx : le serveur a répondu, par une erreur

export interface SyncRefusal {
  kind: SyncRefusalKind;
  /** Secondes à attendre, quand le serveur le dit (`Retry-After`). */
  retryAfterS: number | null;
}

/** `Retry-After` en secondes entières, ou `null` (absent, date, valeur étrangère). */
export function retryAfterSeconds(res: { headers?: { get?: (name: string) => string | null } }): number | null {
  const raw = res.headers?.get?.('retry-after');
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : null;
}

/** Range une réponse que le serveur n'a pas acceptée. `json` : son corps, s'il était lisible. */
export function classifyRefusal(
  res: { status: number; headers?: { get?: (name: string) => string | null } },
  json: { status?: unknown } | null
): SyncRefusal {
  const code = typeof json?.status === 'string' ? json.status : null;
  const kind = (value: SyncRefusalKind): SyncRefusal => ({ kind: value, retryAfterS: value === 'rate-limited' ? retryAfterSeconds(res) : null });
  if (res.status === 429) return kind('rate-limited');
  if (res.status === 413) return kind('too-large');
  if (res.status >= 500) return kind('server');
  if (res.status === 404) return kind('disabled');
  // La porte du site passe avant l'application : son 401 ne dit rien de l'association de cet appareil.
  if (isSiteSignInRequired(res)) return kind('signed-out');
  if (res.status === 401) return kind('unpaired');
  if (res.status === 403) {
    if (code === 'PARENT_ONLY') return kind('parent-only');
    if (code === 'NOT_THIS_CHILD') return kind('not-this-child');
    if (code === 'REPAIR_NEEDED') return kind('repair');
  }
  return kind('refused');
}

/** Un délai d'attente pour les requêtes que l'écran attend (« Vérification… ») : un serveur qui accepte la connexion sans répondre ne les retient pas sans fin. */
export function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
}

async function requestSyncStatus(): Promise<SyncStatus> {
  try {
    const res = await fetch('/api/sync/status', { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (!res.ok) {
      // La porte du site refuse : l'état reste inconnu (jamais « association perdue »), et l'Espace Parents dit de se reconnecter.
      noteSiteSignIn(res);
      return OFFLINE_STATUS;
    }
    clearSiteSignIn();
    return withAssociationMemo(parseSyncStatus(await res.json()));
  } catch {
    return OFFLINE_STATUS;
  }
}

let statusInFlight: Promise<SyncStatus> | null = null;

/** État de la synchronisation pour cet appareil ; deux demandes simultanées partagent la même requête. */
export function fetchSyncStatus(): Promise<SyncStatus> {
  if (statusInFlight) return statusInFlight;
  const run = requestSyncStatus();
  statusInFlight = run;
  void run.finally(() => {
    if (statusInFlight === run) statusInFlight = null;
  });
  return run;
}

/** Entrée de la boîte d'arrivée, ou `null` si elle ne respecte pas le contrat. */
export function parseSyncedHomework(raw: unknown): SyncedHomework | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Record<string, unknown>;
  const mission = SlicedHomeworkMissionSchema.safeParse(entry.mission);
  if (!mission.success || !Number.isSafeInteger(entry.seq) || (entry.seq as number) <= 0) return null;
  const receiptToken = parseHomeworkReceiptToken(entry.receiptToken);
  return {
    seq: entry.seq as number,
    postedAtUtc: typeof entry.postedAtUtc === 'string' ? entry.postedAtUtc : '',
    receivedAtUtc: typeof entry.receivedAtUtc === 'string' ? entry.receivedAtUtc : null,
    mission: mission.data,
    ...(receiptToken ? { receiptToken } : {}),
  };
}

export type PairResult = 'ok' | 'wrong-code' | 'signed-out' | 'too-many' | 'disabled' | 'full' | 'too-long' | 'refused' | 'server' | 'offline';

export interface PairOutcome {
  result: PairResult;
  /** Secondes à attendre quand le serveur a limité les essais et le dit. */
  retryAfterS: number | null;
}

/**
 * Associe cet appareil avec le code famille. Appareils partagés : aucun rôle à choisir ; l'appareil reçoit ensuite les prénoms
 * choisis pour lui, et les droits parent viennent de la confirmation parent, pas de l'association.
 */
export async function pairDevice(code: string): Promise<PairOutcome> {
  const outcome = (result: PairResult, retryAfterS: number | null = null): PairOutcome => ({ result, retryAfterS });
  try {
    const res = await fetch('/api/sync/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
      signal: timeoutSignal(15_000),
    });
    if (res.ok) return outcome('ok');
    // Le 401 de la porte du site n'est pas un mauvais code : le code n'a même pas été lu.
    if (noteSiteSignIn(res)) return outcome('signed-out');
    if (res.status === 401) return outcome('wrong-code');
    if (res.status === 409) return outcome('full');
    const refusal = classifyRefusal(res, (await res.json().catch(() => null)) as { status?: unknown } | null);
    if (refusal.kind === 'rate-limited') return outcome('too-many', refusal.retryAfterS);
    if (refusal.kind === 'too-large') return outcome('too-long');
    if (refusal.kind === 'disabled') return outcome('disabled');
    return outcome(refusal.kind === 'server' ? 'server' : 'refused');
  } catch {
    return outcome('offline');
  }
}

/**
 * Pourquoi une action qui demande le code famille depuis un appareil de l'enfant n'a pas eu lieu. Chaque refus du serveur a sa
 * raison : `signed-out` (la porte du site demande de se reconnecter), `unpaired` (association perdue), `refused` (demande refusée),
 * `server` (erreur du serveur), `disabled`, `too-long`
 * (code énorme), `too-many` (essais limités : `retryAfterS` dit combien attendre) ; `offline` seulement si le serveur ne répond pas.
 */
export type CodeGuardedFailure =
  | 'code-required'
  | 'wrong-code'
  | 'too-many'
  | 'too-long'
  | 'repair'
  | 'signed-out'
  | 'unpaired'
  | 'refused'
  | 'server'
  | 'disabled'
  | 'offline';

interface GuardedFailure {
  reason: CodeGuardedFailure;
  retryAfterS?: number;
}

/** Raison d'une demande refusée (ou en erreur), d'après la réponse du serveur. */
function guardedFailure(res: Response, json: { status?: unknown } | null): GuardedFailure {
  noteSiteSignIn(res);
  if (res.status === 401 && json?.status === 'WRONG_CODE') return { reason: 'wrong-code' };
  if (res.status === 403 && json?.status === 'CODE_REQUIRED') return { reason: 'code-required' };
  const refusal = classifyRefusal(res, json);
  switch (refusal.kind) {
    case 'rate-limited':
      return refusal.retryAfterS === null ? { reason: 'too-many' } : { reason: 'too-many', retryAfterS: refusal.retryAfterS };
    case 'too-large':
      return { reason: 'too-long' };
    case 'repair':
      return { reason: 'repair' };
    case 'signed-out':
    case 'unpaired':
    case 'disabled':
    case 'server':
      return { reason: refusal.kind };
    default:
      return { reason: 'refused' };
  }
}

export type SetDeviceChildKeysResult =
  | { ok: true }
  | { ok: false; reason: CodeGuardedFailure | 'unknown-recipient' | 'changed'; retryAfterS?: number };

/**
 * Dit au serveur de quels enfants cet appareil reçoit les devoirs. Sans droits parent (confirmation parent ou compte
 * d'un parent), il faut redonner le code famille.
 */
export async function setDeviceChildKeys(childKeys: string[], code?: string): Promise<SetDeviceChildKeysResult> {
  try {
    const res = await fetch('/api/sync/device', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ childKeys, ...(code ? { code } : {}) }),
      signal: timeoutSignal(15_000),
    });
    if (res.ok) return { ok: true };
    const json = (await res.json().catch(() => null)) as { status?: unknown } | null;
    if (res.status === 400 && json?.status === 'UNKNOWN_RECIPIENT') return { ok: false, reason: 'unknown-recipient' };
    // La liste famille a été effacée ailleurs pendant la demande : les destinataires sont à vérifier.
    if (res.status === 409 && json?.status === 'FAMILY_CHANGED') return { ok: false, reason: 'changed' };
    return { ok: false, ...guardedFailure(res, json) };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

/** Appareil de la famille, vu avec les droits parent (Réglages › Appareils). Plus de rôle : parents et enfants s'en servent. */
export interface SyncDeviceSummary {
  id: string;
  childKeys: string[];
  /** Associé par le compte d'un parent invité (ses droits suivent ce compte). */
  account: boolean;
  /** Associé comme « appareil parent » avant les appareils partagés : il reçoit encore tous les enfants. */
  formerParent: boolean;
  label: string;
  pairedAtUtc: string;
  lastSeenAtUtc: string;
  legacy: boolean;
  /** C'est l'appareil qui affiche la liste. */
  current: boolean;
}

export function parseSyncDevice(raw: unknown): SyncDeviceSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const device = raw as Record<string, unknown>;
  if (typeof device.id !== 'string') return null;
  return {
    id: device.id,
    childKeys: Array.isArray(device.childKeys) ? device.childKeys.filter(isSyncChildKey) : [],
    account: device.account === true,
    // Un serveur d'avant les appareils partagés disait encore `role`.
    formerParent: device.formerParent === true || (device.formerParent === undefined && device.role === 'parent'),
    label: typeof device.label === 'string' && device.label.trim() ? device.label.trim() : 'Appareil',
    pairedAtUtc: typeof device.pairedAtUtc === 'string' ? device.pairedAtUtc : '',
    lastSeenAtUtc: typeof device.lastSeenAtUtc === 'string' ? device.lastSeenAtUtc : '',
    legacy: device.legacy === true,
    current: device.current === true,
  };
}

/** Appareils associés (droits parent seulement), ou `null` si le serveur ne les donne pas. */
export async function fetchSyncDevices(): Promise<SyncDeviceSummary[] | null> {
  try {
    const res = await fetch('/api/sync/devices', { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { devices?: unknown[] };
    return (json.devices ?? []).map(parseSyncDevice).filter((d): d is SyncDeviceSummary => d !== null);
  } catch {
    return null;
  }
}

export type RevokeSyncDeviceResult = { ok: true } | { ok: false; reason: SyncRefusalKind | 'offline'; retryAfterS?: number };

/**
 * Révoque un appareil (droits parent seulement). `ok` s'il ne vaut plus rien, ou ne valait déjà plus rien (404 « introuvable » : la
 * synchronisation éteinte, elle, est un refus). Sinon la raison : `signed-out` (se reconnecter au site), `unpaired` (cet appareil
 * n'est plus associé), `parent-only`,
 * `rate-limited`… ; `offline` seulement si le serveur ne répond pas.
 */
export async function revokeSyncDevice(id: string): Promise<RevokeSyncDeviceResult> {
  try {
    const res = await fetch(`/api/sync/devices?id=${encodeURIComponent(id)}`, { method: 'DELETE', signal: timeoutSignal(15_000) });
    if (res.ok) return { ok: true };
    const json = (await res.json().catch(() => null)) as { status?: unknown } | null;
    if (res.status === 404 && json?.status === 'NOT_FOUND') return { ok: true };
    noteSiteSignIn(res);
    const refusal = classifyRefusal(res, json);
    return { ok: false, reason: refusal.kind, ...(refusal.retryAfterS === null ? {} : { retryAfterS: refusal.retryAfterS }) };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

/** Dissocie cet appareil : son jeton est révoqué sur le serveur et le cookie effacé. */
export async function unpairDevice(): Promise<boolean> {
  try {
    // Un serveur qui accepte la connexion sans répondre ne retient pas « Oui, tout effacer » plus de quelques secondes.
    const ok = (await fetch('/api/sync/pair', { method: 'DELETE', signal: timeoutSignal(8000) })).ok;
    // Dissocié exprès : ce n'est pas une association perdue.
    if (ok) forgetAssociation();
    return ok;
  } catch {
    return false;
  }
}

/** Les derniers devoirs envoyés à cet enfant (vue parent), ou `null` si le serveur ne répond pas. */
export async function fetchRecentSyncedHomework(child: string): Promise<SyncedHomework[] | null> {
  return (await requestSyncedHomeworkBatch(child))?.entries ?? null;
}

/**
 * Dernier numéro que le serveur a attribué (`lastSeq`), tel qu'il le dit dans la liste des envois et dans le flux ;
 * `null` s'il ne le dit pas (ancien serveur) ou si la valeur est étrangère.
 */
export function parseLastSeq(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
}

/**
 * Numéros des envois que le serveur a donnés et que cet appareil ne sait pas lire (un devoir fait par une version plus récente de
 * l'application, un contenu abîmé) : ils ne sont pas rangés, et le parent les verrait « en attente » sans fin si personne ne le
 * disait. `raw` : l'envoi tel qu'il est arrivé.
 */
export function unreadableSeq(raw: unknown): number | null {
  return parseSyncedHomework(raw) ? null : homeworkEntrySeq(raw);
}

function homeworkEntrySeq(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const seq = (raw as { seq?: unknown }).seq;
  return typeof seq === 'number' && Number.isSafeInteger(seq) && seq > 0 ? seq : null;
}

/** Devoirs qui suivent un numéro, avec le dernier numéro que le serveur a attribué. */
export interface SyncedHomeworkBatch {
  entries: SyncedHomework[];
  lastSeq: number | null;
  inboxId?: string;
  /** Numéros reçus mais illisibles (`unreadableSeq`) : à signaler, jamais à ignorer en silence. */
  unreadable: number[];
}

/** Devoirs qui suivent le numéro `since` (rattrapage quand le flux SSE n'est pas disponible), et où en est le serveur. */
export function fetchSyncedHomeworkBatchSince(since: number, child: string, inboxId?: string): Promise<SyncedHomeworkBatch | null> {
  return requestSyncedHomeworkBatch(child, homeworkCursorQuery(since, inboxId));
}

export function fetchSyncedHomeworkForReceipts(child: string): Promise<SyncedHomeworkBatch | null> {
  return requestSyncedHomeworkBatch(child, '&reconcile=1');
}

export function homeworkCursorQuery(since: number, inboxId?: string): string {
  return `&since=${since}${inboxId === undefined ? '' : `&inboxId=${encodeURIComponent(inboxId)}`}`;
}

export function parseHomeworkInboxId(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= 64 ? raw : undefined;
}

async function requestSyncedHomeworkBatch(child: string, query = ''): Promise<SyncedHomeworkBatch | null> {
  try {
    const res = await fetch(`/api/sync/inbox?child=${encodeURIComponent(child)}${query}`, { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { entries?: unknown[]; lastSeq?: unknown; inboxId?: unknown };
    if (!Array.isArray(json.entries)) return null;
    const received = json.entries;
    const inboxId = parseHomeworkInboxId(json.inboxId);
    if (json.inboxId !== undefined && inboxId === undefined) return null;
    const entries: SyncedHomework[] = [];
    const unreadable: number[] = [];
    for (const raw of received) {
      const entry = parseSyncedHomework(raw);
      if (entry) entries.push(entry);
      else {
        const seq = homeworkEntrySeq(raw);
        if (seq !== null) unreadable.push(seq);
      }
    }
    return {
      entries,
      lastSeq: parseLastSeq(json.lastSeq),
      ...(inboxId === undefined ? {} : { inboxId }),
      unreadable,
    };
  } catch {
    return null;
  }
}


/**
 * Accuse réception au serveur. Retourne `true` quand il n'y a plus à y revenir (accusé reçu, ou
 * refus définitif), `false` si le réseau ou le serveur a manqué, ou si la porte du site demande de se
 * reconnecter (son 401 n'a rien de définitif : l'accusé n'a pas été lu) : l'appelant renverra plus tard.
 */
export async function acknowledgeSyncedHomework(seqs: number[], child: string, missions?: HomeworkAcknowledgement[]): Promise<boolean> {
  if (seqs.length === 0) return true;
  try {
    const receivedMissions = missions?.map(({ seq, missionId, receiptToken }) =>
      receiptToken ? { seq, receiptToken } : { seq, missionId });
    const res = await fetch('/api/sync/inbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ child, receivedSeqs: seqs, receivedMissions }),
      signal: timeoutSignal(15_000),
    });
    if (noteSiteSignIn(res) || [408, 425, 429].includes(res.status)) return false;
    if (!res.ok) return res.status >= 400 && res.status < 500;
    const confirmation = await res.json();
    return confirmation?.status === 'OK';
  } catch {
    // Sans accusé, le parent voit « en attente » : honnête, et rien n'est perdu côté enfant.
    return false;
  }
}

/** Enfant de la liste famille, ou `null` s'il ne respecte pas le contrat. */
export function parseSyncFamilyMember(raw: unknown): SyncFamilyMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const member = raw as Record<string, unknown>;
  if (!isSyncChildKey(member.key) || typeof member.name !== 'string' || !member.name.trim()) return null;
  return { key: member.key, name: member.name.trim() };
}

/** Liste famille du serveur, ou `null` s'il ne répond pas (ou si l'appareil n'est pas associé). */
export async function fetchSyncFamily(): Promise<SyncFamilyMember[] | null> {
  try {
    const res = await fetch('/api/sync/family', { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (!res.ok) return null;
    const json = await res.json();
    if (!Array.isArray(json?.members)) return null;
    const members: SyncFamilyMember[] = [];
    for (const raw of json.members) {
      const member = parseSyncFamilyMember(raw);
      // An omitted name could own the default recipient. Never resolve a child against a partial list.
      if (!member) return null;
      members.push(member);
    }
    return members;
  } catch {
    return null;
  }
}

export type AddFamilyMemberResult =
  | { ok: true; member: SyncFamilyMember }
  | { ok: false; reason: 'full' | 'changed' | 'invalid' | CodeGuardedFailure; retryAfterS?: number };

/**
 * Nomme un enfant dans la liste famille (ou retrouve celui qui porte déjà ce prénom).
 * `adoptDefault` : le profil recevait jusqu'ici les devoirs `default` et garde cette clé si elle est libre.
 * Depuis un appareil de l'enfant, le code famille est demandé (`code`).
 */
export async function addSyncFamilyMember(name: string, adoptDefault: boolean, code?: string): Promise<AddFamilyMemberResult> {
  try {
    const res = await fetch('/api/sync/family', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, adoptDefault, ...(code ? { code } : {}) }),
      signal: timeoutSignal(15_000),
    });
    if (res.status === 409) {
      // 409 dit deux choses : la liste est complète, ou la famille a changé pendant la demande (effacée ailleurs au même moment).
      const json = (await res.json().catch(() => null)) as { status?: unknown } | null;
      return { ok: false, reason: json?.status === 'FAMILY_CHANGED' ? 'changed' : 'full' };
    }
    if (res.status === 400) return { ok: false, reason: 'invalid' };
    if (!res.ok) return { ok: false, ...guardedFailure(res, (await res.json().catch(() => null)) as { status?: unknown } | null) };
    const member = parseSyncFamilyMember(((await res.json()) as { member?: unknown }).member);
    return member ? { ok: true, member } : { ok: false, reason: 'server' };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

/**
 * Efface du serveur la liste famille et tous les devoirs envoyés (droits parent seulement), ou
 * `null` si le serveur ne répond pas ou refuse.
 */
export async function clearSyncFamily(): Promise<{ removedMembers: number; removedHomework: number; removedAgentDrafts: number } | null> {
  try {
    const res = await fetch('/api/sync/family', { method: 'DELETE', signal: timeoutSignal(15_000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { removedMembers?: number; removedHomework?: number; removedAgentDrafts?: number };
    return { removedMembers: json.removedMembers ?? 0, removedHomework: json.removedHomework ?? 0, removedAgentDrafts: json.removedAgentDrafts ?? 0 };
  } catch {
    return null;
  }
}

/**
 * Les écrans qui lisent l'état de la synchronisation en même temps (Réglages › Appareils et › Sauvegarde)
 * se tiennent au courant : associer l'appareil dans l'un débloque l'autre, sans recharger la page.
 */
const statusListeners = new Set<(status: SyncStatus) => void>();

/** État de la synchronisation pour cet appareil ; `null` tant que le serveur n'a pas répondu. */
export function useSyncStatus(): { status: SyncStatus | null; refresh: () => Promise<SyncStatus> } {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const refresh = useCallback(async () => {
    const next = await fetchSyncStatus();
    for (const listener of statusListeners) listener(next);
    return next;
  }, []);
  useEffect(() => {
    let alive = true;
    statusListeners.add(setStatus);
    void fetchSyncStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
      statusListeners.delete(setStatus);
    };
  }, []);
  // Un état lu pendant une coupure (« serveur injoignable ») ne reste pas vrai pour toute la vie de la page : au retour du réseau, ou quand
  // l'onglet redevient visible, on le relit. Sans cela, les Réglages et le formulaire de devoir restaient en mode « hors serveur » jusqu'au
  // rechargement, et un devoir que le parent croyait envoyer restait sur l'appareil.
  const unreachable = status !== null && !status.reachable;
  useEffect(() => {
    if (!unreachable) return;
    const retry = () => {
      if (document.visibilityState !== 'hidden') void refresh();
    };
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [unreachable, refresh]);
  return { status, refresh };
}

/**
 * Liste famille quand l'appareil est associé (`active`) : `null` tant qu'elle n'est pas connue,
 * `'offline'` si le serveur ne l'a pas donnée. Sans liste connue, rien ne part vers `default` par défaut.
 */
export function useSyncFamily(active: boolean): {
  members: SyncFamilyMember[] | null | 'offline';
  refresh: () => Promise<SyncFamilyMember[] | null>;
} {
  const [members, setMembers] = useState<SyncFamilyMember[] | null | 'offline'>(null);
  const refresh = useCallback(async () => {
    if (!active) return null;
    const next = await fetchSyncFamily();
    setMembers(next ?? 'offline');
    return next;
  }, [active]);
  useEffect(() => {
    let alive = true;
    setMembers(null);
    if (active) {
      void fetchSyncFamily().then((next) => {
        if (alive) setMembers(next ?? 'offline');
      });
    }
    return () => {
      alive = false;
    };
  }, [active]);
  return { members, refresh };
}
