import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { text } from '@/shared/agent/plain-text';
import { imageCredit } from '@/shared/agent/study-image';
import { prepareStudyImage } from './study-images';
import { AgentError } from './storage';

export const filmFrames = z
  .array(z.object({ time: z.number().min(0).max(300), caption: text(180), description: text(450) }).strict())
  .min(2)
  .max(12)
  .refine(
    (frames) => frames[0].time === 0 && frames.every((f, i) => i === 0 || f.time > frames[i - 1].time),
    'Les instants doivent commencer à zéro puis augmenter.'
  );
export async function prepareFilm(
  bytes: Buffer,
  credit: z.infer<typeof imageCredit>,
  frames: z.infer<typeof filmFrames>
) {
  if (bytes.length > 8 * 1024 * 1024) throw new AgentError('Cette vidéo dépasse 8 Mo, la limite. Choisissez une vidéo plus légère.');
  const format =
    bytes.subarray(4, 8).toString('ascii') === 'ftyp'
      ? 'mov'
      : bytes.subarray(0, 4).toString('hex') === '1a45dfa3'
        ? 'matroska'
        : null;
  if (!format) throw new AgentError('Ce format de vidéo n’est pas accepté. Choisissez un fichier MP4 ou WebM.');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'precepteur-film-'));
  try {
    await writeFile(path.join(dir, 'source'), bytes, { mode: 0o600 });
    const buffers: Buffer[] = [];
    try {
      for (let i = 0; i < frames.length; i++) {
        await promisify(execFile)(
          'ffmpeg',
          [
            '-nostdin',
            '-v',
            'error',
            '-protocol_whitelist',
            'file',
            '-threads',
            '1',
            '-max_pixels',
            '20736000',
            '-f',
            format,
            '-ss',
            String(frames[i].time),
            '-i',
            'source',
            '-map',
            '0:v:0',
            '-frames:v',
            '1',
            '-vf',
            'scale=1200:1200:force_original_aspect_ratio=decrease',
            '-threads',
            '1',
            i + '.jpg',
          ],
          { cwd: dir, timeout: 8000, maxBuffer: 32768 }
        );
        buffers.push(await readFile(path.join(dir, i + '.jpg')));
      }
    } catch {
      throw new AgentError(
        'Impossible de lire ces instants dans la vidéo. Vérifiez la durée et les images demandées.'
      );
    }
    const result = [];
    for (const [i, frame] of frames.entries()) {
      const image = await prepareStudyImage(buffers[i], credit, bytes);
      result.push({ ...frame, asset: image.asset });
    }
    return { type: 'frame_sequence' as const, frames: result };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
