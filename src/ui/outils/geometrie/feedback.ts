/**
 * Le retour immédiat et doux après chaque tracé : une phrase courte qui dit ce qui vient d'arriver.
 * (Le détail, à recopier, est dans le programme de construction.)
 */

import {
  angleBetween,
  formatDeg,
  formatLength,
  objectById,
  objectLabel,
  pointById,
  pointName,
  posOf,
  roundDeg,
  roundMm,
  dist,
  type Figure,
  type Op,
} from '@/engines/geometry';

export function feedbackFor(op: Op, after: Figure, created: string[]): string {
  const lastObject = [...created].reverse().map((id) => objectById(after, id)).find(Boolean);
  const newPoints = created.map((id) => pointById(after, id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  switch (op.t) {
    case 'point':
      return `Point ${newPoints[0]?.name ?? ''} posé. Tu peux le renommer.`.replace('  ', ' ');
    case 'segment': {
      const o = created.map((id) => objectById(after, id)).find((x) => x?.kind === 'segment');
      if (o?.kind !== 'segment') return 'Segment tracé.';
      const a = posOf(after, o.a);
      const b = posOf(after, o.b);
      return `Segment ${objectLabel(after, o)} tracé : ${a && b ? formatLength(roundMm(dist(a, b))) : ''}.`;
    }
    case 'line':
      return lastObject ? `Droite ${objectLabel(after, lastObject)} tracée.` : 'Droite tracée.';
    case 'ray':
      return lastObject ? `Demi-droite ${objectLabel(after, lastObject)} tracée.` : 'Demi-droite tracée.';
    case 'perp': {
      const foot = newPoints[0];
      const code = created.some((id) => objectById(after, id)?.kind === 'rightAngle');
      return `Perpendiculaire tracée${foot ? `, elle coupe la droite en ${foot.name}` : ''}.${code ? ' Le petit carré marque l’angle droit.' : ''}`;
    }
    case 'parallel':
      return 'Parallèle tracée.';
    case 'circle':
      return `Cercle tracé (rayon ${formatLength(op.r)}).`;
    case 'arc':
      return `Arc tracé (écartement ${formatLength(op.r)}).`;
    case 'measure': {
      const o = created.map((id) => objectById(after, id)).find((x) => x?.kind === 'measure');
      if (o?.kind !== 'measure') return 'Longueur mesurée.';
      const a = posOf(after, o.a);
      const b = posOf(after, o.b);
      return `${pointName(after, o.a)}${pointName(after, o.b)} = ${a && b ? formatLength(roundMm(dist(a, b))) : ''}`;
    }
    case 'angle': {
      const o = created.map((id) => objectById(after, id)).find((x) => x?.kind === 'angle');
      if (o?.kind !== 'angle') return 'Angle mesuré.';
      const deg = angleBetween(posOf(after, o.a) ?? { x: 0, y: 0 }, posOf(after, o.v) ?? { x: 0, y: 0 }, posOf(after, o.b) ?? { x: 1, y: 0 });
      return `Angle ${pointName(after, o.a)}${pointName(after, o.v)}${pointName(after, o.b)} = ${deg === null ? '?' : formatDeg(deg)}`;
    }
    case 'build': {
      const o = created.map((id) => objectById(after, id)).find((x) => x?.kind === 'angle');
      const name = o?.kind === 'angle' ? `${pointName(after, o.a)}${pointName(after, o.v)}${pointName(after, o.b)}` : '';
      return `Angle ${name} de ${roundDeg(op.deg)}° construit.`;
    }
    case 'equal':
      return 'Codé : ces deux segments ont la même longueur.';
    case 'rename':
      return `Le point s’appelle maintenant ${op.name.trim()}.`;
    case 'erase':
      return 'C’est effacé. Pour le remettre, clique sur « Annuler ».';
  }
}
