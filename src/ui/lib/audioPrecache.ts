'use client';

/**
 * Pré-chargement au repos des voix enregistrées, pour qu'elles marchent aussi hors ligne dès le premier soir.
 *
 * Le service worker ne garde un fichier (`/audio/fr/<clé>.mp3`) qu'à son premier passage (cache d'abord) : une
 * phrase jamais entendue ne serait pas là quand le Wi-Fi coupe. Ici, la page demande les fichiers du manifeste
 * un petit lot à la fois ; chaque demande passe par le worker, qui la garde. Quelques garde-fous, pour ne
 * jamais gêner l'enfant :
 * - seulement en ligne, avec un worker qui contrôle la page (sinon rien ne serait gardé), hors économie de
 *   données, hors connexion très lente ou mobile ;
 * - jamais pendant une lecture : le lot attend la fin ;
 * - au repos du navigateur (`requestIdleCallback`, sinon une minuterie), par lots de quelques fichiers ;
 * - un fichier déjà en cache n'est pas redemandé ; quelques lots de suite sans aucun fichier lu arrêtent le
 *   travail jusqu'au prochain chargement.
 */

import { allRecordedClips, isClipPlaying, preloadAudioManifest } from './audioClips';
import { useMascotBus } from '@/ui/mascotte/contract';

/** Délai avant le premier lot : la page d'abord. */
export const FIRST_DELAY_MS = 8000;
/** Fichiers demandés ensemble. */
export const BATCH_SIZE = 4;
/** Attente quand une lecture est en cours, ou que le worker ne contrôle pas encore la page. */
export const BUSY_RETRY_MS = 3000;
/** Échecs de suite qui arrêtent le travail (réseau coupé, serveur en panne). */
export const MAX_FAILURES = 3;
/** Nombre d'attentes du worker avant d'abandonner (dev, navigateur sans worker). */
const MAX_NO_WORKER_WAITS = 10;

export interface PrecacheEnv {
  /** Le navigateur se sait en ligne. */
  isOnline: () => boolean;
  /** Un service worker contrôle la page : ses demandes sont gardées. */
  hasWorker: () => boolean;
  /** Économie de données ou connexion lente/mobile : on ne télécharge pas des dizaines de Mo en tâche de fond. */
  isMetered: () => boolean;
  /** Une phrase est en train d'être dite. */
  isBusy: () => boolean;
  /** Le fichier est déjà dans un cache du navigateur. */
  isCached: (url: string) => Promise<boolean>;
  /** Demande le fichier (le worker le garde) et le lit en entier. */
  download: (url: string) => Promise<boolean>;
  /** Exécute `task` quand le navigateur est au repos. */
  idle: (task: () => void) => void;
  /** Exécute `task` dans `ms` millisecondes. */
  later: (task: () => void, ms: number) => void;
  /** Liste des fichiers à garder (après chargement du manifeste). */
  clips: () => Promise<string[]>;
}

function defaultEnv(): PrecacheEnv {
  const connection = () =>
    (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; type?: string } }).connection;
  return {
    isOnline: () => typeof navigator !== 'undefined' && navigator.onLine !== false,
    hasWorker: () => typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller),
    isMetered: () => {
      const c = connection();
      return Boolean(c && (c.saveData || c.type === 'cellular' || c.effectiveType === 'slow-2g' || c.effectiveType === '2g'));
    },
    isBusy: () => isClipPlaying() || useMascotBus.getState().speaking,
    isCached: async (url) => {
      try {
        return typeof caches !== 'undefined' && (await caches.match(url)) !== undefined;
      } catch {
        return false;
      }
    },
    download: async (url) => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return false;
        // Lire le corps jusqu'au bout : c'est ce qui laisse le worker finir de le garder.
        await response.arrayBuffer();
        return true;
      } catch {
        return false;
      } finally {
        window.clearTimeout(timeout);
      }
    },
    idle: (task) => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => task(), { timeout: 5000 });
      else window.setTimeout(task, 1200);
    },
    later: (task, ms) => {
      window.setTimeout(task, ms);
    },
    clips: async () => {
      await preloadAudioManifest();
      return allRecordedClips();
    },
  };
}

/** Le pré-chargement est allé jusqu'au bout pour ce chargement de page : inutile de le relancer à chaque écran. */
let finished = false;
let running = false;

/**
 * Lance le pré-chargement (une seule fois par chargement de page). Renvoie la fonction qui l'arrête
 * (démontage de la coque). `overrides` ne sert qu'aux tests.
 */
export function startAudioPrecache(overrides: Partial<PrecacheEnv> = {}): () => void {
  const injected = Object.keys(overrides).length > 0;
  if (!injected && (finished || running)) return () => undefined;
  if (!injected && typeof window === 'undefined') return () => undefined;
  const env: PrecacheEnv = { ...defaultEnv(), ...overrides };
  let cancelled = false;
  let failures = 0;
  let missedClip = false;
  let noWorkerWaits = 0;
  let queue: string[] = [];
  if (!injected) running = true;

  const stop = (complete: boolean) => {
    if (!injected) {
      running = false;
      if (complete) finished = true;
    }
  };

  const keep = async (url: string): Promise<boolean> => (await env.isCached(url)) || env.download(url);

  const step = () => {
    if (cancelled) return;
    // Hors ligne ou connexion à ménager : on s'arrête là, le prochain chargement reprendra où le cache en est.
    if (!env.isOnline() || env.isMetered()) return stop(false);
    if (!env.hasWorker()) {
      noWorkerWaits += 1;
      if (noWorkerWaits > MAX_NO_WORKER_WAITS) return stop(false);
      return env.later(step, BUSY_RETRY_MS);
    }
    // Jamais pendant une lecture : on repasse un peu plus tard.
    if (env.isBusy()) return env.later(step, BUSY_RETRY_MS);
    const batch = queue.splice(0, BATCH_SIZE);
    if (batch.length === 0) return stop(!missedClip);
    void Promise.all(batch.map(keep)).then((results) => {
      if (cancelled) return;
      if (!results.every(Boolean)) missedClip = true;
      // Un fichier absent (404) ne doit pas tout arrêter : seul un lot où RIEN n'a pu être lu compte comme un échec.
      failures = results.some(Boolean) ? 0 : failures + 1;
      if (failures >= MAX_FAILURES) return stop(false);
      env.idle(step);
    });
  };

  void env.clips().then((urls) => {
    if (cancelled) return;
    queue = urls.slice();
    if (queue.length === 0) return stop(false);
    env.later(() => env.idle(step), injected ? 0 : FIRST_DELAY_MS);
  });

  return () => {
    cancelled = true;
    stop(false);
  };
}

/** Pour les tests : le prochain démarrage repart de zéro. */
export function resetAudioPrecache(): void {
  finished = false;
  running = false;
}
