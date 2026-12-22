/**
 * Stockage par enfant : chaque store persisté d'un enfant (profil d'affichage, progression, leçons,
 * astuces, Hors-Piste) lit et écrit sous `<clé>@<profil actif>`. Changer de profil = réinitialiser ces
 * stores puis les relire (voir `activateProfile` dans `profiles.ts`) : aucune donnée ne passe d'un
 * enfant à l'autre, même en mémoire.
 */

import type { Mutate, StoreApi, UseBoundStore } from 'zustand';
import { createJSONStorage, type PersistStorage, type StateStorage } from 'zustand/middleware';
import { isRecord, keepSameShape } from './persistedShape';
import { getStorageHealth, reportStorageWriteDone, reportStorageWriteRefused, unwrittenValue } from './storageHealth';
import { useFamilyStore } from './useFamilyStore';
import { browserLocalStorage, browserSessionStorage, CHILD_STORAGE_KEYS, childStorageKey, FAMILY_STORAGE_KEY, readJsonOrRescue } from './storageKeys';
import { appendUnprojectedFields, mergePendingProgression, readProgressionRecord, unprojectedFields, type MergeScope, type ProgressionRecord } from './progressionMerge';

let writesSuspended = false;
type ChildStoreDisk = {
  raw: string | null; readable: boolean; version?: number; hydrated?: string; extra?: Record<string, unknown>;
  loaded?: ProgressionRecord;
};
const childStoreDiskByKey = new Map<string, ChildStoreDisk>();
const concurrentStores = new Map<string, ChildScopedStoreHandle & { hasHydrated: () => boolean; owned: ReadonlySet<string> }>();

function mergeScope(name: string): MergeScope | undefined {
  if (name === CHILD_STORAGE_KEYS.progression) return 'progression';
  if (name === CHILD_STORAGE_KEYS.profil) return 'profil';
  if (name === CHILD_STORAGE_KEYS.lecons) return 'lecons';
  if (name === CHILD_STORAGE_KEYS.outils) return 'outils';
  return undefined;
}

function rememberChildStoreDisk(key: string, state: ChildStoreDisk): void {
  const active = useFamilyStore.getState().activeProfileId;
  for (const savedKey of childStoreDiskByKey.keys()) {
    const belongsToActive = active !== null && savedKey.endsWith(`@${active}`);
    if (savedKey !== key && !belongsToActive && unwrittenValue(savedKey) === null) childStoreDiskByKey.delete(savedKey);
  }
  childStoreDiskByKey.set(key, state);
}

/** Clé réelle d'une donnée de l'enfant actif (`null` tant qu'aucun profil n'existe). */
export function activeChildStorageKey(baseKey: string): string | null {
  const id = useFamilyStore.getState().activeProfileId;
  return id ? childStorageKey(baseKey, id) : null;
}

/**
 * `reportRefusals` : une écriture refusée par le navigateur (stockage plein ou bloqué) est signalée (`storageHealth.ts`),
 * pour que l'interface dise aux parents que la progression n'est plus que dans la mémoire de la page. Les indices de
 * navigation de courte durée (`sessionStorage`) ne méritent pas cette alerte.
 */
function scopedStorage(getStorage: () => Storage | null, options: { reportRefusals: boolean }): StateStorage {
  return {
    getItem: (name) => {
      const key = activeChildStorageKey(name);
      if (!key) return null;
      // Ce que le navigateur a refusé d'écrire est plus récent que le disque : changer d'enfant puis revenir (ou une autre fenêtre qui
      // écrit) ne fait pas relire un état d'avant la dernière étape.
      if (options.reportRefusals) {
        const pending = unwrittenValue(key);
        if (pending !== null) return pending;
      }
      const storage = getStorage();
      if (!storage) return null;
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      const key = activeChildStorageKey(name);
      const storage = getStorage();
      if (writesSuspended || !key) return;
      if (!storage) {
        // Pas de stockage du tout dans un navigateur (accès bloqué) : rien ne sera gardé. Côté serveur, rien à garder.
        if (options.reportRefusals && typeof window !== 'undefined') reportStorageWriteRefused(key, undefined, value);
        return;
      }
      const scope = options.reportRefusals ? mergeScope(name) : undefined;
      const handle = scope && concurrentStores.get(name);
      const candidate = value;
      let merged: PreparedChildStoreWrite['merged'];
      // Une migration doit pouvoir réécrire son état pendant l’hydratation.
      if (scope && handle && handle.hasHydrated() && rehydrating === 0) {
        const prepared = prepareChildStoreWrite(key, storage, handle.version, scope, value, handle.owned);
        if (!prepared || (prepared.changed && !diskStillMatches(storage, key, prepared.raw))) {
          reportStorageWriteRefused(key, undefined, value);
          return;
        }
        merged = prepared.merged;
        if (merged) value = merged.value;
      }
      const previous = merged?.baseline ?? childStoreDiskByKey.get(key);
      let extra = previous?.extra;
      let version = previous?.version;
      if (scope && !merged && previous?.loaded && (rehydrating > 0 || !handle || !handle.hasHydrated())) {
        const normalized = readProgressionRecord(value);
        if (normalized) {
          if ((previous.loaded.version ?? 0) > (normalized.version ?? 0)) return;
          const owned = handle?.owned ?? new Set(Object.keys(normalized.state));
          extra = unprojectedFields(previous.loaded, owned);
          version = normalized.version;
        }
      }
      if (scope && !merged && extra) {
        value = appendUnprojectedFields(value, extra, version);
      }
      try {
        storage.setItem(key, value);
        if (scope) {
          rememberChildStoreDisk(key, {
            raw: value, readable: true, hydrated: merged ? undefined : candidate,
            version, extra,
          });
        }
        if (options.reportRefusals) reportStorageWriteDone(key);
      } catch {
        // Stockage plein ou bloqué : la progression reste en mémoire (et, pour un changement d'enfant, dans le signal), et il le dit.
        if (merged) rememberChildStoreDisk(key, merged.baseline);
        if (options.reportRefusals) reportStorageWriteRefused(key, undefined, value);
      }
      if (merged && handle && activeChildStorageKey(name) === key) withChildWritesSuspended(handle.rehydrate);
    },
    removeItem: (name) => {
      const key = activeChildStorageKey(name);
      const storage = getStorage();
      if (writesSuspended || !key || !storage) return;
      try {
        storage.removeItem(key);
        if (options.reportRefusals && mergeScope(name)) {
          rememberChildStoreDisk(key, { raw: null, readable: true });
        }
        if (options.reportRefusals) reportStorageWriteDone(key);
      } catch {
        // Rien à retirer.
      }
    },
  };
}

/** `localStorage` limité à l'enfant actif. */
export const childLocalStorage: StateStorage = scopedStorage(browserLocalStorage, { reportRefusals: true });
/** `sessionStorage` limité à l'enfant actif (indices de navigation de courte durée). */
export const childSessionStorage: StateStorage = scopedStorage(browserSessionStorage, { reportRefusals: false });

/**
 * `childLocalStorage` pour une valeur qui doit être du JSON (l'état d'un store `persist`) : un JSON illisible est
 * mis de côté et lu comme « rien » (voir `readJsonOrRescue`), au lieu de bloquer la relecture.
 */
const childJsonStorage: StateStorage = {
  getItem: (name) => {
    const key = activeChildStorageKey(name);
    if (!key) return null;
    // Un état que le navigateur a refusé d'écrire est plus récent que le disque (voir `scopedStorage`).
    const pending = unwrittenValue(key);
    if (pending !== null) return pending;
    const storage = browserLocalStorage();
    if (!storage) return null;
    if (!mergeScope(name)) return readJsonOrRescue(storage, key);
    try {
      const raw = storage.getItem(key);
      const record = raw === null ? null : readProgressionRecord(raw);
      rememberChildStoreDisk(key, {
        raw, readable: raw === null || record !== null, version: record?.version, loaded: record ?? undefined,
      });
      if (raw === null || record) return raw;
      return readJsonOrRescue({ getItem: () => raw, setItem: (name, value) => storage.setItem(name, value) }, key);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => childLocalStorage.setItem(name, value),
  removeItem: (name) => childLocalStorage.removeItem(name),
};

/**
 * Stockage JSON à passer à `persist` pour un store propre à chaque enfant. `skipWrite` : le store dit qu'un changement
 * en cours ne touche aucun champ enregistré (un capteur du pointeur) ; l'état n'est alors ni sérialisé ni réécrit, ce qui
 * coûtait toute la progression (jusqu'à 60 Ko) à chaque mouvement de la souris.
 */
export function childJSONStorage<S>(skipWrite?: () => boolean): PersistStorage<S> | undefined {
  const storage = createJSONStorage<S>(() => childJsonStorage);
  if (!storage) return storage;
  return {
    ...storage,
    // Le numéro de version du dernier état relu pour cette clé : un état écrit par une version PLUS RÉCENTE de l'application (un bundle resté
    // en cache relit ce qu'une fenêtre à jour a écrit) n'est pas réécrit pendant sa relecture (voir `whileRehydrating`).
    getItem: (name) => {
      const value = storage.getItem(name);
      if (value instanceof Promise) return value;
      if (value && typeof value.version === 'number') readVersions.set(name, value.version);
      else readVersions.delete(name);
      return value;
    },
    setItem: (name, value) => {
      if (rehydrating > 0 && (readVersions.get(name) ?? 0) > (value.version ?? 0)) return undefined;
      return skipWrite?.() ? undefined : storage.setItem(name, value);
    },
  };
}

/** Numéro de version enregistré de ce que le store a lu pour chaque clé. */
const readVersions = new Map<string, number>();
let rehydrating = 0;

/**
 * Relit un store. `persist` réécrit ce qu'il vient de relire quand il le migre : le texte enregistré par une version plus récente que ce
 * bundle (son numéro de version est plus grand) se retrouvait réécrit avec le numéro de ce bundle, et filtré selon ce qu'il comprend. Pendant
 * la relecture, un état enregistré plus récent n'est pas réécrit ; un état plus ancien l'est comme avant (la migration se garde). Une écriture
 * ordinaire, après la relecture, n'est pas concernée.
 */
function whileRehydrating(fn: () => void): void {
  rehydrating += 1;
  try {
    fn();
  } finally {
    rehydrating -= 1;
  }
}

/** Lecture / écriture brute d'une petite valeur de l'enfant actif (hors store). */
export function readChildValue(baseKey: string): string | null {
  const value = childLocalStorage.getItem(baseKey);
  return typeof value === 'string' ? value : null;
}

export function writeChildValue(baseKey: string, value: string): void {
  void childLocalStorage.setItem(baseKey, value);
}

type PreparedChildStoreWrite = {
  raw: string | null;
  changed: boolean;
  merged?: { value: string; baseline: ChildStoreDisk };
};

function prepareChildStoreWrite(
  key: string, storage: Storage, version: number, scope: MergeScope, pending = unwrittenValue(key), owned?: ReadonlySet<string>,
): PreparedChildStoreWrite | null {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  const baseline = childStoreDiskByKey.get(key);
  if (baseline && baseline.raw === raw) {
    return baseline.readable && (baseline.version ?? 0) <= version ? { raw, changed: false } : null;
  }
  if (raw === null && !baseline && pending === null) {
    rememberChildStoreDisk(key, { raw, readable: true });
    return { raw, changed: false };
  }
  // Une clé supprimée depuis la dernière lecture ne doit pas être recréée.
  if (raw === null) return null;
  const disk = readProgressionRecord(raw);
  if (!disk || (disk.version ?? 0) > version) return null;
  if (pending !== null) {
    const before = baseline?.raw === null
      ? { version: disk.version, state: {} }
      : baseline?.raw == null ? null : readProgressionRecord(baseline.raw);
    const hydrated = baseline?.hydrated === undefined ? before : readProgressionRecord(baseline.hydrated);
    const local = readProgressionRecord(pending);
    if (!before || !hydrated || !local) return null;
    const merged = mergePendingProgression(before, hydrated, local, disk, scope, owned);
    if (merged === null) return null;
    return {
      raw, changed: true,
      merged: { value: merged.pending, baseline: { raw, readable: true, version: local.version, hydrated: merged.projected, extra: merged.extra } },
    };
  }
  return { raw, changed: true };
}

function diskStillMatches(storage: Storage, key: string, raw: string | null): boolean {
  try {
    return storage.getItem(key) === raw;
  } catch {
    return false;
  }
}

export function refreshProgressBeforeDelivery(): boolean {
  const handle = concurrentStores.get(CHILD_STORAGE_KEYS.progression);
  return !!handle && refreshActiveChildStoreBeforeWrite(handle, 'progression');
}

function refreshActiveChildStoreBeforeWrite(handle: ChildScopedStoreHandle, scope: MergeScope): boolean {
  const key = activeChildStorageKey(handle.name);
  const storage = browserLocalStorage();
  if (!key || !storage) return false;
  const prepared = prepareChildStoreWrite(key, storage, handle.version, scope, unwrittenValue(key), concurrentStores.get(handle.name)?.owned);
  if (!prepared) return false;
  if (!prepared.changed) return true;
  if (prepared.merged) {
    rememberChildStoreDisk(key, prepared.merged.baseline);
    reportStorageWriteRefused(key, undefined, prepared.merged.value);
  }
  // Le prochain set du store écrit ensemble la livraison et l’état relu.
  withChildWritesSuspended(handle.rehydrate);
  if (activeChildStorageKey(handle.name) !== key ||
      childStoreDiskByKey.get(key)?.raw !== prepared.raw) return false;
  return diskStillMatches(storage, key, prepared.raw);
}

/* ---------- Registre des stores d'un enfant ---------- */

export interface ChildScopedStoreHandle {
  /** Clé de base du store (`precepteur-progression`…) : la sauvegarde vérifie qu'aucun store n'est oublié. */
  name: string;
  /** Version de l'enveloppe que ce store sait écrire. */
  version: number;
  /** Remet l'état initial (neutre), sans rien écrire. */
  reset: () => void;
  /** Relit les données de l'enfant actif. */
  rehydrate: () => void;
  /** Coupe toute écriture (avant un effacement complet de l'appareil). */
  silence: () => void;
  /** Écoute les changements du store (sauvegarde automatique) ; renvoie la désinscription. */
  subscribe: (listener: () => void) => () => void;
  /** Champs que `persist` écrit dans `state` (hors actions) : la table de la sauvegarde doit les suivre. */
  persistedKeys: () => string[];
  /** Le texte que `persist` écrirait pour l'état en mémoire (`{ state, version }`), sans rien écrire. */
  serialize: () => string;
  /**
   * L'état enregistré par une version plus ancienne (`version`), mis à la forme de ce store par sa propre migration, sans rien lire
   * ni écrire ; `null` : pas de migration (ou elle échoue). Sert à l'état partagé de la famille (`sharedStateMerge.ts`).
   */
  migrate?: (state: unknown, version: number) => unknown;
}

const registry = new Set<ChildScopedStoreHandle>();

type PersistedBoundStore<T, P> = UseBoundStore<Mutate<StoreApi<T>, [['zustand/persist', P]]>>;

/** Chaque store persisté par enfant s'inscrit ici à sa création. */
export function registerChildStore<T, P>(store: PersistedBoundStore<T, P>): void {
  const name = store.persist.getOptions().name ?? '';
  const serialize = (): string => {
    const options = store.persist.getOptions();
    const state = store.getState();
    return JSON.stringify({ state: options.partialize ? options.partialize(state) : state, version: options.version ?? 0 });
  };
  const options = store.persist.getOptions();
  const initial = store.getInitialState();
  const owned = new Set(Object.keys(options.partialize ? options.partialize(initial) as object : initial as object));
  if (mergeScope(name)) {
    store.persist.onFinishHydration(() => {
      const key = activeChildStorageKey(name);
      if (!key || unwrittenValue(key) !== null) return;
      const baseline = childStoreDiskByKey.get(key);
      if (!baseline?.readable || baseline.hydrated !== undefined) return;
      // An old document may lack properties which hydration fills from defaults.
      // Only later changes to this loaded state are local edits.
      baseline.hydrated = serialize();
      if (baseline.loaded) baseline.extra = unprojectedFields(baseline.loaded, owned);
      baseline.loaded = undefined;
    });
  }
  // Ce qui est relu n'est jamais cru sur parole, pour chaque store d'un enfant : un champ qui n'a pas le genre de sa valeur de
  // départ est écarté avant la fusion propre au store (voir `persistedShape.ts`). Sans cela, une sauvegarde aux champs mal
  // typés (le format ne contrôle pas les types) faisait planter chaque ouverture, jusqu'à « Effacer les données ».
  const ownMerge = store.persist.getOptions().merge;
  store.persist.setOptions({
    merge: (persisted, current) => {
      // Rien d'enregistré (ou autre chose qu'un objet) : la fusion propre du store décide, comme avant.
      const safe = isRecord(persisted) ? keepSameShape(persisted, current as object) : persisted;
      if (ownMerge) return ownMerge(safe, current);
      return isRecord(safe) ? ({ ...(current as object), ...safe } as T) : current;
    },
  });
  // La première relecture a eu lieu pendant la création du store, avant ce garde-fou (le stockage se lit de façon synchrone) :
  // un champ mal typé lu à ce moment-là resterait en mémoire à chaque ouverture. On repart de l'état de départ, sans rien
  // écrire sur le disque, et on relit avec le garde-fou. Sans profil actif, il n'y a rien à relire.
  withChildWritesSuspended(() => store.setState(store.getInitialState(), true));
  whileRehydrating(() => {
    void store.persist.rehydrate();
  });
  const handle = {
    name,
    owned,
    hasHydrated: () => store.persist.hasHydrated(),
    get version() { return store.persist.getOptions().version ?? 0; },
    // Jamais d'écriture pendant une remise à neuf : elle écraserait les données de l'enfant actif.
    reset: () => withChildWritesSuspended(() => store.setState(store.getInitialState(), true)),
    rehydrate: () => {
      whileRehydrating(() => {
        void store.persist.rehydrate();
      });
    },
    silence: () =>
      store.persist.setOptions({
        storage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
      }),
    subscribe: (listener) => store.subscribe(() => listener()),
    persistedKeys: () => {
      const initial = store.getInitialState() as Record<string, unknown>;
      const options = store.persist.getOptions();
      const kept = (options.partialize ? options.partialize(initial as never) : initial) as Record<string, unknown>;
      return Object.keys(kept).filter((key) => typeof kept[key] !== 'function');
    },
    serialize,
    migrate: (state, version) => {
      const own = store.persist.getOptions().migrate;
      if (!own) return null;
      try {
        const result = own(state, version);
        return result instanceof Promise ? null : result;
      } catch {
        return null;
      }
    },
  } satisfies ChildScopedStoreHandle & { hasHydrated: () => boolean; owned: ReadonlySet<string> };
  registry.add(handle);
  if (mergeScope(name)) concurrentStores.set(name, handle);
}

export function childStoreHandles(): ChildScopedStoreHandle[] {
  return Array.from(registry);
}

/**
 * Le texte que le store de cette clé de base (`precepteur-progression`…) écrirait pour l'enfant actif, d'après la mémoire ;
 * `null` si aucun store n'a cette clé. Sert à sauvegarder ce que le navigateur a refusé d'écrire (`getStorageHealth`).
 */
export function serializeChildStore(baseKey: string): string | null {
  for (const handle of registry) if (handle.name === baseKey) return handle.serialize();
  return null;
}

export interface StorageRetryResult {
  /** Écritures refaites (clés de l'enfant actif, registre de la famille). */
  attempted: number;
  /** Clés dont l'écriture est encore refusée après l'essai (dont celles d'un autre enfant : sa mémoire n'existe plus). */
  stillRefused: number;
}

/**
 * Refait, à la demande, les écritures que le navigateur avait refusées (stockage plein ou bloqué) : pour l'enfant actif, les
 * stores dont la clé est signalée (`useStorageHealth`) et le registre de la famille réécrivent leur état en mémoire. À appeler
 * quand de la place a été libérée (profil supprimé, sauvegarde téléchargée puis données d'un autre profil effacées…) : un
 * bouton « Réessayer » du bandeau « stockage refusé » en a besoin. Ne lève jamais d'erreur ; le signal se met à jour tout seul.
 */
export function retryStorageWrites(): StorageRetryResult {
  const refused = new Set(getStorageHealth().keys);
  let attempted = 0;
  if (refused.size > 0) {
    const profileId = useFamilyStore.getState().activeProfileId;
    if (profileId) {
      for (const handle of registry) {
        if (!refused.has(childStorageKey(handle.name, profileId))) continue;
        const scope = mergeScope(handle.name);
        if (scope && !refreshActiveChildStoreBeforeWrite(handle, scope)) continue;
        if (useFamilyStore.getState().activeProfileId !== profileId) break;
        const pending = scope === 'lecons' || scope === 'outils' ? unwrittenValue(childStorageKey(handle.name, profileId)) : null;
        attempted += 1;
        childLocalStorage.setItem(handle.name, pending ?? handle.serialize());
      }
    }
    // Un enfant qu'on ne suit plus n'a plus de store en mémoire : ce que le navigateur avait refusé pour lui est gardé tel quel
    // (`unwrittenValue`), on le réécrit.
    for (const key of refused) {
      if (key === FAMILY_STORAGE_KEY || (profileId !== null && key.endsWith(`@${profileId}`))) continue;
      attempted += rewriteUnwritten(key) ? 1 : 0;
    }
    if (refused.has(FAMILY_STORAGE_KEY)) {
      attempted += 1;
      // Un `set` sans rien changer : `persist` réécrit le registre en entier (et le signal se met à jour).
      useFamilyStore.setState({});
    }
  }
  return { attempted, stillRefused: getStorageHealth().keys.length };
}

/** Réécrit la valeur que le navigateur avait refusée pour `key` (un autre enfant que l'actif) ; `false` s'il n'y en a plus. */
function rewriteUnwritten(key: string): boolean {
  const storage = browserLocalStorage();
  if (!storage) return false;
  const separator = key.indexOf('@');
  const name = separator < 0 ? key : key.slice(0, separator);
  const scope = mergeScope(name);
  let merged: PreparedChildStoreWrite['merged'];
  if (scope) {
    const id = key.slice(separator + 1);
    if (separator < 0 || !useFamilyStore.getState().profiles.some(profile => profile.id === id)) return false;
    const handle = concurrentStores.get(name);
    if (!handle) return false;
    const prepared = prepareChildStoreWrite(key, storage, handle.version, scope, unwrittenValue(key), handle.owned);
    if (!prepared) return false;
    if (!diskStillMatches(storage, key, prepared.raw)) return false;
    merged = prepared.merged;
  }
  let value = merged?.value ?? unwrittenValue(key);
  if (value === null) return false;
  const baseline = scope && !merged ? childStoreDiskByKey.get(key) : undefined;
  if (baseline?.extra) {
    // Après un conflit, la valeur en attente peut être seulement la projection
    // du store. Un enfant inactif ne passe plus par le setItem du store.
    value = appendUnprojectedFields(value, baseline.extra, baseline.version);
  }
  try {
    storage.setItem(key, value);
    reportStorageWriteDone(key);
    if (scope) childStoreDiskByKey.delete(key);
  } catch {
    // Toujours refusé : le signal reste, la valeur aussi.
    if (merged) {
      rememberChildStoreDisk(key, merged.baseline);
      reportStorageWriteRefused(key, undefined, merged.value);
    }
  }
  return true;
}

/** Exécute `fn` sans qu'aucun store d'enfant n'écrive sur le disque (réinitialisation, changement de profil). */
export function withChildWritesSuspended(fn: () => void): void {
  const previous = writesSuspended;
  writesSuspended = true;
  try {
    fn();
  } finally {
    writesSuspended = previous;
  }
}

/* ---------- Une autre fenêtre du même navigateur écrit les données de l'enfant actif ---------- */

/**
 * Une autre fenêtre (l'application installée et un onglet, deux onglets) a écrit une clé de l'enfant actif : on
 * relit ce store. Sans cela, chaque fenêtre garde sa mémoire et réécrit TOUT le store à son prochain geste : une
 * étape validée dans l'autre fenêtre, déjà sur le disque, disparaissait au premier geste, même sans rapport, de
 * celle-ci. La relecture n'écrit rien (pas d'aller-retour entre fenêtres). Une clé retirée ailleurs d'un profil
 * qui reste (une restauration, l'état partagé de la famille) : le store repart à neuf, puis relit (rien) ; sinon
 * il recréerait sa clé avec son ancienne mémoire, ou ne pourrait plus l'écrire. Un profil supprimé : le registre de
 * la famille s'en charge (`adoptFamilyFromOtherTab`).
 */
export function adoptChildKeyFromOtherWindow(key: string | null, newValue: string | null): void {
  const profileId = useFamilyStore.getState().activeProfileId;
  if (!profileId || key === null) return;
  if (newValue === null) {
    // Un événement en retard (la clé a été réécrite depuis) ne remet rien à neuf.
    if (!useFamilyStore.getState().profiles.some((profile) => profile.id === profileId) || stillStored(key)) return;
    withChildWritesSuspended(() => {
      for (const handle of registry) {
        if (childStorageKey(handle.name, profileId) !== key) continue;
        handle.reset();
        handle.rehydrate();
      }
    });
    return;
  }
  // Relire n'écrit jamais. `persist` réécrit pourtant ce qu'il vient de relire quand il le migre (le numéro de version enregistré n'est pas
  // celui de ce bundle : l'autre fenêtre est plus récente, ou plus ancienne) : sans cette garde, la fenêtre qui relisait remettait ses
  // propres réglages à la place de ceux de l'autre, le numéro de version avec, et l'autre fenêtre relisait à son tour.
  withChildWritesSuspended(() => {
    for (const handle of registry) {
      if (childStorageKey(handle.name, profileId) === key) handle.rehydrate();
    }
  });
}

function stillStored(key: string): boolean {
  try {
    return browserLocalStorage()?.getItem(key) != null;
  } catch {
    return true;
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.storageArea && event.storageArea !== browserLocalStorage()) return;
    adoptChildKeyFromOtherWindow(event.key, event.newValue);
  });
}
