import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, link, unlink, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { readSyncConfig } from '@/server/sync/config';
import { imageCredit, studyImageId, type ImageCredit } from '@/shared/agent/study-image';
export { imageIds } from './image-grants';
import { AgentError, hash } from './storage';

const storedImage = z.object({
  credit: imageCredit,
  original: studyImageId.optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  webp: z.string(),
});
export function mediaDirectory() {
  const cfg = readSyncConfig();
  if (!cfg.enabled || !cfg.code) throw new AgentError('Le partage entre les appareils de la famille n’est pas activé. Demandez à la personne qui a installé Précepteur de l’activer.', 503);
  return path.join(cfg.dataDir, 'agent', 'study-images-' + hash(cfg.code));
}
const missing = () => new AgentError('Cette image est introuvable. Préparez-la de nouveau avant l’envoi.', 404);
export async function loadStudyImage(id: string) {
  const file = path.join(mediaDirectory(), studyImageId.parse(id) + '.json');
  try {
    return storedImage.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw missing();
    throw error;
  }
}
export async function prepareStudyImage(input: Buffer, credit: ImageCredit, original?: Buffer | true) {
  if (!input.length || input.length > 8 * 1024 * 1024)
    throw new AgentError('Cette image est vide ou dépasse 8 Mo, la limite. Choisissez une image plus légère.');
  let image;
  try {
    const source = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' });
    const metadata = await source.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) !== 1)
      throw new Error();
    image = await source
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new AgentError('Cette image ne s’ouvre pas. Choisissez une image JPEG, PNG ou WebP, sans animation.');
  }
  const raw = original === true ? input : original;
  const originalId = raw && createHash('sha256').update(raw).digest('hex');
  const payload = {
    ...(originalId && { original: originalId }),
    credit: imageCredit.parse(credit),
    width: image.info.width,
    height: image.info.height,
    webp: image.data.toString('base64'),
  };
  const serialized = JSON.stringify(payload);
  const asset = createHash('sha256').update(serialized).digest('hex');
  const dir = mediaDirectory();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const target = path.join(dir, asset + '.json');
  const files = await readdir(dir);
  if (!files.includes(asset + '.json')) {
    if (files.filter((f) => f.endsWith('.json')).length >= 500)
      throw new AgentError('La bibliothèque contient déjà 500 images, le maximum. Supprimez une image qui ne sert plus, puis réessayez.', 409);
    if (raw && originalId) {
      const originals = path.join(dir, 'originals');
      await mkdir(originals, { recursive: true, mode: 0o700 });
      const tmp = path.join(originals, randomUUID() + '.tmp');
      try {
        await writeFile(tmp, raw, { flag: 'wx', mode: 0o600 });
        try {
          await link(tmp, path.join(originals, originalId));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        }
      } finally {
        await rm(tmp, { force: true });
      }
    }
    const tmp = path.join(dir, randomUUID() + '.tmp');
    try {
      await writeFile(tmp, serialized, { flag: 'wx', mode: 0o600 });
      try {
        await link(tmp, target);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
    } finally {
      await unlink(tmp).catch((e) => {
        if (e.code !== 'ENOENT') throw e;
      });
    }
  }
  return { asset, width: payload.width, height: payload.height, credit: payload.credit };
}

export async function purgeStudyImages() {
  if (readSyncConfig().enabled) await rm(mediaDirectory(), { recursive: true, force: true });
}
