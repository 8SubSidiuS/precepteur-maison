import { circle, line, svg } from '../drawing';
import type { ActivityOf } from './schema';

type Observed = ActivityOf<'light_mix' | 'perspective' | 'microscope'>;
export type Dial = { label: string; min: number; max: number; step: number; unit: string; value: number };

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const badge = (x: number, y: number, w: number, text: string, stroke = '#21394a') =>
  `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - 10).toFixed(1)}" width="${w}" height="20" rx="6" fill="#fffdf7" fill-opacity="0.95" stroke="${stroke}" stroke-width="1.5"/>` +
  `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#0f2a43" font-family="sans-serif" font-size="11.5" font-weight="700">${escapeXml(text)}</text>`;

const smallText = (x: number, y: number, text: string, color = '#21394a') =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" fill="${color}" font-family="sans-serif" font-size="12" font-weight="700">${escapeXml(text)}</text>`;

function lightColorHint([r, g, b]: number[]) {
  if (r === 0 && g === 0 && b === 0) return 'Écran éteint (noir)';
  if (r === g && g === b) return r === 100 ? 'Lumière blanche' : 'Gris';
  if (r === g && b === 0) return 'Lumière jaune';
  if (r === b && g === 0) return 'Lumière magenta (rose vif)';
  if (g === b && r === 0) return 'Lumière cyan (bleu clair)';
  if (!g && !b) return 'Lumière rouge';
  if (!r && !b) return 'Lumière verte';
  if (!r && !g) return 'Lumière bleue';
  return 'Couleur mélangée';
}

/** Chaque intersection reçoit exactement les canaux des projecteurs qui l’éclairent, y compris dans les aperçus imprimés. */
function lightSpots(rgb: number[], hint: string) {
  const sources = [{ x: 151, y: 76 }, { x: 209, y: 76 }, { x: 180, y: 118 }];
  const spot = (i: number) => `cx="${sources[i].x}" cy="${sources[i].y}" r="54"`;
  const tint = (...channels: number[]) => 'rgb(' + rgb.map((v, i) => channels.includes(i) ? v : 0).join(',') + ')';
  const layers = [
    '<rect x="5" y="5" width="350" height="192" rx="13" fill="#162435"/>',
    '<defs>' + sources.map((_, i) => `<clipPath id="spot${i}"><circle ${spot(i)}/></clipPath>`).join('') + '</defs>',
    ...sources.map((_, i) => `<circle ${spot(i)} fill="${tint(i)}"/>`),
  ];
  for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
    layers.push(`<g clip-path="url(#spot${a})"><circle ${spot(b)} fill="${tint(a, b)}"/></g>`);
  }
  layers.push(
    `<g clip-path="url(#spot0)"><g clip-path="url(#spot1)"><circle ${spot(2)} fill="${tint(0, 1, 2)}"/></g></g>`,
    ...sources.map((_, i) => `<circle ${spot(i)} fill="none" stroke="#f8f2dd" stroke-opacity=".5" stroke-width="1"/>`),
    smallText(66, 79, 'Rouge', '#ffd4bf'), smallText(292, 79, 'Vert', '#c4f5c2'), smallText(180, 188, 'Bleu', '#d2e1ff'),
    '<circle cx="180" cy="90" r="6" fill="none" stroke="#182233" stroke-width="3"/><circle cx="180" cy="90" r="6" fill="none" stroke="white" stroke-width="1.5"/>',
    smallText(180, 218, 'Au centre · ' + hint)
  );
  return svg(231, layers);
}

export function dials(a: Observed): Dial[] {
  const dial = (labelText: string, min: number, max: number, step: number, unit: string, value: number) => ({
    label: labelText,
    min,
    max,
    step,
    unit,
    value,
  });
  if (a.type === 'light_mix')
    return ['Lumière rouge', 'Lumière verte', 'Lumière bleue'].map((name, i) => dial(name, 0, 100, 5, '%', a.rgb[i]));
  if (a.type === 'perspective')
    return [
      dial('Déplacer le point de fuite F (gauche ← → droite)', 10, 90, 1, '%', a.vanishing_x),
      dial('Hauteur de la ligne d’horizon (haut ↑ ↓ bas)', 10, 80, 1, '%', a.horizon),
    ];
  return [
    dial('Zoom du microscope', 1, 4, 1, '×', a.zoom),
    dial('Zone observée de gauche à droite', 0, 100, 1, '%', 50),
    dial('Zone observée de haut en bas', 0, 100, 1, '%', 50),
  ];
}

export function sampleDials(a: Observed, after: boolean) {
  const ds = dials(a),
    values = ds.map((d) => d.value);
  if (after) {
    const index =
      a.type === 'light_mix'
        ? Math.max(
            0,
            values.findIndex((v) => v < 100)
          )
        : 0;
    const first = ds[index],
      by = a.type === 'microscope' ? 1 : 20;
    values[index] = first.value + by <= first.max ? first.value + by : Math.max(first.min, first.value - by);
  }
  return values;
}

export function observe(a: Observed, values: number[], part?: CellPart) {
  if (a.type === 'light_mix') {
    const rgb = values.map(p => Math.round(p * 255 / 100));
    const names = ['Rouge', 'Vert', 'Bleu'];
    const hint = lightColorHint(values);
    return {
      alt: 'Trois disques de lumière se recouvrent. ' + values.map((n, i) => names[i] + ' ' + n + ' %').join(', ') + '. Au centre : ' + hint + '.',
      drawing: lightSpots(rgb, hint),
      details: { rgb_255: rgb, red_percent: values[0], green_percent: values[1], blue_percent: values[2] },
    };
  }

  if (a.type === 'perspective') {
    const [x, y] = values;
    return {
      alt: `Deux rails semblent se rejoindre en F, sur la ligne d’horizon. F est à ${Math.round(x)} % de la largeur et à ${Math.round(y)} % de la hauteur du paysage depuis le haut.`,
      drawing: trackDrawing(x, y),
      details: { vanishing_x: x, horizon: y },
    };
  }
  const [zoom, x, y] = values;
  return {
    ...cellDrawing(zoom, x, y, part),
    details: { specimen: 'Épiderme d’oignon, schéma', relative_magnification: zoom, x, y },
  };
}

const sceneWidth = 360;
export const trackFrame = { top: 8, height: 200, viewHeight: 216 };
export const horizonY = (percent: number) => trackFrame.top + trackFrame.height * percent / 100;
function trackDrawing(horizontal: number, vertical: number) {
  const x = sceneWidth * horizontal / 100, y = horizonY(vertical);
  const bottom = trackFrame.top + trackFrame.height;
  // Les extrémités proches restent fixes. Chaque traverse est projetée à sa propre profondeur.
  const at = (nearX: number, depth: number) =>
    `${(x + (nearX - x) * depth).toFixed(2)},${(y + (bottom - y) * depth).toFixed(2)}`;
  const wedge = (left: number, right: number, fill: string) =>
    `<path d="M${x},${y} L${at(left, 1)} ${at(right, 1)} Z" fill="${fill}"/>`;
  const shapes = [
    '<defs><linearGradient id="sky" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#b9dded"/><stop offset="1" stop-color="#f0f3dc"/></linearGradient><clipPath id="land"><rect x="4" y="8" width="352" height="200" rx="9"/></clipPath></defs>',
    '<g clip-path="url(#land)">',
    `<rect x="4" y="4" width="352" height="${y - 4}" fill="url(#sky)"/><rect x="4" y="${y}" width="352" height="${bottom - y}" fill="#c6d6aa"/>`,
    wedge(-285, -70, '#adbf92'), wedge(405, 575, '#b7c896'), wedge(30, 330, '#d7c6a9'),
  ];
  for (let n = 16; n >= 0; n--) {
    const far = 1 / (1.13 + n * 0.52), near = 1 / (1.06 + n * 0.52);
    shapes.push(`<path d="M${at(44, far)} L${at(316, far)} ${at(316, near)} ${at(44, near)} Z" fill="#806b58"/>`);
  }
  for (const rail of [77, 283]) {
    shapes.push(wedge(rail - 4, rail + 4, '#304554'), wedge(rail - 1, rail + 2, '#c5d6d7'));
  }
  const labelX = 64;
  const pointX = Math.max(64, Math.min(296, x));
  const pointY = y - 17;
  const labelY = y + 17;
  shapes.push(
    line(4, y, 356, y, '#42748a'), '</g>',
    `<path d="M${labelX} ${labelY - 9} V${y}" stroke="#42748a" fill="none"/>`,
    badge(labelX, labelY, 108, 'Ligne d’horizon', '#42748a'),
    `<path d="M${pointX} ${pointY} L${x} ${y}" stroke="#95521d" fill="none"/>`,
    badge(pointX, pointY, 110, 'Point de fuite (F)', '#95521d'),
    `<circle cx="${x}" cy="${y}" r="8" fill="#ffcc5e" stroke="#573d22" stroke-width="2"/><circle cx="${x}" cy="${y}" r="2" fill="#573d22"/>`
  );
  return svg(trackFrame.viewHeight, shapes);
}

export const lens = { cx: 180, cy: 108, radius: 92, height: 232 };
export const cellParts = {
  wall: { label: 'Paroi', color: '#765e36', x: 50, y: 37.5, labelX: 48, labelY: 28, width: 70,
    hint: 'Suis le contour doré. La paroi entoure toute la cellule.' },
  nucleus: { label: 'Noyau', color: '#754564', x: 34.5, y: 51, labelX: 311, labelY: 28, width: 74,
    hint: 'Cherche le petit ovale violet dans la cellule dorée. C’est le noyau.' },
  cytoplasm: { label: 'Cytoplasme', color: '#89651f', x: 60, y: 59.5, labelX: 180, labelY: 217, width: 100,
    hint: 'Regarde la fine bande colorée juste à l’intérieur de la paroi. C’est le cytoplasme.' },
} as const;
export type CellPart = keyof typeof cellParts;

// The marked cell stays at (50, 50) on the slide. Panning and magnification only change the view.
function cellDrawing(zoom: number, x: number, y: number, part?: CellPart) {
  const { cx, cy, radius } = lens;
  const shapes = [
    `<defs><clipPath id="field"><circle cx="${cx}" cy="${cy}" r="${radius}"/></clipPath></defs>`,
    `<circle cx="${cx}" cy="${cy}" r="${radius + 4}" fill="#324750"/>`,
    `<g clip-path="url(#field)"><g transform="translate(${cx} ${cy}) scale(${zoom}) translate(${-x} ${-y})">`,
  ];
  const span = radius / zoom;
  for (let row = Math.floor((y - span - 37.5) / 25); row <= Math.floor((y + span - 37.5) / 25); row++) {
    const top = 37.5 + row * 25;
    const origin = 21.5 + (Math.abs(row) % 2) * 28.5;
    for (let col = Math.floor((x - span - origin) / 57); col <= Math.floor((x + span - origin) / 57); col++) {
      const left = origin + col * 57;
      const marked = row === 0 && col === 0;
      const offset = (Math.abs(col + row) % 3) * 2;
      shapes.push(
        `<g transform="translate(${left} ${top})">
          <rect width="57" height="25" fill="#927c50"/>
          <rect x=".6" y=".6" width="55.8" height="23.8" rx="3" fill="${marked ? '#eaba69' : '#d8cd9d'}"/>
          <path d="M6 4 Q22 2 49 4 Q54 5 53 13 L52 18 Q51 22 40 21 L8 20 Q4 19 5 16 Q18 18 18 13 Q19 9 6 9 Z" fill="${marked ? '#fae5b3' : '#f1ead0'}"/>
          <ellipse cx="${13 + offset}" cy="${13.5 + offset / 3}" rx="4.3" ry="3" fill="#835b79"/>
          <circle cx="${12 + offset}" cy="${13.5 + offset / 3}" r="1" fill="#5c405e"/>
        </g>`
      );
    }
  }
  shapes.push('</g></g>');
  let landmarkVisible = false;
  for (const tag of part ? [cellParts[part]] : Object.values(cellParts)) {
    const sx = cx + zoom * (tag.x - x), sy = cy + zoom * (tag.y - y);
    if (Math.hypot(sx - cx, sy - cy) > radius - 4) continue;
    landmarkVisible = true;
    shapes.push(
      `<path d="M${tag.labelX} ${tag.labelY} L${sx} ${sy}" fill="none" stroke="#fffaf0" stroke-width="3"/>`,
      `<path d="M${tag.labelX} ${tag.labelY} L${sx} ${sy}" fill="none" stroke="${tag.color}" stroke-width="1.5"/>`,
      `<circle cx="${sx}" cy="${sy}" r="4" fill="none" stroke="${tag.color}" stroke-width="1.6"/>`,
      badge(tag.labelX, tag.labelY, tag.width, tag.label, tag.color)
    );
  }
  return {
    drawing: svg(lens.height, shapes), landmarkVisible,
    alt: `Cellules de la peau d’oignon. Zoom ×${zoom}. ` + (part
      ? landmarkVisible ? cellParts[part].hint : 'La partie choisie de la cellule dorée est hors du cercle.'
      : 'La cellule dorée montre sa paroi, son noyau et son cytoplasme.'),
  };
}
