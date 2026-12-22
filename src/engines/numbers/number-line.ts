/**
 * La droite graduée : un début, un pas, onze graduations (dix « petits pas »). On y place un nombre, on lit
 * l'abscisse d'un point, on zoome entre deux graduations (dix fois plus de précision) et on range des nombres.
 * Fonctions pures, sans React ; tous les nombres sont exacts (aucun 2,3000000004).
 */

import { sanitizeDecimalText } from './decimal';
import {
  decimalPlaces,
  ratAdd,
  ratCmp,
  ratDiv,
  ratEq,
  ratFromDecimal,
  ratInt,
  ratMul,
  ratPow10,
  ratSub,
  ratToDecimal,
  ratToNumber,
  type Rat,
} from './rational';

/** Nombre de petits pas visibles sur une droite. */
export const LINE_INTERVALS = 10;

/** Plus petit pas qu'on peut atteindre en zoomant (un dix-millième). */
export const MIN_STEP_PLACES = 4;

export interface LineSpec {
  /** Le premier nombre de la droite, tel que l'enfant le tape (« 2,3 »). */
  start: string;
  /** La taille d'un petit pas (« 0,1 »). */
  step: string;
}

export interface Tick {
  index: number;
  value: Rat;
  text: string;
}

export interface ParsedSpec {
  start: Rat;
  step: Rat;
}

/** Écrit un nombre relatif à la française : −2,5. */
export function decimalText(value: Rat): string {
  return ratToDecimal(value, 6).text;
}

/** Lit un nombre tapé (« 2,37 », « -1,5 », « 2.37 »), ou `null`. */
export function parsePoint(text: string): Rat | null {
  const cleaned = text.trim().replace(/\s/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '−') return null;
  return ratFromDecimal(cleaned);
}

/** Ce que l'enfant tape pour un nombre de la droite : un signe moins possible, des chiffres, une virgule. */
export function sanitizeSignedText(raw: string, maxLength = 12): string {
  const negative = /^\s*[-−–]/.test(raw);
  const body = sanitizeDecimalText(raw.replace(/^\s*[-−–]/, ''), maxLength);
  return `${negative ? '−' : ''}${body}`;
}

export function parseSpec(spec: LineSpec): ParsedSpec | null {
  const start = parsePoint(spec.start);
  const step = parsePoint(spec.step);
  if (!start || !step || ratCmp(step, ratInt(0)) <= 0) return null;
  return { start, step };
}

export function lineEnd(parsed: ParsedSpec): Rat {
  return ratAdd(parsed.start, ratMul(parsed.step, ratInt(LINE_INTERVALS)));
}

/** Les onze graduations de la droite. */
export function lineTicks(spec: LineSpec): Tick[] {
  const parsed = parseSpec(spec);
  if (!parsed) return [];
  return Array.from({ length: LINE_INTERVALS + 1 }, (_, index) => {
    const value = ratAdd(parsed.start, ratMul(parsed.step, ratInt(index)));
    return { index, value, text: decimalText(value) };
  });
}

/** Où tombe un nombre sur la droite : 0 au début, 1 à la fin (moins que 0 ou plus que 1 : hors de la droite). */
export function positionOf(parsed: ParsedSpec, value: Rat): number {
  return ratToNumber(ratDiv(ratSub(value, parsed.start), ratMul(parsed.step, ratInt(LINE_INTERVALS))));
}

export function isOnLine(parsed: ParsedSpec, value: Rat): boolean {
  return ratCmp(value, parsed.start) >= 0 && ratCmp(value, lineEnd(parsed)) <= 0;
}

/** La graduation la plus proche d'un clic (x de 0 à 1) : l'aimantation. */
export function snapIndex(x: number): number {
  return Math.max(0, Math.min(LINE_INTERVALS, Math.round(x * LINE_INTERVALS)));
}

export interface Location {
  /** Dans la droite ? */
  inside: boolean;
  /** Si le nombre est exactement sur une graduation : laquelle. */
  tickIndex: number | null;
  /** Les deux graduations qui l'encadrent (même chose si le nombre est sur une graduation). */
  lower: Tick | null;
  upper: Tick | null;
  /** Position de 0 à 1 (peut sortir de cet intervalle). */
  position: number;
}

/** Dit où se trouve un nombre sur la droite : sur une graduation, ou entre lesquelles. */
export function locateValue(spec: LineSpec, value: Rat): Location | null {
  const parsed = parseSpec(spec);
  if (!parsed) return null;
  const ticks = lineTicks(spec);
  const position = positionOf(parsed, value);
  if (!isOnLine(parsed, value)) return { inside: false, tickIndex: null, lower: null, upper: null, position };
  const exact = ticks.find((t) => ratEq(t.value, value));
  if (exact) return { inside: true, tickIndex: exact.index, lower: exact, upper: exact, position };
  let lowerIndex = 0;
  for (const t of ticks) if (ratCmp(t.value, value) < 0) lowerIndex = t.index;
  return { inside: true, tickIndex: null, lower: ticks[lowerIndex], upper: ticks[lowerIndex + 1], position };
}

/** Peut-on encore zoomer (dix fois plus fin) sans passer sous un dix-millième ? */
export function canZoom(spec: LineSpec): boolean {
  const parsed = parseSpec(spec);
  if (!parsed) return false;
  const places = decimalPlaces(parsed.step);
  return places >= 0 && places < MIN_STEP_PLACES;
}

/** La droite zoomée entre la graduation `lowerIndex` et la suivante : dix petits pas, dix fois plus fins. */
export function zoomSpec(spec: LineSpec, lowerIndex: number): LineSpec | null {
  const parsed = parseSpec(spec);
  if (!parsed || !canZoom(spec)) return null;
  const index = Math.max(0, Math.min(LINE_INTERVALS - 1, lowerIndex));
  const start = ratAdd(parsed.start, ratMul(parsed.step, ratInt(index)));
  return { start: decimalText(start), step: decimalText(ratMul(parsed.step, ratPow10(-1))) };
}

/** « Entre 2,3 et 2,4, il y a 10 petits pas de 0,01. » */
export function describeZoom(spec: LineSpec, lowerIndex: number): string {
  const zoomed = zoomSpec(spec, lowerIndex);
  const ticks = lineTicks(spec);
  const lower = ticks[lowerIndex];
  const upper = ticks[lowerIndex + 1];
  if (!zoomed || !lower || !upper) return '';
  return `Entre ${lower.text} et ${upper.text}, il y a ${LINE_INTERVALS} petits pas de ${zoomed.step}.`;
}

/** Combien de petits pas depuis le début de la droite jusqu'au nombre (« 7 petits pas de 0,01 »). */
export function stepsFromStart(spec: LineSpec, value: Rat): { start: Tick; steps: Rat } | null {
  const parsed = parseSpec(spec);
  if (!parsed || !isOnLine(parsed, value)) return null;
  return { start: { index: 0, value: parsed.start, text: decimalText(parsed.start) }, steps: ratDiv(ratSub(value, parsed.start), parsed.step) };
}

/** Décale la fenêtre de la droite vers la gauche (−1) ou la droite (+1) de `count` petits pas. */
export function shiftSpec(spec: LineSpec, direction: -1 | 1, count = LINE_INTERVALS / 2): LineSpec | null {
  const parsed = parseSpec(spec);
  if (!parsed) return null;
  const delta = ratMul(parsed.step, ratInt(count * direction));
  return { start: decimalText(ratAdd(parsed.start, delta)), step: spec.step };
}

function floorDivBig(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== BigInt(0) && a < BigInt(0) !== b < BigInt(0) ? q - BigInt(1) : q;
}

/** Le plus grand multiple de `step` qui ne dépasse pas `value`. */
export function floorToStep(value: Rat, step: Rat): Rat {
  const quotient = ratDiv(value, step);
  const whole = floorDivBig(quotient.n, quotient.d);
  return ratMul(step, { n: whole, d: BigInt(1) });
}

/**
 * Une droite qui contient tous ces nombres : le plus petit pas « rond » (1, 0,1, 0,01…) pour que le plus grand
 * tienne dans les dix petits pas, en partant du multiple du pas juste avant le plus petit.
 */
export function fitSpec(values: Rat[]): LineSpec | null {
  if (values.length === 0) return null;
  let min = values[0];
  let max = values[0];
  for (const v of values) {
    if (ratCmp(v, min) < 0) min = v;
    if (ratCmp(v, max) > 0) max = v;
  }
  for (let exp = -4; exp <= 9; exp++) {
    const step = ratPow10(exp);
    const start = floorToStep(min, step);
    const end = ratAdd(start, ratMul(step, ratInt(LINE_INTERVALS)));
    if (ratCmp(max, end) <= 0) return { start: decimalText(start), step: decimalText(step) };
  }
  return null;
}

/** Les nombres du plus petit au plus grand. */
export function sortAscending(values: Rat[]): Rat[] {
  return [...values].sort((a, b) => ratCmp(a, b));
}
