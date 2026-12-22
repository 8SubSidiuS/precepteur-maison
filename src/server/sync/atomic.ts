/**
 * Écriture atomique d'un fichier JSON du serveur (appareils, liste famille, boîte d'arrivée) : fichier temporaire
 * dans le même dossier, puis renommage. Le fichier courant est toujours complet ; et quand l'écriture échoue
 * (disque plein, droits), le fichier temporaire est retiré au lieu de rester à côté, ce qui ne ferait que remplir
 * davantage un disque déjà plein, à chaque nouvel essai d'un appareil.
 */

import { randomBytes } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeFileAtomically(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${randomBytes(3).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, content, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await rename(tmp, file);
  } catch (error) {
    await unlink(tmp).catch(() => undefined);
    throw error;
  }
}
