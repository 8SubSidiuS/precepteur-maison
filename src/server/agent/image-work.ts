import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { imageAnswer, imageWork, workTarget } from '@/shared/agent/image-work';
import { lessonAccess } from '@/server/famille/lesson-access';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { writeFileAtomically } from '@/server/sync/atomic';
import { jsonNoStore } from '@/server/sync/http';
import { AgentError, hash, transaction } from './storage';
import { imageRecipient } from './image-grants';
import { mediaDirectory } from './study-images';

export async function imageWorkRequest(request: Request, body: Record<string, unknown>, parent = false) {
  const writing = request.method === 'PUT';
  if (!writing && request.method !== 'GET') throw new AgentError('Méthode refusée.', 405);
  const { work, asset } = workTarget.parse(Object.fromEntries(new URL(request.url).searchParams));
  const { scope } = parent ? { scope: null } : await lessonAccess(request);
  if (scope instanceof Response) return scope;
  const reserved = await transaction(
    (data) => imageRecipient(data, scope, localIsoDay(new Date()), asset, work),
    { write: false }
  );
  if (!reserved) throw new AgentError('Ce travail est introuvable. Il a peut-être été retiré.', 404);
  const dir = path.join(mediaDirectory(), 'copies', hash(reserved)),
    file = path.join(dir, hash(JSON.stringify([reserved, work, asset])) + '.json');
  let previous: z.infer<typeof imageWork> | null = null;
  try {
    previous = imageWork.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (!writing) return jsonNoStore({ copy: previous });
  if (parent) {
    const note = z
      .object({ version: z.number().int().positive(), comment: z.string().trim().min(1).max(900) })
      .strict()
      .parse(body);
    if (!previous || note.version !== previous.version)
      throw new AgentError('La copie a changé. Relisez sa dernière version.', 409);
    const copy = { ...previous, feedback: note };
    await writeFileAtomically(file, JSON.stringify(copy));
    return jsonNoStore({ copy });
  }
  const input = z
    .object({ version: z.number().int().nonnegative(), answer: imageAnswer })
    .strict()
    .parse(body);
  if (input.version !== (previous?.version ?? 0))
    throw new AgentError(
      'Ta copie a déjà été changée, peut-être sur un autre appareil. Relis cette version avant de continuer.',
      409
    );
  const answer = input.answer;
  if (!answer.marks.length && !answer.reason.trim() && !answer.paper)
    throw new AgentError('Ajoute un indice, une explication ou une photo.');
  if (answer.paper && answer.paper !== previous?.current.paper) {
    try {
      const source = sharp(Buffer.from(answer.paper.slice(23), 'base64'), { limitInputPixels: 4_000_000 });
      if ((await source.metadata()).format !== 'jpeg') throw new Error();
      const clean = await source
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 76 })
        .toBuffer();
      answer.paper = 'data:image/jpeg;base64,' + clean.toString('base64');
    } catch {
      throw new AgentError('Cette photo ne s’ouvre pas. Reprends ta copie en photo.');
    }
  }
  const copy = imageWork.parse({
    version: input.version + 1,
    first: previous?.first ?? answer,
    current: answer,
  });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const references = path.join(mediaDirectory(), 'copies', 'references', asset);
  await mkdir(references, { recursive: true, mode: 0o700 });
  await writeFile(path.join(references, hash(reserved)), '', { mode: 0o600 });
  await writeFileAtomically(file, JSON.stringify(copy));
  return jsonNoStore({ copy });
}

export async function clearChildImageWork(child: string) {
  const copies = path.join(mediaDirectory(), 'copies'),
    owner = hash(child);
  await rm(path.join(copies, owner), { recursive: true, force: true });
  const refs = path.join(copies, 'references');
  let assets: string[];
  try {
    assets = await readdir(refs);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw e;
  }
  for (const asset of assets) {
    const dir = path.join(refs, asset);
    await rm(path.join(dir, owner), { force: true });
    if ((await readdir(dir)).length === 0) await rm(dir, { recursive: true, force: true });
  }
}
