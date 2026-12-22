/**
 * Liste famille de la synchronisation (Tome 6 §1, multi-enfants) : prénom → clé partagée.
 *
 * Les identifiants de profil sont tirés au hasard sur chaque appareil : le téléphone du parent et
 * l'ordinateur de l'enfant n'ont pas le même pour le même enfant. Le serveur tient donc une petite
 * liste des destinataires, complétée au moment d'associer un appareil (« sur cet appareil, Léa
 * reçoit les devoirs envoyés à : Léa ») ; chaque appareil retient la clé choisie pour chacun de ses
 * profils, et le formulaire parent propose ces prénoms comme destinataires.
 *
 * Clés : `default` reste celle d'une famille à un seul enfant et des appareils associés avant la
 * liste. Le premier enfant nommé depuis un profil qui recevait déjà `default` la reprend
 * (`adoptDefault`) ; les suivants reçoivent une clé tirée au hasard, sans prénom (elle passe dans
 * les adresses). Même stockage que la boîte d'arrivée : un fichier JSON écrit de façon atomique.
 */

import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeFileAtomically } from './atomic';
import { DEFAULT_CHILD_KEY, isChildKey } from './config';

export interface FamilyMember {
  /** Clé partagée par tous les appareils de cet enfant (`^[a-z0-9-]{1,40}$`). */
  key: string;
  /** Prénom (ou surnom) affiché au parent comme destinataire. */
  name: string;
  createdAtUtc: string;
}

interface FamilyFile {
  version: 1;
  members: FamilyMember[];
}

export type AddFamilyMemberResult = { member: FamilyMember; created: boolean } | { full: true };

export interface FamilyRegistry {
  list(): Promise<FamilyMember[]>;
  /** Ajoute un enfant, ou renvoie celui qui porte déjà ce prénom (accents et casse ignorés). */
  add(name: string, options?: { adoptDefault?: boolean; now?: Date }): Promise<AddFamilyMemberResult>;
  /** Efface la liste. Les clés déjà retenues par les appareils ne reçoivent plus rien de nouveau. */
  clear(): Promise<number>;
}

export const FAMILY_FILENAME = 'family.json';
export const MAX_FAMILY_MEMBERS = 12;
export const MAX_MEMBER_NAME_LENGTH = 40;

export class FamilyRegistryUnavailable extends Error {
  constructor(cause?: unknown) {
    super('La liste des destinataires est indisponible.', { cause });
  }
}

/** Prénom accepté depuis le réseau : texte d'une ligne, 1 à 40 caractères, ou `null`. */
export function cleanMemberName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/\p{Cf}/gu, '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim();
  return name.length > 0 && name.length <= MAX_MEMBER_NAME_LENGTH ? name : null;
}

/** « Léa », « lea » et « LÉA » désignent le même enfant. */
export function memberNameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function newMemberKey(taken: ReadonlySet<string>): string {
  for (;;) {
    const key = `dest-${randomBytes(6).toString('hex')}`;
    if (!taken.has(key)) return key;
  }
}

function isMember(raw: unknown): raw is FamilyMember {
  if (!raw || typeof raw !== 'object') return false;
  const member = raw as Record<string, unknown>;
  return isChildKey(member.key) && cleanMemberName(member.name) !== null && typeof member.createdAtUtc === 'string';
}

export function createFileFamilyRegistry(dataDir: string): FamilyRegistry {
  const file = path.join(dataDir, FAMILY_FILENAME);
  let writeQueue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<FamilyFile> {
    let parsed: Partial<FamilyFile> | null;
    try {
      parsed = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return { version: 1, members: [] };
      throw new FamilyRegistryUnavailable(error);
    }
    // Une seule fiche manquante peut masquer l'enfant auquel appartient la clé « default ».
    if (parsed?.version !== 1 || !Array.isArray(parsed.members) || !parsed.members.every(isMember)) {
      throw new FamilyRegistryUnavailable();
    }
    const members = parsed.members;
    if (new Set(members.map(member => member.key)).size !== members.length ||
        new Set(members.map(member => memberNameKey(member.name))).size !== members.length) {
      throw new FamilyRegistryUnavailable();
    }
    return { version: 1, members };
  }

  async function save(data: FamilyFile): Promise<void> {
    await writeFileAtomically(file, JSON.stringify(data));
  }

  /** Une seule écriture à la fois : deux appareils qui nomment le même enfant obtiennent la même clé. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => undefined);
    return run;
  }

  return {
    async list() {
      return (await load()).members;
    },

    add(name, { adoptDefault = false, now = new Date() } = {}) {
      return exclusive(async () => {
        const data = await load();
        const existing = data.members.find((member) => memberNameKey(member.name) === memberNameKey(name));
        if (existing) return { member: existing, created: false };
        if (data.members.length >= MAX_FAMILY_MEMBERS) return { full: true };
        const taken = new Set(data.members.map((member) => member.key));
        const key = adoptDefault && !taken.has(DEFAULT_CHILD_KEY) ? DEFAULT_CHILD_KEY : newMemberKey(taken);
        const member: FamilyMember = { key, name, createdAtUtc: now.toISOString() };
        await save({ version: 1, members: [...data.members, member] });
        return { member, created: true };
      });
    },

    clear() {
      return exclusive(async () => {
        const data = await load();
        if (data.members.length > 0) await save({ version: 1, members: [] });
        return data.members.length;
      });
    },
  };
}

declare global {
  var __precepteurFamilyRegistries: Map<string, FamilyRegistry> | undefined;
}

/** Une liste par dossier, partagée par toutes les routes du processus (comme la boîte d'arrivée). */
export function getFamilyRegistry(dataDir: string): FamilyRegistry {
  const registries = (globalThis.__precepteurFamilyRegistries ??= new Map());
  let registry = registries.get(dataDir);
  if (!registry) {
    registry = createFileFamilyRegistry(dataDir);
    registries.set(dataDir, registry);
  }
  return registry;
}

/** Destinataire d'un envoi : `default` (absent ou explicite) ou un enfant de la liste ; sinon `null`. */
export async function resolveRecipientKey(raw: unknown, registry: FamilyRegistry): Promise<string | null> {
  if (raw === undefined || raw === null || raw === DEFAULT_CHILD_KEY) return DEFAULT_CHILD_KEY;
  if (!isChildKey(raw)) return null;
  return (await registry.list()).some((member) => member.key === raw) ? raw : null;
}
