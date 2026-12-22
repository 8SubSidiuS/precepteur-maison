import { contentFingerprint } from '@/shared/contentFingerprint';

/**
 * Format de la sauvegarde d'un profil d'enfant : le même fichier sert au téléchargement (« Sauvegarde
 * l’enfant 2026-10-17.json »), à la restauration et au coffre de la famille sur le serveur.
 *
 * Module PUR : aucune dépendance au navigateur ni à React, importable côté serveur. Rien de ce qui
 * entre ici (fichier choisi par un parent, corps d'une requête, réponse du serveur) n'est cru sur
 * parole : `parseProfileBackup` refuse tout ce qui n'est pas exactement une sauvegarde de Précepteur,
 * et en rend une copie propre.
 *
 * Ce que la sauvegarde contient : les valeurs brutes (JSON de `persist`) des clés de l'enfant, sous leur
 * clé de base (`precepteur-profil`, `precepteur-progression`…), son prénom et l'identité du profil.
 * Ce qu'elle ne contient JAMAIS : le code parent (`parentPin`), les informations de synchronisation
 * (`syncChildKey`…), le registre de la famille, l'indice de session de la rencontre.
 *
 * Validation profonde de chaque valeur : seuls les champs réellement enregistrés par le store
 * (`persistedKeys.ts`) sont gardés, jamais le nom d'une action ; profondeur, nombre de clés, longueur des
 * tableaux et des chaînes bornés ; le prénom de l'enveloppe est celui du profil ; les dates sont de vraies dates.
 */

import { migrateLegacyComfortToolkit } from '@/engines/telemetry-n1/universal-vector-6d';
import { gameKey, recoverIsland } from '@/engines/piko/game';
import { readCranSemantics } from './cranSemantics';
import { migrateLearningEvidence } from './learningEvidence';
import { sanitizeDecompositionPlans } from '@/engines/learning/active-decomposition';
import { PERSISTED_STATE_KEYS } from './persistedKeys';
import { CHILD_PROFILE_ID_PATTERN, CHILD_STORAGE_KEYS, DEMO_PROFILE_ID } from './storageKeys';

export const BACKUP_FORMAT = 'precepteur-sauvegarde' as const;
export const BACKUP_VERSION = 1 as const;
/** Le coffre, la synchronisation et le format historique restent à 1 Mo. */
export const BACKUP_MAX_BYTES = 1024 * 1024;
export type BackupDestination = 'server' | 'file';
export const profileBudget = (destination: BackupDestination) => destination === 'file' ? 6 * BACKUP_MAX_BYTES : BACKUP_MAX_BYTES;
export const BACKUP_NAME_MAX_LENGTH = 24;
/** Identifiant d'un profil d'enfant réel (`generateProfileId`) ; la démonstration (`demo-local`) n'en est pas un. */
export const PROFILE_ID_PATTERN = CHILD_PROFILE_ID_PATTERN;

/**
 * Bornes d'une valeur enregistrée. Elles sont larges pour des données réelles (la progression de
 * démonstration descend à 10 niveaux ; le journal garde 2 500 événements ; un brouillon d'outil pèse 60 000
 * caractères au plus) et étroites pour un fichier fabriqué pour planter une relecture.
 * La profondeur compte les tableaux et objets imbriqués, l'objet `{ state, version }` étant le niveau 1.
 */
export const BACKUP_MAX_DEPTH = 12;
export const BACKUP_MAX_OBJECT_KEYS = 1000;
export const BACKUP_MAX_ARRAY_LENGTH = 5000;
export const BACKUP_MAX_STRING_LENGTH = 100_000;
const BACKUP_MAX_KEY_LENGTH = 200;

export interface ProfileBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  /** Moment de la sauvegarde (ISO). */
  createdAt: string;
  profile: { id: string; createdAt: string };
  childName: string;
  /** Clé de base → JSON brut tel qu'enregistré dans le `localStorage` de l'appareil. */
  data: Record<string, string>;
}

/**
 * Clés de base sauvegardées : tout ce que l'enfant possède en `localStorage`, hormis l'indice de session
 * de la rencontre (`rencontre`, stocké en `sessionStorage`).
 */
export const BACKUP_KEYS: readonly string[] = Object.entries(CHILD_STORAGE_KEYS)
  .filter(([name]) => name !== 'rencontre')
  .map(([, key]) => key);

const BACKUP_KEY_SET: ReadonlySet<string> = new Set(BACKUP_KEYS);

/** Champs d'un état qui n'appartiennent jamais à l'enfant : code parent et liens de synchronisation. */
export const FORBIDDEN_STATE_KEYS = ['parentPin', 'syncChildKey', 'syncLegacyDefault'] as const;

/** Valeur qui n'est pas un état `persist` : la date du dernier point sur les passions (`AAAA-MM-JJ`). */
const PLAIN_DATE_KEYS: ReadonlySet<string> = new Set([CHILD_STORAGE_KEYS.passionsPoint]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

/** Longueur en octets UTF-8 (sans `TextEncoder` : même résultat dans le navigateur, le serveur et jsdom). */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/** Texte envoyé ou écrit dans le fichier. */
export function serializeBackup(backup: ProfileBackup): string {
  return JSON.stringify(backup);
}

/** Taille de la sauvegarde sérialisée, en octets. */
export function backupBytes(backup: ProfileBackup): number {
  return utf8Length(serializeBackup(backup));
}

/* ---------- Dates ---------- */

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function validCalendarDay(year: number, month: number, day: number): boolean {
  return year >= 2000 && year <= 2200 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** Jour calendaire réel au format `AAAA-MM-JJ` (pas de 30 février). */
export function isIsoDay(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const match = DAY_PATTERN.exec(raw);
  return match !== null && validCalendarDay(Number(match[1]), Number(match[2]), Number(match[3]));
}

/**
 * Date et heure ISO 8601 réelles (`2026-10-17T16:30:00.000Z`, décalage horaire admis) : `Date.parse`
 * seul accepterait « 1 » (l'an 2001) ou un 30 février.
 */
export function isIsoDateTime(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 40) return false;
  const match = DATE_TIME_PATTERN.exec(raw);
  if (!match) return false;
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match;
  if (!validCalendarDay(Number(year), Number(month), Number(day))) return false;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return false;
  if (offsetHour !== undefined && (Number(offsetHour) > 23 || Number(offsetMinute) > 59)) return false;
  return Number.isFinite(Date.parse(raw));
}

/* ---------- Une valeur enregistrée ---------- */

/** Bornes de profondeur, de nombre de clés, de longueur des tableaux et des chaînes. */
function withinBounds(value: unknown, depth: number, maxDepth: number): boolean {
  if (typeof value === 'string') return value.length <= BACKUP_MAX_STRING_LENGTH;
  if (Array.isArray(value)) {
    if (depth > maxDepth || value.length > BACKUP_MAX_ARRAY_LENGTH) return false;
    return value.every((item) => withinBounds(item, depth + 1, maxDepth));
  }
  if (value !== null && typeof value === 'object') {
    if (depth > maxDepth) return false;
    const entries = Object.entries(value);
    if (entries.length > BACKUP_MAX_OBJECT_KEYS) return false;
    return entries.every(([key, item]) => key.length <= BACKUP_MAX_KEY_LENGTH && withinBounds(item, depth + 1, maxDepth));
  }
  return true;
}

// The persisted envelope and its state occupy levels 1 and 2. A companion document’s
// individual audio marker occupies level 13 in a delivered assignment or lesson.
function boundedState(baseKey: string, state: Record<string, unknown>): boolean {
  const entries = Object.entries(state);
  return entries.length <= BACKUP_MAX_OBJECT_KEYS && entries.every(([key, value]) => {
    const childContent = baseKey === CHILD_STORAGE_KEYS.progression && (key === 'importedLessons' || key === 'ferryHoldMissions');
    return key.length <= BACKUP_MAX_KEY_LENGTH && withinBounds(value, 3, BACKUP_MAX_DEPTH + (childContent ? 1 : 0));
  });
}

interface CleanValue {
  /** Texte à garder : celui d'origine, ou le même état allégé de ce qui n'est pas enregistré par le store. */
  raw: string;
  state: Record<string, unknown> | null;
}

/**
 * Valeur d'une clé de l'enfant : un état `persist` (`{ state, version }`) sans champ interdit, réduit aux
 * champs que le store enregistre vraiment, dans les bornes ; ou une date simple. `null` : refusée.
 */
function cleanStoredValue(baseKey: string, value: string): CleanValue | null {
  if (PLAIN_DATE_KEYS.has(baseKey)) return isIsoDay(value) ? { raw: value, state: null } : null;
  const allowed = PERSISTED_STATE_KEYS[baseKey];
  if (!allowed) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed.state)) return null;
  const version = parsed.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0 || version > 10_000) return null;
  // Le code parent et les liens de synchronisation ne sont pas « à retirer » : leur présence refuse le fichier.
  if (FORBIDDEN_STATE_KEYS.some((key) => Object.hasOwn(parsed.state as object, key))) return null;

  const kept: Record<string, unknown> = {};
  for (const key of allowed) if (Object.hasOwn(parsed.state, key)) kept[key] = (parsed.state as Record<string, unknown>)[key];
  const beforeMigration = kept.drafts;
  if (baseKey === CHILD_STORAGE_KEYS.outils && isRecord(kept.drafts)) {
    kept.drafts = migrateSketchDrafts(kept.drafts);
  }
  const extraneous = beforeMigration !== kept.drafts || Object.keys(parsed.state).length !== Object.keys(kept).length || Object.keys(parsed).length !== 2;
  if (!boundedState(baseKey, kept)) return null;
  // Même migration aux frontières fichier/coffre/export, avant toute activation d'un profil.
  // Ne pas se fier au numéro déclaré par le fichier : des codes anciens peuvent figurer dans une version récente.
  // Conserver la version de l'enveloppe permet aussi aux autres migrations historiques (dates v2) de s'exécuter.
  let state = kept;
  if (baseKey === CHILD_STORAGE_KEYS.outils && isRecord(kept.drafts) && Object.hasOwn(kept.drafts, gameKey)) {
    const restored = recoverIsland(kept.drafts[gameKey]);
    if (!restored) return null;
    if (restored !== kept.drafts[gameKey]) state = { ...kept, drafts: { ...kept.drafts, [gameKey]: restored } };
  }
  if (baseKey === CHILD_STORAGE_KEYS.progression) {
    state = { ...kept };
    if (Object.hasOwn(state, 'decompositionPlans')) state.decompositionPlans = sanitizeDecompositionPlans(state.decompositionPlans);
    if (Object.hasOwn(state, 'multiProfileToolkit')) {
      state.multiProfileToolkit = migrateLegacyComfortToolkit(state.multiProfileToolkit);
    }
    if (Object.hasOwn(state, 'activeIntraStepCran') || Object.hasOwn(state, 'cranSemantics')) {
      state.cranSemantics = readCranSemantics(state.cranSemantics);
    }
    if (['flashValidationPassedMap', 'flashEvidenceMap', 'consecutiveAuthenticWinsAtCran', 'learningEvidenceVersion']
      .some((key) => Object.hasOwn(state, key))) {
      state = migrateLearningEvidence(state);
    }
  }
  if (!boundedState(baseKey, state)) return null;
  const migrated = JSON.stringify(state) !== JSON.stringify(kept);
  return { raw: extraneous || migrated ? JSON.stringify({ state, version }) : value, state };
}

/**
 * Retire d'un état enregistré les champs qui ne partent jamais (code parent, synchronisation). Un état
 * d'avant la gestion multi-enfants pouvait encore porter `parentPin` : il ne sort pas de l'appareil.
 * Une valeur qui n'est pas un état `persist` est rendue telle quelle.
 */
export function stripForbiddenState(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state)) return raw;
    if (FORBIDDEN_STATE_KEYS.every((key) => !Object.hasOwn(parsed.state as object, key))) return raw;
    const state = { ...parsed.state };
    for (const key of FORBIDDEN_STATE_KEYS) delete state[key];
    return JSON.stringify({ ...parsed, state });
  } catch {
    return raw;
  }
}

/**
 * Valide une sauvegarde reçue de n'importe où et en rend une copie propre, ou `null`. Strict : format et
 * version exacts, aucun champ en trop, identifiant de profil réel (la démonstration est refusée), dates ISO
 * réelles, clés de la liste blanche uniquement, chaque valeur réduite aux champs que son store enregistre
 * (sans code parent ni lien de synchronisation) et dans les bornes, prénom de 24 caractères au plus et
 * identique à celui du profil d'affichage, dans le budget de la destination.
 */
export function parseProfileBackup(raw: unknown, destination: BackupDestination = 'server'): ProfileBackup | null {
  try {
    return parseUnchecked(raw, profileBudget(destination));
  } catch {
    // Une structure qui fait lever la lecture (pile trop profonde, accesseur piégé) n'est pas une sauvegarde.
    return null;
  }
}

function parseUnchecked(raw: unknown, budget: number): ProfileBackup | null {
  if (!isRecord(raw) || !hasExactKeys(raw, ['format', 'version', 'createdAt', 'profile', 'childName', 'data'])) return null;
  if (raw.format !== BACKUP_FORMAT || raw.version !== BACKUP_VERSION) return null;
  if (!isIsoDateTime(raw.createdAt)) return null;

  const profile = raw.profile;
  if (!isRecord(profile) || !hasExactKeys(profile, ['id', 'createdAt'])) return null;
  if (
    typeof profile.id !== 'string' ||
    !PROFILE_ID_PATTERN.test(profile.id) ||
    profile.id === DEMO_PROFILE_ID ||
    !isIsoDateTime(profile.createdAt)
  ) {
    return null;
  }

  const childName = raw.childName;
  if (
    typeof childName !== 'string' ||
    childName.trim().length === 0 ||
    childName.length > BACKUP_NAME_MAX_LENGTH ||
    /[\p{Cc}\p{Cf}]/u.test(childName)
  ) {
    return null;
  }

  if (!isRecord(raw.data)) return null;
  const entries = Object.entries(raw.data);
  // Rien d'autre que la liste blanche, et le profil d'affichage y figure toujours (sans lui, la rencontre serait à refaire).
  if (entries.length === 0 || !Object.hasOwn(raw.data, CHILD_STORAGE_KEYS.profil)) return null;
  // Garde bon marché avant tout travail : un caractère pèse au moins un octet.
  let chars = 0;
  const data: Record<string, string> = {};
  let displayedName: unknown;
  for (const [key, value] of entries) {
    if (!BACKUP_KEY_SET.has(key) || typeof value !== 'string') return null;
    chars += key.length + value.length;
    if (chars > budget) return null;
    const clean = cleanStoredValue(key, value);
    if (!clean) return null;
    if (key === CHILD_STORAGE_KEYS.profil) displayedName = clean.state?.childName;
    data[key] = clean.raw;
  }
  // Le prénom de l'enveloppe est celui du profil : la liste du coffre ne ment pas sur ce qu'elle contient.
  if (displayedName !== childName) return null;

  const backup: ProfileBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: raw.createdAt,
    profile: { id: profile.id, createdAt: profile.createdAt },
    childName,
    data,
  };
  return backupBytes(backup) <= budget ? backup : null;
}

/** Même contenu (prénom et données) : deux envois identiques ne sont pas deux versions. */
export function sameBackupContent(a: ProfileBackup, b: ProfileBackup): boolean {
  if (a.childName !== b.childName) return false;
  const left = Object.keys(a.data);
  if (left.length !== Object.keys(b.data).length) return false;
  return left.every((key) => a.data[key] === b.data[key]);
}

/**
 * Empreinte du contenu (hors date de sauvegarde) : deux états identiques ont la même, deux états
 * différents n'ont pratiquement jamais la même (53 bits, plus la longueur). Sert à ne rien renvoyer au
 * coffre quand rien n'a changé ; ce n'est pas une garantie de sécurité.
 */
export function backupFingerprint(backup: Pick<ProfileBackup, 'childName' | 'data'>): string {
  const parts = [backup.childName];
  for (const key of BACKUP_KEYS) {
    const value = backup.data[key];
    if (value !== undefined) parts.push('\u0000' + key + '\u0000', value);
  }
  return contentFingerprint(parts);
}

/** Les anciens brouillons utilisaient le JSON du fond comme clé. On abrège
 * seulement les clés de croquis connues, avant la limite commune de 200 caractères.
 * Ni le contenu ni la clé de confirmation dans le PDF ne changent. */
export function migrateSketchDrafts(drafts: Record<string, unknown>) {
  let result = drafts;
  for (const [key, value] of Object.entries(drafts)) {
    const prefix = /^support\/devoir\/[^/]+\/\d+\/croquis\/(?=\{)/u.exec(key)?.[0];
    if (!prefix || !isRecord(value) || !Array.isArray(value.boundary)) continue;
    const raw = key.slice(prefix.length);
    if (raw.length > BACKUP_MAX_STRING_LENGTH) continue;
    try {
      const map: unknown = JSON.parse(raw);
      if (!isRecord(map) || map.type !== 'map' || !Array.isArray(map.places)) continue;
    } catch { continue; }
    let short = prefix + contentFingerprint([raw]);
    // Un appareil a déjà écrit la version courte. Conserver les deux travaux.
    if (Object.hasOwn(result, short)) {
      short += '/ancien-' + contentFingerprint([key]);
      if (Object.hasOwn(result, short)) continue;
    }
    if (result === drafts) result = {...drafts};
    result[short] = value;
    delete result[key];
  }
  return result;
}

export { contentFingerprint };
