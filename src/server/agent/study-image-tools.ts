import { filmFrames, prepareFilm } from './study-film';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { artworks, photoCredits } from '@/engines/lesson-visual/activities/artworks';
import { diagram } from '@/engines/lesson-visual/activities/schema';
import { placeDrawing } from '@/engines/lesson-visual/activities/figures';
import { imageCredit } from '@/shared/agent/study-image';
import { text } from '@/shared/agent/plain-text';
import { prepareStudyImage } from './study-images';
import sharp from 'sharp';

const builtIn = ['railway', 'childhood', 'beech', 'magnolia'] as const;
const collectionKey = z.enum([...builtIn, 'onion', 'bookmark']);
const encoded = z
  .string()
  .min(4)
  .max(220000)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/u)
  .refine((v) => v.length % 4 === 0);
export const pictureRequest = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('collection'), item: collectionKey }).strict(),
  z.object({ mode: z.literal('commons'), page_id: z.number().int().positive() }).strict(),
  z.object({ mode: z.literal('film'), credit: imageCredit, frames: filmFrames, base64: encoded }).strict(),
  z
    .object({
      mode: z.literal('pdf'),
      credit: imageCredit,
      page: z.number().int().min(1).max(2000),
      base64: encoded,
    })
    .strict(),
  z.object({ mode: z.literal('import'), credit: imageCredit, base64: encoded }).strict(),
  z
    .object({
      mode: z.literal('illustration'),
      title: text(80),
      drawing: diagram.refine(
        (d) => !d.image && d.shapes.length > 0,
        'Choisir des formes pour le dessin original.'
      ),
    })
    .strict(),
]);
const originals = builtIn.map((item) => {
  const entry = artworks[item];
  const photo = item === 'beech' || item === 'magnolia' ? photoCredits[item] : undefined;
  return {
    item,
    title: entry.title,
    creator: entry.artist,
    date: String(entry.year),
    source: photo ? 'Wikimedia Commons' : 'National Gallery of Art',
    rights: photo?.license ?? 'Domaine public',
    license_url: photo?.url,
    url: photo?.source ?? 'https://www.nga.gov/artworks/' + ('object' in entry ? entry.object : ''),
  };
});
export const collection = [
  ...originals,
  {
    item: 'onion',
    title: 'Épiderme d’oignon au microscope',
    creator: 'SaraKasa',
    date: '15 mars 2017',
    source: 'Wikimedia Commons',
    rights: 'CC BY 4.0',
    license_url: 'https://creativecommons.org/licenses/by/4.0/',
    url: 'https://commons.wikimedia.org/wiki/File:Onion_epidermis.jpg',
  },
  {
    item: 'bookmark',
    title: 'A book mark would be better!',
    creator: 'Arlington Gregg',
    date: 'Entre 1936 et 1940',
    source: 'Library of Congress',
    rights: 'Aucune restriction de publication connue selon la collection',
    url: 'https://www.loc.gov/item/2011645389/',
  },
];
export async function preparePicture(args: z.infer<typeof pictureRequest>) {
  if (args.mode === 'film')
    return { content: await prepareFilm(Buffer.from(args.base64, 'base64'), args.credit, args.frames) };
  if (args.mode === 'commons') return (await import('./open-image-collection')).importOpenImage(args.page_id);
  if (args.mode === 'pdf')
    return (await import('./study-pdf')).preparePdfPage(
      Buffer.from(args.base64, 'base64'),
      args.page,
      args.credit
    );
  if (args.mode === 'collection') {
    const { item, url, ...credit } = collection.find((entry) => entry.item === args.item)!;
    const bytes = await readFile(
      path.join(process.cwd(), 'public', 'illustrations/oeuvres/' + item + '.webp')
    );
    return prepareStudyImage(bytes, { ...credit, origin: 'collection', source_url: url });
  }
  if (args.mode === 'illustration') {
    const drawing = placeDrawing(
      args.drawing,
      args.drawing.zones.map((_, i) => i)
    );
    return prepareStudyImage(await sharp(Buffer.from(drawing), { density: 200 }).png().toBuffer(), {
      title: args.title,
      origin: 'illustration',
      creator: 'Claude',
      source: 'Schéma construit pour cet exercice',
      rights: 'Illustration pédagogique originale',
    });
  }
  return prepareStudyImage(Buffer.from(args.base64, 'base64'), args.credit, true);
}
