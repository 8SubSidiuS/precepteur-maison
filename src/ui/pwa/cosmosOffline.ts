/**
 * Client léger pour le cycle de vie hors ligne de l'Observatoire cosmique.
 * Interroge le service worker actif (`CHECK_COSMOS_READY`, `INSTALL_COSMOS_KERNEL`,
 * `REPAIR_COSMOS`, `CHECK_COSMOS_PACK`, `INSTALL_COSMOS_PACK`) sans modifier le voyant
 * général de la coquille (`SHELL_PAGES = ['/hors-ligne', '/']`).
 */

export const COSMOS_LUNATION_LESSON_ID = 'lunation-core';
export const COSMOS_ECLIPSES_PACK_ID = 'eclipses-j2';
export const COSMOS_LIVE_MANIFEST_URL = '/cosmos/build-manifest.json?live=1';

const SHA256_RE = /^[0-9a-f]{64}$/;

export interface CosmosLessonReadiness {
  readonly ok: boolean;
  readonly reason?: string | null;
  readonly previousUsable?: boolean;
  readonly committedFingerprint?: string | null;
  readonly expectedFingerprint?: string | null;
  readonly lessonId: string;
  readonly version: string | null;
  readonly datasetVersion: string | null;
  readonly buildId: string | null;
  readonly manifestFingerprint: string | null;
  readonly missing: readonly string[];
  readonly invalid: readonly string[];
  readonly optionalCached: readonly string[];
  readonly error?: string;
}

export interface CosmosPackReadiness {
  readonly ok: boolean;
  readonly packId: string;
  readonly version: string | null;
  readonly datasetVersion?: string | null;
  readonly packFingerprint?: string | null;
  readonly manifestFingerprint?: string | null;
  readonly expectedFingerprint?: string | null;
  readonly reason?: string | null;
  readonly previousUsable?: boolean;
  readonly missing: readonly string[];
  readonly invalid?: readonly string[];
  readonly error?: string;
}

export interface ActiveServerCosmosManifest {
  readonly buildId: string;
  readonly manifestFingerprint: string;
}

export type CosmosSwMessage =
  | { readonly type: 'CHECK_COSMOS_READY'; readonly lessonId?: string; readonly expectedManifestFingerprint?: string }
  | { readonly type: 'INSTALL_COSMOS_KERNEL'; readonly lessonId?: string; readonly expectedManifestFingerprint?: string }
  | { readonly type: 'REPAIR_COSMOS'; readonly lessonId?: string; readonly expectedManifestFingerprint?: string }
  | {
      readonly type: 'CHECK_COSMOS_PACK';
      readonly packId: string;
      readonly requiredUrls?: readonly string[];
      readonly expectedManifestFingerprint?: string;
    }
  | {
      readonly type: 'INSTALL_COSMOS_PACK';
      readonly packId: string;
      readonly expectedManifestFingerprint?: string;
    };

/**
 * Envoie un message de contrôle au service worker via `MessageChannel` avec délai de garde.
 * Retourne `null` si aucun worker actif ne répond ou si l'environnement ne supporte pas le canal.
 */
export function askCosmosWorker<T>(
  worker: ServiceWorker | null | undefined,
  message: CosmosSwMessage,
  timeoutMs: number
): Promise<T | null> {
  if (!worker || typeof worker.postMessage !== 'function' || typeof MessageChannel === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = globalThis.setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (event: MessageEvent) => {
      globalThis.clearTimeout(timer);
      channel.port1.close();
      resolve((event.data as T) ?? null);
    };
    try {
      worker.postMessage(message, [channel.port2]);
    } catch {
      globalThis.clearTimeout(timer);
      channel.port1.close();
      resolve(null);
    }
  });
}

export async function resolveActiveCosmosWorker(): Promise<ServiceWorker | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  try {
    const registration = await navigator.serviceWorker.getRegistration?.();
    return registration?.active ?? null;
  } catch {
    return null;
  }
}

/**
 * Lit l'empreinte `manifestFingerprint` de l'artefact réellement servi en ligne (`?live=1`, hors cache SW).
 * Retourne `null` hors ligne, en cas de panne réseau ou si aucun manifeste valide n'est servi.
 */
export async function fetchActiveServerManifestFingerprint(
  timeoutMs: number = 5000
): Promise<ActiveServerCosmosManifest | null> {
  if (typeof fetch !== 'function') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(COSMOS_LIVE_MANIFEST_URL, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'X-Cosmos-Live-Check': '1' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!resp.ok) return null;
    const doc = (await resp.json()) as {
      schemaVersion?: unknown;
      buildId?: unknown;
      manifestFingerprint?: unknown;
    } | null;
    if (
      !doc ||
      doc.schemaVersion !== 'cosmos-build-manifest/1.0' ||
      typeof doc.buildId !== 'string' ||
      !doc.buildId ||
      typeof doc.manifestFingerprint !== 'string' ||
      !SHA256_RE.test(doc.manifestFingerprint)
    ) {
      return null;
    }
    return { buildId: doc.buildId, manifestFingerprint: doc.manifestFingerprint };
  } catch {
    return null;
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

/** Vérifie que le noyau complet et intègre d'une leçon de l'Observatoire est prêt hors ligne. */
export async function checkCosmosLessonReady(
  lessonId: string = COSMOS_LUNATION_LESSON_ID,
  timeoutMs: number = 8000,
  expectedManifestFingerprint?: string
): Promise<CosmosLessonReadiness | null> {
  const worker = await resolveActiveCosmosWorker();
  return askCosmosWorker<CosmosLessonReadiness>(
    worker,
    {
      type: 'CHECK_COSMOS_READY',
      lessonId,
      ...(expectedManifestFingerprint ? { expectedManifestFingerprint } : {}),
    },
    timeoutMs
  );
}

/**
 * Vérifie la disponibilité hors ligne de la leçon en confrontant, lorsque le réseau est disponible,
 * le cache du service worker à l'empreinte `manifestFingerprint` réellement servie par l'artefact actif.
 */
export async function checkCosmosOfflineReadiness(
  lessonId: string = COSMOS_LUNATION_LESSON_ID,
  timeoutMs: number = 8000
): Promise<CosmosLessonReadiness | null> {
  const live = await fetchActiveServerManifestFingerprint(Math.min(timeoutMs, 5000));
  return checkCosmosLessonReady(lessonId, timeoutMs, live?.manifestFingerprint);
}

/** Demande au service worker d'installer ou réparer le noyau de la leçon, puis renvoie le bilan vérifié. */
export async function repairCosmosLesson(
  lessonId: string = COSMOS_LUNATION_LESSON_ID,
  timeoutMs: number = 60_000,
  expectedManifestFingerprint?: string
): Promise<CosmosLessonReadiness | null> {
  const worker = await resolveActiveCosmosWorker();
  const fp =
    expectedManifestFingerprint ??
    (await fetchActiveServerManifestFingerprint(Math.min(timeoutMs, 5000)))?.manifestFingerprint;
  return askCosmosWorker<CosmosLessonReadiness>(
    worker,
    {
      type: 'REPAIR_COSMOS',
      lessonId,
      ...(fp ? { expectedManifestFingerprint: fp } : {}),
    },
    timeoutMs
  );
}

/** Alias explicite pour la relance hors ligne depuis Hors-piste ou l'Observatoire. */
export const repairCosmosOffline = repairCosmosLesson;

/** Installe explicitement le noyau de la leçon via le service worker actif. */
export async function installCosmosLesson(
  lessonId: string = COSMOS_LUNATION_LESSON_ID,
  timeoutMs: number = 60_000,
  expectedManifestFingerprint?: string
): Promise<CosmosLessonReadiness | null> {
  const worker = await resolveActiveCosmosWorker();
  const fp =
    expectedManifestFingerprint ??
    (await fetchActiveServerManifestFingerprint(Math.min(timeoutMs, 5000)))?.manifestFingerprint;
  return askCosmosWorker<CosmosLessonReadiness>(
    worker,
    {
      type: 'INSTALL_COSMOS_KERNEL',
      lessonId,
      ...(fp ? { expectedManifestFingerprint: fp } : {}),
    },
    timeoutMs
  );
}

/**
 * Vérifie si un pack scientifique déclaré dans le manifeste (ex. `eclipses-j2`) ou un jeu d'URLs
 * facultatives versionnées est entièrement présent et vérifié hors ligne pour cette version.
 */
export async function checkCosmosPackReady(
  packId: string = COSMOS_ECLIPSES_PACK_ID,
  requiredUrls?: readonly string[],
  timeoutMs: number = 8000,
  expectedManifestFingerprint?: string
): Promise<CosmosPackReadiness | null> {
  const worker = await resolveActiveCosmosWorker();
  return askCosmosWorker<CosmosPackReadiness>(
    worker,
    {
      type: 'CHECK_COSMOS_PACK',
      packId,
      ...(requiredUrls ? { requiredUrls } : {}),
      ...(expectedManifestFingerprint ? { expectedManifestFingerprint } : {}),
    },
    timeoutMs
  );
}

/**
 * Vérifie la disponibilité hors ligne d'un pack scientifique en confrontant, en ligne,
 * le cache du service worker à l'empreinte `manifestFingerprint` réellement servie par le serveur.
 */
export async function checkCosmosPackOfflineReadiness(
  packId: string = COSMOS_ECLIPSES_PACK_ID,
  timeoutMs: number = 8000
): Promise<CosmosPackReadiness | null> {
  const live = await fetchActiveServerManifestFingerprint(Math.min(timeoutMs, 5000));
  return checkCosmosPackReady(packId, undefined, timeoutMs, live?.manifestFingerprint);
}

/**
 * Télécharge, vérifie (taille, SHA-256, format JSON/schéma) et installe atomiquement un pack
 * scientifique optionnel (ex. `eclipses-j2`) sans jamais perturber `lunation-core`.
 */
export async function installCosmosPack(
  packId: string = COSMOS_ECLIPSES_PACK_ID,
  timeoutMs: number = 60_000,
  expectedManifestFingerprint?: string
): Promise<CosmosPackReadiness | null> {
  const worker = await resolveActiveCosmosWorker();
  const fp =
    expectedManifestFingerprint ??
    (await fetchActiveServerManifestFingerprint(Math.min(timeoutMs, 5000)))?.manifestFingerprint;
  return askCosmosWorker<CosmosPackReadiness>(
    worker,
    {
      type: 'INSTALL_COSMOS_PACK',
      packId,
      ...(fp ? { expectedManifestFingerprint: fp } : {}),
    },
    timeoutMs
  );
}

/**
 * Construit une URL versionnée pour une ressource facultative de l'Observatoire cosmique
 * (ex. texture ou jeu secondaire chargé à la demande) afin d'éviter tout mélange entre versions.
 */
export function versionedCosmosAssetUrl(assetPath: string, version: string): string {
  const normalized = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  const cleanVersion = version.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  if (!cleanVersion) return normalized;
  const separator = normalized.includes('?') ? '&' : '?';
  return `${normalized}${separator}v=${encodeURIComponent(cleanVersion)}`;
}

export type CosmosOfflineActivity = 'lunation' | 'eclipses';

/** Les deux ateliers partagent la page et les scripts du noyau vérifié. */
export async function checkCosmosActivityReady(
  activity: CosmosOfflineActivity
): Promise<CosmosLessonReadiness | CosmosPackReadiness | null> {
  const live = await fetchActiveServerManifestFingerprint();
  const lesson = await checkCosmosLessonReady(COSMOS_LUNATION_LESSON_ID, 8000, live?.manifestFingerprint);
  if (activity === 'lunation' || !lesson?.ok) return lesson;
  return checkCosmosPackReady(COSMOS_ECLIPSES_PACK_ID, undefined, 8000, lesson.manifestFingerprint ?? undefined);
}

export async function prepareCosmosActivity(
  activity: CosmosOfflineActivity
): Promise<CosmosLessonReadiness | CosmosPackReadiness | null> {
  const live = await fetchActiveServerManifestFingerprint();
  if (activity === 'lunation') return repairCosmosLesson(COSMOS_LUNATION_LESSON_ID, 60_000, live?.manifestFingerprint);
  const existing = await checkCosmosLessonReady(COSMOS_LUNATION_LESSON_ID, 8000, live?.manifestFingerprint);
  const lesson = existing?.ok
    ? existing
    : await repairCosmosLesson(COSMOS_LUNATION_LESSON_ID, 60_000, live?.manifestFingerprint);
  if (!lesson?.ok) return lesson;
  return installCosmosPack(COSMOS_ECLIPSES_PACK_ID, 60_000, lesson.manifestFingerprint ?? undefined);
}
