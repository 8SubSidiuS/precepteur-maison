/**
 * La figure de l'enfant : des points nommés (A, B, C…) et des tracés (segments, droites, demi-droites,
 * cercles, arcs, codages, mesures), construits UNE OPÉRATION À LA FOIS.
 *
 * Tout est une fonction pure : la figure est le résultat de la liste des opérations (`replay`).
 * Annuler, c'est rejouer une opération de moins. Chaque opération écrit aussi sa phrase du
 * « programme de construction » (« Je trace le segment [AB] de 5 cm. »), avec les noms FINAUX des points
 * (si l'enfant renomme A en M, tout le programme parle de M), et la phrase disparaît si le tracé est effacé.
 *
 * Coordonnées en cm, y vers le haut (voir `vec.ts`).
 */

import { angleBetween, formatDeg, formatLength, roundDeg, roundMm } from './measure';
import {
  arcOf,
  circleOf,
  containsPoint,
  lineThrough,
  projectOnLine,
  rayThrough,
  segmentOf,
  supportOf,
  type Shape,
  type Support,
} from './shapes';
import type { SnapInput } from './snap';
import { SAME_POINT_CM, add, dist, perp, rotate, samePoint, scale, sub, toRad, unit, type Pt } from './vec';

/* ------------------------------------------------------------------ */
/* Modèle                                                              */
/* ------------------------------------------------------------------ */

export interface FigPoint {
  id: string;
  name: string;
  x: number;
  y: number;
}

export type FigObj =
  | { id: string; kind: 'segment'; a: string; b: string }
  | { id: string; kind: 'ray'; a: string; b: string }
  /** Droite : passe par `a`, de direction `d` (unitaire). `b` est un second point nommé s'il y en a un. */
  | { id: string; kind: 'line'; a: string; b: string | null; d: Pt; label: string | null }
  | { id: string; kind: 'circle'; c: string; r: number }
  | { id: string; kind: 'arc'; c: string; r: number; from: number; span: number }
  /**
   * Codage de l'angle droit : sommet `at`, deux côtés de directions unitaires `u` et `v`. `lines` : les deux tracés
   * que le codage marque (la droite de départ et la perpendiculaire) ; il disparaît avec l'un d'eux.
   */
  | { id: string; kind: 'rightAngle'; at: string; u: Pt; v: Pt; lines?: readonly [string, string] }
  /** Codage « même longueur » : `ticks` petits traits sur les segments `a` et `b`. */
  | { id: string; kind: 'equal'; a: string; b: string; ticks: number }
  /** Mesure d'une longueur affichée le long du segment AB. */
  | { id: string; kind: 'measure'; a: string; b: string }
  /** Mesure d'un angle ∠(a, v, b) de sommet v. */
  | { id: string; kind: 'angle'; a: string; v: string; b: string };

export interface Figure {
  points: FigPoint[];
  objects: FigObj[];
  /** Compteur d'identifiants (déterministe : rejouer les mêmes opérations redonne les mêmes id). */
  seq: number;
  /** Compteur des droites sans nom de point (d1, d2…). */
  lines: number;
}

export const EMPTY_FIGURE: Figure = { points: [], objects: [], seq: 0, lines: 0 };

/** Un point existant (par son id) ou un endroit de la feuille où en créer un. */
export type Ref = { id: string } | { x: number; y: number };

export type Op =
  | { t: 'point'; x: number; y: number; on?: string[] }
  | { t: 'segment'; a: Ref; b: Ref }
  | { t: 'line'; a: Ref; b: Ref }
  | { t: 'ray'; a: Ref; b: Ref }
  | { t: 'perp'; line: string; through: Ref; u: Pt; side: 1 | -1 }
  | { t: 'parallel'; line: string; through: Ref }
  | { t: 'circle'; c: Ref; r: number }
  | { t: 'arc'; c: Ref; r: number; from: number; span: number }
  | { t: 'measure'; a: Ref; b: Ref }
  | { t: 'angle'; a: Ref; v: Ref; b: Ref }
  | { t: 'build'; v: Ref; a: Ref; deg: number; ccw: boolean; len: number }
  | { t: 'equal'; a: string; b: string }
  | { t: 'rename'; id: string; name: string }
  | { t: 'erase'; id: string };

/** Une phrase du programme de construction. Elle disparaît si l'un des objets dont elle parle est effacé. */
export interface Sentence {
  needs: string[];
  text: (figure: Figure) => string;
}

export type ApplyResult =
  | { ok: true; figure: Figure; sentences: Sentence[]; created: string[] }
  | { ok: false; reason: string };

/* ------------------------------------------------------------------ */
/* Lecture de la figure                                                */
/* ------------------------------------------------------------------ */

export const pointById = (f: Figure, id: string): FigPoint | undefined => f.points.find((p) => p.id === id);
export const objectById = (f: Figure, id: string): FigObj | undefined => f.objects.find((o) => o.id === id);

export function pointName(f: Figure, id: string): string {
  return pointById(f, id)?.name ?? '?';
}

export function posOf(f: Figure, id: string): Pt | null {
  const p = pointById(f, id);
  return p ? { x: p.x, y: p.y } : null;
}

export function findPointAt(f: Figure, p: Pt, eps: number = SAME_POINT_CM): FigPoint | undefined {
  return f.points.find((q) => samePoint(q, p, eps));
}

/** Le tracé géométrique d'un objet (segment, demi-droite, droite, cercle, arc), ou `null` pour un codage ou une mesure. */
export function shapeOfObject(f: Figure, o: FigObj): Shape | null {
  switch (o.kind) {
    case 'segment': {
      const a = posOf(f, o.a);
      const b = posOf(f, o.b);
      return a && b ? segmentOf(a, b) : null;
    }
    case 'ray': {
      const a = posOf(f, o.a);
      const b = posOf(f, o.b);
      return a && b ? rayThrough(a, b) : null;
    }
    case 'line': {
      const a = posOf(f, o.a);
      return a ? { kind: 'line', p: a, d: o.d } : null;
    }
    case 'circle': {
      const c = posOf(f, o.c);
      return c ? circleOf(c, o.r) : null;
    }
    case 'arc': {
      const c = posOf(f, o.c);
      return c ? arcOf(c, o.r, o.from, o.span) : null;
    }
    default:
      return null;
  }
}

/** La droite qui porte une droite, un segment ou une demi-droite de la figure. */
export function supportOfObject(f: Figure, o: FigObj): Support | null {
  const shape = shapeOfObject(f, o);
  return shape ? supportOf(shape) : null;
}

/** Les objets qu'on peut viser (ceux qui ont un tracé). */
export function drawnObjects(f: Figure): Array<{ id: string; shape: Shape; obj: FigObj }> {
  const out: Array<{ id: string; shape: Shape; obj: FigObj }> = [];
  for (const obj of f.objects) {
    const shape = shapeOfObject(f, obj);
    if (shape) out.push({ id: obj.id, shape, obj });
  }
  return out;
}

export interface SnapFilter {
  /** Les types d'objets qu'on peut viser (par défaut : tous les tracés). */
  kinds?: ReadonlyArray<FigObj['kind']>;
  /** Un seul objet visable (par exemple la droite sur laquelle l'équerre est posée). */
  only?: string;
  /** Chercher les intersections parmi TOUS les tracés, même ceux qu'on ne peut pas viser directement. */
  allIntersections?: boolean;
}

/** Prépare l'aimantation : les points et les tracés de la figure, selon ce qu'on peut viser. */
export function snapInputFor(
  f: Figure,
  base: Pick<SnapInput, 'radius' | 'grid' | 'roundFree' | 'intersections' | 'usePoints'>,
  filter: SnapFilter = {}
): SnapInput {
  const all = drawnObjects(f).map((d) => ({ id: d.id, shape: d.shape, obj: d.obj }));
  const shapes = all
    .filter((d) => (filter.kinds ? filter.kinds.includes(d.obj.kind) : true))
    .filter((d) => (filter.only ? d.id === filter.only : true))
    .map((d) => ({ id: d.id, shape: d.shape }));
  return {
    ...base,
    points: f.points.map((p) => ({ id: p.id, x: p.x, y: p.y })),
    shapes,
    ...(filter.allIntersections ? { intersectionShapes: all.map((d) => ({ id: d.id, shape: d.shape })) } : {}),
  };
}

/** « [AB] », « (AB) », « [AB) » : le nom court d'un tracé, pour les phrases. */
export function objectLabel(f: Figure, o: FigObj): string {
  const n = (id: string) => pointName(f, id);
  switch (o.kind) {
    case 'segment':
      return `[${n(o.a)}${n(o.b)}]`;
    case 'ray':
      return `[${n(o.a)}${n(o.b)})`;
    case 'line':
      return o.b ? `(${n(o.a)}${n(o.b)})` : `(${o.label ?? 'd'})`;
    case 'circle':
      return `le cercle de centre ${n(o.c)}`;
    case 'arc':
      return `l’arc de cercle de centre ${n(o.c)}`;
    case 'rightAngle':
      return `l’angle droit en ${n(o.at)}`;
    case 'equal':
      return 'le codage de deux longueurs égales';
    case 'measure':
      return `la mesure de [${n(o.a)}${n(o.b)}]`;
    case 'angle':
      return `l’angle ${n(o.a)}${n(o.v)}${n(o.b)}`;
  }
}

/** La droite qui porte un objet, écrite « (AB) » : pour un segment [AB], une demi-droite [AB) ou la droite (AB). */
export function supportLabel(f: Figure, o: FigObj): string {
  const n = (id: string) => pointName(f, id);
  if (o.kind === 'segment' || o.kind === 'ray') return `(${n(o.a)}${n(o.b)})`;
  if (o.kind === 'line') return o.b ? `(${n(o.a)}${n(o.b)})` : `(${o.label ?? 'd'})`;
  return objectLabel(f, o);
}

/* ------------------------------------------------------------------ */
/* Noms des points                                                     */
/* ------------------------------------------------------------------ */

/** A, B, C… Z, puis A′, B′… (notation d'élève : A’). */
export function nameForIndex(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return letter + "'".repeat(Math.floor(index / 26));
}

/** Le premier nom libre dans l'ordre alphabétique. */
export function nextPointName(f: Figure): string {
  const used = new Set(f.points.map((p) => p.name));
  for (let i = 0; i < 26 * 4; i += 1) {
    const name = nameForIndex(i);
    if (!used.has(name)) return name;
  }
  return `P${f.points.length + 1}`;
}

/** Vérifie un nom tapé par l'enfant. Renvoie le nom propre, ou la raison (douce) du refus. */
export function checkPointName(f: Figure, id: string, raw: string): { ok: true; name: string } | { ok: false; reason: string } {
  const name = raw.trim().replace(/[’′]/gu, "'");
  if (!name) return { ok: false, reason: 'Écris une lettre pour nommer le point.' };
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-z0-9']{0,2}$/u.test(name)) {
    return { ok: false, reason: 'Un nom de point, c’est une lettre (A, B, M…), parfois avec un petit chiffre ou une apostrophe.' };
  }
  const clash = f.points.find((p) => p.name === name && p.id !== id);
  if (clash) return { ok: false, reason: `Le nom ${name} est déjà pris par un autre point.` };
  return { ok: true, name };
}

/* ------------------------------------------------------------------ */
/* Effacer : ce qui dépend de ce qu'on efface                          */
/* ------------------------------------------------------------------ */

function objectUsesPoint(o: FigObj, pid: string): boolean {
  switch (o.kind) {
    case 'segment':
    case 'ray':
    case 'measure':
      return o.a === pid || o.b === pid;
    case 'line':
      return o.a === pid || o.b === pid;
    case 'circle':
    case 'arc':
      return o.c === pid;
    case 'rightAngle':
      return o.at === pid;
    case 'angle':
      return o.a === pid || o.v === pid || o.b === pid;
    case 'equal':
      return false;
  }
}

/** Tout ce qui disparaît si on efface `id` : lui-même, puis ce qui est tracé à partir de lui. */
export function dependentsOf(f: Figure, id: string): string[] {
  const removed = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const o of f.objects) {
      if (removed.has(o.id)) continue;
      const usesPoint = [...removed].some((rid) => objectUsesPoint(o, rid));
      const usesObject =
        (o.kind === 'equal' && (removed.has(o.a) || removed.has(o.b))) ||
        (o.kind === 'rightAngle' && Boolean(o.lines?.some((lineId) => removed.has(lineId))));
      if (usesPoint || usesObject) {
        removed.add(o.id);
        grew = true;
      }
    }
  }
  return [...removed];
}

/* ------------------------------------------------------------------ */
/* Appliquer une opération                                             */
/* ------------------------------------------------------------------ */

const FAIL = (reason: string): ApplyResult => ({ ok: false, reason });

interface Draft {
  fig: Figure;
  created: string[];
  sentences: Sentence[];
}

const MIN_LEN = 0.05;

function refPos(f: Figure, ref: Ref): Pt | null {
  return 'id' in ref ? posOf(f, ref.id) : { x: ref.x, y: ref.y };
}

function newId(d: Draft, prefix: 'p' | 'o'): string {
  d.fig = { ...d.fig, seq: d.fig.seq + 1 };
  return `${prefix}${d.fig.seq}`;
}

/** Le point désigné : celui qui existe, ou un nouveau (nommé à la suite) à cet endroit. */
function resolve(d: Draft, ref: Ref): string | null {
  if ('id' in ref) return pointById(d.fig, ref.id) ? ref.id : null;
  const existing = findPointAt(d.fig, ref);
  if (existing) return existing.id;
  const id = newId(d, 'p');
  const point: FigPoint = { id, name: nextPointName(d.fig), x: ref.x, y: ref.y };
  d.fig = { ...d.fig, points: [...d.fig.points, point] };
  d.created.push(id);
  return id;
}

function addObject(d: Draft, make: (id: string) => FigObj): FigObj {
  const id = newId(d, 'o');
  const obj = make(id);
  d.fig = { ...d.fig, objects: [...d.fig.objects, obj] };
  d.created.push(id);
  return obj;
}

const done = (d: Draft): ApplyResult => ({ ok: true, figure: d.fig, sentences: d.sentences, created: d.created });

function sameEnds(o: { a: string; b: string }, a: string, b: string, ordered: boolean): boolean {
  return ordered ? o.a === a && o.b === b : (o.a === a && o.b === b) || (o.a === b && o.b === a);
}

/** « sur [AB] », « sur le cercle de centre O »… */
function surRef(f: Figure, o: FigObj): string {
  switch (o.kind) {
    case 'segment':
    case 'line':
    case 'ray':
      return `sur ${objectLabel(f, o)}`;
    default:
      return `sur ${objectLabel(f, o)}`;
  }
}

/** « de [AB] », « du cercle de centre O », « de l’arc de cercle de centre A »… */
function deRef(f: Figure, o: FigObj): string {
  const label = objectLabel(f, o);
  if (o.kind === 'circle') return `du ${label.replace(/^le /u, '')}`;
  if (o.kind === 'arc') return `de ${label}`;
  return `de ${label}`;
}

function pointSentence(id: string, on: string[] | undefined): Sentence {
  const onIds = on ?? [];
  return {
    needs: [id],
    text: (f) => {
      const name = pointName(f, id);
      const objs = onIds.map((oid) => objectById(f, oid)).filter((o): o is FigObj => Boolean(o));
      if (objs.length >= 2) return `Je place le point ${name} à l’intersection ${deRef(f, objs[0])} et ${deRef(f, objs[1])}.`;
      if (objs.length === 1) return `Je place le point ${name} ${surRef(f, objs[0])}.`;
      return `Je place le point ${name}.`;
    },
  };
}

function segmentLengthCm(f: Figure, a: string, b: string): number {
  const pa = posOf(f, a);
  const pb = posOf(f, b);
  return pa && pb ? roundMm(dist(pa, pb)) : 0;
}

/**
 * Applique une opération à une figure. Ne modifie jamais la figure reçue.
 * Refuse (avec une raison douce) quand l'opération n'a pas de sens : deux points confondus,
 * un tracé qui existe déjà, un point déjà sur la droite…
 */
export function applyOp(figure: Figure, op: Op): ApplyResult {
  const d: Draft = { fig: figure, created: [], sentences: [] };
  const f0 = figure;

  switch (op.t) {
    case 'point': {
      const at = { x: op.x, y: op.y };
      const existing = findPointAt(f0, at);
      if (existing) return FAIL(`Il y a déjà le point ${existing.name} ici.`);
      const id = resolve(d, at);
      if (!id) return FAIL('Je n’ai pas pu poser ce point.');
      d.sentences.push(pointSentence(id, op.on));
      return done(d);
    }

    case 'segment':
    case 'line':
    case 'ray': {
      const pa = refPos(f0, op.a);
      const pb = refPos(f0, op.b);
      if (!pa || !pb) return FAIL('Je ne retrouve pas un des points.');
      if (dist(pa, pb) < MIN_LEN) return FAIL('Choisis deux points différents : un tracé ne peut pas partir et arriver au même endroit.');
      // Un tracé déjà là (mêmes extrémités) ne se refait pas.
      const ida = 'id' in op.a ? op.a.id : findPointAt(f0, pa)?.id;
      const idb = 'id' in op.b ? op.b.id : findPointAt(f0, pb)?.id;
      if (ida && idb) {
        const twin = f0.objects.find((o) => o.kind === op.t && 'b' in o && o.b !== null && sameEnds(o as { a: string; b: string }, ida, idb, op.t === 'ray'));
        if (twin) return FAIL(`${op.t === 'segment' ? 'Le segment' : op.t === 'line' ? 'La droite' : 'La demi-droite'} ${objectLabel(f0, twin)} est déjà tracé${op.t === 'segment' ? '' : 'e'}.`);
      }
      if (op.t === 'line') {
        const support = lineThrough(pa, pb);
        const same = f0.objects.find((o) => {
          if (o.kind !== 'line') return false;
          const s = supportOfObject(f0, o);
          return Boolean(s && support && Math.abs(s.d.x * support.d.y - s.d.y * support.d.x) < 1e-9 && containsPoint({ kind: 'line', ...s }, pa, 1e-6));
        });
        if (same) return FAIL(`La droite ${objectLabel(f0, same)} est déjà tracée.`);
      }
      const a = resolve(d, op.a);
      const b = resolve(d, op.b);
      if (!a || !b) return FAIL('Je ne retrouve pas un des points.');
      const obj = addObject(d, (id) =>
        op.t === 'line'
          ? { id, kind: 'line', a, b, d: unit(sub(pb, pa)) ?? { x: 1, y: 0 }, label: null }
          : { id, kind: op.t, a, b }
      );
      d.sentences.push({
        needs: [obj.id],
        text: (f) => {
          const o = objectById(f, obj.id);
          if (!o || (o.kind !== 'segment' && o.kind !== 'line' && o.kind !== 'ray')) return '';
          if (o.kind === 'segment') return `Je trace le segment ${objectLabel(f, o)} de ${formatLength(segmentLengthCm(f, o.a, o.b))}.`;
          if (o.kind === 'line') return `Je trace la droite ${objectLabel(f, o)}.`;
          return `Je trace la demi-droite ${objectLabel(f, o)}.`;
        },
      });
      return done(d);
    }

    case 'perp': {
      const line = objectById(f0, op.line);
      const support = line ? supportOfObject(f0, line) : null;
      if (!line || !support || (line.kind !== 'segment' && line.kind !== 'ray' && line.kind !== 'line')) {
        return FAIL('Choisis d’abord une droite, un segment ou une demi-droite.');
      }
      const through = refPos(f0, op.through);
      if (!through) return FAIL('Je ne retrouve pas le point de passage.');
      const proj = projectOnLine(through, support);
      const onLine = proj.distance <= 1e-6;
      const dirPerp = perp(support.d);
      const twin = f0.objects.find((o) => {
        if (o.kind !== 'line') return false;
        const s = supportOfObject(f0, o);
        return Boolean(s && Math.abs(s.d.x * dirPerp.y - s.d.y * dirPerp.x) < 1e-9 && containsPoint({ kind: 'line', ...s }, through, 1e-6));
      });
      if (twin) return FAIL('Cette perpendiculaire est déjà tracée.');

      const c = resolve(d, op.through);
      if (!c) return FAIL('Je ne retrouve pas le point de passage.');
      if (onLine) {
        d.fig = { ...d.fig, lines: d.fig.lines + 1 };
        const label = `d${d.fig.lines}`;
        const drawn = addObject(d, (id) => ({ id, kind: 'line', a: c, b: null, d: dirPerp, label }));
        const v = scale(dirPerp, op.side);
        const mark = addObject(d, (id) => ({ id, kind: 'rightAngle', at: c, u: op.u, v, lines: [line.id, drawn.id] }));
        d.sentences.push({
          needs: [drawn.id, line.id],
          text: (f) => `Je trace la perpendiculaire (${label}) à ${supportLabel(f, objectById(f, line.id) ?? line)} passant par ${pointName(f, c)}.`,
        });
        d.sentences.push({ needs: [mark.id], text: (f) => `Je code l’angle droit en ${pointName(f, c)}.` });
      } else {
        const h = resolve(d, { x: proj.point.x, y: proj.point.y });
        if (!h) return FAIL('Je n’ai pas pu placer le pied de la perpendiculaire.');
        const drawn = addObject(d, (id) => ({ id, kind: 'line', a: c, b: h, d: dirPerp, label: null }));
        const toC = unit(sub(through, proj.point)) ?? dirPerp;
        const mark = addObject(d, (id) => ({ id, kind: 'rightAngle', at: h, u: op.u, v: toC, lines: [line.id, drawn.id] }));
        d.sentences.push({
          needs: [drawn.id, line.id],
          text: (f) =>
            `Je trace la perpendiculaire à ${supportLabel(f, objectById(f, line.id) ?? line)} passant par ${pointName(f, c)} ; elle coupe ${supportLabel(f, objectById(f, line.id) ?? line)} en ${pointName(f, h)}.`,
        });
        d.sentences.push({ needs: [mark.id], text: (f) => `Je code l’angle droit en ${pointName(f, h)}.` });
      }
      return done(d);
    }

    case 'parallel': {
      const line = objectById(f0, op.line);
      const support = line ? supportOfObject(f0, line) : null;
      if (!line || !support || (line.kind !== 'segment' && line.kind !== 'ray' && line.kind !== 'line')) {
        return FAIL('Choisis d’abord une droite, un segment ou une demi-droite.');
      }
      const through = refPos(f0, op.through);
      if (!through) return FAIL('Je ne retrouve pas le point de passage.');
      if (projectOnLine(through, support).distance <= 1e-6) {
        return FAIL(`Ce point est déjà sur ${supportLabel(f0, line)} : choisis un point qui n’est pas sur la droite.`);
      }
      const twin = f0.objects.find((o) => {
        if (o.kind !== 'line') return false;
        const s = supportOfObject(f0, o);
        return Boolean(s && Math.abs(s.d.x * support.d.y - s.d.y * support.d.x) < 1e-9 && containsPoint({ kind: 'line', ...s }, through, 1e-6));
      });
      if (twin) return FAIL('Cette parallèle est déjà tracée.');
      const c = resolve(d, op.through);
      if (!c) return FAIL('Je ne retrouve pas le point de passage.');
      d.fig = { ...d.fig, lines: d.fig.lines + 1 };
      const label = `d${d.fig.lines}`;
      const drawn = addObject(d, (id) => ({ id, kind: 'line', a: c, b: null, d: support.d, label }));
      d.sentences.push({
        needs: [drawn.id, line.id],
        text: (f) => `Je trace la parallèle (${label}) à ${supportLabel(f, objectById(f, line.id) ?? line)} passant par ${pointName(f, c)}.`,
      });
      return done(d);
    }

    case 'circle':
    case 'arc': {
      const center = refPos(f0, op.c);
      if (!center) return FAIL('Je ne retrouve pas le centre.');
      if (!(op.r >= MIN_LEN)) return FAIL('L’écartement du compas est trop petit.');
      const twin = f0.objects.find((o) => {
        if (o.kind !== op.t) return false;
        const oc = posOf(f0, (o as { c: string }).c);
        if (!oc || !samePoint(oc, center) || Math.abs((o as { r: number }).r - op.r) > 1e-6) return false;
        if (o.kind === 'arc' && op.t === 'arc') return Math.abs(o.from - op.from) < 1e-6 && Math.abs(o.span - op.span) < 1e-6;
        return true;
      });
      if (twin) return FAIL('Ce tracé au compas existe déjà.');
      const c = resolve(d, op.c);
      if (!c) return FAIL('Je ne retrouve pas le centre.');
      const r = op.r;
      const drawn = addObject(d, (id) =>
        op.t === 'circle' ? { id, kind: 'circle', c, r } : { id, kind: 'arc', c, r, from: (op as { from: number }).from, span: (op as { span: number }).span }
      );
      d.sentences.push({
        needs: [drawn.id],
        text: (f) =>
          op.t === 'circle'
            ? `Avec le compas, je trace le cercle de centre ${pointName(f, c)} et de rayon ${formatLength(r)}.`
            : `Avec le compas, je trace un arc de cercle de centre ${pointName(f, c)} et de rayon ${formatLength(r)}.`,
      });
      return done(d);
    }

    case 'measure': {
      const pa = refPos(f0, op.a);
      const pb = refPos(f0, op.b);
      if (!pa || !pb) return FAIL('Je ne retrouve pas un des points.');
      if (dist(pa, pb) < MIN_LEN) return FAIL('Choisis deux points différents pour mesurer.');
      const ida = 'id' in op.a ? op.a.id : findPointAt(f0, pa)?.id;
      const idb = 'id' in op.b ? op.b.id : findPointAt(f0, pb)?.id;
      if (ida && idb && f0.objects.some((o) => o.kind === 'measure' && sameEnds(o, ida, idb, false))) {
        return FAIL('Tu as déjà mesuré cette longueur.');
      }
      const a = resolve(d, op.a);
      const b = resolve(d, op.b);
      if (!a || !b) return FAIL('Je ne retrouve pas un des points.');
      const m = addObject(d, (id) => ({ id, kind: 'measure', a, b }));
      d.sentences.push({
        needs: [m.id],
        text: (f) =>
          `Avec la règle, je mesure le segment [${pointName(f, a)}${pointName(f, b)}] : ${pointName(f, a)}${pointName(f, b)} = ${formatLength(segmentLengthCm(f, a, b))}.`,
      });
      return done(d);
    }

    case 'angle': {
      const pa = refPos(f0, op.a);
      const pv = refPos(f0, op.v);
      const pb = refPos(f0, op.b);
      if (!pa || !pv || !pb) return FAIL('Je ne retrouve pas un des points.');
      if (dist(pa, pv) < MIN_LEN || dist(pb, pv) < MIN_LEN) return FAIL('Le sommet et les deux points de l’angle doivent être différents.');
      const a = resolve(d, op.a);
      const v = resolve(d, op.v);
      const b = resolve(d, op.b);
      if (!a || !v || !b) return FAIL('Je ne retrouve pas un des points.');
      if (f0.objects.some((o) => o.kind === 'angle' && o.v === v && ((o.a === a && o.b === b) || (o.a === b && o.b === a)))) {
        return FAIL('Tu as déjà mesuré cet angle.');
      }
      const m = addObject(d, (id) => ({ id, kind: 'angle', a, v, b }));
      d.sentences.push({
        needs: [m.id],
        text: (f) => {
          const deg = angleBetween(posOf(f, a) ?? pa, posOf(f, v) ?? pv, posOf(f, b) ?? pb) ?? 0;
          return `Avec le rapporteur, je mesure l’angle ${pointName(f, a)}${pointName(f, v)}${pointName(f, b)} : il mesure ${formatDeg(deg)}.`;
        },
      });
      return done(d);
    }

    case 'build': {
      const pv = refPos(f0, op.v);
      const pa = refPos(f0, op.a);
      if (!pv || !pa) return FAIL('Je ne retrouve pas un des points.');
      const base = unit(sub(pa, pv));
      if (!base) return FAIL('Le sommet et le point d’appui doivent être différents.');
      if (!(op.deg > 0 && op.deg < 180)) return FAIL('Le rapporteur mesure des angles de 1° à 179°.');
      if (!(op.len >= 0.5)) return FAIL('Place le point un peu plus loin du sommet.');
      const target = add(pv, scale(rotate(base, (op.ccw ? 1 : -1) * toRad(op.deg)), op.len));
      const v = resolve(d, op.v);
      const a = resolve(d, op.a);
      if (!v || !a) return FAIL('Je ne retrouve pas un des points.');
      // Le côté de départ doit être tracé : sinon on le trace.
      const sideDrawn = f0.objects.some((o) => {
        if (o.kind !== 'segment' && o.kind !== 'ray' && o.kind !== 'line') return false;
        const shape = shapeOfObject(f0, o);
        return Boolean(shape && containsPoint(shape, pv, 1e-6) && containsPoint(shape, pa, 1e-6));
      });
      if (!sideDrawn) {
        const side = addObject(d, (id) => ({ id, kind: 'ray', a: v, b: a }));
        d.sentences.push({ needs: [side.id], text: (f) => `Je trace la demi-droite ${objectLabel(f, objectById(f, side.id) ?? side)}.` });
      }
      const b = resolve(d, target);
      if (!b) return FAIL('Je n’ai pas pu placer le point.');
      const ray = addObject(d, (id) => ({ id, kind: 'ray', a: v, b }));
      addObject(d, (id) => ({ id, kind: 'angle', a, v, b }));
      d.sentences.push({
        needs: [ray.id],
        text: (f) => {
          const vb = `${pointName(f, v)}${pointName(f, b)}`;
          // Si l'enfant efface le point d'appui (le côté de départ), la demi-droite construite reste tracée mais l'angle,
          // lui, disparaît : la phrase ne peut plus parler d'un angle « ?AC ».
          if (!pointById(f, a)) return `Je place le point ${pointName(f, b)} et je trace la demi-droite [${vb}).`;
          return `Avec le rapporteur, je construis l’angle ${pointName(f, a)}${pointName(f, v)}${pointName(f, b)} de ${roundDeg(op.deg)}° : je place le point ${pointName(f, b)} et je trace la demi-droite [${vb}).`;
        },
      });
      return done(d);
    }

    case 'equal': {
      const sa = objectById(f0, op.a);
      const sb = objectById(f0, op.b);
      if (!sa || !sb || sa.kind !== 'segment' || sb.kind !== 'segment') return FAIL('Le codage se met sur deux segments.');
      if (sa.id === sb.id) return FAIL('Choisis deux segments différents.');
      const la = segmentLengthCm(f0, sa.a, sa.b);
      const lb = segmentLengthCm(f0, sb.a, sb.b);
      if (Math.abs(dist(posOf(f0, sa.a)!, posOf(f0, sa.b)!) - dist(posOf(f0, sb.a)!, posOf(f0, sb.b)!)) > 0.12) {
        return FAIL(`${objectLabel(f0, sa)} mesure ${formatLength(la)} et ${objectLabel(f0, sb)} mesure ${formatLength(lb)} : on ne peut coder que des longueurs égales.`);
      }
      if (f0.objects.some((o) => o.kind === 'equal' && ((o.a === sa.id && o.b === sb.id) || (o.a === sb.id && o.b === sa.id)))) {
        return FAIL('Ces deux segments sont déjà codés.');
      }
      const groupOf = f0.objects.find((o): o is Extract<FigObj, { kind: 'equal' }> => o.kind === 'equal' && (o.a === sa.id || o.b === sa.id || o.a === sb.id || o.b === sb.id));
      const usedTicks = new Set(f0.objects.filter((o): o is Extract<FigObj, { kind: 'equal' }> => o.kind === 'equal').map((o) => o.ticks));
      const ticks = groupOf ? groupOf.ticks : ([1, 2, 3].find((n) => !usedTicks.has(n)) ?? 1);
      const mark = addObject(d, (id) => ({ id, kind: 'equal', a: sa.id, b: sb.id, ticks }));
      d.sentences.push({
        needs: [mark.id, sa.id, sb.id],
        text: (f) => {
          const oa = objectById(f, sa.id);
          const ob = objectById(f, sb.id);
          if (!oa || !ob) return '';
          return `Je code ${objectLabel(f, oa)} et ${objectLabel(f, ob)} avec ${ticks === 1 ? 'le même trait' : `les mêmes ${ticks} traits`} : ces deux segments ont la même longueur.`;
        },
      });
      return done(d);
    }

    case 'rename': {
      const point = pointById(f0, op.id);
      if (!point) return FAIL('Je ne retrouve pas ce point.');
      const checked = checkPointName(f0, op.id, op.name);
      if (!checked.ok) return FAIL(checked.reason);
      if (checked.name === point.name) return FAIL('Le point s’appelle déjà comme ça.');
      d.fig = { ...d.fig, points: d.fig.points.map((p) => (p.id === op.id ? { ...p, name: checked.name } : p)) };
      return done(d);
    }

    case 'erase': {
      if (!pointById(f0, op.id) && !objectById(f0, op.id)) return FAIL('Je ne retrouve plus ce que tu veux effacer.');
      const gone = new Set(dependentsOf(f0, op.id));
      d.fig = {
        ...d.fig,
        points: d.fig.points.filter((p) => !gone.has(p.id)),
        objects: d.fig.objects.filter((o) => !gone.has(o.id)),
      };
      return done(d);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Rejouer                                                             */
/* ------------------------------------------------------------------ */

export interface Replayed {
  figure: Figure;
  /** Les phrases du programme de construction, dans l'ordre, avec les noms finaux. */
  program: string[];
  /** Les identifiants de la figure donnée (le défi) : ils ne s'effacent pas et ne sont pas racontés. */
  locked: Set<string>;
  /** Les raisons des opérations refusées pendant le rejeu (normalement aucune). */
  skipped: number;
}

/**
 * Rejoue les opérations. Les `given` premières opérations sont la figure donnée par un défi :
 * elles construisent la figure mais n'écrivent pas de phrase, et ce qu'elles ont créé est verrouillé.
 */
export function replay(ops: readonly Op[], given = 0): Replayed {
  let figure = EMPTY_FIGURE;
  const sentences: Sentence[] = [];
  const locked = new Set<string>();
  let skipped = 0;
  ops.forEach((op, index) => {
    // Un brouillon abîmé (opération incomplète) ne doit jamais faire tomber la feuille : on le saute.
    let result: ApplyResult;
    try {
      result = applyOp(figure, op);
    } catch {
      skipped += 1;
      return;
    }
    if (!result.ok) {
      skipped += 1;
      return;
    }
    figure = result.figure;
    if (index < given) {
      for (const id of result.created) locked.add(id);
    } else {
      sentences.push(...result.sentences);
    }
  });
  const exists = (id: string) => Boolean(pointById(figure, id) || objectById(figure, id));
  const program = sentences
    .filter((s) => s.needs.every(exists))
    .map((s) => s.text(figure))
    .filter((t) => t.length > 0);
  return { figure, program, locked, skipped };
}

/** Le programme prêt à recopier dans le cahier : « 1. Je trace… ». */
export function programForNotebook(lines: readonly string[]): string {
  return lines.map((line, i) => `${i + 1}. ${line}`).join('\n');
}

/** Les mesures de longueur d'une figure (pour la vérification des défis) : au mm près. */
export function lengthOf(f: Figure, a: string, b: string): number {
  return segmentLengthCm(f, a, b);
}
