/**
 * Les deux défis du permis (compétence 4.3), vérifiés GÉOMÉTRIQUEMENT sur la figure de l'enfant,
 * avec une tolérance (une construction à la main n'est jamais parfaite) :
 * - la perpendiculaire à (AB) passant par C ;
 * - un triangle isocèle ABC (CA = CB) construit au compas avec deux arcs.
 * Aucune de ces fonctions ne regarde COMMENT la figure a été faite : seulement ce qu'elle montre.
 */

import { posOf, shapeOfObject, supportOfObject, type Figure, type FigObj } from './figure';
import { formatDeg, formatLength, roundDeg, roundMm } from './measure';
import { containsPoint, distanceToShape, projectOnLine, type Shape } from './shapes';
import { dist, dot, samePoint, toDeg, type Pt } from './vec';

/** Un point à moins de 1 mm de la droite « passe par » C. */
export const DEFI_DIST_TOL_CM = 0.1;
/** Deux droites à moins de 2° de l'angle droit sont perpendiculaires. */
export const DEFI_ANGLE_TOL_DEG = 2;
/** Deux longueurs à moins de 1,2 mm d'écart sont égales. */
export const DEFI_LENGTH_TOL_CM = 0.12;

export interface DefiCheck {
  ok: boolean;
  /** Si ce n'est pas réussi : un indice doux, dit sous la forme « Pas encore… ». */
  hint: string | null;
}

/** L'angle (0° à 90°) entre deux directions de droites. */
function angleBetweenDirections(a: Pt, b: Pt): number {
  const c = Math.min(1, Math.abs(dot(a, b)));
  return toDeg(Math.acos(c));
}

/**
 * Défi (a) : y a-t-il, dans la figure, une droite (ou un segment, une demi-droite) qui passe par C
 * et qui est perpendiculaire à (AB) ?
 */
export function checkPerpendicular(f: Figure, a: Pt, b: Pt, c: Pt): DefiCheck {
  const ab = { x: b.x - a.x, y: b.y - a.y };
  const abLen = Math.hypot(ab.x, ab.y);
  if (abLen < 1e-9) return { ok: false, hint: 'Pas encore : A et B sont confondus.' };
  const dirAB = { x: ab.x / abLen, y: ab.y / abLen };

  let throughC: { angle: number } | null = null;
  let perpendicular: { gap: number } | null = null;
  for (const obj of f.objects) {
    if (obj.kind !== 'line' && obj.kind !== 'segment' && obj.kind !== 'ray') continue;
    const support = supportOfObject(f, obj);
    const shape = shapeOfObject(f, obj);
    if (!support || !shape) continue;
    const angleToAB = angleBetweenDirections(support.d, dirAB);
    const isPerpendicular = Math.abs(90 - angleToAB) <= DEFI_ANGLE_TOL_DEG;
    // Une droite passe par C si C est dessus ; un segment ou une demi-droite, si C est sur le tracé.
    const gap = distanceToShape(shape, c);
    const passes = gap <= DEFI_DIST_TOL_CM;
    if (isPerpendicular && passes) return { ok: true, hint: null };
    if (passes && !throughC) throughC = { angle: angleToAB };
    if (isPerpendicular && (!perpendicular || gap < perpendicular.gap)) perpendicular = { gap };
  }
  if (perpendicular) {
    return {
      ok: false,
      hint: `Pas encore : ta droite est bien perpendiculaire à (AB), mais elle passe à ${formatLength(roundMm(perpendicular.gap))} de C. Fais glisser l’équerre jusqu’à C.`,
    };
  }
  if (throughC) {
    return {
      ok: false,
      hint: `Pas encore : ta droite passe par C, mais elle fait ${formatDeg(roundDeg(throughC.angle))} avec (AB), pas 90°. Pose l’équerre sur (AB) pour l’avoir bien droite.`,
    };
  }
  return { ok: false, hint: 'Pas encore : trace la droite qui passe par C et qui fait un angle droit avec (AB).' };
}

export interface IsoscelesProgress {
  /** Y a-t-il un arc (ou un cercle) de centre A ? De centre B ? Un point ailleurs qu’en A et B ? Les deux côtés ? */
  arcA: boolean;
  arcB: boolean;
  pointC: boolean;
  sides: boolean;
}

/** Ce qui est déjà dans la figure, sans juger si c’est juste : sert à montrer l’étape en cours. */
export function isoscelesProgress(f: Figure, a: Pt, b: Pt): IsoscelesProgress {
  const centered = (p: Pt) =>
    f.objects.some((o) => (o.kind === 'arc' || o.kind === 'circle') && samePoint(posOf(f, o.c) ?? { x: NaN, y: NaN }, p, 1e-6));
  const others = f.points.filter((p) => !samePoint(p, a, 1e-6) && !samePoint(p, b, 1e-6));
  const segmentCount = f.objects.filter((o) => o.kind === 'segment' && others.some((p) => o.a === p.id || o.b === p.id)).length;
  return { arcA: centered(a), arcB: centered(b), pointC: others.length > 0, sides: segmentCount >= 2 };
}

function arcShapesCentered(f: Figure, center: Pt): Array<{ obj: FigObj; shape: Shape; r: number }> {
  const out: Array<{ obj: FigObj; shape: Shape; r: number }> = [];
  for (const o of f.objects) {
    if (o.kind !== 'arc' && o.kind !== 'circle') continue;
    const c = posOf(f, o.c);
    const shape = shapeOfObject(f, o);
    if (c && shape && samePoint(c, center, 1e-6)) out.push({ obj: o, shape, r: o.r });
  }
  return out;
}

/**
 * Défi (b) : un triangle ABC isocèle en C (CA = CB = `side` cm), dont le sommet C est placé à l’aide
 * de deux arcs de cercle de centres A et B, et dont les deux côtés [AC] et [BC] sont tracés.
 */
export function checkIsosceles(f: Figure, a: Pt, b: Pt, side: number): DefiCheck {
  const sideText = formatLength(side);
  const arcsA = arcShapesCentered(f, a).filter((x) => Math.abs(x.r - side) <= DEFI_LENGTH_TOL_CM);
  if (arcShapesCentered(f, a).length === 0) {
    return { ok: false, hint: `Pas encore : commence par un arc de cercle de centre A, avec le compas ouvert à ${sideText}.` };
  }
  if (arcsA.length === 0) {
    return { ok: false, hint: `Pas encore : l’arc de centre A n’a pas le bon écartement. Il faut ${sideText} (CA = CB = ${sideText}).` };
  }
  const arcsB = arcShapesCentered(f, b).filter((x) => Math.abs(x.r - side) <= DEFI_LENGTH_TOL_CM);
  if (arcShapesCentered(f, b).length === 0) {
    return { ok: false, hint: `Pas encore : fais maintenant un arc de centre B, avec le même écartement de ${sideText}.` };
  }
  if (arcsB.length === 0) {
    return { ok: false, hint: `Pas encore : l’arc de centre B n’a pas le bon écartement. Il faut ${sideText}, comme pour A.` };
  }

  const abSupport = { p: a, d: { x: (b.x - a.x) / dist(a, b), y: (b.y - a.y) / dist(a, b) } };
  const apex = f.points.find((p) => {
    if (samePoint(p, a, 1e-6) || samePoint(p, b, 1e-6)) return false;
    if (projectOnLine(p, abSupport).distance < 0.5) return false;
    const onA = arcsA.some((x) => containsPoint(x.shape, p, DEFI_DIST_TOL_CM));
    const onB = arcsB.some((x) => containsPoint(x.shape, p, DEFI_DIST_TOL_CM));
    return onA && onB;
  });
  if (!apex) {
    return { ok: false, hint: 'Pas encore : place le point C là où tes deux arcs se croisent.' };
  }

  const hasSide = (end: Pt) =>
    f.objects.some((o) => {
      if (o.kind !== 'segment') return false;
      const pa = posOf(f, o.a);
      const pb = posOf(f, o.b);
      if (!pa || !pb) return false;
      return (samePoint(pa, apex) && samePoint(pb, end, 1e-6)) || (samePoint(pb, apex) && samePoint(pa, end, 1e-6));
    });
  if (!hasSide(a) && !hasSide(b)) {
    return { ok: false, hint: 'Pas encore : trace les deux côtés [AC] et [BC] avec la règle.' };
  }
  if (!hasSide(a)) return { ok: false, hint: 'Pas encore : il manque le côté [AC].' };
  if (!hasSide(b)) return { ok: false, hint: 'Pas encore : il manque le côté [BC].' };
  return { ok: true, hint: null };
}
