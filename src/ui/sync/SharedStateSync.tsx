'use client';

import { useEffect } from 'react';
import { BACKUP_KEYS } from '@/stores/backupFormat';
import { childStoreHandles, type ChildScopedStoreHandle } from '@/stores/childStorage';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { isApplyingSharedState, syncSharedState, type SharedSyncOutcome } from './sharedState';
import { noteSharedSyncOutcome, onSharedSyncRetry } from './sharedSyncReport';

/** Après un changement de l'enfant : le temps qu'une série de gestes se termine avant d'envoyer. */
const QUIET_MS = 3_000;
/** Ce que les autres appareils ont fait arrive au plus tard dans ce délai, tant que la page est visible. */
const POLL_MS = 30_000;
/** L'enfant changeait quelque chose pendant l'échange : on recommence peu après. */
const RETRY_MS = 1_500;
/**
 * Rien à partager ici (refus, aucun enfant suivi, autre enfant, stockage plein) : on ne redemande qu'après ce délai, sauf si un parent
 * demande un nouvel essai (Réglages › Appareils de la famille).
 */
const QUIET_AFTER_REFUSAL_MS = 5 * 60_000;

const STOP: ReadonlySet<SharedSyncOutcome> = new Set(['disabled', 'outdated']);
const BACK_OFF: ReadonlySet<SharedSyncOutcome> = new Set(['refused', 'no-child', 'other-child', 'storage', 'no-safety-copy', 'unavailable']);

/**
 * Garde l'état de l'enfant suivi identique sur tous les appareils de la famille (`sharedState.ts`) : au choix de l'enfant, après
 * chacun de ses changements (une fois le calme revenu), toutes les 30 secondes tant que la page est visible, au retour du réseau
 * ou de la page, et une dernière fois quand la page passe en arrière-plan. Rien pour la démonstration.
 *
 * Chaque résultat est noté pour le profil (`sharedSyncReport.ts`) : ce qui bloque le partage est dit aux parents dans Réglages ›
 * Appareils de la famille (`SharedStateNotice`), d'où ils peuvent demander un nouvel essai tout de suite. Rien côté enfant.
 */
export function SharedStateSync() {
  const profileId = useFamilyStore((s) => s.activeProfileId);
  const demo = useFamilyStore((s) => s.profiles.find((p) => p.id === s.activeProfileId)?.demo === true);
  const recipient = useFamilyStore((s) => s.profiles.find((p) => p.id === s.activeProfileId)?.syncChildKey);
  const hydrated = useStoresHydrated();

  useEffect(() => {
    if (!hydrated || !profileId || demo) return;
    const controller = new AbortController();
    let timer: number | undefined;
    // Installation sans synchronisation, ou serveur écrit par une version plus récente : plus rien jusqu'au prochain chargement.
    let stopped = false;
    let quietUntil = 0;
    // Les magasins d'un enfant se créent au fil des pages (carnet, outils…) : chacun de ceux qui se partagent est écouté dès qu'il
    // existe. Les autres (ce qui reste sur l'appareil) ne déclenchent rien.
    const listened = new Map<ChildScopedStoreHandle, () => void>();
    const listen = () => {
      for (const handle of childStoreHandles()) {
        if (BACKUP_KEYS.includes(handle.name) && !listened.has(handle)) listened.set(handle, handle.subscribe(changed));
      }
    };

    const run = async (evenHidden = false) => {
      window.clearTimeout(timer);
      timer = undefined;
      listen();
      if (stopped || controller.signal.aborted || (!evenHidden && document.hidden) || Date.now() < quietUntil) return;
      const outcome = await syncSharedState(profileId, undefined, controller.signal);
      if (controller.signal.aborted) return;
      noteSharedSyncOutcome(profileId, outcome);
      if (STOP.has(outcome)) stopped = true;
      else if (BACK_OFF.has(outcome)) quietUntil = Date.now() + QUIET_AFTER_REFUSAL_MS;
      else if (outcome === 'local-changed' || outcome === 'busy') schedule(RETRY_MS);
    };
    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), ms);
    };
    function changed() {
      if (!isApplyingSharedState()) schedule(QUIET_MS);
    }
    const visibility = () => {
      // En arrière-plan, un changement en attente part tout de suite : la page peut ne jamais revenir.
      if (document.hidden) {
        if (timer !== undefined) void run(true);
      } else void run();
    };
    const online = () => void run();
    // Un parent a levé ce qui bloquait (prénom corrigé, place libérée…) et demande un nouvel essai : le silence qui suit un blocage
    // n'a plus lieu d'être. Une version plus récente ailleurs ne se lève qu'en rechargeant la page : rien ici.
    const stopRetries = onSharedSyncRetry(profileId, () => {
      quietUntil = 0;
      void run();
    });

    void run();
    const interval = window.setInterval(() => void run(), POLL_MS);
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', visibility);
    return () => {
      controller.abort();
      // Un changement encore en attente part quand même (autre enfant choisi, page quittée) : il ne dépend que du disque.
      if (timer !== undefined && !stopped && Date.now() >= quietUntil) {
        void syncSharedState(profileId).then((outcome) => noteSharedSyncOutcome(profileId, outcome));
      }
      stopRetries();
      window.clearTimeout(timer);
      window.clearInterval(interval);
      for (const stop of listened.values()) stop();
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', visibility);
    };
  }, [hydrated, profileId, demo, recipient]);

  return null;
}
