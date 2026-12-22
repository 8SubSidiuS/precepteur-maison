/**
 * Les deux défis du permis (compétence 4.3). Chacun donne une figure de départ (rejouée comme la feuille libre,
 * mais verrouillée) et une suite d'étapes guidées. La réussite est vérifiée par le moteur, géométriquement
 * (`checkPerpendicular`, `checkIsosceles`), quand l'enfant le demande : l'outil n'indique jamais « juste » ou « faux »
 * de lui-même.
 */

import {
  checkIsosceles,
  checkPerpendicular,
  DEFI_LENGTH_TOL_CM,
  isoscelesProgress,
  posOf,
  samePoint,
  type DefiCheck,
  type Figure,
  type Op,
  type Pt,
  type Ref,
} from '@/engines/geometry';
import { squareLockedPoint, type Step } from './instruments';

export type DefiId = 'perp' | 'isocele';

export interface DefiSpec {
  id: DefiId;
  /** Titre court du défi. */
  title: string;
  /** La consigne, en une ou deux phrases. */
  prompt: string;
  /** Les étapes guidées, dans l'ordre. */
  steps: string[];
  /** La figure donnée (points, droite, segment) : verrouillée. */
  baseOps: Op[];
  /** Vérifie la figure de l'enfant. */
  check: (fig: Figure) => DefiCheck;
  /** Combien d'étapes sont déjà faites (présence seulement : ce n'est pas une vérification). */
  progress: (fig: Figure, step: Step, locked: ReadonlySet<string>) => number;
  /** Message de réussite. */
  success: string;
  /** Un prolongement facultatif après la réussite. */
  bonus: string;
}

const A_PERP: Pt = { x: 3, y: 4 };
const B_PERP: Pt = { x: 14, y: 7 };
const C_PERP: Pt = { x: 8, y: 11 };

export const PERP_DEFI: DefiSpec = {
  id: 'perp',
  title: 'La perpendiculaire',
  prompt: 'Trace la droite perpendiculaire à (AB) qui passe par le point C. Utilise l’équerre.',
  steps: [
    'Choisis « Équerre ».',
    'Clique sur la droite (AB) pour y poser l’équerre.',
    'Clique sur le point C pour y faire passer la droite.',
    'Choisis « Tracer la perpendiculaire ».',
  ],
  baseOps: [
    { t: 'point', x: A_PERP.x, y: A_PERP.y },
    { t: 'point', x: B_PERP.x, y: B_PERP.y },
    { t: 'point', x: C_PERP.x, y: C_PERP.y },
    { t: 'line', a: { id: 'p1' }, b: { id: 'p2' } },
  ],
  check: (fig) => checkPerpendicular(fig, A_PERP, B_PERP, C_PERP),
  progress: (fig, step, locked) => {
    if (fig.objects.some((o) => o.kind === 'line' && !locked.has(o.id))) return 4;
    if (step.i !== 'square' || step.mode !== 'perp') return 0;
    if (!step.line) return 1;
    const c = fig.points.find((p) => samePoint(p, C_PERP));
    return c && squareLockedPoint(step, fig) === c.id ? 3 : 2;
  },
  success: 'Bravo : ta droite passe par C et fait un angle droit avec (AB). Le petit carré indique cet angle droit.',
  bonus: 'Mesure l’angle entre les deux droites avec le rapporteur. Tu dois trouver 90°.',
};

const A_ISO: Pt = { x: 5, y: 4 };
const B_ISO: Pt = { x: 11, y: 4 };
export const ISO_SIDE_CM = 5;

export const ISOSCELE_DEFI: DefiSpec = {
  id: 'isocele',
  title: 'Le triangle isocèle',
  prompt: 'Construis le triangle ABC isocèle en C avec CA = CB = 5 cm. Place C avec le compas, grâce à deux arcs de cercle.',
  steps: [
    'Trace un arc de centre A et de rayon 5 cm au-dessus de [AB].',
    'Garde 5 cm. Trace un arc de centre B qui croise le premier.',
    'Place le point C là où les deux arcs se croisent.',
    'Trace les côtés [AC] et [BC] avec la règle.',
  ],
  baseOps: [
    { t: 'point', x: A_ISO.x, y: A_ISO.y },
    { t: 'point', x: B_ISO.x, y: B_ISO.y },
    { t: 'segment', a: { id: 'p1' }, b: { id: 'p2' } },
  ],
  check: (fig) => checkIsosceles(fig, A_ISO, B_ISO, ISO_SIDE_CM),
  progress: (fig) => {
    const p = isoscelesProgress(fig, A_ISO, B_ISO);
    if (!p.arcA) return 0;
    if (!p.arcB) return 1;
    if (!p.pointC) return 2;
    return p.sides ? 4 : 3;
  },
  success: 'Bravo : CA = CB = 5 cm, ton triangle est isocèle en C. Tes deux arcs le prouvent.',
  bonus: 'Mesure l’angle CAB avec le rapporteur. Tu dois trouver environ 53°.',
};

export const DEFIS: Record<DefiId, DefiSpec> = { perp: PERP_DEFI, isocele: ISOSCELE_DEFI };

function placedOn(fig: Figure, ref: Ref, point: Pt) {
  const pos = 'id' in ref ? posOf(fig, ref.id) : ref;
  return Boolean(pos && samePoint(pos, point));
}

export function needsRadius(defi: DefiSpec, done: number, step: Step) {
  return defi.id === 'isocele' && done < 2 && step.i === 'compass' && step.shape === 'arc'
    && (step.radius === null || Math.abs(step.radius - ISO_SIDE_CM) > DEFI_LENGTH_TOL_CM);
}

/** Un geste à la fois. Seul le bouton de vérification juge la construction. */
export function nextMove(defi: DefiSpec, done: number, step: Step, fig: Figure): string {
  if (done >= defi.steps.length) return 'Ta figure est prête à être vérifiée.';
  if (defi.id === 'perp') {
    if (step.i === 'square' && step.mode !== 'perp') return 'Choisis « Perpendiculaire » dans les réglages de l’équerre.';
    return defi.steps[done];
  }

  if (done < 2) {
    if (step.i !== 'compass') return 'Choisis « Compas ».';
    if (step.shape !== 'arc') return 'Choisis « Arc de cercle ».';
    if (step.radius === null) return 'Écris 5 dans « Écartement », puis appuie sur « Régler ».';
    if (needsRadius(defi, done, step)) {
      return 'Change l’écartement du compas. Écris 5, puis appuie sur « Régler ».';
    }
    const center = done === 0 ? 'A' : 'B';
    if (!step.center) return `Clique sur ${center} pour y poser la pointe du compas.`;
    if (!placedOn(fig, step.center, done === 0 ? A_ISO : B_ISO)) {
      return `Choisis à nouveau « Compas », puis clique sur ${center}.`;
    }
    return done === 0 ? 'Clique au-dessus du milieu de [AB] pour tracer l’arc.'
      : 'Clique sur le premier arc, au-dessus du milieu de [AB].';
  }
  if (done === 2) return step.i === 'point' ? 'Clique sur le croisement des deux arcs pour placer C.' : 'Choisis « Point » pour placer C.';
  if (step.i !== 'rule') return 'Choisis « Règle » pour relier les trois points.';
  if (step.mode !== 'segment') return 'Choisis « Segment [AB] » dans les réglages de la règle.';
  if (step.first) return placedOn(fig, step.first, A_ISO) || placedOn(fig, step.first, B_ISO)
    ? 'Clique sur C pour terminer le côté.' : 'Clique sur A ou B pour terminer le côté.';
  return 'Relie A à C, puis B à C. Clique sur les deux bouts de chaque côté.';
}
