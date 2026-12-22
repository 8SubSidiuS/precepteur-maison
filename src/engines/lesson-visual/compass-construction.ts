import { replay, type Op } from '../geometry/figure';
import { formatLength } from '../geometry/measure';
import type { Pt } from '../geometry/vec';
import { circle, label, line, noteLabel, pillBadge, svg } from './drawing';
import type { CompassTask } from './recipe';

export const compassSheetHeight = 258;
export const compassRuler = { left: 24, width: 312, y: 230 };
export const centerZone = { left: 82, right: 274, top: 76, bottom: 126 };
export const sheetCenter = { x: 180, y: 98 };
export const expectedOpening = (task: CompassTask) => task.length_cm / (task.given === 'diameter' ? 2 : 1);
export const compassMaxOpening = (task: CompassTask) => Math.max(5, Math.ceil(expectedOpening(task)));
export const constructionPrompt = (task: CompassTask) =>
  `Construis un cercle de centre ${task.center} et de ${task.given === 'diameter' ? 'diamètre' : 'rayon'} ${formatLength(task.length_cm)}.`;

export function compassConstruction(task: CompassTask, center: Pt | null, opening: number, traced: boolean) {
  const ops: Op[] = [];
  if (center) {
    ops.push({ t: 'point', x: 0, y: 0 });
    const point = replay(ops).figure.points[0];
    if (point.name !== task.center) ops.push({ t: 'rename', id: point.id, name: task.center });
    if (traced) ops.push({ t: 'circle', c: { id: point.id }, r: opening });
  }
  const { figure, program } = replay(ops);
  const outline = figure.objects.find((obj) => obj.kind === 'circle');
  const maxCm = compassMaxOpening(task);
  const { left: rulerLeft, width: rulerWidth, y: rulerY } = compassRuler;
  const rulerScale = rulerWidth / maxCm;
  const shapes: string[] = [];

  // Règle graduée concrète en bas de la feuille pour lire directement l’écartement du compas.
  shapes.push(
    `<rect x="${rulerLeft - 8}" y="${rulerY - 10}" width="${rulerWidth + 16}" height="32" rx="6" fill="#f6eedc" stroke="#b9a585" stroke-width="1.3"/>`,
    line(rulerLeft, rulerY, rulerLeft + rulerWidth, rulerY, '#425b6d'),
  );
  for (let half = 0; half <= maxCm * 2; half++) {
    const cm = half / 2;
    const rx = rulerLeft + cm * rulerScale;
    const whole = half % 2 === 0;
    shapes.push(line(rx, rulerY, rx, rulerY + (whole ? 8 : 4.5), '#425b6d'));
    if (whole && (maxCm <= 7 || cm % 2 === 0 || cm === maxCm)) {
      shapes.push(noteLabel(rx, rulerY + 19, String(cm), '#21394a', 10.5));
    }
  }
  shapes.push(noteLabel(180, rulerY - 17, center ? 'Règle agrandie · ' + formatLength(opening) : 'Règle agrandie (cm)', '#425b6d', 11.5));

  if (!center) {
    shapes.push(
      `<rect x="${centerZone.left}" y="${centerZone.top}" width="${centerZone.right - centerZone.left}" height="${centerZone.bottom - centerZone.top}" rx="7" fill="#fff4d6" stroke="#c8922b" stroke-width="1.5" stroke-dasharray="4 3"/>`,
      pillBadge(sheetCenter.x, sheetCenter.y - 34, `Place le centre ${task.center}`, '#fff4d6', '#d69e3a', '#6e4009'),
      label(sheetCenter.x, sheetCenter.y + 5, task.center),
    );
  } else {
    // Même échelle sur la feuille pendant tout le réglage. La règle en dessous est agrandie.
    const radius = opening * 68 / maxCm;
    const hingeX = radius / 2;
    const hingeY = -Math.sqrt(44 ** 2 - hingeX ** 2);
    const spanEnd = rulerLeft + opening * rulerScale;
    shapes.push(
      line(rulerLeft, rulerY - 4, spanEnd, rulerY - 4, '#136f70'),
      circle(rulerLeft, rulerY - 4, 3, '#21394a'),
      circle(spanEnd, rulerY - 4, 3.5, '#ffd553'),
    );
    if (outline) shapes.push(
      `<circle class="compas-trace" cx="${center.x}" cy="${center.y}" r="${radius}" fill="none" stroke="#136f70" stroke-width="2.7" pathLength="1" stroke-dasharray="1 1"/>`
    );
    if (outline && task.given === 'diameter') shapes.push(
      `<g class="compas-diametre"><path d="M${center.x - radius} ${center.y} h${2 * radius}" fill="none" stroke="#996028" stroke-width="2" stroke-dasharray="4 2"/>
        ${circle(center.x - radius, center.y, 3, '#ffd553')}</g>`
    );
    shapes.push(
      `<g transform="translate(${center.x} ${center.y})"><g class="compas-rotation">
        <path d="M0 0 H${radius}" fill="none" stroke="#136f70" stroke-width="1.5" stroke-dasharray="3 2"/>
        <path d="M0 0 L${hingeX} ${hingeY} L${radius} 0" fill="none" stroke="#374956" stroke-width="5" stroke-linejoin="round"/>
        <path d="M1 -4 L${hingeX} ${hingeY}" fill="none" stroke="#a9c1bd" stroke-width="2.4"/>
        <path d="M${hingeX} ${hingeY} L${radius} 0" fill="none" stroke="#bd8947" stroke-width="2.6"/>
        <rect x="${hingeX - 2.4}" y="${hingeY - 10}" width="4.8" height="10" rx="2" fill="#374956"/>
        ${circle(hingeX, hingeY, 4.2, '#c2d5ce')}
        ${circle(radius, 0, 3.8, '#ffd553')}
      </g></g>`,
      circle(center.x, center.y, 3.5, '#21394a'),
      label(center.x - 12, center.y + 16, figure.points[0].name),
    );

  }

  return { drawing: svg(compassSheetHeight, shapes), program, radius: outline?.r, diameter: outline && 2 * outline.r };
}
