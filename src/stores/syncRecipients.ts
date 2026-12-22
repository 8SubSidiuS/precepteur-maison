'use client';

/**
 * Destinataire des devoirs synchronisés pour chaque profil de cet appareil (Tome 6 §1, multi-enfants).
 *
 * Le serveur range les devoirs par clé d'enfant. L'identifiant d'un profil est tiré au hasard sur
 * chaque appareil : il ne peut pas servir de clé. Chaque profil retient donc la clé de « son »
 * prénom dans la liste famille du serveur, choisie au moment d'associer l'appareil (Réglages,
 * « Appareils »). Règles (`resolveSyncChildKey`) :
 * - un choix du parent (clé, ou « aucun ») se suffit ;
 * - sinon la liste famille tranche : le prénom du profil s'il y figure (retenu ensuite) ; à défaut,
 *   `default` si le profil est seul sur l'appareil ou l'était avant l'arrivée d'un autre enfant
 *   (famille à un seul enfant, appareils associés avant la liste), à moins que `default` porte déjà
 *   le prénom d'un autre enfant ; rien sinon. Un nouveau profil ne rattrape donc jamais les devoirs
 *   d'un frère ou d'une sœur ;
 * - le profil de démonstration ne reçoit rien et ne compte pas.
 */

import { useMemo } from 'react';
import { useFamilyStore, type ChildProfileEntry } from './useFamilyStore';
import { useProfileStore } from './useProfileStore';

/** Clé d'une famille à un seul enfant et des appareils associés avant la liste famille. */
export const DEFAULT_SYNC_CHILD_KEY = 'default';

/** Même format que le serveur (`parseChildKey`) : une clé invalide n'est jamais envoyée. */
export function isSyncChildKey(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-z0-9-]{1,40}$/.test(raw);
}

/** « Léa », « lea » et « LÉA » désignent le même enfant (comme côté serveur). */
export function sameChildName(a: string, b: string): boolean {
  const norm = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return norm(a) !== '' && norm(a) === norm(b);
}

/** Enfant de la liste famille du serveur (prénom → clé partagée par ses appareils). */
export interface SyncFamilyMemberLike {
  key: string;
  name: string;
}

/** Ce que l'appareil sait d'un profil pour la synchronisation. */
export interface SyncLink {
  profileId: string;
  /** Choix du parent : clé, `null` (aucun) ou `undefined` (pas encore choisi). */
  chosen: string | null | undefined;
  /** Seul profil d'enfant de l'appareil, ou l'était quand un autre enfant est arrivé (`default` hérité). */
  heirOfDefault: boolean;
}

/** Profil d'enfant réel de l'appareil, ou `null` (inconnu, démonstration). */
export function syncLinkOf(profiles: readonly ChildProfileEntry[], profileId: string | null): SyncLink | null {
  const entry = profiles.find((p) => p.id === profileId);
  if (!entry || entry.demo) return null;
  const sole = profiles.filter((p) => !p.demo).length === 1;
  return { profileId: entry.id, chosen: entry.syncChildKey, heirOfDefault: sole || entry.syncLegacyDefault === true };
}

/** A pending response can settle between a change of recipient and React's effect cleanup. */
export function isCurrentSyncLink(link: SyncLink, childName: string): boolean {
  const family = useFamilyStore.getState();
  const current = syncLinkOf(family.profiles, family.activeProfileId);
  return current?.profileId === link.profileId && current.chosen === link.chosen &&
    current.heirOfDefault === link.heirOfDefault && useProfileStore.getState().childName === childName;
}

/** Clé décidée par le seul choix du parent ; `undefined` : la liste famille doit trancher. */
export function firmSyncChildKey(link: SyncLink): string | null | undefined {
  if (link.chosen === undefined) return undefined;
  return isSyncChildKey(link.chosen) ? link.chosen : null;
}

/** Clé dont ce profil reçoit les devoirs, d'après la liste famille du serveur ; `null` : aucune. */
export function resolveSyncChildKey(
  link: SyncLink,
  childName: string,
  members: readonly SyncFamilyMemberLike[]
): string | null {
  const firm = firmSyncChildKey(link);
  if (firm !== undefined) return firm;
  const sameName = members.find((m) => sameChildName(m.name, childName));
  if (sameName) return sameName.key;
  // `default` porte le prénom d'un autre enfant : ce profil ne doit pas recevoir ses devoirs.
  if (!link.heirOfDefault || members.some((m) => m.key === DEFAULT_SYNC_CHILD_KEY)) return null;
  return DEFAULT_SYNC_CHILD_KEY;
}

/** Choix du parent pour un profil de cet appareil : clé d'un enfant de la liste famille, ou `null`. */
export function setProfileSyncRecipient(profileId: string, key: string | null): void {
  if (key !== null && !isSyncChildKey(key)) return;
  useFamilyStore.getState().patchProfileSync(profileId, { syncChildKey: key });
}

/**
 * Comme `resolveSyncChildKey`, et retient le prénom retrouvé dans la liste famille comme s'il avait
 * été choisi (`retained`) : le profil le garde ensuite, même si son prénom change. Appelé par le
 * pont de réception, qui se reconnecte alors sur ce choix.
 */
export function settleSyncChildKey(
  link: SyncLink,
  childName: string,
  members: readonly SyncFamilyMemberLike[]
): { key: string | null; retained: boolean } {
  const key = resolveSyncChildKey(link, childName, members);
  const retained =
    link.chosen === undefined && key !== null && members.some((m) => m.key === key && sameChildName(m.name, childName));
  if (retained) setProfileSyncRecipient(link.profileId, key);
  return { key, retained };
}

/**
 * Avant d'ajouter un enfant : celui qui recevait seul les devoirs `default` les garde (tant que la
 * liste famille ne les donne pas à un autre prénom). Le nouveau profil, lui, ne reçoit rien tant
 * qu'un parent n'a pas choisi son prénom ou que la liste famille ne le connaît pas.
 */
export function keepSoleProfileOnDefault(): void {
  const { profiles, patchProfileSync } = useFamilyStore.getState();
  const real = profiles.filter((p) => !p.demo);
  if (real.length === 1 && real[0].syncChildKey === undefined) patchProfileSync(real[0].id, { syncLegacyDefault: true });
}

/** Lien de l'enfant actif (stable tant qu'il ne change pas) : le pont se reconnecte quand il change. */
export function useActiveSyncLink(): SyncLink | null {
  const profileId = useFamilyStore((s) => syncLinkOf(s.profiles, s.activeProfileId)?.profileId ?? null);
  const chosen = useFamilyStore((s) => syncLinkOf(s.profiles, s.activeProfileId)?.chosen);
  const heirOfDefault = useFamilyStore((s) => syncLinkOf(s.profiles, s.activeProfileId)?.heirOfDefault ?? false);
  return useMemo(() => (profileId ? { profileId, chosen, heirOfDefault } : null), [profileId, chosen, heirOfDefault]);
}

/* ---------- Ce que le serveur permet à cet appareil (Tome 10 §4.5) ---------- */

/** Droits de l'appareil, tels que les donne le statut de synchronisation. */
export interface SyncDeviceRights {
  /** Appareil associé à la famille. */
  paired: boolean;
  /** Enfants dont l'appareil reçoit les devoirs. */
  childKeys: readonly string[];
  /** Ancienne association : la clé sera celle de la première écoute. */
  awaitingFirstKey: boolean;
}

/**
 * Le serveur laissera-t-il cet appareil écouter les devoirs de `key` ? Seulement pour ses clés : un
 * appareil n'a pas de rôle, et ce qu'il reçoit ne dépend pas d'une confirmation parent ouverte (ou
 * expirée) sur ce navigateur. Un appareil associé autrefois comme appareil d'un parent reçoit encore
 * tous les enfants : le serveur le dit dans ses clés. Sinon on n'écoute rien : mieux vaut un devoir
 * en attente qu'un refus répété du serveur.
 */
export function deviceMayReceive(rights: SyncDeviceRights, key: string): boolean {
  return rights.childKeys.includes(key) || (rights.paired && rights.awaitingFirstKey);
}

/** Clés reçues par les profils de l'appareil (les valeurs qui ne sont pas des clés sont ignorées), triées. */
export function receivingKeys(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.filter(isSyncChildKey))].sort();
}

/** Mêmes clés, dans n'importe quel ordre. */
export function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  const left = receivingKeys(a);
  const right = receivingKeys(b);
  return left.length === right.length && left.every((key, index) => key === right[index]);
}
