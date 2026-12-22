/**
 * État partagé de l'enfant (le même sur tous les appareils de la famille) : fusion à trois voies. Module PUR, sans navigateur.
 *
 * Le serveur de la famille garde un document par enfant : les magasins de sa sauvegarde (`BACKUP_KEYS`, texte brut
 * `{ state, version }` tel que `persist` l'écrit). Chaque appareil en garde la dernière version reçue (la base). Avant
 * d'envoyer, l'appareil fusionne : base, sa copie, celle du serveur. On ne remplace jamais un magasin d'un bloc.
 *
 * Règles, valeur par valeur :
 * - changée d'un seul côté : ce côté gagne (une suppression d'un seul côté aussi) ;
 * - l'avancement ne recule pas : nombre de fois qu'une leçon est terminée, minutes libérées et pièges repérés additionnés depuis la
 *   base (au maximum sans base), dernière date la plus récente, tampon obtenu des deux côtés à sa date la plus ancienne, rencontre
 *   terminée et premiers pas restent acquis ; la même leçon terminée des deux côtés depuis la base compte deux fois, deux séances
 *   pareilles sont deux séances ;
 * - tableaux : par identifiant (`id`, `missionId`, `lessonId`) quand chaque élément en a un ; valeurs simples (jours…) en ensemble ;
 *   sinon en multiensemble (le journal) : les ajouts des deux côtés sont réunis, un élément n'est retiré que si un côté l'a retiré ;
 *   jours triés, journal trié par jour ;
 * - étagère des leçons, changée des deux côtés : « supprimée » l'emporte sur tout le reste ;
 * - même valeur changée des deux côtés : avec une base, celle de l'appareil qui envoie (la dernière arrivée au serveur) ; sans
 *   base (première réunion d'un profil qui existait déjà), celle du côté où l'enfant a le plus travaillé, le serveur à égalité ;
 * - une valeur retirée d'un côté et modifiée de l'autre reste, modifiée : un changement n'est jamais perdu ;
 * - un magasin entier absent d'un côté (une restauration d'une sauvegarde qui ne l'avait pas) n'est retiré que si l'autre côté ne l'a
 *   pas changé depuis la base ;
 * - un magasin écrit par une version plus ancienne de Précepteur passe d'abord par la migration du magasin ; sans elle, ce côté ne
 *   compte pas (sa relecture le laisserait de même). Écrit par une version plus récente que celle de l'appareil : il attend sa mise à
 *   jour ;
 * - après une restauration (l'état de l'appareil remplacé d'un bloc depuis la base), une même avancée des deux côtés est la même
 *   avancée : la sauvegarde peut venir d'un autre appareil, ou du coffre, et porter ce que le serveur a déjà. Les comptes prennent
 *   alors la plus grande des avancées au lieu de leur somme.
 *
 * Champs propres à l'appareil (jamais partagés) : pointeur, PDF du cartable, réception des devoirs (`DEVICE_LOCAL_FIELDS`).
 */

import { combineIslands, gameKey, isIsland } from '@/engines/piko/game';
import { normalizeMissions } from './missionContinuity';
import { normalizeExams } from './syncExams';
import { normalizePractice } from './syncPractice';
import { isRecord } from './persistedShape';
import { CHILD_STORAGE_KEYS } from './storageKeys';

/** Clé de base d'un magasin → texte brut enregistré (`{ state, version }`, ou une date simple). */
export type SharedData = Record<string, string>;

export type SharedMergeResult =
  | { data: SharedData }
  /** Le serveur a été écrit par une version plus récente de Précepteur : cet appareil attend sa mise à jour. */
  | { outdated: true };

/**
 * Champs propres à l'appareil, par magasin : ils ne partent pas et ne sont jamais remplacés par ceux d'un autre appareil. Le type de
 * pointeur détecté ; la liste des PDF du cartable (les fichiers eux-mêmes ne quittent pas l'appareil qui les a) ; où en est la
 * réception des devoirs de cet appareil (chacun relève la boîte de la famille ; les devoirs reçus, eux, sont partagés).
 */
export const DEVICE_LOCAL_FIELDS: Readonly<Record<string, readonly string[]>> = {
  [CHILD_STORAGE_KEYS.progression]: [
    'pointingDevice',
    'pointingDeviceManuallySet',
    'cartableFiles',
    'remoteHomeworkCursor',
    'remoteHomeworkCursorKey',
    'remoteHomeworkInboxId',
    'remoteHomeworkReceipts',
  ],
};

/** Magasins dont la valeur est une date simple (`AAAA-MM-JJ`), pas un état `persist`. */
const PLAIN_DAY_KEYS: ReadonlySet<string> = new Set([CHILD_STORAGE_KEYS.passionsPoint]);

const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Path = readonly string[];

interface Context {
  /** Une base existe pour cette valeur. */
  hasBase: boolean;
  /** L'état de l'appareil a été restauré depuis la base : une même avancée des deux côtés ne compte qu'une fois. */
  restored: boolean;
  /** Côté qui l'emporte quand les deux ont changé la même valeur sans règle propre. */
  prefer: 'local' | 'remote';
}

/* ---------- Règles par chemin ---------- */

const { lecons, profil, progression, journal, carnet } = CHILD_STORAGE_KEYS;

/** Pièges de l'IA proposés et repérés (`criticalSensorsInput`) : des comptes, pas une dernière mesure. */
const SENSOR_COUNTS: ReadonlySet<string> = new Set([
  'glitchesCaughtCount',
  'glitchesInjectedCount',
  'verifiedGlitchesProposed',
  'verifiedGlitchesCaught',
]);

function sensorCount(path: Path): boolean {
  return path[0] === progression && path[1] === 'criticalSensorsInput' && path.length === 3 && SENSOR_COUNTS.has(path[2]);
}

/** Compteurs : les augmentations des deux côtés s'additionnent. */
function additive(path: Path): boolean {
  return (path[0] === lecons && path[1] === 'done' && path.length === 4 && path[3] === 'count') ||
    (path[0] === profil && path.length === 2 && path[1] === 'freedMinutesTotal') ||
    sensorCount(path);
}

/**
 * Chemins (et leurs parents) où deux changements identiques, faits chacun de son côté depuis la base, sont deux changements : la
 * même leçon terminée sur deux appareils compte deux fois, deux séances pareilles du même jour sont deux séances.
 */
function accumulates(path: Path): boolean {
  if (path[0] === lecons) return path.length === 1 || (path[1] === 'done' && (path.length <= 3 || (path.length === 4 && path[3] === 'count')));
  if (path[0] === profil) return path.length === 1 || (path.length === 2 && path[1] === 'freedMinutesTotal');
  if (path[0] === journal) return path.length === 1 || (path.length === 2 && path[1] === 'events');
  if (path[0] === progression) return path.length === 1 || (path[1] === 'criticalSensorsInput' && (path.length === 2 || sensorCount(path)));
  return false;
}

/** Dates de dernière fois : la plus récente. */
function latestDay(path: Path): boolean {
  return path[0] === lecons && path[1] === 'done' && path.length === 4 && path[3] === 'lastDay';
}

/**
 * Acquis qui ne se perdent pas : vrai d'un côté, vrai partout. (Pas `carnet.welcome` : c'est la carte « nouveaux tampons », que
 * l'enfant ferme ; vraie d'un côté, elle reviendrait après chaque fermeture.)
 */
const STICKY_TRUE: ReadonlySet<string> = new Set([
  `${profil}/hasCompletedWelcome`,
  `${progression}/onboardingCompleted`,
  `${progression}/onboardingF1CrashTestPassed`,
]);

function stickyTrue(path: Path): boolean {
  return path.length === 2 && STICKY_TRUE.has(`${path[0]}/${path[1]}`);
}

/** Une entrée de l'étagère des leçons (`lecons.shelf.<leçon>`). */
function shelfEntry(path: Path): boolean {
  return path[0] === lecons && path[1] === 'shelf' && path.length === 3;
}

function isDeletedShelf(value: unknown): boolean {
  return isRecord(value) && value.state === 'deleted';
}

/** Un tampon du carnet (`carnet.stamps.<tampon>`) : obtenu des deux côtés, il garde le jour où il l'a été en premier. */
function stampEntry(path: Path): boolean {
  return path[0] === carnet && path[1] === 'stamps' && path.length === 3;
}

function stampDay(value: unknown): string | null {
  return isRecord(value) && typeof value.dateIso === 'string' && DAY.test(value.dateIso) ? value.dateIso : null;
}

/* ---------- Égalité et identité ---------- */

/** Égalité de valeurs JSON, sans tenir compte de l'ordre des clés d'un objet. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  if (isRecord(a)) {
    if (!isRecord(b) || Array.isArray(b)) return false;
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const key of keys) if (!Object.hasOwn(b, key) || !sameValue(a[key], b[key])) return false;
    return true;
  }
  return false;
}

/** Texte stable d'une valeur (clés triées) : l'identité d'un élément de tableau sans identifiant. */
function stableText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableText(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const IDENTITY_FIELDS = ['id', 'missionId', 'lessonId'] as const;

/** Champ qui identifie chaque élément des tableaux donnés (texte, unique dans chacun), ou `null`. */
function identityField(arrays: readonly (readonly unknown[])[]): string | null {
  if (arrays.every((array) => array.length === 0)) return null;
  for (const field of IDENTITY_FIELDS) {
    const usable = arrays.every((array) => {
      const seen = new Set<string>();
      for (const item of array) {
        if (!isRecord(item) || typeof item[field] !== 'string' || seen.has(item[field] as string)) return false;
        seen.add(item[field] as string);
      }
      return true;
    });
    if (usable) return field;
  }
  return null;
}

/* ---------- Fusion ---------- */

/**
 * `ctx.hasBase` : une base existe pour tout le document ; une valeur absente de la base (`base` vaut alors `undefined`) a été
 * ajoutée depuis, d'un côté ou des deux.
 */
function mergeValue(base: unknown, local: unknown, remote: unknown, path: Path, ctx: Context): unknown {
  const independent = ctx.hasBase && !ctx.restored && accumulates(path) && !sameValue(base, local);
  if (!independent && sameValue(local, remote)) return local;
  if (ctx.hasBase) {
    if (sameValue(base, local)) return remote;
    if (sameValue(base, remote)) return local;
  } else {
    if (local === undefined) return remote;
    if (remote === undefined) return local;
  }
  // Les deux côtés ont changé, différemment.
  if (shelfEntry(path)) {
    if (isDeletedShelf(local)) return local;
    if (isDeletedShelf(remote)) return remote;
  }
  // Retirée d'un côté, modifiée de l'autre : la modification reste.
  if (local === undefined) return remote;
  if (remote === undefined) return local;
  if (path.length === 3 && path[0] === CHILD_STORAGE_KEYS.outils && path[1] === 'drafts' && path[2] === gameKey) {
    if (!isIsland(local)) return remote;
    if (!isIsland(remote)) return local;
    return combineIslands(local, remote, isIsland(base) ? base : undefined);
  }
  if (stampEntry(path)) {
    const localDay = stampDay(local), remoteDay = stampDay(remote);
    if (localDay !== null && remoteDay !== null && localDay !== remoteDay) return localDay < remoteDay ? local : remote;
  }
  if (isRecord(local) && isRecord(remote) && !Array.isArray(local) && !Array.isArray(remote)) {
    return mergeRecords(isRecord(base) && !Array.isArray(base) ? base : undefined, local, remote, path, ctx);
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    return mergeArrays(Array.isArray(base) ? base : undefined, local, remote, path, ctx);
  }
  if (typeof local === 'number' && typeof remote === 'number' && additive(path)) {
    return ctx.hasBase ? countSince(typeof base === 'number' ? base : 0, local, remote, ctx) : Math.max(local, remote);
  }
  if (latestDay(path) && typeof local === 'string' && typeof remote === 'string') return local > remote ? local : remote;
  if (stickyTrue(path) && (local === true || remote === true)) return true;
  return ctx.prefer === 'local' ? local : remote;
}

/**
 * Un compte changé des deux côtés depuis la base : les retraits de chaque côté sont retirés ; les ajouts s'additionnent, ou, après une
 * restauration, le plus grand des deux compte seul (la sauvegarde peut porter les mêmes que le serveur).
 */
function countSince(base: number, local: number, remote: number, ctx: Context): number {
  if (!ctx.restored) return Math.max(0, local + remote - base);
  const dl = local - base, dr = remote - base;
  return Math.max(0, base + Math.max(0, dl, dr) + Math.min(0, dl) + Math.min(0, dr));
}

function mergeRecords(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
  path: Path,
  ctx: Context,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(remote), ...(base ? Object.keys(base) : [])]);
  for (const key of keys) {
    const read = (record: Record<string, unknown> | undefined) => (record && Object.hasOwn(record, key) ? record[key] : undefined);
    const value = mergeValue(read(base), read(local), read(remote), [...path, key], ctx);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function mergeArrays(
  base: readonly unknown[] | undefined,
  local: readonly unknown[],
  remote: readonly unknown[],
  path: Path,
  ctx: Context,
): unknown[] {
  const arrays = base ? [base, local, remote] : [local, remote];
  const examField = path[0] === progression && path[1] === 'horizonExams'
    ? path.length === 2 ? 'examId' : path.length === 4 && path[3] === 'microStopovers' ? 'stopoverId' : null
    : null;
  const field = examField && arrays.every(list => list.every(item => isRecord(item) && typeof item[examField] === 'string'))
    ? examField : identityField(arrays);
  const primitives = [base ?? [], local, remote].every((array) => array.every((item) => item === null || typeof item !== 'object'));
  const merged = field
    ? mergeKeyed(base, local, remote, field, path, ctx)
    : primitives ? mergeSet(base, local, remote, ctx) : mergeMultiset(base, local, remote, ctx);
  if (path.length === 2 && path[0] === journal && path[1] === 'events') {
    // Le journal est lu par jour : chaque appareil ajoute à la fin, on remet l'ordre des jours (tri stable).
    return merged
      .map((event, index) => ({ event, index }))
      .sort((a, b) => dayOf(a.event).localeCompare(dayOf(b.event)) || a.index - b.index)
      .map(({ event }) => event);
  }
  if (merged.length > 0 && merged.every((item) => typeof item === 'string' && DAY.test(item))) {
    return [...(merged as string[])].sort();
  }
  return merged;
}

function dayOf(event: unknown): string {
  return isRecord(event) && typeof event.d === 'string' ? event.d : '';
}

function mergeKeyed(
  base: readonly unknown[] | undefined,
  local: readonly unknown[],
  remote: readonly unknown[],
  field: string,
  path: Path,
  ctx: Context,
): unknown[] {
  const byId = (array: readonly unknown[] | undefined) =>
    new Map((array ?? []).map((item) => [(item as Record<string, string>)[field], item] as const));
  const b = byId(base), l = byId(local), r = byId(remote);
  const order = [...l.keys(), ...[...r.keys()].filter((id) => !l.has(id))];
  // Un élément retiré des deux côtés n'apparaît dans aucun : il reste retiré.
  const out: unknown[] = [];
  for (const id of order) {
    const value = mergeValue(b.get(id), l.get(id), r.get(id), [...path, id], ctx);
    if (value !== undefined) out.push(value);
  }
  return out;
}

/**
 * Tableau de valeurs simples (jours travaillés, étapes faites…), lu comme un ensemble : ce qui est d'un côté y est, sauf ce qu'un côté
 * a retiré depuis la base. Une même valeur n'y figure qu'une fois.
 */
function mergeSet(
  base: readonly unknown[] | undefined,
  local: readonly unknown[],
  remote: readonly unknown[],
  ctx: Context,
): unknown[] {
  const b = new Set((base ?? []).map(stableText)), l = new Set(local.map(stableText)), r = new Set(remote.map(stableText));
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const item of [...local, ...remote]) {
    const key = stableText(item);
    if (seen.has(key)) continue;
    seen.add(key);
    const removed = ctx.hasBase && b.has(key) && (!l.has(key) || !r.has(key));
    if (!removed) out.push(item);
  }
  return out;
}

function mergeMultiset(
  base: readonly unknown[] | undefined,
  local: readonly unknown[],
  remote: readonly unknown[],
  ctx: Context,
): unknown[] {
  const count = (array: readonly unknown[] | undefined) => {
    const counts = new Map<string, number>();
    for (const item of array ?? []) {
      const key = stableText(item);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };
  const b = count(base), l = count(local), r = count(remote);
  const target = (key: string) => {
    const left = l.get(key) ?? 0, right = r.get(key) ?? 0;
    // Avec une base : ce qui a été ajouté de chaque côté s'ajoute, ce qui a été retiré d'un côté est retiré. Sans base : le plus
    // grand des deux, pour ne pas doubler ce que les deux appareils avaient déjà en commun.
    return ctx.hasBase ? countSince(b.get(key) ?? 0, left, right, ctx) : Math.max(left, right);
  };
  const emitted = new Map<string, number>();
  const out: unknown[] = [];
  for (const item of [...local, ...remote]) {
    const key = stableText(item);
    const done = emitted.get(key) ?? 0;
    if (done >= target(key)) continue;
    emitted.set(key, done + 1);
    out.push(item);
  }
  return out;
}

/* ---------- Magasins entiers ---------- */

interface Envelope {
  state: Record<string, unknown>;
  version: number;
}

function readEnvelope(raw: string | undefined): Envelope | null {
  if (raw === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state) || Array.isArray(parsed.state)) return null;
    const version = parsed.version ?? 0;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null;
    return { state: parsed.state, version };
  } catch {
    return null;
  }
}

/**
 * Combien l'enfant a travaillé dans ces données (séances du journal, leçons terminées, étapes validées) : sans base, le côté qui
 * pèse le plus garde ses réglages quand les deux diffèrent.
 */
export function activityWeight(data: SharedData): number {
  let weight = 0;
  const journalState = readEnvelope(data[journal])?.state;
  if (Array.isArray(journalState?.events)) weight += journalState.events.length;
  const done = readEnvelope(data[lecons])?.state.done;
  if (isRecord(done)) {
    for (const entry of Object.values(done)) {
      if (isRecord(entry) && typeof entry.count === 'number' && Number.isFinite(entry.count)) weight += Math.max(0, entry.count);
    }
  }
  const steps = readEnvelope(data[progression])?.state.completedStepsMap;
  if (isRecord(steps)) {
    for (const value of Object.values(steps)) weight += Array.isArray(value) ? value.length : 1;
  }
  return weight;
}

/** Ce que cet appareil sait de ses magasins. */
export interface StoreVersions {
  /** Version que cet appareil lit et écrit (`undefined` : inconnue ici). */
  current(key: string): number | undefined;
  /** L'état d'une version plus ancienne amené à `current`, comme le ferait sa relecture (`null` : aucune migration ne le peut). */
  migrate(key: string, state: Record<string, unknown>, from: number): Record<string, unknown> | null;
}

export interface SharedMergeOptions {
  versions?: StoreVersions;
  /** L'état de l'appareil a été remplacé d'un bloc (restauration, ou son annulation) depuis la base. */
  restored?: boolean;
}

/** Même texte, ou même contenu à la même version. */
function sameStored(a: string | undefined, b: string | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const ea = readEnvelope(a), eb = readEnvelope(b);
  return ea !== null && eb !== null && ea.version === eb.version && sameValue(ea.state, eb.state);
}

/**
 * Fusionne la copie de l'appareil (`local`) et celle du serveur (`remote`), d'après la dernière version reçue du serveur
 * (`base`, `null` : aucune, première réunion). Les champs propres à l'appareil doivent déjà être retirés (`stripDeviceFields`).
 */
export function mergeSharedData(
  base: SharedData | null,
  local: SharedData,
  remote: SharedData,
  options: SharedMergeOptions = {},
): SharedMergeResult {
  const restored = base !== null && options.restored === true;
  const prefer: Context['prefer'] = base !== null ? 'local' : activityWeight(local) > activityWeight(remote) ? 'local' : 'remote';
  const out: SharedData = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  for (const key of keys) {
    const l = local[key], r = remote[key], b = base?.[key];
    if (l === undefined || r === undefined) {
      // Absent d'un côté : retiré là (une restauration), si l'autre côté ne l'a pas changé depuis la base ; sinon, ce qui existe reste
      // (jamais écrit de ce côté, ou modifié d'un côté pendant que l'autre le retirait). Un magasin aux champs propres à l'appareil
      // ne se retire pas : il les perdrait.
      const present = (l ?? r) as string;
      if (!(base !== null && b !== undefined && !DEVICE_LOCAL_FIELDS[key] && sameStored(b, present))) out[key] = present;
      continue;
    }
    // Identiques, mais changés chacun de son côté depuis la base : des leçons terminées ou des séances des deux côtés s'additionnent.
    const independent = base !== null && !restored && b !== l && accumulates([key]);
    if (l === r && !independent) {
      out[key] = l;
      continue;
    }
    if (PLAIN_DAY_KEYS.has(key)) {
      if (base !== null && b === l) out[key] = r;
      else if (base !== null && b === r) out[key] = l;
      else out[key] = l > r ? l : r;
      continue;
    }
    const pl = readEnvelope(l), pr = readEnvelope(r);
    if (!pl) {
      if (pr) out[key] = r;
      continue;
    }
    if (!pr) {
      out[key] = l;
      continue;
    }
    // Écrit par une version plus récente que celle que cet appareil sait lire : il attend sa mise à jour. Les côtés à la même
    // version se fusionnent tels quels (une version plus ancienne sera migrée à la relecture du magasin).
    const pb = b === undefined ? null : readEnvelope(b);
    const differ = pl.version !== pr.version || (pb !== null && pb.version !== pl.version);
    const known = differ ? options.versions?.current(key) : pl.version;
    if (known !== undefined ? pl.version > known || pr.version > known : pr.version > pl.version) return { outdated: true };
    // Les trois côtés à la version de cet appareil : un côté plus ancien passe par la migration du magasin.
    const version = known ?? pl.version;
    const at = (envelope: Envelope) =>
      envelope.version === version ? envelope.state
        : envelope.version < version ? options.versions?.migrate(key, envelope.state, envelope.version) ?? null : null;
    const localState = at(pl), remoteState = at(pr);
    if (localState === null || remoteState === null) {
      // Aucune migration ne l'amène à cette version : sa relecture le laisserait (`persist` sans migration repart de zéro). L'autre
      // côté le remplace.
      if (remoteState !== null) out[key] = pr.version === version ? r : JSON.stringify({ state: remoteState, version });
      else if (localState !== null) out[key] = pl.version === version ? l : JSON.stringify({ state: localState, version });
      else out[key] = l;
      continue;
    }
    // Un magasin absent de la base y a été ajouté depuis ; une base illisible ou impossible à migrer ne vaut rien pour lui (réunion).
    const baseState = base === null || b === undefined ? undefined : pb ? at(pb) : null;
    const withBase = base !== null && baseState !== null;
    const normalize = (s: Record<string,unknown>) => key === progression ? normalizeMissions(normalizeExams(s)) : s;
    const merged = mergeValue(withBase && baseState ? normalize(baseState) : undefined, normalize(localState), normalize(remoteState),
      [key], { hasBase: withBase, prefer, restored }) as Record<string, unknown>;
    const state = key === progression
      ? normalizeMissions(normalizeExams(merged), [localState, remoteState])
      : { ...merged };
    if (key === progression) {
      // Ne pas muter un des instantanés si la fusion a gardé son objet tel quel.
      normalizePractice(state, [localState, remoteState]);
    }
    // Le texte d'origine quand rien n'a changé d'un côté : pas d'envoi ni d'écriture pour un simple ordre de clés.
    if (pr.version === version && sameValue(state, pr.state)) out[key] = r;
    else if (pl.version === version && sameValue(state, pl.state)) out[key] = l;
    else out[key] = JSON.stringify({ state, version });
  }
  // Réparer aussi une copie identique sur les deux appareils ou reçue seule.
  const raw = out[progression];
  if (raw && (raw === local[progression] || raw === remote[progression])) {
    const envelope = readEnvelope(raw);
    if (envelope) {
      const state = normalizeMissions(envelope.state);
      if (!sameValue(envelope.state, state)) out[progression] = JSON.stringify({ state, version: envelope.version });
    }
  }
  return { data: out };
}

/* ---------- Champs propres à l'appareil ---------- */

/** Les données sans les champs propres à l'appareil (ce qui part au serveur). */
export function stripDeviceFields(data: SharedData): SharedData {
  const out: SharedData = { ...data };
  for (const [key, fields] of Object.entries(DEVICE_LOCAL_FIELDS)) {
    const envelope = readEnvelope(out[key]);
    if (!envelope || !fields.some((field) => Object.hasOwn(envelope.state, field))) continue;
    const state = { ...envelope.state };
    for (const field of fields) delete state[field];
    out[key] = JSON.stringify({ state, version: envelope.version });
  }
  return out;
}

/**
 * Remet dans `merged` (sans champs d'appareil) les champs propres à cet appareil tels qu'ils sont dans `localRaw` (le texte
 * enregistré sur l'appareil). Ce qui sera écrit sur l'appareil.
 */
export function withDeviceFields(key: string, merged: string, localRaw: string | null): string {
  const fields = DEVICE_LOCAL_FIELDS[key];
  if (!fields || localRaw === null) return merged;
  const local = readEnvelope(localRaw), next = readEnvelope(merged);
  if (!local || !next) return merged;
  const kept = fields.filter((field) => Object.hasOwn(local.state, field));
  if (kept.length === 0) return merged;
  const state = { ...next.state };
  for (const field of kept) state[field] = local.state[field];
  return JSON.stringify({ state, version: next.version });
}

/** Mêmes données (mêmes magasins, mêmes textes). */
export function sameSharedData(a: SharedData, b: SharedData): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key]);
}
