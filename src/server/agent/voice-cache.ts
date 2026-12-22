import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { VoiceError } from './elevenlabs';

const ATTENTE_MAX_MS = 12_000;
const FOURNISSEUR_MAX_MS = 8_000;
const GENERATION = 'generation';
const VERROU_PUBLICATION = 'famille';

function repertoire() {
  return path.join(process.env.PRECEPTEUR_SYNC_DIR?.trim() || path.join(process.cwd(), '.precepteur-sync'), 'english-audio');
}

function erreurFs(erreur: unknown, code: string) {
  return typeof erreur === 'object' && erreur !== null && 'code' in erreur && erreur.code === code;
}

export function readVoiceFile(file: string, maxBytes: number): Promise<Buffer | null> {
  return inspectVoiceFile(file, maxBytes, handle => handle.readFile());
}

/** Same file/size checks as playback, without loading every MP3 into memory. */
export async function hasVoiceFile(file: string, maxBytes: number) {
  return await inspectVoiceFile(file, maxBytes, () => true) === true;
}

async function inspectVoiceFile<T>(file: string, maxBytes: number, read: (handle: import('node:fs/promises').FileHandle) => T | Promise<T>): Promise<T | null> {
  try {
    const fichier = await open(path.join(repertoire(), file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await fichier.stat();
      if (!stat.isFile() || stat.size < 64 || stat.size > maxBytes) return null;
      return await read(fichier);
    } finally {
      await fichier.close();
    }
  } catch (erreur) {
    if (erreurFs(erreur, 'ENOENT')) return null;
    throw new VoiceError('unavailable');
  }
}

/** Noms des fichiers du cache des voix (vide s'il n'existe pas encore). */
export async function listVoiceFiles(): Promise<Set<string>> {
  try {
    return new Set(await readdir(repertoire()));
  } catch (erreur) {
    if (erreurFs(erreur, 'ENOENT')) return new Set();
    throw new VoiceError('unavailable');
  }
}

function sqliteOccupe(erreur: unknown) {
  // SQLITE_BUSY = 5. SQLite peut aussi rendre un code étendu, avec la même partie basse.
  return typeof erreur === 'object' && erreur !== null && 'errcode' in erreur &&
    typeof erreur.errcode === 'number' && (erreur.errcode & 0xff) === 5;
}

async function avecVerrou<T>(racine: string, nom: string, limite: number, travail: () => Promise<T>): Promise<T> {
  // L’OS libère ces verrous en cas d’arrêt brutal d’un processus.
  // Les bases ne contiennent aucune donnée de leçon ni de voix.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const mutex = new DatabaseSync(path.join(racine, `verrou-${nom}.sqlite`));
  try {
    for (;;) {
      if (Date.now() >= limite) throw new VoiceError('timeout');
      try {
        mutex.exec('BEGIN IMMEDIATE');
        break;
      } catch (erreur) {
        if (!sqliteOccupe(erreur)) throw erreur;
      }
      await pause(40);
    }
    return await travail();
  } finally {
    // Aucun changement SQL à publier. Fermer met fin à la transaction de verrouillage.
    mutex.close();
  }
}

async function lireGeneration(racine: string): Promise<string> {
  try {
    return await readFile(path.join(racine, GENERATION), 'utf8');
  } catch (erreur) {
    if (erreurFs(erreur, 'ENOENT')) return 'initial';
    throw new VoiceError('unavailable');
  }
}

/** À lire avant de libérer la phase autorisée de préparation de la leçon. */
export async function voiceGeneration(): Promise<string> {
  const racine = repertoire();
  try {
    // Signale l’usage du cache avant de rendre le jeton au service de leçons.
    await mkdir(racine, { recursive: true, mode: 0o700 });
  } catch {
    throw new VoiceError('unavailable');
  }
  return lireGeneration(racine);
}

async function verifierGeneration(racine: string, generation: string): Promise<void> {
  if (await lireGeneration(racine) !== generation) throw new VoiceError('unavailable');
}

async function publier(racine: string, destination: string, contenu: string | Buffer): Promise<void> {
  const temporaire = path.join(racine, `.${randomUUID()}.tmp`);
  try {
    await writeFile(temporaire, contenu, { flag: 'wx', mode: 0o600, flush: true });
    await rename(temporaire, path.join(racine, destination));
  } finally {
    await rm(temporaire, { force: true });
  }
}

/** Installation mono-famille. Invalide d'abord les générations extérieures en cours. */
export async function purgeFamilyVoices(): Promise<void> {
  const racine = repertoire();
  try {
    await access(racine);
  } catch (erreur) {
    // Aucun jeton émis pour ce cache. Les installations qui ne l’ont jamais
    // utilisé gardent leur procédure de remise à zéro sans SQLite.
    if (erreurFs(erreur, 'ENOENT')) return;
    throw erreur;
  }
  await avecVerrou(racine, VERROU_PUBLICATION, Date.now() + ATTENTE_MAX_MS, async () => {
    await publier(racine, GENERATION, randomUUID());
    for (const nom of await readdir(racine)) {
      if (/^(?:[0-9a-f]{64}\.(?:mp3|dialogue)|\.[0-9a-f-]{36}(?:\.mp3)?\.tmp)$/u.test(nom)) {
        await rm(path.join(racine, nom), { force: true });
      }
    }
  });
}


export type StartVoiceRequest = (start: () => Promise<Buffer>) => Promise<{ response: Promise<Buffer> }>;

export async function ensureVoiceFile(options: {
  id: string; extension: 'mp3' | 'dialogue'; generation?: string;
  read: () => Promise<Buffer | null>;
  generate: (key: string, timeout: number) => Promise<Buffer>;
  start?: StartVoiceRequest;
}): Promise<Buffer> {
  const { id, read, generate, start } = options;
  const racine = repertoire();
  const limite = Date.now() + ATTENTE_MAX_MS;
  try {
    const cle = process.env.ELEVENLABS_API_KEY?.trim();
    if (cle && options.generation === undefined) await mkdir(racine, { recursive: true, mode: 0o700 });
    const generation = options.generation ?? await lireGeneration(racine);
    await verifierGeneration(racine, generation);
    const cached = await read();
    if (cached) return cached;
    if (!cle) throw new VoiceError('disabled');

    return await avecVerrou(racine, id[0], limite, async () => {
      await verifierGeneration(racine, generation);
      const cached = await read();
      if (cached) return cached;
      const demarrer = () => {
        const restant = limite - Date.now();
        if (restant <= 0) throw new VoiceError('timeout');
        return generate(cle, Math.min(restant, FOURNISSEUR_MAX_MS));
      };
      const bytes = start ? await (await start(demarrer)).response : await demarrer();
      await avecVerrou(racine, VERROU_PUBLICATION, limite, async () => {
        await verifierGeneration(racine, generation);
        await publier(racine, id + '.' + options.extension, bytes);
      });
      return bytes;
    });
  } catch (erreur) {
    if (erreur instanceof VoiceError) throw erreur;
    throw new VoiceError('unavailable');
  }
}
