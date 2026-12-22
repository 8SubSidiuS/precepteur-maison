/**
 * État partagé de l'application installable : service worker (prêt ? mise à jour en attente ?),
 * invite d'installation du navigateur, mode « déjà installé ». Un petit magasin hors React :
 * `beforeinstallprompt` peut partir avant que l'Espace Parents ne soit ouvert, il faut donc le
 * garder dès le chargement de la page.
 *
 * Le service worker n'est enregistré qu'en production (jamais sous `next dev`). Une nouvelle
 * version s'installe en attente : rien ne change pour l'enfant avant son prochain lancement, sauf
 * si la personne qui utilise cet onglet choisit de le mettre à jour.
 */

import { INSTALL_PROMPT_KEY } from '@/app/bootInstall';
import { killMarkerCacheName, swScriptUrl } from './registration';
import { fetchServerBuild } from './serverBuild';

/** Événement non standard de Chrome et Edge. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * `ready` : un worker actif ET sa coquille vérifiée (voir `verifyShell`). `incomplete` : un worker actif, mais le cache ne garde pas
 * toute la coquille (vidé par le navigateur, installation interrompue) ; la réparation est tentée dès qu'il y a du réseau.
 */
export type WorkerStatus = 'pending' | 'unsupported' | 'dev' | 'registering' | 'ready' | 'incomplete' | 'failed' | 'disabled';

export interface PwaSnapshot {
  worker: WorkerStatus;
  /** Un worker attend ou le serveur propose une autre version de la page. */
  updateReady: boolean;
  updateVersion: string | null;
  /** Invite d'installation gardée pour le bouton des réglages (à usage unique). */
  installEvent: BeforeInstallPromptEvent | null;
  /** L'application tourne dans sa propre fenêtre, ou vient d'être installée. */
  installed: boolean;
}

const INITIAL: PwaSnapshot = { worker: 'pending', updateReady: false, updateVersion: null, installEvent: null, installed: false };

let snapshot: PwaSnapshot = INITIAL;
const listeners = new Set<() => void>();

function update(patch: Partial<PwaSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((listener) => listener());
}

export function subscribePwa(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getPwaSnapshot = (): PwaSnapshot => snapshot;
export const getPwaServerSnapshot = (): PwaSnapshot => INITIAL;

/** Le contenu s'affiche déjà comme une application (fenêtre dédiée, sans barre d'adresse). */
export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  // Pas `fullscreen` ni `minimal-ui` : Chrome et Edge les font correspondre en plein écran (F11) dans un onglet ordinaire, ce qui disait
  // « Précepteur est déjà installé » à un navigateur qui ne l'est pas.
  const modes = ['standalone', 'window-controls-overlay'];
  const byMedia = modes.some((mode) => window.matchMedia?.(`(display-mode: ${mode})`).matches);
  return byMedia || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

let registration: ServiceWorkerRegistration | undefined;
let waitingWorker: ServiceWorker | null = null;
let requestedWorker: ServiceWorker | null = null;
let requestExpires = 0;
let requestedUrl: string | null = null;
let serverBuild: string | null = null;
let adoptedBuild: string | null = null;
let started = false;

function versionOf(worker: ServiceWorker | null | undefined): string | null {
  if (!worker?.scriptURL) return null;
  const url = new URL(worker.scriptURL, window.location.origin);
  return url.origin === window.location.origin && url.pathname === '/sw.js' ? url.searchParams.get('v') : null;
}

function syncOffer() {
  const page = process.env.NEXT_PUBLIC_SW_VERSION;
  const controller = navigator.serviceWorker?.controller;
  // controllerchange peut arriver après statechange : conserver le worker dont
  // l’utilisateur vient d’observer l’activation dans une autre fenêtre.
  const waiting = registration?.waiting ?? (waitingWorker?.state === 'activated' ? waitingWorker : null);
  const version = versionOf(waiting);
  const live = serverBuild;
  // Une page chargée fraîchement peut déjà être plus récente que son contrôleur.
  // Un ancien onglet ne doit ni proposer ni réinstaller une version supplantée.
  const active = versionOf(controller);
  // La page peut déjà être à jour tandis que d’autres onglets maintiennent l’ancien worker actif.
  const replacesOldController = live === page && version === page && active && active !== page;
  waitingWorker = controller && waiting && waiting.state !== 'redundant' && (version !== page || replacesOldController) &&
    (!live || live === version) ? waiting : null;
  const offer = live && live !== page ? live
    : waitingWorker ? version
    : active && active === adoptedBuild && active !== page ? active : null;
  const ready = Boolean(offer || waitingWorker);
  if (snapshot.updateReady !== ready || snapshot.updateVersion !== offer) update({ updateReady: ready, updateVersion: offer });
}

/** Seul le geste dans cette fenêtre peut recharger sa page. */
export function applyUpdate(): boolean {
  if (!snapshot.updateReady) return false;
  const worker = waitingWorker;
  if (worker && worker !== navigator.serviceWorker?.controller && worker.state !== 'activated' && worker.state !== 'redundant') {
    try {
      requestedWorker = worker;
      requestedUrl = window.location.href;
      requestExpires = Date.now() + 8000;
      worker.postMessage({ type: 'SKIP_WAITING' });
      return true;
    } catch {
      requestedWorker = null;
    }
  }
  if (worker?.state === 'activated' || (snapshot.updateVersion &&
    (versionOf(navigator.serviceWorker?.controller) === snapshot.updateVersion ||
      snapshot.updateVersion === serverBuild))) {
    window.location.reload();
    return true;
  }
  syncOffer();
  return false;
}

/** Ouvre l'invite d'installation du navigateur. L'événement ne sert qu'une fois. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = snapshot.installEvent;
  if (!event) return 'unavailable';
  update({ installEvent: null });
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    return outcome;
  } catch {
    return 'dismissed';
  }
}

/** Sous `next dev`, un ancien worker de production (même adresse locale) fausserait tout : on l'enlève. */
async function removeStaleWorkers() {
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations
        .filter((registration) => (registration.active ?? registration.waiting ?? registration.installing)?.scriptURL.includes('/sw.js'))
        .map((registration) => registration.unregister())
    );
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('precepteur-')).map((name) => caches.delete(name)));
  } catch {
    // rien à nettoyer ou accès refusé : sans conséquence
  }
}

/** Rapport du worker sur sa coquille (voir `readiness` dans public/sw.js). */
export interface ShellReport {
  ok: boolean;
  missing: string[];
}

/**
 * Pose une question au worker (CHECK_READY, REPAIR) et attend sa réponse par un canal dédié. `null` : pas de réponse à temps, ou un
 * worker qui ne connaît pas la question (une version d'avant) : on ne sait rien, on ne dit rien de plus que « actif ».
 */
export function askWorker(worker: ServiceWorker | null | undefined, type: 'CHECK_READY' | 'REPAIR', timeoutMs: number): Promise<ShellReport | null> {
  if (!worker || typeof worker.postMessage !== 'function' || typeof MessageChannel === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (event: MessageEvent) => {
      window.clearTimeout(timer);
      channel.port1.close();
      const data = event.data as Partial<ShellReport> | null;
      resolve(data && typeof data.ok === 'boolean' ? { ok: data.ok, missing: Array.isArray(data.missing) ? data.missing : [] } : null);
    };
    try {
      worker.postMessage({ type }, [channel.port2]);
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

/** Où en est la vérification de la coquille de chaque worker, dans cette page (une vérification, une seule, par worker). */
const shellState = new WeakMap<object, 'verifying' | 'ok' | 'incomplete'>();

/**
 * « Prêt » ne se dit qu'une fois la coquille vérifiée : le worker regarde que les pages de la coquille et les fichiers qu'elles citent
 * sont bien dans son cache. Sinon la page passe à `incomplete` et, s'il y a du réseau, demande au worker de la compléter, puis revérifie.
 * Un worker qui ne répond pas (une version d'avant ces messages) reste « prêt » : on ne l'accuse pas sans preuve.
 */
export async function verifyShell(worker: ServiceWorker): Promise<void> {
  if (shellState.has(worker)) return;
  shellState.set(worker, 'verifying');
  const first = await askWorker(worker, 'CHECK_READY', 8000);
  if (first === null || first.ok) {
    shellState.set(worker, 'ok');
    update({ worker: 'ready' });
    return;
  }
  shellState.set(worker, 'incomplete');
  update({ worker: 'incomplete' });
  if (!navigator.onLine) return;
  const repaired = await askWorker(worker, 'REPAIR', 90_000);
  if (repaired?.ok) {
    shellState.set(worker, 'ok');
    update({ worker: 'ready' });
  }
}

const watched = new WeakSet<ServiceWorkerRegistration>();

/** Observe aussi une installation déjà en cours lorsque l’onglet revient au premier plan. */
export function watchRegistration(current: ServiceWorkerRegistration) {
  registration = current;
  const sync = () => {
    if (current !== registration) return;
    syncOffer();
    const active = current.active;
    if (!active) {
      update({ worker: 'registering' });
    } else if (typeof active.postMessage !== 'function' || shellState.get(active) === 'ok') {
      update({ worker: 'ready' });
    } else if (shellState.get(active) === 'incomplete') {
      update({ worker: 'incomplete' });
    } else if (!shellState.has(active)) {
      // Actif, mais sa coquille n'est pas encore vérifiée : « préparation en cours » jusqu'à la réponse (quelques millisecondes en général).
      update({ worker: 'registering' });
      void verifyShell(active);
    }
  };
  if (!watched.has(current)) {
    watched.add(current);
    const follow = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', () => {
      if (current !== registration) return;
      sync();
      if (worker.state === 'redundant' && !current.active) update({ worker: 'failed' });
    });
    follow(current.installing);
    follow(current.waiting);
    current.addEventListener('updatefound', () => { follow(current.installing); sync(); });
  }
  sync();
}

/** Signale au worker la page qui vient de s'afficher : il la relit à part et la garde pour le hors-ligne. */
let lastReported = '';
export function reportVisitedPage(): void {
  if (typeof navigator === 'undefined' || !navigator.onLine) return;
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return;
  const url = window.location.pathname + window.location.search;
  if (url === lastReported) return;
  lastReported = url;
  controller.postMessage({ type: 'CACHE_PAGE', url });
}

/**
 * Un enregistrement qui échoue (réseau coupé pendant une nouvelle version, page d'une ancienne version servie hors ligne) alors qu'un worker
 * actif sert déjà l'application : l'application reste prête. « La préparation a échoué » ne se dit que s'il n'y a aucun worker actif.
 */
export async function workerStateAfterFailedRegister(): Promise<'ready' | 'failed'> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.active ? 'ready' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Détecter la version SERVIE, même si cet onglet exécute encore le JS de l’ancien build. */
async function checkServerAndWorker() {
  const workers = navigator.serviceWorker;
  const page = process.env.NEXT_PUBLIC_SW_VERSION;
  const live = await fetchServerBuild();
  serverBuild = live;
  if (live) adoptedBuild = live === versionOf(workers?.controller) ? live : null;
  syncOffer();
  if (!workers || !window.isSecureContext) return;
  try {
    const current = await workers.getRegistration();
    if (current) watchRegistration(current);
    // En cas de perte de connexion, conserver l’inscription existante, même si son URL
    // est plus récente que la page en mémoire.
    const target = live ?? (current ? null : page);
    if (!target || (!live && navigator.onLine === false)) return;
    try {
      if (await caches.has(killMarkerCacheName(target))) {
        update({ worker: 'disabled' });
        return;
      }
    } catch { /* Cache Storage facultatif pour une visite en ligne. */ }
    const newest = current?.installing ?? current?.waiting ?? current?.active;
    if (versionOf(newest) === target) return;
    if (!current?.active) update({ worker: 'registering' });
    watchRegistration(await workers.register(swScriptUrl(target), { scope: '/', updateViaCache: 'none' }));
  } catch {
    update({ worker: await workerStateAfterFailedRegister() });
  }
}

let checking: Promise<void> | null = null;
let recheckAfterFlight = false;
let lastCheck = -Infinity;
let scheduled: number | undefined;
const MIN_CHECK_INTERVAL = 10_000;

export function checkForPwaUpdate(immediate = false): void {
  if (!started || process.env.NODE_ENV !== 'production' || document.visibilityState === 'hidden') return;
  if (checking) {
    // La reconnexion peut survenir avant le rejet d’une requête lancée sur l’ancien réseau.
    recheckAfterFlight ||= immediate;
    return;
  }
  const delay = lastCheck + MIN_CHECK_INTERVAL - Date.now();
  if (delay > 0 && !immediate) {
    // Une navigation juste après le contrôle précédent reste vérifiée, même si l’enfant
    // s'arrête ensuite sur cette page.
    scheduled ??= window.setTimeout(() => { scheduled = undefined; checkForPwaUpdate(); }, delay);
    return;
  }
  window.clearTimeout(scheduled);
  scheduled = undefined;
  lastCheck = Date.now();
  checking = checkServerAndWorker().finally(() => {
    checking = null;
    if (recheckAfterFlight) {
      recheckAfterFlight = false;
      checkForPwaUpdate(true);
    }
  });
}

/** À appeler une fois, au chargement de la page (voir `PwaRuntime`). */
export function startPwaRuntime(): void {
  if (started || typeof window === 'undefined') return;
  started = true;

  update({ installed: isStandaloneDisplay() });
  // L'invite a pu partir AVANT cet appel (le script du <head> l'a rangée, voir `bootInstall.ts`) : on la reprend.
  const early = (window as unknown as Record<string, unknown>)[INSTALL_PROMPT_KEY];
  if (early && typeof (early as BeforeInstallPromptEvent).prompt === 'function') update({ installEvent: early as BeforeInstallPromptEvent });
  window.addEventListener('beforeinstallprompt', (event) => {
    // On garde l'invite pour le bouton des réglages : pas de bandeau du navigateur devant l'enfant.
    event.preventDefault();
    update({ installEvent: event as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => update({ installed: true, installEvent: null }));
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => update({ installed: isStandaloneDisplay() }));

  const workers = navigator.serviceWorker;
  const supported = Boolean(workers && window.isSecureContext);
  if (!supported) update({ worker: 'unsupported' });
  if (process.env.NODE_ENV !== 'production') {
    if (supported) {
      update({ worker: 'dev' });
      void removeStaleWorkers();
    }
    return;
  }

  let controller = workers?.controller;
  workers?.addEventListener('controllerchange', () => {
    const next = workers.controller;
    if (versionOf(controller) === process.env.NEXT_PUBLIC_SW_VERSION || next === waitingWorker) {
      adoptedBuild = versionOf(next);
    }
    controller = next;
    if (next && requestedWorker === next && requestedUrl === window.location.href && Date.now() < requestExpires) {
      requestedWorker = null;
      window.location.reload();
      return;
    }
    requestedWorker = null;
    syncOffer();
    checkForPwaUpdate(true);
  });

  const resume = () => checkForPwaUpdate();
  const reconnect = () => checkForPwaUpdate(true);
  // L’enfant a pu reprendre son travail le temps que le worker s’active.
  const cancelReload = () => { requestedWorker = null; };
  document.addEventListener('input', cancelReload, true);
  window.addEventListener('pagehide', cancelReload);
  window.addEventListener('online', reconnect);
  window.addEventListener('offline', () => {
    serverBuild = null;
    syncOffer();
    checkForPwaUpdate(true);
  });
  window.addEventListener('focus', resume);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', resume);
  window.setInterval(resume, 60_000);
  // Si le démarrage est hors ligne, observer le worker local pendant la vérification réseau.
  if (supported && navigator.onLine === false) {
    void workers.getRegistration().then(current => { if (current) watchRegistration(current); }).catch(() => {});
  }
  checkForPwaUpdate();
}
