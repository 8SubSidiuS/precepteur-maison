/**
 * Appareils associés à la famille (Tome 10 §4.5) : un jeton tiré au hasard par appareil, gardé
 * côté serveur sous forme d'empreinte (SHA-256), révocable depuis Réglages › Appareils, et lié aux
 * clés d'enfant que l'appareil reçoit. Même stockage que la boîte d'arrivée : un fichier JSON écrit
 * de façon atomique (fichier temporaire puis renommage), une écriture à la fois.
 *
 * Appareils partagés : parents et enfants se servent des mêmes appareils. L'association ne choisit plus de
 * rôle ; un appareil lit, accuse et efface seulement les devoirs des enfants qu'il reçoit (`childKeys`).
 * Les changer demande de nouveau le code famille ou la confirmation parent (`PUT /api/sync/device`, depuis
 * cet appareil) ; personne ne le fait à sa place depuis un autre appareil, qui peut seulement le révoquer.
 * Les droits parent ne viennent jamais de l'appareil : voir `src/server/sync/http.ts`.
 *
 * `role` reste dans le fichier pour les appareils associés avant cette version. Toute nouvelle association
 * range `child`. Un ancien appareil `parent` ne donne plus aucun droit parent ; il continue de recevoir tous
 * les enfants de la famille (`authenticateDevice`) et redevient un appareil ordinaire dès qu'on change ce
 * qu'il reçoit.
 *
 * Changer `PRECEPTEUR_SYNC_CODE` dissocie tous les appareils : le fichier retient l'empreinte du
 * code sous lequel ils ont été associés, et repart de zéro si elle ne correspond plus.
 *
 * Ancien cookie (Tome 9, empreinte constante du code) : accepté une seule fois, pendant les 30
 * jours qui suivent la création du registre, et échangé contre un jeton d'appareil `child`
 * (`exchangeLegacy`) ; refusé ensuite.
 *
 * Un appareil qui n'a pas servi depuis un an est oublié (son cookie a expiré de toute façon).
 */

import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeFileAtomically } from './atomic';
import { isChildKey } from './config';
import { safeEqual } from './pairing';

/** Rôle d'avant les appareils partagés : `parent` ne marque plus qu'un ancien appareil (voir l'en-tête). */
export type DeviceRole = 'parent' | 'child';

export interface SyncDevice {
  /** A device paired by an invited adult requires that same signed-in account. */
  familyAccountId?: string;
  /** Identifiant affiché et utilisé pour la révocation (`app-` + 10 caractères hexadécimaux). */
  id: string;
  /** Ancien rôle, sans droit attaché ; toute nouvelle association range `child`. */
  role: DeviceRole;
  /** Clés d'enfant que l'appareil reçoit (un appareil partagé peut en avoir plusieurs). */
  childKeys: string[];
  /** « iPhone · Safari », « PC Windows · Edge »… tiré du navigateur au moment de l'association. */
  label: string;
  pairedAtUtc: string;
  lastSeenAtUtc: string;
  /** Associé avant les jetons d'appareil (ancien cookie échangé). */
  legacy: boolean;
}

interface StoredDevice extends SyncDevice {
  tokenHash: string;
}

interface DevicesFile {
  version: 1;
  /** Empreinte du code famille sous lequel les appareils ont été associés. */
  codeFingerprint: string;
  /** Première écriture du registre : point de départ de la fenêtre d'échange de l'ancien cookie. */
  createdAtUtc: string;
  /** L'ancien cookie a déjà été échangé : il est refusé désormais. */
  legacyExchangedAtUtc: string | null;
  devices: StoredDevice[];
}

export type PairDeviceResult = { device: SyncDevice; token: string } | { full: true };

export interface DeviceRegistry {
  pair(input: { role: DeviceRole; label: string; childKeys?: string[]; familyAccountId?: string; now?: Date }): Promise<PairDeviceResult>;
  /** Appareil de ce jeton, ou `null` (inconnu, révoqué, code changé). Note la dernière visite. */
  findByToken(token: string, now?: Date): Promise<SyncDevice | null>;
  get(id: string): Promise<SyncDevice | null>;
  list(): Promise<SyncDevice[]>;
  /** Change ce que reçoit l'appareil ; un ancien appareil `parent` devient un appareil ordinaire. */
  setChildKeys(id: string, childKeys: string[]): Promise<SyncDevice | null>;
  /** Plus aucun appareil ne reçoit d'enfant et l'ancien cookie n'est plus échangeable ; renvoie les appareils touchés. */
  clearChildKeys(): Promise<string[]>;
  revoke(id: string): Promise<boolean>;
  /** L'ancien cookie peut-il encore être échangé (jamais servi, fenêtre de 30 jours ouverte) ? */
  legacyOpen(now?: Date): Promise<boolean>;
  /**
   * Échange unique de l'ancien cookie contre un appareil `child` lié à `childKeys` ; `null` s'il a
   * déjà servi, si la fenêtre est close ou si la famille est complète.
   */
  exchangeLegacy(input: {
    childKeys: string[];
    label: string;
    now?: Date;
  }): Promise<{ device: SyncDevice; token: string } | null>;
}

export const DEVICES_FILENAME = 'devices.json';
export const MAX_DEVICES = 20;
/** Un appareil partagé reçoit au plus les douze enfants de la liste famille, plus `default`. */
export const MAX_DEVICE_CHILD_KEYS = 13;
const TOKEN_PREFIX = 'd1.';
/** La dernière visite n'est réécrite qu'au plus toutes les 10 minutes (flux et relèves fréquents). */
const LAST_SEEN_RESOLUTION_MS = 10 * 60 * 1000;
/** Un appareil sans visite depuis un an est oublié : son cookie (un an) a expiré de toute façon. */
export const DEVICE_IDLE_EXPIRY_MS = 365 * 24 * 60 * 60 * 1000;
/** L'ancien cookie ne s'échange plus 30 jours après la création du registre. */
export const LEGACY_EXCHANGE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const fingerprints = new Map<string, string>();

/**
 * Empreinte du code famille qui ne sert qu'à reconnaître un changement de code. Dérivation lente
 * (scrypt) : qui lit `devices.json` (sauvegarde, volume) ne peut pas essayer des codes en masse.
 * Calculée une fois par processus.
 */
export function codeFingerprintFor(code: string): string {
  let fingerprint = fingerprints.get(code);
  if (!fingerprint) {
    fingerprint = scryptSync(code, 'precepteur-sync/devices/v1', 32).toString('base64url');
    fingerprints.set(code, fingerprint);
  }
  return fingerprint;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

export function isDeviceToken(raw: string | null): raw is string {
  return typeof raw === 'string' && raw.startsWith(TOKEN_PREFIX) && raw.length > TOKEN_PREFIX.length + 20;
}

function newToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
}

function newDeviceId(taken: ReadonlySet<string>): string {
  for (;;) {
    const id = `app-${randomBytes(5).toString('hex')}`;
    if (!taken.has(id)) return id;
  }
}

/** Clés valides, sans doublon, bornées en nombre. */
export function cleanChildKeys(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_DEVICE_CHILD_KEYS) return null;
  if (!raw.every(isChildKey)) return null;
  return [...new Set(raw as string[])];
}

/** Nom lisible d'un appareil d'après son navigateur (aucune donnée envoyée par la page). */
export function deviceLabelFromUserAgent(userAgent: string | null): string {
  const ua = userAgent ?? '';
  const platform = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? 'Téléphone Android'
          : 'Tablette Android'
        : /CrOS/.test(ua)
          ? 'Chromebook'
          : /Windows/.test(ua)
            ? 'PC Windows'
            : /Macintosh|Mac OS X/.test(ua)
              ? 'Mac'
              : /Linux/.test(ua)
                ? 'Ordinateur Linux'
                : 'Appareil';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : null;
  return browser ? `${platform} · ${browser}` : platform;
}

/**
 * Enfants au nom desquels cet appareil agit lui-même (délégation, atelier) : ceux qu'il reçoit. Un ancien appareil
 * `parent` n'en a aucun, comme avant : ses clés n'ont jamais valu autorité d'enfant, et son rôle ne vaut plus rien.
 */
export function childAuthorityKeys(device: SyncDevice): string[] {
  return device.role === 'parent' ? [] : device.childKeys;
}

function isStoredDevice(raw: unknown): raw is StoredDevice {
  if (!raw || typeof raw !== 'object') return false;
  const device = raw as Record<string, unknown>;
  return (
    typeof device.id === 'string' &&
    typeof device.tokenHash === 'string' &&
    (device.familyAccountId === undefined || (typeof device.familyAccountId === 'string' && /^[0-9a-f-]{36}$/.test(device.familyAccountId))) &&
    (device.role === 'parent' || device.role === 'child') &&
    cleanChildKeys(device.childKeys) !== null &&
    typeof device.label === 'string' &&
    typeof device.pairedAtUtc === 'string' &&
    typeof device.lastSeenAtUtc === 'string'
  );
}

function legacyWindowOpen(data: DevicesFile, now: Date): boolean {
  return data.legacyExchangedAtUtc === null && now.getTime() - Date.parse(data.createdAtUtc) <= LEGACY_EXCHANGE_WINDOW_MS;
}

function publicDevice({ tokenHash: _tokenHash, ...device }: StoredDevice): SyncDevice {
  return { ...device, childKeys: [...device.childKeys], legacy: device.legacy === true };
}

export function createFileDeviceRegistry(dataDir: string, codeFingerprint: string): DeviceRegistry {
  const file = path.join(dataDir, DEVICES_FILENAME);
  let writeQueue: Promise<unknown> = Promise.resolve();

  /** Registre neuf, daté par l'horloge de l'appel qui l'écrira : la fenêtre de l'ancien cookie part de là. */
  const empty = (now = new Date()): DevicesFile => ({
    version: 1,
    codeFingerprint,
    createdAtUtc: now.toISOString(),
    legacyExchangedAtUtc: null,
    devices: [],
  });
  const idle = (device: StoredDevice, now: Date) =>
    now.getTime() - Date.parse(device.lastSeenAtUtc) > DEVICE_IDLE_EXPIRY_MS;
  /**
   * Le registre sans les appareils oubliés (un an sans visite). Ils n'ouvrent plus rien et la liste ne les montre
   * plus : s'ils restaient dans le fichier, ils compteraient encore parmi les 20 places sans que personne puisse les
   * révoquer. Ils quittent le fichier à la prochaine association.
   */
  const withoutForgotten = (data: DevicesFile, now: Date): DevicesFile => ({
    ...data,
    devices: data.devices.filter((device) => !idle(device, now)),
  });

  async function load(now = new Date()): Promise<DevicesFile> {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<DevicesFile>;
      if (parsed?.version !== 1 || !Array.isArray(parsed.devices)) return empty(now);
      // Code famille changé : toutes les associations d'avant tombent.
      if (typeof parsed.codeFingerprint !== 'string' || !safeEqual(parsed.codeFingerprint, codeFingerprint)) return empty(now);
      return {
        version: 1,
        codeFingerprint,
        createdAtUtc: typeof parsed.createdAtUtc === 'string' ? parsed.createdAtUtc : now.toISOString(),
        legacyExchangedAtUtc: typeof parsed.legacyExchangedAtUtc === 'string' ? parsed.legacyExchangedAtUtc : null,
        devices: parsed.devices.filter(isStoredDevice),
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return empty(now);
      throw error;
    }
  }

  async function save(data: DevicesFile): Promise<void> {
    await writeFileAtomically(file, JSON.stringify(data));
  }

  /** Une seule écriture à la fois : deux associations simultanées ne s'écrasent jamais. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => undefined);
    return run;
  }

  const findStored = (data: DevicesFile, token: string) => {
    const hash = hashToken(token);
    return data.devices.find((device) => safeEqual(device.tokenHash, hash)) ?? null;
  };

  function addDevice(
    data: DevicesFile,
    input: { role: DeviceRole; label: string; childKeys: string[]; legacy: boolean; familyAccountId?: string; now: Date }
  ): { data: DevicesFile; device: StoredDevice; token: string } {
    const token = newToken();
    const at = input.now.toISOString();
    const device: StoredDevice = {
      id: newDeviceId(new Set(data.devices.map((d) => d.id))),
      tokenHash: hashToken(token),
      role: input.role,
      childKeys: input.childKeys,
      label: input.label.slice(0, 60) || 'Appareil',
      pairedAtUtc: at,
      lastSeenAtUtc: at,
      legacy: input.legacy,
      ...(input.familyAccountId ? { familyAccountId: input.familyAccountId } : {}),
    };
    return { data: { ...data, devices: [...data.devices, device] }, device, token };
  }

  return {
    pair({ role, label, childKeys = [], familyAccountId, now = new Date() }) {
      return exclusive(async () => {
        const data = withoutForgotten(await load(now), now);
        if (data.devices.length >= MAX_DEVICES) return { full: true } as const;
        const added = addDevice(data, { role, label, childKeys, legacy: false, familyAccountId, now });
        await save(added.data);
        return { device: publicDevice(added.device), token: added.token };
      });
    },

    async findByToken(token, now = new Date()) {
      if (!isDeviceToken(token)) return null;
      return exclusive(async () => {
        // Relire les droits après les révocations/réaffectations déjà en file.
        const data = await load(now);
        const stored = findStored(data, token);
        if (!stored || idle(stored, now)) return null;
        if (now.getTime() - Date.parse(stored.lastSeenAtUtc) > LAST_SEEN_RESOLUTION_MS) {
          const devices = data.devices.map((device) =>
            device.id === stored.id ? { ...device, lastSeenAtUtc: now.toISOString() } : device
          );
          // La visite reste best-effort, mais aucune écriture ne survit au retour.
          await save({ ...data, devices }).catch(() => undefined);
        }
        return publicDevice(stored);
      });
    },

    async get(id) {
      const stored = (await load()).devices.find((device) => device.id === id);
      return stored ? publicDevice(stored) : null;
    },

    async list() {
      const now = new Date();
      return (await load(now)).devices.filter((device) => !idle(device, now)).map(publicDevice);
    },

    setChildKeys(id, childKeys) {
      return exclusive(async () => {
        const data = await load();
        const stored = data.devices.find((device) => device.id === id);
        if (!stored) return null;
        const updated: StoredDevice = { ...stored, role: 'child', childKeys: [...new Set(childKeys)] };
        await save({ ...data, devices: data.devices.map((device) => (device.id === id ? updated : device)) });
        return publicDevice(updated);
      });
    },

    clearChildKeys() {
      return exclusive(async () => {
        const data = await load();
        // A former « parent » device received every child through its role: the reset ends that too, so it does
        // not silently receive the next family's children (it is an ordinary shared device from now on).
        const touched = data.devices
          .filter((device) => device.childKeys.length > 0 || device.role === 'parent')
          .map((device) => device.id);
        if (touched.length > 0 || data.legacyExchangedAtUtc === null) {
          // The old shared cookie must never re-adopt a child key released by a family reset.
          await save({
            ...data,
            legacyExchangedAtUtc: data.legacyExchangedAtUtc ?? new Date().toISOString(),
            devices: data.devices.map((device) => ({ ...device, role: 'child' as const, childKeys: [] })),
          });
        }
        return touched;
      });
    },

    revoke(id) {
      return exclusive(async () => {
        const data = await load();
        const devices = data.devices.filter((device) => device.id !== id);
        if (devices.length === data.devices.length) return false;
        await save({ ...data, devices });
        return true;
      });
    },

    async legacyOpen(now = new Date()) {
      return legacyWindowOpen(await load(now), now);
    },

    exchangeLegacy({ childKeys, label, now = new Date() }) {
      return exclusive(async () => {
        const data = withoutForgotten(await load(now), now);
        if (!legacyWindowOpen(data, now) || data.devices.length >= MAX_DEVICES) return null;
        const added = addDevice(data, { role: 'child', label, childKeys, legacy: true, now });
        await save({ ...added.data, legacyExchangedAtUtc: now.toISOString() });
        return { device: publicDevice(added.device), token: added.token };
      });
    },
  };
}

declare global {
  var __precepteurDeviceRegistries: Map<string, DeviceRegistry> | undefined;
}

/** Un registre par dossier et par code, partagé par toutes les routes du processus. */
export function getDeviceRegistry(dataDir: string, code: string): DeviceRegistry {
  const registries = (globalThis.__precepteurDeviceRegistries ??= new Map());
  const fingerprint = codeFingerprintFor(code);
  const key = `${dataDir}\u0000${fingerprint}`;
  let registry = registries.get(key);
  if (!registry) {
    registry = createFileDeviceRegistry(dataDir, fingerprint);
    registries.set(key, registry);
  }
  return registry;
}
