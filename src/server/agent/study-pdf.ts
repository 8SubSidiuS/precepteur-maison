import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { AgentError } from './storage';
import { prepareStudyImage } from './study-images';
import type { ImageCredit } from '@/shared/agent/study-image';

export async function preparePdfPage(bytes: Buffer, page: number, credit: ImageCredit) {
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-')))
    throw new AgentError('Ce fichier n’est pas un PDF. Choisissez un fichier PDF.');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'precepteur-page-'));
  try {
    await writeFile(path.join(dir, 'source.pdf'), bytes, { mode: 0o600 });
    try {
      await promisify(execFile)(
        'pdftoppm',
        [
          '-f',
          String(page),
          '-l',
          String(page),
          '-singlefile',
          '-scale-to',
          '2200',
          '-png',
          'source.pdf',
          'page',
        ],
        { cwd: dir, timeout: 10000, maxBuffer: 32768 }
      );
      const image = await readFile(path.join(dir, 'page.png'));
      return await prepareStudyImage(image, { ...credit, page }, bytes);
    } catch (error) {
      if (error instanceof AgentError) throw error;
      throw new AgentError('Cette page est introuvable ou illisible. Vérifiez son numéro et que le PDF s’ouvre bien.');
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
