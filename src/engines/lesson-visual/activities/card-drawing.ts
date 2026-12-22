import { escapeSvg, line, noteLabel, svg } from '../drawing';
import { cardChoices, directions, type CardGraphic, type VisualCards } from './visual-cards';

const ink = '#183951', sea = '#19716e', amber = '#db7828';
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function motif(g: CardGraphic, caption = true): string {
  switch (g.type) {
    case 'fraction': {
      const w = 300 / g.parts;
      const filled = g.filled * w;
      const hatches = range(Math.ceil(filled / 9)).map(i => {
        const x = 30 + 9 * i, width = Math.min(7, filled - 9 * i);
        return line(x, 90, x + width, 38, '#9de3d5');
      });
      return '<rect x="30" y="34" width="300" height="60" fill="#ffffff"/>' +
        '<rect x="30" y="34" width="' + filled + '" height="60" fill="' + sea + '"/>' + hatches.join('') +
        range(g.parts - 1).map(i => line(30 + w * (i + 1), 34, 30 + w * (i + 1), 94)).join('') +
        '<rect x="30" y="34" width="300" height="60" stroke="' + ink + '" stroke-width="2.5" fill="none"/>';
    }
    case 'clock': {
      const spoke = (turn: number, inner: number, outer: number, width: number, color: string) =>
        '<path d="M180 ' + (64-inner) + 'V' + (64-outer) + '" transform="rotate(' + turn + ' 180 64)" stroke="' +
        color + '" stroke-width="' + width + '" stroke-linecap="round"/>';
      return '<circle cx="180" cy="64" r="59" stroke="' + ink + '" stroke-width="3" fill="white"/>' +
        range(60).map(i => spoke(i * 6, i % 5 ? 54 : 51, 56, i % 5 ? 1 : 2, ink)).join('') +
        range(12).map(i => noteLabel(180 + 42 * Math.sin(i*Math.PI/6), 68 - 42 * Math.cos(i*Math.PI/6), String(i || 12), ink, 12)).join('') +
        spoke(30 * g.hour + g.minute/2, -4, 23, 6, ink) + spoke(6 * g.minute, -6, 34, 3, amber) + spoke(6 * g.minute, 50, 56, 3, amber) +
        '<circle cx="180" cy="64" r="3" fill="' + ink + '"/>';
    }
    case 'angle': {
      const rad = g.degrees * Math.PI / 180;
      const point = (r: number) => [180 + r * Math.cos(rad), 103 - r * Math.sin(rad)] as const;
      const arc = 'M180 103 H220 A40 40 0 0 0 ' + point(40).join(' ') + 'Z';
      return '<path d="' + arc + '" fill="#fad48b" stroke="' + amber + '" stroke-width="2"/>' +
        line(180,103,276,103) + line(180,103,...point(96)) + '<circle cx="180" cy="103" r="4" fill="' + ink + '"/>';
    }
    case 'rhythm': {
      const step = 304/g.beats.length;
      return line(28,53,332,53,'#bccac4') + g.beats.map((beat, i) => {
        const x = 28 + (i + .5) * step;
        return '<circle cx="' + x + '" cy="53" r="13" stroke="' + sea + '" stroke-width="2.5" fill="' +
          (beat === 'hit' ? sea : '#fffbf2') + '"/>' + noteLabel(x,87,String(i+1));
      }).join('') + (caption ? noteLabel(180,114,'Rond plein = frappe     •     Rond vide = silence',ink,12) : '');
    }
    case 'route': {
      const steps: number[][] = [[0,0]];
      for (const move of g.moves) {
        const [dx,dy] = directions[move], [x,y] = steps.at(-1)!;
        steps.push([x+dx,y+dy]);
      }
      const xs = steps.map(p => p[0]), ys = steps.map(p => p[1]);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      const pitch = Math.min(46, 258/(w||1), 84/(h||1));
      const position = (i: number, j: number) => [180+(i-w/2)*pitch,53+(j-h/2)*pitch];
      const points = steps.map(([x,y]) => position(x-Math.min(...xs), y-Math.min(...ys)));
      const dot = ([x,y]: number[], radius: number, color: string) =>
        '<circle cx="' + x + '" cy="' + y + '" r="' + radius + '" fill="' + color + '"/>';
      return range(w+1).map(i => range(h+1).map(j => dot(position(i,j),2,'#b1cbc3')).join('')).join('') +
        points.map(([x,y], i) => {
          if (!i) return '';
          const [a,b] = points[i-1];
          return line(a,b,x,y,sea) + '<path d="M-4 -4L2 0L-4 4" transform="translate(' + (x+a)/2 + ' ' + (y+b)/2 +
            ') rotate(' + Math.atan2(y-b,x-a)*180/Math.PI + ')" stroke="' + sea + '" stroke-width="2" fill="none"/>';
        }).join('') + dot(points[0],5,amber) + dot(points.at(-1)!,4,ink) +
        (caption ? dot([104,115],5,amber) + noteLabel(136,119,'Départ',ink,12) +
        dot([196,115],4,ink) + noteLabel(229,119,'Arrivée',ink,12) : '');
    }
    case 'composition': {
      const y = 1.28 * g.horizon;
      return '<rect width="360" height="128" fill="#b9dded"/><circle cx="' + g.sun*3.6 + '" cy="' + y*.5 +
        '" r="' + Math.min(14, y*.4) + '" fill="#fcb957" stroke="#ac5c2c"/><path d="M0 ' + y + 'H360V128H0Z" fill="#438e94"/>' +
        line(0,y,360,y,ink) + range(4).map(i => line(15+i*68,y+10,56+i*68,y+10,'#8bd3ca')).join('');
    }
  }
}

export function graphicDrawing(graphic: CardGraphic) {
  // Crop the unused margins on small screens. Legends use real, scalable HTML.
  const [x, width, height] = graphic.type === 'clock' ? [100, 160, 128]
    : graphic.type === 'angle' ? [62, 236, 128]
    : graphic.type === 'route' || graphic.type === 'rhythm' ? [0, 360, 106]
    : [0, 360, 128];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [x, 0, width, height].join(' ') +
    '"><rect width="360" height="128" fill="#fffbf2"/>' + motif(graphic, false) + '</svg>';
}

// The MCP gets a bounded overview. The browser uses real text, reflowing at any font size.
function lines(value: string) {
  const rows: string[] = [];
  let row = '', width = 0;
  for (const word of value.split(/\s+/u)) {
    const size = (c: string) => /[il'.,! ]/u.test(c) ? 5 : /[a-zà-ÿ0-9]/u.test(c) ? 9 : 14;
    if (row && width + 5 + Array.from(word).reduce((n,c) => n + size(c),0) > 316) {
      rows.push(row); row = ''; width = 0;
    }
    if (row) { row += ' '; width += 5; }
    for (const c of word) {
      if (width + size(c) > 316) { rows.push(row); row = ''; width = 0; }
      row += c; width += size(c);
    }
  }
  return [...rows, row];
}

export function cardsDrawing(activity: VisualCards, solved: boolean) {
  const parts: string[] = [];
  let y = 8;
  const paragraph = (value: string, color: string, bold = false) => {
    for (const row of lines(value)) {
      y += 17;
      parts.push('<text x="20" y="' + y + '" font-family="sans-serif" font-size="13" font-weight="' +
        (bold ? 'bold' : 'normal') + '" fill="' + color + '">' + escapeSvg(row) + '</text>');
    }
    y += 5;
  };
  if (!solved) paragraph('Étiquettes disponibles · ' + cardChoices(activity).join(' / '), sea, true);
  activity.cards.forEach((card, index) => {
    if (index || !solved) { y += 6; parts.push(line(20,y,340,y,'#d7e1d9')); y += 6; }
    paragraph((index + 1) + '. ' + card.clue, ink, true);
    if (card.focus) paragraph('À observer · ' + card.focus, sea);
    if (card.graphic) {
      parts.push('<g transform="translate(0 ' + y + ')">' + motif(card.graphic) + '</g>');
      y += 128;
    }
    if (solved) { paragraph(card.label, sea, true); paragraph(card.explanation, ink); }
  });
  return svg(y + 12, parts);
}
