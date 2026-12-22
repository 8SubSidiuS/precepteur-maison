import { z } from 'zod';
import { readdir, stat, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { imageCredit, studyImageId } from '@/shared/agent/study-image';
import { loadStudyImage, mediaDirectory, prepareStudyImage } from './study-images';
import { filmFrames, prepareFilm } from './study-film';
import { preparePdfPage } from './study-pdf';
import { AgentError, transaction } from './storage';
import { imageIds } from './image-grants';
import { jsonNoStore } from '@/server/sync/http';
const upload = z
  .object({
    credit: imageCredit,
    base64: z
      .string()
      .min(4)
      .max(11200000)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    page: z.number().int().min(1).max(2000).optional(),
    frames: filmFrames.optional(),
  })
  .strict()
  .refine((x) => !(x.frames && x.page), 'Choisir une page ou une séquence.');
export async function libraryList() {
  const dir = mediaDirectory();
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => /^[0-9a-f]{64}\.json$/.test(f));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const stats = await Promise.all(
    files.map(async (f) => ({ f, at: (await stat(path.join(dir, f))).mtimeMs }))
  );
  const list = [];
  for (const { f } of stats.sort((a, b) => b.at - a.at).slice(0, 24)) {
    const asset = f.slice(0, -5),
      image = await loadStudyImage(asset);
    list.push({
      asset,
      credit: image.credit,
      width: image.width,
      height: image.height,
      original: Boolean(image.original),
    });
  }
  return list;
}
export async function libraryAction(request: Request, body: Record<string, unknown>) {
  const asset = new URL(request.url).searchParams.get('asset');
  if (request.method === 'GET' && !asset) return jsonNoStore({ items: await libraryList() });
  if (request.method === 'POST') {
    const input = upload.parse(body),
      bytes = Buffer.from(input.base64, 'base64');
    if (bytes.length > 8 * 1024 * 1024) throw new AgentError('Ce fichier dépasse 8 Mo, la limite. Choisissez un fichier plus léger.', 413);
    if (input.frames) return jsonNoStore({ content: await prepareFilm(bytes, input.credit, input.frames) });
    return jsonNoStore(
      input.page
        ? await preparePdfPage(bytes, input.page, input.credit)
        : await prepareStudyImage(bytes, input.credit, true)
    );
  }
  const id = studyImageId.parse(asset);
  const image = await loadStudyImage(id);
  if (request.method === 'GET') {
    if (!image.original) throw new AgentError('Le fichier d’origine de ce document n’a pas été gardé.', 404);
    const bytes = await readFile(path.join(mediaDirectory(), 'originals', image.original));
    return new Response(Uint8Array.from(bytes), {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="document-original"',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  if (request.method !== 'DELETE') throw new AgentError('Méthode refusée.', 405);
  const used = await transaction(
    (data) =>
      data.studyImages?.some((g) => g.steps.some((s) => s.assets.includes(id))) ||
      data.drafts.some((d) => {
        const p = d.payload;
        return imageIds('steps' in p ? p.steps : p.stopovers).includes(id);
      }),
    { write: false }
  );
  if (used) throw new AgentError('Ce document sert encore dans une leçon, un devoir ou une copie. Il ne peut pas être supprimé pour le moment.', 409);
  // Copies can outlive a withdrawn or replaced assignment.
  const guarded = path.join(mediaDirectory(), 'copies', 'references', id);
  try {
    await stat(guarded);
    throw new AgentError('Le travail de votre enfant contient encore cette image. Elle ne peut pas être supprimée.', 409);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  await rm(path.join(mediaDirectory(), id + '.json'));
  if (image.original) {
    let shared = false;
    for (const file of await readdir(mediaDirectory())) {
      if (
        /^[0-9a-f]{64}\.json$/.test(file) &&
        (await loadStudyImage(file.slice(0, -5))).original === image.original
      ) {
        shared = true;
        break;
      }
    }
    if (!shared) await rm(path.join(mediaDirectory(), 'originals', image.original), { force: true });
  }
  return jsonNoStore({ removed: true });
}
