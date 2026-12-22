/**
 * Registre des adultes de la famille (Tome 15 §4, lot 1) : les comptes de la porte du site que la famille connaît,
 * et lequel en est le responsable.
 *
 * Un adulte est un compte (`accountId`, identifiant opaque attesté par la porte, voir `porte-assertion.ts`), un nom
 * affiché saisi dans Précepteur et une date d'ajout. Le serveur ne connaît ni l'identifiant de connexion, ni le mot
 * de passe, ni l'adresse e-mail. Le compte autorisé à initialiser le registre est désigné sur le serveur. Une fois enregistré,
 * le responsable conserve son rôle sans dépendre de ce réglage d’initialisation.
 *
 * Même stockage que les appareils (`sync/devices.ts`) : un fichier JSON dans le dossier de synchronisation, écrit
 * de façon atomique, une écriture à la fois. Il retient l'empreinte du code famille sous lequel il a été écrit :
 * changer `PRECEPTEUR_SYNC_CODE` repart d'un registre vide, comme pour les appareils.
 *
 * Relu sur un disque abîmé, un adulte invalide est ignoré, et un responsable n'est reconnu que s'il figure parmi les
 * adultes valides : ce que le registre rend respecte toujours « le responsable est un adulte du registre ».
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeFileAtomically } from '../sync/atomic';
import { codeFingerprintFor } from '../sync/devices';
import { safeEqual } from '../sync/pairing';
import { isAccountId } from './porte-assertion';

export interface Adult {
  /** Identifiant opaque du compte à la porte du site (UUID en minuscules). */
  accountId: string;
  /** Nom affiché, saisi dans Précepteur. */
  name: string;
  addedAtUtc: string;
}

interface AdultsFile {
  version: 1;
  /** Empreinte du code famille sous lequel le registre a été écrit. */
  codeFingerprint: string;
  responsibleAccountId: string | null;
  adults: Adult[];
}

/** Ce que le registre contient : le responsable, s'il y en a un, est toujours l'un des adultes. */
export interface AdultsSnapshot {
  responsibleAccountId: string | null;
  adults: Adult[];
}

/**
 * `claimed` : ce compte vient de devenir le responsable (`false` : il l'était déjà, rien n'a été écrit).
 * `taken` : un autre compte est déjà le responsable.
 */
export type ClaimResponsibleResult =
  | { ok: true; adult: Adult; claimed: boolean }
  | { ok: false; reason: 'taken' | 'not-designated' | 'invalid-name' };

export interface AdultRegistry {
  read(): Promise<AdultsSnapshot>;
  /**
   * Fait de ce compte le responsable, seulement si la famille n'en a pas. Le même compte qui recommence retrouve
   * son enregistrement, inchangé. Lève si `accountId` n'est pas un identifiant de compte : il vient toujours d'une
   * attestation vérifiée.
   */
  claimResponsible(accountId: string, name: string, now?: Date): Promise<ClaimResponsibleResult>;
}

export const ADULTS_FILENAME = 'adults.json';
export function isDesignatedOwner(accountId: string): boolean {
  return isAccountId(accountId) && accountId === process.env.PRECEPTEUR_INITIAL_OWNER_ACCOUNT_ID;
}

export const MAX_ADULT_NAME_LENGTH = 40;

/** Nom d'adulte accepté depuis le réseau : 1 à 40 caractères une fois les bords nettoyés, sans caractère de contrôle ; sinon `null`. */
export function cleanAdultName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  if (name.length === 0 || name.length > MAX_ADULT_NAME_LENGTH) return null;
  return /\p{Cc}/u.test(name) ? null : name;
}

function isAdult(raw: unknown): raw is Adult {
  if (!raw || typeof raw !== 'object') return false;
  const adult = raw as Record<string, unknown>;
  return isAccountId(adult.accountId) && cleanAdultName(adult.name) === adult.name && typeof adult.addedAtUtc === 'string';
}

export function createFileAdultRegistry(dataDir: string, codeFingerprint: string): AdultRegistry {
  const file = path.join(dataDir, ADULTS_FILENAME);
  let writeQueue: Promise<unknown> = Promise.resolve();

  const empty = (): AdultsFile => ({ version: 1, codeFingerprint, responsibleAccountId: null, adults: [] });

  async function load(): Promise<AdultsFile> {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<AdultsFile> | null;
      if (parsed?.version !== 1 || !Array.isArray(parsed.adults)) return empty();
      // Code famille changé : le registre d'avant ne vaut plus, responsable compris.
      if (typeof parsed.codeFingerprint !== 'string' || !safeEqual(parsed.codeFingerprint, codeFingerprint)) return empty();
      const adults: Adult[] = [];
      for (const raw of parsed.adults as unknown[]) {
        if (!isAdult(raw) || adults.some((adult) => adult.accountId === raw.accountId)) continue;
        adults.push({ accountId: raw.accountId, name: raw.name, addedAtUtc: raw.addedAtUtc });
      }
      const responsible = parsed.responsibleAccountId;
      return {
        version: 1,
        codeFingerprint,
        responsibleAccountId: adults.some((adult) => adult.accountId === responsible) ? (responsible as string) : null,
        adults,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return empty();
      throw error;
    }
  }

  async function save(data: AdultsFile): Promise<void> {
    await writeFileAtomically(file, JSON.stringify(data));
  }

  /** Une seule écriture à la fois : deux comptes qui se déclarent en même temps ne deviennent pas responsables tous les deux. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => undefined);
    return run;
  }

  return {
    async read() {
      const data = await load();
      return { responsibleAccountId: data.responsibleAccountId, adults: data.adults };
    },

    claimResponsible(accountId, name, now = new Date()) {
      return exclusive(async () => {
        if (!isAccountId(accountId)) throw new Error('Identifiant de compte invalide.');
        const cleanName = cleanAdultName(name);
        if (!cleanName) return { ok: false, reason: 'invalid-name' } as const;
        const data = await load();
        const existing = data.adults.find((adult) => adult.accountId === accountId);
        if (data.responsibleAccountId !== null) {
          // `load` garantit que le responsable figure parmi les adultes : `existing` est là quand c'est lui.
          return data.responsibleAccountId === accountId && existing
            ? ({ ok: true, adult: existing, claimed: false } as const)
            : ({ ok: false, reason: 'taken' } as const);
        }
        if (!isDesignatedOwner(accountId)) return { ok: false, reason: 'not-designated' } as const;
        // Un adulte déjà connu garde son enregistrement (nom et date) en devenant responsable.
        const adult: Adult = existing ?? { accountId, name: cleanName, addedAtUtc: now.toISOString() };
        await save({
          version: 1,
          codeFingerprint,
          responsibleAccountId: accountId,
          adults: existing ? data.adults : [...data.adults, adult],
        });
        return { ok: true, adult, claimed: true } as const;
      });
    },
  };
}

declare global {
  var __precepteurAdultRegistries: Map<string, AdultRegistry> | undefined;
}

/** Un registre par dossier et par code famille, partagé par toutes les routes du processus. */
export function getAdultRegistry(dataDir: string, code: string): AdultRegistry {
  const registries = (globalThis.__precepteurAdultRegistries ??= new Map());
  const fingerprint = codeFingerprintFor(code);
  const key = `${dataDir}\u0000${fingerprint}`;
  let registry = registries.get(key);
  if (!registry) {
    registry = createFileAdultRegistry(dataDir, fingerprint);
    registries.set(key, registry);
  }
  return registry;
}
