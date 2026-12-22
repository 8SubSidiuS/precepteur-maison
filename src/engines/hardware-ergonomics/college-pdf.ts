import fontkit from '@pdf-lib/fontkit';
import { studyMapDrawing } from '../lesson-visual/activities/figures';
import type { StudyMap } from '../lesson-visual/activities/schema';
import { type PDFImage, PDFDocument, PDFFont, PDFPage, rgb } from 'pdf-lib';
import type { PapStrip16cmExport } from './college-output-engine';
import { frenchDate, soberAutonomyCertificate, tidyStripLine } from '@/ui/mission-end/text';

interface CircleDrawing { label:string; center:{x:number;y:number}; radius:number }
export interface HomeworkPdfOptions {
  title?: string;
  statement?: string;
  documents?: { title: string; lines: string[]; sketch?:StudyMap; circle?: CircleDrawing }[];
  verified?: boolean;
  pending?: boolean;
  /** Injection locale pour les tests / les exports exécutés hors navigateur. */
  fallbackFontBytes?: Uint8Array[];
}

export class HomeworkPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HomeworkPdfError';
  }
}

// Dessin reconstruit localement depuis les coordonnées, jamais de capture de l’écran
// ni de chargement distant. La légende reste aussi du texte sélectionnable.
async function embedSketch(pdf: PDFDocument, map: StudyMap) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([studyMapDrawing(map)], {type:'image/svg+xml;charset=utf-8'}));
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 3 * img.naturalWidth;
    canvas.height = 3 * img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error();
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const png = await new Promise<Blob>((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(), 'image/png'));
    return await pdf.embedPng(await png.arrayBuffer());
  } catch {
    throw new HomeworkPdfError('Le croquis n’a pas pu être ajouté. Réessaie ou imprime la bandelette avec ton dessin.');
  } finally { URL.revokeObjectURL(url); }
}

const FONT_PATHS = ['/fonts/NotoSans-Regular.ttf', '/fonts/NotoSansMath-Regular.ttf', '/fonts/NotoSansSymbols-Regular.ttf', '/fonts/NotoSansSymbols2-Regular.ttf'];
const fontLoads = new Map<string, Promise<Uint8Array>>();

function loadFont(path: string): Promise<Uint8Array> {
  const existing = fontLoads.get(path);
  if (existing) return existing;
  const promise = fetch(path).then(async (response) => {
    if (!response.ok) throw new HomeworkPdfError('Le PDF n’a pas pu être préparé. Tes réponses sont gardées. Vérifie la connexion, puis réessaie.');
    return new Uint8Array(await response.arrayBuffer());
  }).catch((error) => {
    fontLoads.delete(path);
    throw error instanceof HomeworkPdfError ? error : new HomeworkPdfError('Le PDF n’a pas pu être préparé. Tes réponses sont gardées. Vérifie la connexion, puis réessaie.');
  });
  fontLoads.set(path, promise);
  return promise;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const CM = 72 / 2.54;
const STRIP_WIDTH = 16 * CM;
const LEFT = (A4_WIDTH - STRIP_WIDTH) / 2;
const CONTENT_X = LEFT + 3.5 * CM + 14;
const CONTENT_WIDTH = STRIP_WIDTH - 3.5 * CM - 28;
const TOP = A4_HEIGHT - 55;
const BOTTOM = 68;
const INK = rgb(0.12, 0.19, 0.26);
const SOFT = rgb(0.35, 0.40, 0.45);
const RULE = rgb(0.70, 0.74, 0.77);
const segmenter = new Intl.Segmenter('fr', { granularity: 'grapheme' });

/**
 * Une copie PDF autonome des textes réellement enregistrés, produite sur l'appareil.
 * La même entrée donne les mêmes octets (y compris les métadonnées PDF) : une
 * nouvelle sauvegarde identique ne crée donc pas de faux doublon dans le cartable.
 */
export async function generateHomeworkPdf(
  strip: PapStrip16cmExport,
  includeDraft: boolean,
  fontBytes?: Uint8Array,
  options: HomeworkPdfOptions = {},
): Promise<Uint8Array> {
  const title = options.title?.trim() || strip.exerciseReference;
  const sourceText = [title, options.statement ?? '', ...(options.documents ?? []).flatMap(doc => [doc.title, ...doc.lines]), strip.learnerName, strip.subjectLabel, strip.exerciseReference,
    strip.autonomyCertificateText, ...strip.formattedAnswerLines.flatMap((line) =>
      [line.finalText, line.underlinedConclusion, ...(includeDraft ? [line.childInitialDraft] : [])])].join('\n');
  if (sourceText.length > 500_000) throw new HomeworkPdfError('Ce devoir est trop long pour un seul PDF. Tu peux imprimer ta bandelette.');

  const [regularBytes, fallbackBytes] = await Promise.all([
    fontBytes ?? loadFont(FONT_PATHS[0]),
    options.fallbackFontBytes ?? Promise.all(FONT_PATHS.slice(1).map(loadFont)),
  ]);
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const fonts = await Promise.all([regularBytes, ...fallbackBytes].map((bytes) => document.embedFont(bytes, { subset: true })));
  const characterSets = fonts.map((font) => new Set(font.getCharacterSet()));
  const fontForCharacter = (character: string): PDFFont => {
    const point = character.codePointAt(0)!;
    const index = characterSets.findIndex((set) => set.has(point));
    if (index < 0) {
      // A missing glyph must not silently become a blank square in a child's answer.
      throw new HomeworkPdfError(`Le PDF ne sait pas écrire le signe « ${character} ». Ta réponse reste enregistrée dans Précepteur. Tu peux imprimer ta bandelette.`);
    }
    return fonts[index];
  };
  const runs = (text: string): { text: string; font: PDFFont }[] => {
    const result: { text: string; font: PDFFont }[] = [];
    for (const character of text) {
      const font = fontForCharacter(character);
      const last = result.at(-1);
      if (last?.font === font) last.text += character;
      else result.push({ text: character, font });
    }
    return result;
  };
  const width = (text: string, size: number) => runs(text).reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, size), 0);

  // Pagination is performed ourselves, including words without spaces. drawText
  // must never clip a long answer or silently drop the end of a paragraph.
  const wrap = (text: string, size: number, maxWidth = CONTENT_WIDTH): string[] => {
    const result: string[] = [];
    for (const paragraph of text.replace(/\r\n?/gu, '\n').replace(/\t/gu, '    ').split('\n')) {
      if (!paragraph) { result.push(''); continue; }
      let line = '';
      for (const { segment } of segmenter.segment(paragraph)) {
        if (line && width(line + segment, size) > maxWidth) {
          const lastSpace = line.search(/\s+\S*$/u);
          if (lastSpace > 0 && line.slice(lastSpace).trim()) {
            const spaceEnd = lastSpace + line.slice(lastSpace).match(/^\s+/u)![0].length;
            result.push(line.slice(0, spaceEnd));
            line = line.slice(spaceEnd);
          } else {
            result.push(line);
            line = '';
          }
        }
        // A single grapheme can consist of many combining marks. Keep it intact
        // unless it cannot physically fit; then fail visibly instead of clipping.
        if (width(line + segment, size) > maxWidth) {
          if (line) result.push(line);
          line = '';
          if (width(segment, size) > maxWidth) throw new HomeworkPdfError('Un signe de ta réponse est trop large pour le PDF. Tu peux imprimer ta bandelette.');
        }
        line += segment;
      }
      result.push(line);
    }
    return result;
  };

  let page: PDFPage;
  let y = TOP;
  const draw = (text: string, x: number, baseline: number, size: number, color = INK) => {
    for (const run of runs(text)) {
      page.drawText(run.text, { x, y: baseline, size, font: run.font, color });
      x += run.font.widthOfTextAtSize(run.text, size);
    }
  };
  const newPage = () => {
    if (document.getPageCount() >= 300) throw new HomeworkPdfError('Ce devoir prend trop de pages pour un seul PDF. Tu peux imprimer ta bandelette.');
    page = document.addPage([A4_WIDTH, A4_HEIGHT]);
    y = TOP - 28;
    page.drawRectangle({ x: LEFT, y: BOTTOM - 16, width: STRIP_WIDTH, height: TOP - BOTTOM + 28, borderColor: RULE, borderWidth: 0.6, borderDashArray: [3, 3] });
    page.drawLine({ start: { x: CONTENT_X - 14, y: TOP - 18 }, end: { x: CONTENT_X - 14, y: BOTTOM - 6 }, thickness: 0.8, color: RULE });
    draw('Bandelette à découper · 16 cm', LEFT + 10, TOP, 8, SOFT);
    draw('Marge du professeur', LEFT + 8, TOP - 32, 7, SOFT);
    draw('Remarques', LEFT + 8, TOP - 45, 7, SOFT);
    if (document.getPageCount() > 1) {
      draw('Suite du devoir', CONTENT_X, y, 10, SOFT);
      y -= 24;
    }
  };
  const ensureSpace = (height: number) => { if (y - height < BOTTOM) newPage(); };
  const blocks: { text: string; size: number; color: typeof INK; gap: number; keepWithNext: boolean; sketch?:PDFImage; circle?: CircleDrawing }[] = [];
  const paragraph = (text: string, size = 10.5, color = INK, gap = 8, keepWithNext = false) => {
    blocks.push({ text, size, color, gap, keepWithNext });
  };
  const heading = (text: string) => {
    paragraph(text, 11.5, INK, 4, true);
  };

  newPage();
  if (options.pending) heading('Brouillon · À relire avec un adulte');
  paragraph(title, 14, INK, 7);
  paragraph(`${strip.subjectLabel} · ${strip.exerciseReference}`, 9, SOFT, 3);
  paragraph(`${strip.learnerName} · ${frenchDate(strip.headerDateFormatted)}`, 9, SOFT, 16);
  if (options.statement?.trim()) {
    heading('Énoncé du devoir');
    paragraph(options.statement.trim());
  }
  for (const doc of options.documents ?? []) {
    heading(doc.title);
    doc.lines.forEach(line => paragraph(line, 10, INK, 4, !!doc.circle));
    if (doc.sketch) blocks[blocks.length-1].sketch = await embedSketch(document,doc.sketch);
    if (doc.circle) {
      // The child's radius is printed at full scale when it fits the strip.
      const reduced = doc.circle.radius * 2 * CM > CONTENT_WIDTH - 20;
      paragraph(reduced ? 'Dessin réduit · Mesures indiquées en cm' : 'Échelle 1 à 1 si imprimé à 100 %', 9, SOFT, 4);
      blocks[blocks.length - 1].circle = doc.circle;
    }
  }
  heading('Réponses enregistrées');
  strip.formattedAnswerLines.forEach((item, index) => {
    const line = tidyStripLine(item, { verified: options.verified ?? false });
    heading('Étape ' + (/^\d+$/u.test(item.stepBadge) ? item.stepBadge : index + 1));
    paragraph(line.text);
    if (line.conclusion) paragraph(line.conclusion);
    if (includeDraft && item.childInitialDraft.trim()) {
      paragraph('Essai de l’élève :', 9, SOFT, 1, true);
      paragraph(item.childInitialDraft, 9, SOFT);
    }
  });
  heading('Trace du travail');
  paragraph(soberAutonomyCertificate(strip.autonomyCertificateText), 8.5, SOFT);

  // Keep short paragraphs whole, and keep headings/trace labels with the next
  // paragraph. A paragraph larger than a fresh page still flows over several
  // pages. This prevents a lone final word (e.g. « trouvée. ») at the next top.
  const radiusOnPage = (c: CircleDrawing) => Math.min(c.radius * CM, (CONTENT_WIDTH - 20) / 2);
  const sketchHeight = (img?:PDFImage) => img ? CONTENT_WIDTH * img.height / img.width + 20 : 0;
  const figureHeight = (c?: CircleDrawing) => c ? radiusOnPage(c) * 2 + 22 : 0;
  const freshPageCapacity = TOP - 52 - BOTTOM;
  for (let index = 0; index < blocks.length;) {
    const group = [];
    do {
      const block = blocks[index++];
      group.push({ ...block, lines: wrap(block.text, block.size) });
    } while (group.at(-1)!.keepWithNext && index < blocks.length);
    const groupHeight = group.reduce((sum, block) => sum + block.lines.length * block.size * 1.5 + block.gap + figureHeight(block.circle) + sketchHeight(block.sketch), 0) - group.at(-1)!.gap;
    if (groupHeight <= freshPageCapacity) {
      ensureSpace(groupHeight);
    } else {
      // The answer itself may fill several pages. Reserve the heading chain
      // plus its first line, without attempting to fit the whole answer.
      const headingHeight = group.slice(0, -1).reduce((sum, block) => sum + block.lines.length * block.size * 1.5 + block.gap, 0);
      ensureSpace(Math.min(freshPageCapacity, headingHeight + group.at(-1)!.size * 1.5));
    }
    for (const block of group) {
      const lineHeight = block.size * 1.5;
      for (const line of block.lines) {
        ensureSpace(lineHeight);
        draw(line, CONTENT_X, y, block.size, block.color);
        y -= lineHeight;
      }
      if (block.sketch) {
        const height = sketchHeight(block.sketch);
        ensureSpace(height);
        y -= height;
        page!.drawImage(block.sketch,{x:CONTENT_X,y:y+16,width:CONTENT_WIDTH,height:height-20});
      }
      if (block.circle) {
        const c = block.circle;
        const radius = radiusOnPage(c);
        ensureSpace(figureHeight(c));
        const x = CONTENT_X + radius + 10 + (c.center.x - 82) / 192 * (CONTENT_WIDTH - 20 - 2*radius);
        y -= radius + 6 + (c.center.y - 76) / 5;
        page!.drawCircle({x,y,size:radius,borderWidth:1,borderColor:INK});
        page!.drawLine({start:{x,y},end:{x:x+radius,y},color:INK,thickness:0.8});
        page!.drawCircle({x,y,size:1.9,color:INK});
        draw(c.label, x-4, y+4, 8);
        y -= radius + 16 - (c.center.y - 76) / 5;
      }
      y -= block.gap;
    }
  }

  const pageCount = document.getPageCount();
  for (const [index, currentPage] of document.getPages().entries()) {
    page = currentPage;
    draw(`Précepteur · ${index + 1} / ${pageCount}`, LEFT, 36, 8, SOFT);
  }
  document.setTitle(title);
  document.setAuthor(strip.learnerName);
  document.setSubject('Énoncé et réponses enregistrées dans Précepteur');
  document.setCreator('Précepteur — génération locale');
  document.setProducer('Précepteur — pdf-lib');
  // These technical dates are deliberately fixed. The actual homework date is
  // printed above, and cartable metadata records the real time of saving.
  const stableDate = new Date('2000-01-01T00:00:00.000Z');
  document.setCreationDate(stableDate);
  document.setModificationDate(stableDate);
  return document.save();
}
