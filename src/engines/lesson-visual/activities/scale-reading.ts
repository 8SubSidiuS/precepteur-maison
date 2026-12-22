import { canonicalUnit, dimensionOf } from '@/engines/numbers/statement';
import { findUnit, systemOfUnit, UNIT_SYSTEMS } from '@/engines/numbers/units';
import type { ActivityOf, WorkshopResponse } from './schema';

type Scale = ActivityOf<'graduated_reading'>;
type NumberAnswer = Extract<WorkshopResponse, { type: 'number' }>;
type Key = Pick<NumberAnswer, 'value' | 'unit' | 'prompt'>;

const places = (x: number) => String(x).includes('e-') ? Number(String(x).split('e-')[1]) : String(x).split('.')[1]?.length ?? 0;
const display = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 12, useGrouping: false });
export const scaleNumber = (n: number) => display.format(n);

// Count whole subdivisions before converting back. In particular -0.3 + 3 × 0.1 is zero.
export function readScale(a: Scale, tick: number) {
  const scale = 10 ** Math.min(9, Math.max(places(a.start), places(a.step)));
  return (Math.round(a.start * scale) + tick * Math.round(a.step * scale)) / scale;
}

const prompts = {
  number_line: 'Quel nombre correspond au point M ?',
  balance: 'Quelle mesure indique l’aiguille ?',
  cylinder: 'Quel volume d’eau lis-tu en bas du creux ?',
};

const unitSuffix = / \(?en ([\p{L}²³°%]+)\)?$/iu;
const normalize = (text: string) => text.normalize('NFC').replace(/'/gu, '’').replace(/\s+/gu, ' ').trim().replace(/\s*[.!?]$/u, '');
const unitSymbol = (unit: string) => unit.length >= 4 ? canonicalUnit(unit) ?? unit
  : unit.replace(/^([mcdhk]|da)?l$/u, (_, prefix) => (prefix ?? '') + 'L');

// Only a direct reading at the current mark. A second question about a change,
// a calculation, a different tick or the spacing is a separate task.
const source = '(?:la balance|l’aiguille|l’éprouvette(?: graduée)?|le cadran|le point M|la flèche|la marque)';
const where = '(?: (?:sur|dans|par) ' + source + '| (?:en |au )?bas du creux| au point M)?';
const subject = '(?:volume(?: d’eau| de l’eau)?|nombre|masse|valeur|mesure|abscisse)';
const directReading = new RegExp('^(?:(?:lis|relève|donne|indique|écris|trouve) (?:le |la |l’)' + subject + '(?: indiquée?| de M| du point M)?' +
  '|quel(?:le)? ' + subject + '(?: lis-tu| indique ' + source + '| correspond au point M| est indiquée?| y a-t-il)?' +
  '|quel(?:le)? est (?:le |la |l’)' + subject + '(?: de M| du point M| indiquée?)?' +
  '|(?:que|combien) (?:lis-tu|indique ' + source + '))' + where + '$', 'iu');

export function isScaleReading(prompt: string) {
  return directReading.test(normalize(prompt).replace(unitSuffix, ''));
}

export function isScaleAnswer(response?: WorkshopResponse): response is NumberAnswer {
  return response?.type === 'number' && isScaleReading(response.prompt);
}

function converted(value: number, from: string, to: string) {
  const src = unitSymbol(from), dest = unitSymbol(to);
  if (src === dest) return value;
  const system = systemOfUnit(src);
  if (!system) return;
  const left = findUnit(UNIT_SYSTEMS[system], src);
  const right = findUnit(UNIT_SYSTEMS[system], dest);
  if (left && right) return Number(value + 'e' + (left.exp - right.exp));
}

export function scaleAnswer(a: Scale, tick: number, key?: Key): NumberAnswer {
  const reading = readScale(a, tick);
  const value = key && converted(reading, a.unit, key.unit);
  return value !== undefined && key
    ? { type: 'number', prompt: key.prompt, unit: key.unit, value, tolerance: 0 }
    : { type: 'number', prompt: prompts[a.instrument], unit: a.unit, value: reading, tolerance: 0 };
}

export function scaleIssue(a: Scale) {
  if ([a.start, a.step].some(x => Number(x.toFixed(6)) !== x)) {
    return 'Choisir une unité permettant d’écrire start et step avec six décimales au maximum.';
  }
  const dimension = dimensionOf(unitSymbol(a.unit));
  if (dimension && a.instrument === 'cylinder' && dimension !== 'contenance' && dimension !== 'volume') return 'Pour le volume de l’éprouvette, utiliser par exemple mL.';
  if (dimension && a.instrument === 'balance' && dimension !== 'masse') return 'Pour la masse sur la balance, utiliser par exemple g ou kg.';
}

export function scaleAnswerIssue(a: Scale, key: Key) {
  if (!isScaleReading(key.prompt)) return;
  const reading = readScale(a, a.tick);
  const actual = [scaleNumber(reading), a.unit].filter(Boolean).join(' ');
  const requested = normalize(key.prompt).match(unitSuffix)?.[1];
  const expected = converted(reading, a.unit, key.unit);
  if (expected === undefined || (requested && unitSymbol(requested) !== unitSymbol(key.unit))) {
    return 'La marque indique ' + actual + '. Vérifier les unités de la question et de la réponse.';
  }
  if (expected !== key.value) {
    const conversion = expected === reading ? '' : ' (' + scaleNumber(expected) + ' ' + key.unit + ')';
    return 'La marque indique ' + actual + conversion + '. Corriger la valeur attendue ou la position de la marque.';
  }
}
