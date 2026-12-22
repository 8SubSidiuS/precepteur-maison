/**
 * Les instruments de la feuille, vus comme de petites machines à étapes : « clic, puis clic ».
 * Tout est pur (pas de React) : on donne l'étape en cours et ce que l'enfant a visé, on récupère la
 * nouvelle étape, les opérations de géométrie à appliquer, et une phrase douce.
 * Un seul instrument est actif à la fois ; l'instrument « disparaît » (retour à sa première étape) après chaque tracé.
 */

import {
  angleOf,
  dependentsOf,
  dist,
  dot,
  formatLength,
  nearestPoint,
  nearestShape,
  objectById,
  objectLabel,
  parseCm,
  parseDegrees,
  pointName,
  posOf,
  projectOnLine,
  roundMm,
  snapInputFor,
  snapPointer,
  supportLabel,
  supportOfObject,
  toDeg,
  unit,
  type Figure,
  type Op,
  type Pt,
  type Ref,
  type Snap,
  type SnapFilter,
  type SnapInput,
} from '@/engines/geometry';
import { ARC_HALF_SPAN_DEG, SHEET, SQUARE_HANDLE_CM, annotationAnchor, clipToSheet } from './layout';

export type Instrument = 'point' | 'rule' | 'square' | 'compass' | 'protractor' | 'coding' | 'eraser';
export type RuleMode = 'segment' | 'line' | 'ray' | 'length' | 'measure';
export type SquareMode = 'perp' | 'parallel';
export type CompassShape = 'arc' | 'circle';
export type ProtractorMode = 'measure' | 'build';
export type Tone = 'good' | 'info' | 'hint';

export const INSTRUMENTS: Instrument[] = ['point', 'rule', 'square', 'compass', 'protractor', 'coding', 'eraser'];

/** Ce que chaque instrument garde en mémoire d'une étape à l'autre (le compas garde son écartement). */
export interface Prefs {
  rule: RuleMode;
  square: SquareMode;
  compass: CompassShape;
  protractor: ProtractorMode;
  compassRadius: number | null;
}

export const DEFAULT_PREFS: Prefs = {
  rule: 'segment',
  square: 'perp',
  compass: 'arc',
  protractor: 'measure',
  compassRadius: null,
};

export type Step =
  | { i: 'point' }
  | { i: 'rule'; mode: RuleMode; first: Ref | null; aim: Pt | null }
  | { i: 'square'; mode: SquareMode; line: string | null; s: number; side: 1 | -1; through: Ref | null }
  | { i: 'compass'; shape: CompassShape; center: Ref | null; radius: number | null }
  | { i: 'protractor'; mode: ProtractorMode; center: Ref | null; base: Ref | null; flip: boolean; deg: number | null }
  | { i: 'coding'; first: string | null }
  | { i: 'eraser'; armed: string | null };

export interface Ctx {
  fig: Figure;
  /** Identifiants de ce qui est donné par un défi : on ne l'efface pas. */
  locked: ReadonlySet<string>;
  /** Rayon d'aimantation, en cm. */
  radius: number;
  /** Papier à grille (quadrillé ou pointé) : les nœuds attirent. */
  grid: boolean;
}

export interface StepResult {
  step: Step;
  ops: Op[];
  /** Une phrase douce pour dire où on en est (rien si c'est l'opération qui parle). */
  say: string | null;
  tone: Tone;
}

const result = (step: Step, say: string | null = null, tone: Tone = 'info', ops: Op[] = []): StepResult => ({ step, ops, say, tone });

export function startStep(i: Instrument, prefs: Prefs): Step {
  switch (i) {
    case 'point':
      return { i };
    case 'rule':
      return { i, mode: prefs.rule, first: null, aim: null };
    case 'square':
      return { i, mode: prefs.square, line: null, s: 0, side: 1, through: null };
    case 'compass':
      return { i, shape: prefs.compass, center: null, radius: prefs.compassRadius };
    case 'protractor':
      return { i, mode: prefs.protractor, center: null, base: null, flip: false, deg: null };
    case 'coding':
      return { i, first: null };
    case 'eraser':
      return { i, armed: null };
  }
}

/** Remet l'instrument à sa première étape (Échap, ou après un tracé), en gardant ses réglages. */
export function resetStep(step: Step): Step {
  switch (step.i) {
    case 'rule':
      return { ...step, first: null, aim: null };
    case 'square':
      return { ...step, line: null, s: 0, side: 1, through: null };
    case 'compass':
      return { ...step, center: null };
    case 'protractor':
      return { ...step, center: null, base: null, flip: false, deg: null };
    case 'coding':
      return { i: 'coding', first: null };
    case 'eraser':
      return { i: 'eraser', armed: null };
    default:
      return step;
  }
}

/** Y a-t-il quelque chose en cours qu'Échap annulerait ? */
export function hasProgress(step: Step): boolean {
  switch (step.i) {
    case 'rule':
      return step.first !== null;
    case 'square':
      return step.line !== null;
    case 'compass':
      return step.center !== null;
    case 'protractor':
      return step.center !== null;
    case 'coding':
      return step.first !== null;
    case 'eraser':
      return step.armed !== null;
    default:
      return false;
  }
}

/* ------------------------------------------------------------------ */
/* Ce que l'enfant vise                                                */
/* ------------------------------------------------------------------ */

export const refOf = (s: Snap): Ref => (s.kind === 'point' ? { id: s.id } : { x: s.pos.x, y: s.pos.y });

function refPoint(fig: Figure, ref: Ref | null): Pt | null {
  if (!ref) return null;
  return 'id' in ref ? posOf(fig, ref.id) : { x: ref.x, y: ref.y };
}

function onOf(s: Snap): string[] | undefined {
  if (s.kind === 'object') return [s.id];
  if (s.kind === 'intersection') return [...s.ids];
  return undefined;
}

const LINE_LIKE = ['segment', 'ray', 'line'] as const;

/** Aimante la position visée selon l'instrument et son étape. */
export function snapForStep(step: Step, ctx: Ctx, pos: Pt): Snap {
  const base: Pick<SnapInput, 'radius' | 'grid' | 'roundFree' | 'intersections' | 'usePoints'> = {
    radius: ctx.radius,
    grid: ctx.grid ? { step: 1 } : null,
  };
  let filter: SnapFilter = {};
  let extra: Partial<typeof base> = {};
  switch (step.i) {
    case 'square':
      if (!step.line) {
        filter = { kinds: LINE_LIKE };
        extra = { usePoints: false, intersections: false, grid: null };
      } else {
        filter = { only: step.line, allIntersections: true };
      }
      break;
    case 'coding':
      filter = { kinds: ['segment'] };
      extra = { usePoints: false, intersections: false, grid: null };
      break;
    case 'compass':
      if (step.center && step.radius === null) filter = { kinds: ['segment'], allIntersections: true };
      break;
    case 'eraser':
      return { kind: 'free', pos };
    default:
      break;
  }
  return snapPointer(pos, snapInputFor(ctx.fig, { ...base, ...extra }, filter));
}

/** Une phrase courte qui dit ce que le clic va viser (affichée près du curseur). */
export function describeSnap(fig: Figure, snap: Snap): string | null {
  switch (snap.kind) {
    case 'point':
      return `point ${pointName(fig, snap.id)}`;
    case 'intersection': {
      const a = objectById(fig, snap.ids[0]);
      const b = objectById(fig, snap.ids[1]);
      return a && b ? `intersection ${deName(fig, a)} et ${deName(fig, b)}` : 'intersection';
    }
    case 'object': {
      const o = objectById(fig, snap.id);
      return o ? `sur ${shortName(fig, o)}` : null;
    }
    case 'grid':
      return 'croisement du quadrillage';
    default:
      return null;
  }
}

function shortName(fig: Figure, o: NonNullable<ReturnType<typeof objectById>>): string {
  return o.kind === 'arc' ? objectLabel(fig, o).replace(/^l’arc de cercle/u, 'l’arc') : objectLabel(fig, o);
}

/** « de [AB] », « du cercle de centre O », « de l’arc de centre A ». */
function deName(fig: Figure, o: NonNullable<ReturnType<typeof objectById>>): string {
  const name = shortName(fig, o);
  return o.kind === 'circle' ? `du ${name.replace(/^le /u, '')}` : `de ${name}`;
}

/* ------------------------------------------------------------------ */
/* Directions et feuille                                               */
/* ------------------------------------------------------------------ */

/** La direction de `from` vers `to`, arrondie aux angles « ronds » (multiples de 15°) quand on en est tout près. */
export function niceDirection(from: Pt, to: Pt, snapToRound: boolean): Pt | null {
  const v = unit({ x: to.x - from.x, y: to.y - from.y });
  if (!v) return null;
  if (!snapToRound) return v;
  const deg = toDeg(angleOf(v));
  const nearest = Math.round(deg / 15) * 15;
  if (Math.abs(deg - nearest) <= 2.5) {
    const rad = (nearest * Math.PI) / 180;
    return { x: Math.cos(rad), y: Math.sin(rad) };
  }
  return v;
}

const insideSheet = (p: Pt): boolean => p.x >= -1e-9 && p.y >= -1e-9 && p.x <= SHEET.w + 1e-9 && p.y <= SHEET.h + 1e-9;

/* ------------------------------------------------------------------ */
/* Équerre                                                             */
/* ------------------------------------------------------------------ */

type SquareStep = Extract<Step, { i: 'square' }>;

/** La droite sur laquelle l'équerre est posée. */
export function squareSupport(step: SquareStep, fig: Figure) {
  const obj = step.line ? objectById(fig, step.line) : undefined;
  const support = obj ? supportOfObject(fig, obj) : null;
  return obj && support ? { obj, support } : null;
}

/** Le sommet de l'angle droit de l'équerre (son pied sur la droite). */
export function squareFoot(step: SquareStep, fig: Figure): Pt | null {
  const s = squareSupport(step, fig);
  if (!s) return null;
  return { x: s.support.p.x + s.support.d.x * step.s, y: s.support.p.y + s.support.d.y * step.s };
}

/** Les points dont le pied tombe sur la droite : les « aimants » de l'équerre. */
export function squareMagnets(step: SquareStep, fig: Figure): Array<{ id: string; t: number }> {
  const s = squareSupport(step, fig);
  if (!s) return [];
  return fig.points.map((p) => ({ id: p.id, t: dot({ x: p.x - s.support.p.x, y: p.y - s.support.p.y }, s.support.d) }));
}

/** Le point par lequel l'équerre passe : celui qu'on a visé, ou le point dont le pied est ici, ou le pied lui-même. */
export function squareThrough(step: SquareStep, fig: Figure): Ref | null {
  if (step.through) return step.through;
  const foot = squareFoot(step, fig);
  if (!foot) return null;
  const magnet = squareMagnets(step, fig).find((m) => Math.abs(m.t - step.s) < 1e-6);
  return magnet ? { id: magnet.id } : { x: foot.x, y: foot.y };
}

/** Le point (déjà posé) devant lequel l'équerre est aimantée, s'il y en a un. */
export function squareLockedPoint(step: SquareStep, fig: Figure): string | null {
  const t = squareThrough(step, fig);
  return t && 'id' in t ? t.id : null;
}

/** Les bornes de glissement : le pied reste dans la feuille. */
function slideRange(step: SquareStep, fig: Figure): [number, number] {
  const s = squareSupport(step, fig);
  if (!s) return [-Infinity, Infinity];
  const clipped = clipToSheet(s.support.p, s.support.d);
  if (!clipped) return [step.s, step.s];
  const t0 = dot({ x: clipped[0].x - s.support.p.x, y: clipped[0].y - s.support.p.y }, s.support.d);
  const t1 = dot({ x: clipped[1].x - s.support.p.x, y: clipped[1].y - s.support.p.y }, s.support.d);
  return [Math.min(t0, t1), Math.max(t0, t1)];
}

/**
 * Fait glisser l'équerre de `delta` cm le long de la droite. Un point rencontré en chemin l'arrête
 * (aimantation) : elle s'arrête à l'aplomb de ce point, et repart au pas suivant.
 */
export function slideSquare(step: SquareStep, delta: number, ctx: Ctx): { step: SquareStep; say: string | null } {
  const [lo, hi] = slideRange(step, ctx.fig);
  const target = Math.min(hi, Math.max(lo, step.s + delta));
  const tol = 0.15;
  const stops = squareMagnets(step, ctx.fig)
    .filter((m) => Math.abs(m.t - step.s) > 1e-9 && m.t >= lo - 1e-9 && m.t <= hi + 1e-9)
    .filter((m) => (delta > 0 ? m.t > step.s && m.t <= target + tol : m.t < step.s && m.t >= target - tol))
    .sort((a, b) => Math.abs(a.t - step.s) - Math.abs(b.t - step.s));
  if (stops.length > 0) {
    const stop = stops[0];
    const next: SquareStep = { ...step, s: stop.t, through: { id: stop.id } };
    return { step: next, say: lockMessage(next, ctx.fig) };
  }
  return { step: { ...step, s: target, through: null }, say: null };
}

function lockMessage(step: SquareStep, fig: Figure): string | null {
  const id = squareLockedPoint(step, fig);
  if (!id) return null;
  const sup = squareSupport(step, fig);
  const onLine = sup ? projectOnLine(posOf(fig, id) ?? { x: 0, y: 0 }, sup.support).distance < 1e-6 : false;
  return onLine
    ? `L’équerre est bien placée : son coin est sur ${pointName(fig, id)}.`
    : `L’équerre est bien placée : son bord passe par ${pointName(fig, id)}.`;
}

/** Pose l'équerre à l'aplomb de l'endroit visé, et mémorise le point de passage. */
function placeSquare(step: SquareStep, snap: Snap, ctx: Ctx): StepResult {
  const s = squareSupport(step, ctx.fig);
  if (!s) return result({ ...step, line: null }, 'Je ne retrouve plus cette droite. Choisis-en une autre.', 'hint');
  const proj = projectOnLine(snap.pos, s.support);
  const [lo, hi] = slideRange(step, ctx.fig);
  const t = Math.min(hi, Math.max(lo, proj.t));
  const side: 1 | -1 =
    proj.distance > 1e-6 ? (dot({ x: snap.pos.x - proj.point.x, y: snap.pos.y - proj.point.y }, { x: -s.support.d.y, y: s.support.d.x }) >= 0 ? 1 : -1) : step.side;
  const onLine = proj.distance <= 1e-6 || (snap.kind === 'object' && snap.id === step.line);
  const through: Ref | null = snap.kind === 'point' ? { id: snap.id } : onLine ? null : { x: snap.pos.x, y: snap.pos.y };
  const next: SquareStep = { ...step, s: t, side, through };
  const lock = lockMessage(next, ctx.fig);
  if (step.mode === 'parallel') {
    if (onLine && snap.kind === 'point') {
      return result({ ...next, through: null }, `${pointName(ctx.fig, snap.id)} est déjà sur ${supportLabel(ctx.fig, s.obj)} : choisis un point qui n’est pas sur la droite.`, 'hint');
    }
    if (onLine) return result({ ...next, through: null }, 'Pour une parallèle, clique sur un point qui n’est pas sur la droite.', 'hint');
    return result(next, 'La parallèle est prête. Appuie sur Entrée ou sur « Tracer la parallèle ».', 'good');
  }
  return result(next, lock ?? 'Équerre posée. Appuie sur Entrée ou sur « Tracer la perpendiculaire ».', lock ? 'good' : 'info');
}

/** Trace la perpendiculaire (ou la parallèle) à l'endroit où est l'équerre. */
export function traceSquare(step: SquareStep, ctx: Ctx): StepResult {
  const s = squareSupport(step, ctx.fig);
  if (!s) return result(step, 'Pose d’abord l’équerre sur une droite.', 'hint');
  const through = squareThrough(step, ctx.fig);
  if (!through) return result(step, 'Pose d’abord l’équerre sur une droite.', 'hint');
  const cleared: SquareStep = { ...step, line: null, s: 0, side: 1, through: null };
  if (step.mode === 'parallel') {
    if (!step.through) return result(step, 'Clique sur le point par lequel la parallèle doit passer.', 'hint');
    return result(cleared, null, 'good', [{ t: 'parallel', line: s.obj.id, through }]);
  }
  return result(cleared, null, 'good', [{ t: 'perp', line: s.obj.id, through, u: s.support.d, side: step.side }]);
}

/** L'enfant glisse la poignée de l'équerre : elle suit le pointeur le long de la droite et s'aimante sur les points. */
export function dragSquare(step: SquareStep, pos: Pt, ctx: Ctx): SquareStep {
  const sup = squareSupport(step, ctx.fig);
  if (!sup) return step;
  const [lo, hi] = slideRange(step, ctx.fig);
  const raw = projectOnLine(pos, sup.support).t - SQUARE_HANDLE_CM;
  const t = Math.min(hi, Math.max(lo, raw));
  const near = squareMagnets(step, ctx.fig)
    .filter((m) => Math.abs(m.t - t) <= ctx.radius)
    .sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
  return near ? { ...step, s: near.t, through: { id: near.id } } : { ...step, s: t, through: null };
}

export function flipSquare(step: SquareStep): SquareStep {
  return { ...step, side: step.side === 1 ? -1 : 1 };
}

/* ------------------------------------------------------------------ */
/* Clic                                                                */
/* ------------------------------------------------------------------ */

/** L'enfant a cliqué (ou validé avec Entrée) sur `snap`. */
export function clickStep(step: Step, snap: Snap, ctx: Ctx): StepResult {
  const { fig } = ctx;
  switch (step.i) {
    case 'point': {
      if (snap.kind === 'point') {
        return result(step, `Le point ${pointName(fig, snap.id)} est déjà là. Tu peux le renommer.`, 'info');
      }
      return result(step, null, 'good', [{ t: 'point', x: snap.pos.x, y: snap.pos.y, on: onOf(snap) }]);
    }

    case 'rule': {
      if (step.mode === 'measure' && !step.first && snap.kind === 'object') {
        const obj = objectById(fig, snap.id);
        if (obj?.kind === 'segment') return result(step, null, 'good', [{ t: 'measure', a: { id: obj.a }, b: { id: obj.b } }]);
      }
      if (!step.first) {
        const hint =
          step.mode === 'length'
            ? 'Point de départ choisi. Clique pour donner la direction.'
            : step.mode === 'ray'
              ? 'Origine choisie. Clique sur un point de la demi-droite.'
              : step.mode === 'measure'
                ? 'Première extrémité choisie. Clique sur l’autre extrémité.'
                : 'Premier point choisi. Clique sur le deuxième point.';
        return result({ ...step, first: refOf(snap), aim: null }, hint, 'info');
      }
      if (step.mode === 'length') {
        const from = refPoint(fig, step.first);
        const dir = from ? niceDirection(from, snap.pos, snap.kind === 'free') : null;
        if (!from || !dir) return result(step, 'Clique un peu plus loin du point de départ pour donner la direction.', 'hint');
        return result({ ...step, aim: dir }, 'Direction choisie. Tape la longueur en cm, puis Entrée.', 'info');
      }
      const op: Op = { t: step.mode, a: step.first, b: refOf(snap) };
      return result({ ...step, first: null, aim: null }, null, 'good', [op]);
    }

    case 'square': {
      if (!step.line) {
        if (snap.kind !== 'object') return result(step, 'Clique sur une droite, un segment ou une demi-droite pour y poser l’équerre.', 'hint');
        const obj = objectById(fig, snap.id);
        const support = obj ? supportOfObject(fig, obj) : null;
        if (!obj || !support) return result(step, 'Clique sur une droite, un segment ou une demi-droite pour y poser l’équerre.', 'hint');
        const t = dot({ x: snap.pos.x - support.p.x, y: snap.pos.y - support.p.y }, support.d);
        const next: SquareStep = { ...step, line: obj.id, s: t, side: 1, through: null };
        const lock = lockMessage(next, fig);
        return result(
          next,
          lock ?? (step.mode === 'parallel' ? 'Équerre posée. Clique sur le point par lequel la parallèle doit passer.' : 'Équerre posée. Fais-la glisser (clic, flèches), puis trace.'),
          'info'
        );
      }
      return placeSquare(step, snap, ctx);
    }

    case 'compass': {
      const centerPos = refPoint(fig, step.center);
      if (!step.center) {
        const next = { ...step, center: refOf(snap) };
        if (step.radius === null) return result(next, 'Centre choisi. Clique sur un point pour régler l’écartement, ou tape-le en cm.', 'info');
        if (step.shape === 'circle') {
          return result({ ...next, center: null }, null, 'good', [{ t: 'circle', c: refOf(snap), r: step.radius }]);
        }
        return result(next, `Écartement ${formatLength(step.radius)}. Clique sur la zone où tracer l’arc.`, 'info');
      }
      if (!centerPos) return result({ ...step, center: null }, 'Je ne retrouve plus le centre. Choisis-le encore.', 'hint');
      if (step.radius === null) {
        let radius: number;
        let note: string | null = null;
        const obj = snap.kind === 'object' ? objectById(fig, snap.id) : undefined;
        if (obj?.kind === 'segment') {
          const a = posOf(fig, obj.a);
          const b = posOf(fig, obj.b);
          radius = a && b ? dist(a, b) : 0;
          note = `Écartement reporté depuis ${objectLabel(fig, obj)} : ${formatLength(roundMm(radius))}.`;
        } else {
          radius = dist(centerPos, snap.pos);
          if (snap.kind === 'free') radius = roundMm(radius);
        }
        if (radius < 0.1) return result(step, 'L’écartement est trop petit : clique plus loin du centre.', 'hint');
        if (radius > 18) return result(step, 'Le compas ne s’ouvre pas autant : choisis un point plus près du centre.', 'hint');
        if (step.shape === 'circle') {
          return result({ ...step, center: null, radius }, note, 'good', [{ t: 'circle', c: step.center, r: radius }]);
        }
        return result({ ...step, radius }, note ?? `Écartement ${formatLength(roundMm(radius))}. Clique sur la zone où tracer l’arc.`, 'info');
      }
      // Arc : on clique la zone autour de laquelle il se trace.
      const v = { x: snap.pos.x - centerPos.x, y: snap.pos.y - centerPos.y };
      if (Math.hypot(v.x, v.y) < 0.2) return result(step, 'Clique sur la zone de l’arc un peu plus loin du centre.', 'hint');
      const half = (ARC_HALF_SPAN_DEG * Math.PI) / 180;
      const theta = angleOf(v);
      return result({ ...step, center: null }, null, 'good', [{ t: 'arc', c: step.center, r: step.radius, from: theta - half, span: half * 2 }]);
    }

    case 'protractor': {
      const centerPos = refPoint(fig, step.center);
      if (!step.center) {
        return result({ ...step, center: refOf(snap) }, 'Centre du rapporteur posé. Clique sur un côté de l’angle pour l’aligner.', 'info');
      }
      if (!centerPos) return result({ ...step, center: null }, 'Je ne retrouve plus le sommet. Choisis-le encore.', 'hint');
      if (!step.base) {
        let base: Ref = refOf(snap);
        if (snap.kind === 'object') {
          const o = objectById(fig, snap.id);
          if (o && (o.kind === 'segment' || o.kind === 'ray')) {
            // Si le sommet est une extrémité du côté, on s'aligne sur son autre extrémité.
            const centerId = 'id' in step.center ? step.center.id : null;
            if (centerId && o.a === centerId) base = { id: o.b };
            else if (centerId && o.kind === 'segment' && o.b === centerId) base = { id: o.a };
          }
        }
        const basePos = refPoint(fig, base);
        if (!basePos || dist(basePos, centerPos) < 0.2) {
          return result(step, 'Clique sur le côté de l’angle, un peu plus loin du sommet.', 'hint');
        }
        const flat = step.mode === 'measure' ? 'Rapporteur aligné. Clique sur un point du deuxième côté de l’angle pour le mesurer.' : 'Rapporteur aligné. Tape les degrés de l’angle.';
        return result({ ...step, base }, flat, 'info');
      }
      if (step.mode === 'measure') {
        const third = refOf(snap);
        return result({ ...step, center: null, base: null, flip: false, deg: null }, null, 'good', [{ t: 'angle', a: step.base, v: step.center, b: third }]);
      }
      // Construire : un clic sur la demi-droite fantôme place le point à cette distance.
      if (step.deg === null) return result(step, 'Tape d’abord les degrés de l’angle à construire.', 'hint');
      const basePos = refPoint(fig, step.base);
      if (!basePos) return result(step, 'Je ne retrouve plus le côté. Recommence l’alignement.', 'hint');
      const ray = buildDirection(centerPos, basePos, step.deg, !step.flip);
      const along = dot({ x: snap.pos.x - centerPos.x, y: snap.pos.y - centerPos.y }, ray);
      if (along < 0.5) return result(step, 'Clique sur la demi-droite, un peu plus loin du sommet.', 'hint');
      return placeBuiltAngle(step, roundMm(Math.min(along, 18)));
    }

    case 'coding': {
      if (snap.kind !== 'object') return result(step, 'Clique sur un segment pour le coder.', 'hint');
      const obj = objectById(fig, snap.id);
      if (!obj || obj.kind !== 'segment') return result(step, 'Le codage se met sur un segment. Clique sur un segment.', 'hint');
      if (!step.first) return result({ ...step, first: obj.id }, `${objectLabel(fig, obj)} choisi. Clique sur un second segment de même longueur.`, 'info');
      return result({ i: 'coding', first: null }, null, 'good', [{ t: 'equal', a: step.first, b: obj.id }]);
    }

    case 'eraser':
      // L'effacement passe par `eraseAt` (il vise autrement : points, codages, puis tracés).
      return result(step);
  }
}

/** La direction (unitaire) de la demi-droite que construit le rapporteur. */
export function buildDirection(center: Pt, base: Pt, deg: number, ccw: boolean): Pt {
  const b = unit({ x: base.x - center.x, y: base.y - center.y }) ?? { x: 1, y: 0 };
  const rad = ((ccw ? 1 : -1) * deg * Math.PI) / 180;
  return { x: b.x * Math.cos(rad) - b.y * Math.sin(rad), y: b.x * Math.sin(rad) + b.y * Math.cos(rad) };
}

type ProtractorStep = Extract<Step, { i: 'protractor' }>;

function placeBuiltAngle(step: ProtractorStep, len: number): StepResult {
  if (!step.center || !step.base || step.deg === null) return result(step);
  const op: Op = { t: 'build', v: step.center, a: step.base, deg: step.deg, ccw: !step.flip, len };
  return result({ ...step, center: null, base: null, flip: false, deg: null }, null, 'good', [op]);
}

/** Pose le point de l'angle construit à la longueur par défaut (celle du côté de départ, entre 2 et 8 cm). */
export function placeBuiltDefault(step: ProtractorStep, ctx: Ctx): StepResult {
  const c = refPoint(ctx.fig, step.center);
  const b = refPoint(ctx.fig, step.base);
  if (!c || !b) return result(step, 'Place d’abord le rapporteur sur un sommet et un côté.', 'hint');
  if (step.deg === null) return result(step, 'Tape d’abord les degrés de l’angle à construire.', 'hint');
  const len = Math.min(8, Math.max(2, roundMm(dist(c, b))));
  return placeBuiltAngle(step, len);
}

/* ------------------------------------------------------------------ */
/* Saisie au clavier : longueur, écartement, degrés                    */
/* ------------------------------------------------------------------ */

/** L'enfant a tapé un nombre puis Entrée. */
export function typedStep(step: Step, text: string, ctx: Ctx): StepResult {
  const { fig } = ctx;
  switch (step.i) {
    case 'rule': {
      if (step.mode !== 'length') return result(step);
      if (!step.first) return result(step, 'Clique d’abord sur le point de départ du segment.', 'hint');
      if (!step.aim) return result(step, 'Clique d’abord pour donner la direction, puis tape la longueur.', 'hint');
      const len = parseCm(text);
      if (len === null) return result(step, 'Écris une longueur en cm, par exemple 5,2.', 'hint');
      const from = refPoint(fig, step.first);
      if (!from) return result({ ...step, first: null, aim: null }, 'Je ne retrouve plus le point de départ.', 'hint');
      const to = { x: from.x + step.aim.x * len, y: from.y + step.aim.y * len };
      if (!insideSheet(to)) {
        return result(step, `Ce segment de ${formatLength(len)} sortirait de la feuille : choisis une longueur plus courte ou une autre direction.`, 'hint');
      }
      return result({ ...step, first: null, aim: null }, null, 'good', [{ t: 'segment', a: step.first, b: { x: to.x, y: to.y } }]);
    }

    case 'compass': {
      const radius = parseCm(text);
      if (radius === null) return result(step, 'Écris un écartement en cm, par exemple 5 ou 4,5.', 'hint');
      if (radius > 18) return result(step, 'Le compas ne s’ouvre pas autant : choisis moins de 18 cm.', 'hint');
      if (!step.center) return result({ ...step, radius }, `Écartement réglé à ${formatLength(radius)}. Clique sur le centre.`, 'good');
      if (step.shape === 'circle') {
        return result({ ...step, center: null, radius }, null, 'good', [{ t: 'circle', c: step.center, r: radius }]);
      }
      return result({ ...step, radius }, `Écartement réglé à ${formatLength(radius)}. Clique sur la zone où tracer l’arc.`, 'good');
    }

    case 'protractor': {
      if (step.mode !== 'build') return result(step, 'Pour mesurer, clique sur un point du deuxième côté de l’angle. Pour écrire les degrés toi-même, choisis « Construire un angle ».', 'hint');
      if (!step.center || !step.base) return result(step, 'Place d’abord le rapporteur : un clic sur le sommet, puis un clic sur un côté.', 'hint');
      const deg = parseDegrees(text);
      if (deg === null) return result(step, 'Écris un angle en degrés, par exemple 50.', 'hint');
      if (deg < 1 || deg > 179) {
        // 0° et 180° sont de vrais angles (nul, plat) que le rapporteur graduait déjà : on ne dit pas qu'il « va de 1° à 179° »,
        // on dit ce qu'on peut construire ici et comment tracer ces deux-là.
        return result(step, 'On construit ici un angle de 1° à 179°. Pour 0° ou 180°, trace une demi-droite ou une droite avec la règle.', 'hint');
      }
      if (step.deg === deg) return placeBuiltDefault(step, ctx);
      return result({ ...step, deg }, `Angle de ${deg}° prêt. Clique sur la demi-droite pour poser le point, ou appuie encore sur Entrée.`, 'info');
    }

    default:
      return result(step);
  }
}

/* ------------------------------------------------------------------ */
/* Gomme                                                               */
/* ------------------------------------------------------------------ */

export type Erasable = { kind: 'point' | 'object'; id: string };

/** Ce que la gomme vise : le plus proche entre un point et un codage ou une mesure (à égalité, le point), puis un tracé. */
export function pickErasable(fig: Figure, pos: Pt, radius: number): Erasable | null {
  const p = nearestPoint(
    fig.points.map((q) => ({ id: q.id, x: q.x, y: q.y })),
    pos,
    radius
  );
  let best: { id: string; d: number } | null = null;
  for (const o of fig.objects) {
    const anchor = annotationAnchor(fig, o);
    if (!anchor) continue;
    const d = dist(anchor, pos);
    if (d <= radius * 1.3 && (!best || d < best.d)) best = { id: o.id, d };
  }
  if (p && (!best || dist(p, pos) <= best.d)) return { kind: 'point', id: p.id };
  if (best) return { kind: 'object', id: best.id };
  const drawn = snapInputFor(fig, { radius }).shapes;
  const hit = nearestShape(drawn, pos, radius);
  return hit ? { kind: 'object', id: hit.id } : null;
}

/** Un clic de gomme : efface, ou demande une confirmation si un point porte d'autres tracés. */
export function eraseStep(step: Extract<Step, { i: 'eraser' }>, target: Erasable | null, ctx: Ctx): StepResult {
  const { fig } = ctx;
  if (!target) return result({ ...step, armed: null }, 'Rien à effacer ici. Clique sur un point ou sur un trait.', 'hint');
  if (ctx.locked.has(target.id)) {
    return result({ ...step, armed: null }, 'Ce dessin fait partie de l’énoncé : on ne l’efface pas.', 'info');
  }
  const gone = dependentsOf(fig, target.id);
  const lockedInside = gone.some((id) => ctx.locked.has(id));
  if (lockedInside) return result({ ...step, armed: null }, 'Ce dessin fait partie de l’énoncé : on ne l’efface pas.', 'info');
  if (target.kind === 'point' && gone.length > 1 && step.armed !== target.id) {
    const extra = gone.length - 1;
    return result(
      { ...step, armed: target.id },
      `Le point ${pointName(fig, target.id)} porte ${extra} autre${extra > 1 ? 's' : ''} tracé${extra > 1 ? 's' : ''}. Clique encore dessus pour tout effacer (tu pourras annuler).`,
      'hint'
    );
  }
  return result({ ...step, armed: null }, null, 'good', [{ t: 'erase', id: target.id }]);
}

/** Ce que la gomme effacerait (pour le surligner avant le clic). */
export function eraseTargetsPreview(fig: Figure, target: Erasable | null): string[] {
  return target ? dependentsOf(fig, target.id) : [];
}

/* ------------------------------------------------------------------ */
/* Consigne en haut de la feuille                                      */
/* ------------------------------------------------------------------ */

export interface Instruction {
  text: string;
  /** « Étape 2 sur 3 » (seulement quand l'instrument a plusieurs étapes). */
  n: number;
  of: number;
}

export interface StepRail {
  steps: string[];
  activeIndex: number;
}

/** Bandeau visuel pas-à-pas (« 1. Pose… -> 2. Trace… ») pour guider l’enfant sans jargon sec. */
export function stepsRailFor(step: Step): StepRail | null {
  switch (step.i) {
    case 'rule':
      switch (step.mode) {
        case 'segment':
          return { steps: ['1. Clique sur le 1er point', '2. Clique sur le 2e point : le trait se trace'], activeIndex: step.first ? 1 : 0 };
        case 'line':
          return { steps: ['1. Clique sur un 1er point', '2. Clique sur un 2e point : la droite se trace'], activeIndex: step.first ? 1 : 0 };
        case 'ray':
          return { steps: ['1. Clique sur le point de départ', '2. Clique sur un autre point pour la direction'], activeIndex: step.first ? 1 : 0 };
        case 'measure':
          return { steps: ['1. Clique sur un bout (ou sur le trait)', '2. Clique sur l’autre bout : lis les cm'], activeIndex: step.first ? 1 : 0 };
        case 'length':
          return {
            steps: ['1. Clique sur le point de départ', '2. Clique pour donner la direction', '3. Tape les cm, puis Entrée'],
            activeIndex: !step.first ? 0 : !step.aim ? 1 : 2,
          };
      }
      break;
    case 'square':
      return step.mode === 'parallel'
        ? {
            steps: ['1. Pose l’équerre sur la droite', '2. Clique sur le point de passage', '3. Appuie sur « Tracer la parallèle »'],
            activeIndex: !step.line ? 0 : !step.through ? 1 : 2,
          }
        : {
            steps: ['1. Pose l’équerre sur la droite', '2. Fais-la glisser jusqu’au point', '3. Appuie sur « Tracer la perpendiculaire »'],
            activeIndex: !step.line ? 0 : !step.through ? 1 : 2,
          };
    case 'compass':
      if (step.shape === 'circle') {
        return step.radius === null
          ? { steps: ['1. Pique la pointe au centre', '2. Écarte la mine : le cercle se trace'], activeIndex: step.center ? 1 : 0 }
          : null;
      }
      return {
        steps: [
          '1. Pique la pointe au centre',
          step.radius !== null ? `2. Écartement prêt (${formatLength(step.radius)})` : '2. Règle l’écartement',
          '3. Clique là où tu veux tracer l’arc',
        ],
        activeIndex: !step.center ? 0 : step.radius === null ? 1 : 2,
      };
    case 'protractor':
      return step.mode === 'measure'
        ? {
            steps: ['1. Pose le centre sur le sommet', '2. Aligne le 0° sur un côté', '3. Clique sur l’autre côté : lis l’angle'],
            activeIndex: !step.center ? 0 : !step.base ? 1 : 2,
          }
        : {
            steps: ['1. Pose le centre sur le sommet', '2. Aligne le 0° sur le côté', '3. Tape les degrés, puis pose le point'],
            activeIndex: !step.center ? 0 : !step.base ? 1 : 2,
          };
    case 'coding':
      return { steps: ['1. Clique sur un 1er segment', '2. Clique sur un segment de même longueur'], activeIndex: step.first ? 1 : 0 };
    default:
      return null;
  }
  return null;
}

export function instructionFor(step: Step, fig: Figure): Instruction {
  const one = (text: string): Instruction => ({ text, n: 1, of: 1 });
  const at = (n: number, of: number, text: string): Instruction => ({ text, n, of });
  switch (step.i) {
    case 'point':
      return one('Point : clique sur la feuille pour poser un point.');
    case 'rule':
      switch (step.mode) {
        case 'segment':
          return step.first ? at(2, 2, 'Règle : clique sur le deuxième point du segment.') : at(1, 2, 'Règle : clique sur le premier point du segment.');
        case 'line':
          return step.first ? at(2, 2, 'Règle : clique sur un deuxième point de la droite.') : at(1, 2, 'Règle : clique sur un premier point de la droite.');
        case 'ray':
          return step.first ? at(2, 2, 'Règle : clique sur un point de la demi-droite.') : at(1, 2, 'Règle : clique sur l’origine de la demi-droite.');
        case 'measure':
          return step.first ? at(2, 2, 'Règle : clique sur l’autre extrémité à mesurer.') : at(1, 2, 'Règle : clique sur un segment, ou sur ses deux extrémités, pour le mesurer.');
        case 'length':
          return !step.first
            ? at(1, 3, 'Règle : clique sur le point de départ du segment.')
            : !step.aim
              ? at(2, 3, 'Règle : clique pour choisir la direction.')
              : at(3, 3, 'Règle : tape la longueur en cm, puis Entrée.');
      }
      break;
    case 'square': {
      if (!step.line) return at(1, 3, 'Équerre : clique sur une droite pour poser l’équerre.');
      const sup = squareSupport(step, fig);
      const name = sup ? supportLabel(fig, sup.obj) : 'la droite';
      if (step.mode === 'parallel') {
        return step.through
          ? at(3, 3, 'Équerre : appuie sur « Tracer la parallèle » (ou sur Entrée).')
          : at(2, 3, `Équerre sur ${name} : clique sur le point par lequel doit passer la parallèle.`);
      }
      return step.through
        ? at(3, 3, 'Équerre : appuie sur « Tracer la perpendiculaire » (ou sur Entrée).')
        : at(2, 3, `Équerre sur ${name} : clique sur l’endroit ou sur le point de passage, ou fais-la glisser avec les flèches.`);
    }
    case 'compass':
      if (step.shape === 'circle') {
        if (!step.center) {
          return step.radius === null
            ? at(1, 2, 'Compas : clique sur le centre.')
            : one(`Compas (écartement ${formatLength(step.radius)}) : clique sur le centre.`);
        }
        return at(2, 2, 'Compas : clique sur un point pour régler l’écartement, ou tape-le en cm.');
      }
      if (!step.center) {
        return step.radius === null
          ? at(1, 3, 'Compas : clique sur le centre.')
          : at(1, 3, `Compas (écartement ${formatLength(step.radius)}) : clique sur le centre.`);
      }
      if (step.radius === null) return at(2, 3, 'Compas : clique sur un point pour régler l’écartement, ou tape-le en cm.');
      return at(3, 3, 'Compas : clique sur la zone où tracer l’arc.');
    case 'protractor':
      if (!step.center) return at(1, 3, 'Rapporteur : clique sur le sommet de l’angle.');
      if (!step.base) return at(2, 3, 'Rapporteur : clique sur un côté de l’angle pour aligner le 0.');
      if (step.mode === 'measure') return at(3, 3, 'Rapporteur : clique sur un point du deuxième côté de l’angle pour le mesurer.');
      return step.deg === null
        ? at(3, 3, 'Rapporteur : tape les degrés de l’angle à construire.')
        : at(3, 3, 'Rapporteur : clique sur la demi-droite pour poser le point (ou Entrée).');
    case 'coding':
      return step.first ? at(2, 2, 'Codage : clique sur un second segment de même longueur.') : at(1, 2, 'Codage : clique sur un premier segment.');
    case 'eraser':
      return step.armed ? one('Gomme : clique encore sur le point pour tout effacer, ou Échap pour laisser.') : one('Gomme : clique sur ce que tu veux effacer.');
  }
  return one('Choisis un instrument.');
}
