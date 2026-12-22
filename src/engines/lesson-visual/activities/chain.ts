import type { StudyChain } from './schema';
import { escapeSvg, line, svg } from '../drawing';

export function chainReadings(chain: StudyChain) {
  return {
    reading_method: 'Pars du cadre du haut et suis les flèches vers le bas.',
    arrow_meaning: chain.arrow_meaning,
    links: chain.links.map((link, index) => ({ from: index ? chain.links[index - 1].to : chain.start, ...link })),
  };
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined;

// Keep words together when possible. A long word may contain a combined accent or emoji sequence.
function captionRows(caption: string, limit: number) {
  const rows: string[] = [];
  let row: string[] = [];
  for (const word of caption.split(/\s+/u)) {
    const characters = segmenter ? Array.from(segmenter.segment(word), part => part.segment) : Array.from(word);
    if (row.length && row.length + 1 + characters.length > limit) {
      rows.push(row.join(''));
      row = [];
    }
    if (row.length) row.push(' ');
    while (characters.length > limit) rows.push(characters.splice(0, limit).join(''));
    row.push(...characters);
  }
  if (row.length) rows.push(row.join(''));
  return rows;
}

export function chainDrawing(chain: StudyChain) {
  const shapes: string[] = [];
  let y = 10;
  const drawNode = (name: string) => {
    const rows = captionRows(name, 20);
    const height = 18 + 20 * rows.length;
    shapes.push(`<rect x="14" y="${y}" width="332" height="${height}" rx="9" fill="#e1eeea" stroke="#28665b" stroke-width="1.7"/>`);
    rows.forEach((row, i) => shapes.push(`<text x="180" y="${y + 24 + i * 20}" text-anchor="middle" fill="#183c37" font-family="sans-serif" font-size="16" font-weight="700">${escapeSvg(row)}</text>`));
    y += height;
  };
  drawNode(chain.start);
  for (const { label, to } of chain.links) {
    const rows = captionRows(label, 18);
    const bottom = y + 20 * rows.length + 25;
    shapes.push(line(48, y + 1, 48, bottom - 6, '#355878'),
      `<path d="M41 ${bottom - 12} L48 ${bottom - 3} L55 ${bottom - 12}" fill="none" stroke="#355878" stroke-width="3"/>`);
    rows.forEach((row, i) => shapes.push(`<text x="68" y="${y + 26 + i * 20}" fill="#243f57" font-family="sans-serif" font-size="15">${escapeSvg(row)}</text>`));
    y = bottom;
    drawNode(to);
  }
  return svg(y + 10, shapes);
}
