'use client';

/**
 * Le dernier résultat de la synchronisation de l'état partagé, par profil : `SharedStateSync` le note après chaque échange,
 * Réglages › Appareils de la famille le dit aux parents (`SharedStateNotice`), jamais à l'enfant. En mémoire seulement : il décrit
 * cette visite, et le prochain échange le refait.
 *
 * Un blocage reste affiché tant qu'un échange n'a pas abouti autrement : un serveur injoignable, un échange déjà en cours ailleurs ou
 * un changement de l'enfant pendant l'échange ne disent rien de neuf. « Réessayer maintenant » demande à `SharedStateSync` un échange
 * tout de suite, sans attendre la fin des 5 minutes de silence qui suivent un blocage.
 */

import { create } from 'zustand';
import type { SharedSyncOutcome } from './sharedState';

/** Ce qui empêche le partage de l'état de l'enfant, et que seul un parent peut lever ou constater. */
export type SharedSyncBlock = 'other-child' | 'storage' | 'no-safety-copy' | 'unavailable' | 'refused' | 'outdated';

const BLOCKS: ReadonlySet<SharedSyncOutcome> = new Set<SharedSyncBlock>([
  'other-child', 'storage', 'no-safety-copy', 'unavailable', 'refused', 'outdated',
]);
/** Rien d'acquis : le blocage d'avant, s'il y en a un, reste. */
const UNSETTLED: ReadonlySet<SharedSyncOutcome> = new Set<SharedSyncOutcome>(['busy', 'local-changed', 'offline']);

export function isSharedSyncBlock(outcome: SharedSyncOutcome): outcome is SharedSyncBlock {
  return BLOCKS.has(outcome);
}

/** L'échange n'a rien établi (serveur injoignable, échange en cours, enfant en train de changer quelque chose). */
export function isUnsettledOutcome(outcome: SharedSyncOutcome): boolean {
  return UNSETTLED.has(outcome);
}

export interface SharedSyncReport {
  /** Le dernier résultat, quel qu'il soit. */
  last: SharedSyncOutcome;
  syncedAt?: number;
  /** Son rang parmi tous les résultats notés (croissant) : ce qui est arrivé après une demande de nouvel essai. */
  seq: number;
  /** Le blocage en cours, ou `null` : partagé, profil qui ne suit aucun enfant de la famille, synchronisation éteinte. */
  block: SharedSyncBlock | null;
}

interface ReportState {
  reports: Readonly<Record<string, SharedSyncReport>>;
  /** Dernière demande d'un nouvel essai : pour quel profil, et son rang (chaque demande en est une nouvelle). */
  retry: { profileId: string; n: number } | null;
}

const useReports = create<ReportState>(() => ({ reports: {}, retry: null }));
let noted = 0;

/** Note ce qu'a donné un échange pour ce profil. */
export function noteSharedSyncOutcome(profileId: string, outcome: SharedSyncOutcome): void {
  const before = useReports.getState().reports[profileId];
  const block = isSharedSyncBlock(outcome) ? outcome : isUnsettledOutcome(outcome) ? (before?.block ?? null) : null;
  noted += 1;
  const syncedAt = outcome === 'synced' ? Date.now() :
    outcome === 'no-child' || outcome === 'disabled' || outcome === 'other-child' ? undefined : before?.syncedAt;
  const report: SharedSyncReport = { last: outcome, seq: noted, block, ...(syncedAt && {syncedAt}) };
  useReports.setState((state) => ({ reports: { ...state.reports, [profileId]: report } }));
}

/** Le dernier résultat noté pour ce profil, ou `null`. */
export function readSharedSyncReport(profileId: string): SharedSyncReport | null {
  return useReports.getState().reports[profileId] ?? null;
}

/** Le dernier résultat noté pour ce profil, ou `null` (relu à chaque nouveau résultat). */
export function useSharedSyncReport(profileId: string | null): SharedSyncReport | null {
  return useReports((state) => (profileId ? (state.reports[profileId] ?? null) : null));
}

/** Un parent demande un nouvel échange pour ce profil, tout de suite. */
export function askSharedSyncRetry(profileId: string): void {
  useReports.setState((state) => ({ retry: { profileId, n: (state.retry?.n ?? 0) + 1 } }));
}

/** Appelle `run` à chaque nouvelle demande d'échange pour ce profil ; renvoie de quoi cesser d'écouter. */
export function onSharedSyncRetry(profileId: string, run: () => void): () => void {
  return useReports.subscribe((state, previous) => {
    if (state.retry && state.retry !== previous.retry && state.retry.profileId === profileId) run();
  });
}

/** Tout oublier (tests). */
export function forgetSharedSyncReports(): void {
  useReports.setState({ reports: {}, retry: null });
}
