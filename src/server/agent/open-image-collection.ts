import { AgentError } from './storage';
import { imageCredit } from '@/shared/agent/study-image';
import { prepareStudyImage } from './study-images';

type Metadata = Record<string, { value?: string }>;
type Page = {
  pageid: number;
  ns: number;
  title: string;
  imageinfo?: { url: string; thumburl?: string; size?: number; mime: string; extmetadata?: Metadata }[];
};
function plain(raw: string) {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
async function getLimited(url: URL, max: number) {
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(9000),
    headers: { 'User-Agent': 'Precepteur/2 (educational media)' },
  });
  if (!res.ok || !res.body)
    throw new AgentError('La collection d’images en ligne ne répond pas. Réessayez plus tard ou choisissez une image déjà fournie par Précepteur.', 503);
  const reader = res.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new AgentError('Cette image est trop lourde pour Précepteur. Choisissez-en une autre.', 413);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}
async function pages(fields: Record<string, string>) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata',
    iiurlwidth: '1200',
    iiextmetadatafilter: 'Artist|Credit|DateTimeOriginal|LicenseShortName|LicenseUrl',
    ...fields,
  }).toString();
  const bytes = await getLimited(url, 512 * 1024);
  return (JSON.parse(bytes.toString()).query?.pages ?? []) as Page[];
}
function record(page: Page) {
  const info = page.imageinfo?.[0],
    meta = info?.extmetadata;
  if (!info || !meta || page.ns !== 6 || !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime))
    return;
  const rights = plain(meta.LicenseShortName?.value ?? '');
  if (!/^(?:CC0(?: 1\.0)?|Public domain|CC BY(?:-SA)? [1-4]\.0)$/iu.test(rights)) return;
  const title = page.title.replace(/^File:/, '').replace(/\.(jpe?g|png|webp)$/i, '');
  const credit = imageCredit.safeParse({
    origin: 'collection',
    title,
    creator: plain(meta.Artist?.value ?? ''),
    source: 'Wikimedia Commons',
    source_url: 'https://commons.wikimedia.org/?curid=' + page.pageid,
    rights,
    ...(meta.LicenseUrl?.value?.startsWith('https://creativecommons.org/') && {
      license_url: meta.LicenseUrl.value,
    }),
    ...(meta.DateTimeOriginal?.value && { date: plain(meta.DateTimeOriginal.value) }),
  });
  if (credit.success) return { item: page.pageid, credit: credit.data, download: info.size && info.size<=8*1024*1024 ? info.url : (info.thumburl ?? info.url) };
}
export async function findOpenImages(query: string) {
  const results = await pages({
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: query + ' filetype:bitmap',
    gsrlimit: '10',
  });
  return results.map(record).flatMap((r) => (r ? [{ item: r.item, credit: r.credit }] : []));
}
export async function importOpenImage(id: number) {
  const found = (await pages({ pageids: String(id) })).map(record).find((r) => r?.item === id);
  if (!found) throw new AgentError('Cette image ou le nom de son auteur est introuvable. Choisissez un autre résultat.');
  const url = new URL(found.download);
  if (!['https://upload.wikimedia.org','https://thumb.wikimedia.org'].includes(url.origin) || url.username || url.password)
    throw new AgentError('Adresse de collection inattendue.');
  return prepareStudyImage(await getLimited(url, 8 * 1024 * 1024), found.credit);
}
