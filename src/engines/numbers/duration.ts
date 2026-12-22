/**
 * Les durées : jours, heures, minutes et secondes. Ici, pas de tableau en base dix : on change d'unité en
 * base 24 puis 60 (« 1 h = 60 min »). Piège classique : 2,5 h, c'est 2 h 30 min, pas 2 h 5 min.
 * Fonctions pures, sans React.
 */

import { displayNumber } from './conversion';
import { sanitizeDecimalText, zeroForLetterO } from './decimal';
import {
  formatRat,
  groupThousands,
  rat,
  ratAdd,
  ratDiv,
  ratEq,
  ratFromDecimal,
  ratInt,
  ratIsInt,
  ratMul,
  ratToDecimal,
  decimalPlaces,
  type Rat,
} from './rational';

export type DurationUnit = 'j' | 'h' | 'min' | 's';

export interface DurationUnitDef {
  symbol: DurationUnit;
  name: string;
  /** Nombre de secondes dans une unité. */
  seconds: number;
}

export const DURATION_UNITS: DurationUnitDef[] = [
  { symbol: 'j', name: 'jour', seconds: 86_400 },
  { symbol: 'h', name: 'heure', seconds: 3_600 },
  { symbol: 'min', name: 'minute', seconds: 60 },
  { symbol: 's', name: 'seconde', seconds: 1 },
];

/** Les trois phrases à retenir. */
export const DURATION_RULES = ['1 j = 24 h', '1 h = 60 min', '1 min = 60 s'] as const;

const unitDef = (symbol: DurationUnit): DurationUnitDef => DURATION_UNITS.find((u) => u.symbol === symbol) ?? DURATION_UNITS[3];

export interface DurationPart {
  unit: DurationUnit;
  amount: number;
}

export interface DurationConversion {
  ok: boolean;
  problem?: string;
  /** Ce que l'enfant a donné, relu : « 150 min » ou « 2 h 30 min ». */
  given: string;
  /** La même chose à lire : les nombres de cinq chiffres ou plus par tranches de trois (« 172 800 s »). `given` reste la valeur brute. */
  givenDisplay: string;
  from: DurationUnit | null;
  to: DurationUnit;
  seconds: Rat;
  /** La valeur décimale dans l'unité d'arrivée, quand elle tombe juste (« 2,5 »). */
  exact: string | null;
  /** `exact` à lire, par tranches de trois chiffres (« 172 800 »). */
  exactDisplay: string | null;
  /** La même durée en unités entières, de l'unité d'arrivée vers la seconde (« 2 h 30 min »). */
  parts: DurationPart[] | null;
  /** Le calcul expliqué en phrases courtes. */
  steps: string[];
  /** La phrase à retenir pour ce changement d'unité (« 1 h = 60 min »). */
  rule: string;
  /** Le piège à éviter, quand il y en a un. */
  trap: string | null;
}

const NO_SECONDS = ratInt(0);

function fail(problem: string, to: DurationUnit, from: DurationUnit | null = null): DurationConversion {
  return { ok: false, problem, given: '', givenDisplay: '', from, to, seconds: NO_SECONDS, exact: null, exactDisplay: null, parts: null, steps: [], rule: '', trap: null };
}

/** « 2 h 30 min » à partir de parties entières. */
export function partsText(parts: DurationPart[]): string {
  return parts.map((p) => `${displayNumber(String(p.amount))} ${p.unit}`).join(' ');
}

/** Découpe un nombre entier de secondes en unités entières, de `to` vers la seconde. */
export function splitSeconds(seconds: Rat, to: DurationUnit): DurationPart[] | null {
  if (!ratIsInt(seconds) || seconds.n < BigInt(0)) return null;
  let rest = seconds.n;
  const parts: DurationPart[] = [];
  const startIndex = DURATION_UNITS.findIndex((u) => u.symbol === to);
  for (const def of DURATION_UNITS.slice(startIndex)) {
    const size = BigInt(def.seconds);
    const amount = rest / size;
    rest -= amount * size;
    if (amount > BigInt(0)) parts.push({ unit: def.symbol, amount: Number(amount) });
  }
  return parts.length > 0 ? parts : [{ unit: to, amount: 0 }];
}

function ruleFor(from: DurationUnit, to: DurationUnit): string {
  if (from === to) return '';
  const big = unitDef(unitDef(from).seconds > unitDef(to).seconds ? from : to);
  const small = unitDef(big.symbol === from ? to : from);
  const factor = big.seconds / small.seconds;
  return `1 ${big.symbol} = ${groupThousands(String(factor))} ${small.symbol}`;
}

function finish(
  seconds: Rat,
  given: string,
  givenDisplay: string,
  from: DurationUnit | null,
  to: DurationUnit,
  valueText: string
): DurationConversion {
  const target = ratDiv(seconds, ratInt(unitDef(to).seconds));
  const places = decimalPlaces(target);
  const exact = places >= 0 && places <= 6 ? ratToDecimal(target).text : null;
  const parts = splitSeconds(seconds, to);
  const rule = from ? ruleFor(from, to) : '';
  const steps: string[] = [];

  if (from && from !== to) {
    const fromSeconds = unitDef(from).seconds;
    const toSeconds = unitDef(to).seconds;
    if (fromSeconds > toSeconds) {
      const factor = fromSeconds / toSeconds;
      steps.push(`${rule}, donc on multiplie par ${groupThousands(String(factor))}.`);
      steps.push(`${displayNumber(valueText)} × ${groupThousands(String(factor))} = ${exact !== null ? displayNumber(exact) : formatRat(target)}`);
    } else {
      const factor = toSeconds / fromSeconds;
      steps.push(`${rule}, donc on divise par ${groupThousands(String(factor))}.`);
      const asNumber = ratFromDecimal(valueText);
      if (asNumber && ratIsInt(asNumber) && parts && parts.length > 1) {
        const quotient = asNumber.n / BigInt(factor);
        const remainder = asNumber.n - quotient * BigInt(factor);
        steps.push(`${displayNumber(valueText)} ÷ ${groupThousands(String(factor))} = ${displayNumber(String(quotient))}, reste ${displayNumber(String(remainder))}.`);
      } else if (exact !== null) {
        steps.push(`${displayNumber(valueText)} ÷ ${groupThousands(String(factor))} = ${displayNumber(exact)}`);
      }
    }
  }
  // « 2 h 45 min » est déjà en nombres entiers : ne pas le redire.
  if (parts && parts.length > 1 && partsText(parts) !== givenDisplay) steps.push(`Avec des nombres entiers : ${partsText(parts)}.`);

  let trap: string | null = null;
  if (exact !== null && exact.includes(',') && to !== 's') {
    const [intPart, frac] = exact.split(',');
    const next = DURATION_UNITS[DURATION_UNITS.findIndex((u) => u.symbol === to) + 1];
    const fracValue = ratFromDecimal(`0,${frac}`);
    if (fracValue && next) {
      const inNext = ratMul(fracValue, ratInt(unitDef(to).seconds / next.seconds));
      trap = `Attention : ${displayNumber(`${intPart},${frac}`)} ${to}, ce n’est pas « ${displayNumber(intPart)} ${to} ${frac} ${next.symbol} ». En fait, 0,${frac} ${to} = ${formatRat(inNext)} ${next.symbol}.`;
    }
  }
  return { ok: true, given, givenDisplay, from, to, seconds, exact, exactDisplay: exact === null ? null : displayNumber(exact), parts, steps, rule, trap };
}

/** Change une durée d'unité : « 150 min » en h, « 2,5 h » en min… */
export function convertDuration(valueRaw: string, from: DurationUnit, to: DurationUnit): DurationConversion {
  const text = sanitizeDecimalText(valueRaw, 12);
  const value = ratFromDecimal(text);
  if (!value || text === '') return fail('Tape une durée pour commencer.', to, from);
  const seconds = ratMul(value, ratInt(unitDef(from).seconds));
  return finish(seconds, `${text} ${from}`, `${displayNumber(text)} ${from}`, from, to, text);
}

export type MixedDuration = Partial<Record<DurationUnit, string>>;

/** Le calcul d'une durée à plusieurs unités : chaque morceau dans l'unité d'arrivée (« 2 × 60 = 120, donc 2 h = 120 min »), puis l'addition. */
function mixedSteps(pieces: Array<{ value: Rat; def: DurationUnitDef }>, to: DurationUnit): string[] {
  const target = unitDef(to);
  const steps: string[] = [];
  const converted: Array<string | null> = [];
  for (const { value, def } of pieces) {
    const amount = formatRat(value);
    if (def.symbol === to) {
      converted.push(`${amount} ${to}`);
      continue;
    }
    const bigger = def.seconds > target.seconds;
    const factor = groupThousands(String(bigger ? def.seconds / target.seconds : target.seconds / def.seconds));
    const result = ratDiv(ratMul(value, ratInt(def.seconds)), ratInt(target.seconds));
    const places = decimalPlaces(result);
    const exact = places >= 0 && places <= 6 ? `${formatRat(result)} ${to}` : null;
    converted.push(exact);
    const operation = `${amount} ${bigger ? '×' : '÷'} ${factor}`;
    steps.push(`${ruleFor(def.symbol, to)}. ${operation} ${exact ? `= ${formatRat(result)}, donc ${amount} ${def.symbol} = ${exact}.` : 'ne tombe pas juste.'}`);
  }
  if (converted.every((piece) => piece !== null)) {
    const total = pieces.reduce((sum, { value, def }) => ratAdd(sum, ratMul(value, ratInt(def.seconds))), ratInt(0));
    steps.push(`On additionne : ${converted.join(' + ')} = ${formatRat(ratDiv(total, ratInt(target.seconds)))} ${to}.`);
  }
  return steps;
}

/** Additionne « 2 h 45 min 10 s » et l'écrit dans une seule unité. */
export function convertMixedDuration(mixed: MixedDuration, to: DurationUnit): DurationConversion {
  let total = ratInt(0);
  const given: string[] = [];
  const givenDisplay: string[] = [];
  const pieces: Array<{ value: Rat; def: DurationUnitDef }> = [];
  for (const def of DURATION_UNITS) {
    const raw = sanitizeDecimalText(mixed[def.symbol] ?? '', 9);
    const value = raw === '' ? null : ratFromDecimal(raw);
    if (!value || ratEq(value, ratInt(0))) continue;
    total = ratAdd(total, ratMul(value, ratInt(def.seconds)));
    given.push(`${raw} ${def.symbol}`);
    givenDisplay.push(`${displayNumber(raw)} ${def.symbol}`);
    pieces.push({ value, def });
  }
  if (given.length === 0) return fail('Remplis au moins une case.', to);
  // Une seule case remplie : la même conversion, le même calcul et les mêmes indices qu'avec une seule unité.
  if (pieces.length === 1) return convertDuration(mixed[pieces[0].def.symbol] ?? '', pieces[0].def.symbol, to);
  const conversion = finish(total, given.join(' '), givenDisplay.join(' '), null, to, '');
  return { ...conversion, steps: [...mixedSteps(pieces, to), ...conversion.steps] };
}

/* ------------------------------------------------------------------------- */
/* Vérifier sa propre réponse                                                 */
/* ------------------------------------------------------------------------- */

// Les unités telles qu'on les écrit : « h », « hr », « hrs », « heures » ; « min », « mins », « mn », « minutes » ; « s », « sec », « secs », « secondes » ; « j », « jours ».
const UNIT_WORDS: Array<[RegExp, DurationUnit]> = [
  [/^(jours?|jrs?|j)$/i, 'j'],
  [/^(heures?|hrs?|h)$/i, 'h'],
  // « m » seul : dans une durée, c'est la minute (« 1h 30m »), pas le mètre.
  [/^(minutes?|mins?|mns?|m)$/i, 'min'],
  [/^(secondes?|secs?|s)$/i, 's'],
];

function unitFromWord(word: string): DurationUnit | null {
  const hit = UNIT_WORDS.find(([re]) => re.test(word));
  return hit ? hit[1] : null;
}

/**
 * Les fractions de l'heure qu'on dit plutôt qu'on ne les écrit (cycle 3) : « une demi-heure », « un quart d'heure », « trois quarts d'heure ».
 * Elles deviennent « 1/2 h », « 1/4 h », « 3/4 h ».
 */
const SPOKEN_HOUR_FRACTIONS: Array<[RegExp, string]> = [
  [/(?<![\p{L}\d])(?:(?:un|une|1)\s+)?demie?[-\s]?heures?(?![\p{L}\d])/giu, '1/2 h'],
  [/(?<![\p{L}\d])(?:(?:un|une|1)\s+)?quart\s+d['’]\s*heures?(?![\p{L}\d])/giu, '1/4 h'],
  [/(?<![\p{L}\d])(?:deux|2)\s+quarts?\s+d['’]\s*heures?(?![\p{L}\d])/giu, '2/4 h'],
  [/(?<![\p{L}\d])(?:trois|3)\s+quarts?\s+d['’]\s*heures?(?![\p{L}\d])/giu, '3/4 h'],
  // « 3/4 d'heure » : le « d' » de « d'heure » n'est pas une unité.
  [/(\d\s*\/\s*\d+)\s*d['’]\s*heures?(?![\p{L}\d])/giu, '$1 h'],
];

/** « 2 heures et demie », « 1 h et quart » : la moitié ou le quart de l'unité qui précède, dite avec l'unité du dessous (30 min, 15 min). */
const AND_HALF_OR_QUARTER = /(\d+)\s*([a-zA-Zé]+)\s+et\s+(demie?|(?:un\s+)?quart)(?![\p{L}\d])/giu;

function spokenFractionsAsDigits(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SPOKEN_HOUR_FRACTIONS) out = out.replace(pattern, replacement);
  return out.replace(AND_HALF_OR_QUARTER, (whole, amount: string, word: string, fraction: string) => {
    const unit = unitFromWord(word);
    if (!unit) return whole;
    const half = /^demi/iu.test(fraction);
    const below = DURATION_UNITS[DURATION_UNITS.findIndex((u) => u.symbol === unit) + 1];
    // Pas d'unité sous la seconde : « 1 seconde et demie » est 1,5 s.
    if (!below) return `${amount},${half ? '5' : '25'} ${word}`;
    const seconds = unitDef(unit).seconds / (half ? 2 : 4);
    return `${amount} ${word} ${seconds / below.seconds} ${below.symbol}`;
  });
}

/** « 3/4 » : une fraction écrite avec sa barre, `null` si le dénominateur est nul. */
function fractionFromSlash(text: string): Rat | null {
  const [numerator, denominator] = text.split('/').map((part) => part.trim());
  if (!/^\d+$/.test(numerator ?? '') || !/^\d+$/.test(denominator ?? '')) return null;
  if (BigInt(denominator) === BigInt(0)) return null;
  return rat(BigInt(numerator), BigInt(denominator));
}

/** Les unités, de la plus grande à la plus petite, avec le mot qui les écrit : sert à « 2:30 » (2 h 30) et « 1'30 » (1 min 30 s). */
const UNIT_WRITTEN: Record<DurationUnit, string> = { j: 'j', h: 'h', min: 'min', s: 's' };

/**
 * Les écritures d'une durée qui ne sont pas « nombre + unité » : « 2:30 » (la montre : l'unité d'arrivée, puis celle du dessous), « 1:30:00 » (heures, minutes, secondes),
 * « 1'30 » et « 45' » (les minutes, puis les secondes), « 1'30'' », « ½ h » et « 1½ h ».
 */
function rewriteClockNotations(text: string, defaultUnit: DurationUnit): string {
  let out = text
    .replace(/(\d)\s*½/gu, '$1 1/2')
    .replace(/½/gu, '1/2')
    .replace(/(\d)\s*¼/gu, '$1 1/4')
    .replace(/¼/gu, '1/4')
    .replace(/(\d)\s*¾/gu, '$1 3/4')
    .replace(/¾/gu, '3/4');
  // 1:30:00 → 1 h 30 min 0 s ; 2:30 → 2 h 30 (l'unité d'arrivée, puis celle du dessous).
  out = out.replace(/(\d+):(\d{1,2}):(\d{1,2})(?!\d)/gu, '$1 h $2 min $3 s');
  const index = DURATION_UNITS.findIndex((u) => u.symbol === defaultUnit);
  const below = DURATION_UNITS[index + 1];
  if (below) out = out.replace(/(\d+):(\d{1,2})(?!\d)/gu, (_whole, a: string, b: string) => `${a} ${UNIT_WRITTEN[defaultUnit]} ${b} ${UNIT_WRITTEN[below.symbol]}`);
  // 1'30'' → 1'30 s ; 1'30 → 1 min 30 ; 45' → 45 min
  out = out.replace(/(\d)\s*(?:['’′]{2}|″|"|”)/gu, '$1 s ').replace(/(\d)\s*['’′]/gu, '$1 min ');
  return out;
}

/**
 * Lit une réponse de durée : « 150 », « 2,5 h », « 2 h 30 min », « 2h30 », mais aussi « 3/4 h », « un quart d'heure », « 2 heures et demie », « 2:30 », « 1'30 », « 24 hrs »,
 * « deux heures trente », « 2 h 30 min = 150 min » (on lit ce qui suit le dernier « = »). Un nombre sans unité prend l'unité d'arrivée, ou l'unité juste en dessous de la précédente
 * (« 2 h 30 » : 30 min).
 */
export function parseDurationAnswer(rawText: string, defaultUnit: DurationUnit): Rat | null {
  // « 2,5 h = 2 h 30 min » : l'enfant recopie son égalité entière ; chaque côté dit la même durée, on lit le dernier.
  const sides = zeroForLetterO(rawText).split(/[=≈]/u).filter((side) => side.trim() !== '');
  const written = sides.length > 0 ? sides[sides.length - 1] : rawText;
  // « 1 200 s », « 86 400 » : les espaces entre les tranches de trois chiffres (celles qu'affichent les phrases
  // du tableau) ne séparent pas deux nombres.
  const grouped = written.replace(/(?<=\d)[   ](?=\d{3}(?!\d))/g, '');
  const text = spokenFractionsAsDigits(rewriteClockNotations(grouped, defaultUnit));
  const re = /(\d+\s+\d+\s*\/\s*\d+(?=\s*[a-zA-Zé])|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)\s*([a-zA-Zé]+)?/g;
  const tokens: Array<{ number: Rat; unit: DurationUnit | null }> = [];
  let match: RegExpExecArray | null;
  let consumed = 0;
  while ((match = re.exec(text)) !== null) {
    const mixed = /^(\d+)\s+(\d+\s*\/\s*\d+)$/.exec(match[1]);
    let number: Rat | null;
    if (mixed) {
      const whole = ratFromDecimal(mixed[1]);
      const part = fractionFromSlash(mixed[2]);
      number = whole && part ? ratAdd(whole, part) : null;
    } else {
      number = match[1].includes('/') ? fractionFromSlash(match[1]) : ratFromDecimal(match[1]);
    }
    if (!number) return null;
    const word = match[2];
    const unit = word ? unitFromWord(word) : null;
    if (word && !unit) return null;
    tokens.push({ number, unit });
    consumed += match[0].length;
  }
  if (tokens.length === 0 || consumed === 0) return null;
  let total = ratInt(0);
  let previous: DurationUnit | null = null;
  for (const token of tokens) {
    let unit = token.unit;
    if (!unit) {
      if (tokens.length === 1) unit = defaultUnit;
      else if (previous) {
        const idx = DURATION_UNITS.findIndex((u) => u.symbol === previous);
        unit = DURATION_UNITS[idx + 1]?.symbol ?? null;
      }
    }
    if (!unit) return null;
    total = ratAdd(total, ratMul(token.number, ratInt(unitDef(unit).seconds)));
    previous = unit;
  }
  return total;
}

/** Les unités dites en entier : « Une minute est plus courte qu’une heure ». */
const ONE: Record<DurationUnit, string> = { j: 'un jour', h: 'une heure', min: 'une minute', s: 'une seconde' };
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const feminine = (unit: DurationUnit): string => (unit === 'j' ? '' : 'e');

export interface DurationCheck {
  status: 'juste' | 'pas-encore' | 'vide';
  diagnosis: 'juste' | 'vide' | 'illisible' | 'decimal-piege' | 'mauvais-sens' | 'autre';
  hint: string;
}

/** Compare la réponse de l'enfant à la conversion et, si elle est fausse, dit pourquoi sans donner la solution. */
export function checkDurationAnswer(conversion: DurationConversion, answerRaw: string): DurationCheck {
  if (!conversion.ok) return { status: 'vide', diagnosis: 'vide', hint: 'Choisis d’abord la durée et les unités.' };
  if (answerRaw.trim() === '') return { status: 'vide', diagnosis: 'vide', hint: 'Écris d’abord ta réponse.' };
  const hers = parseDurationAnswer(answerRaw, conversion.to);
  if (!hers) {
    return {
      status: 'pas-encore',
      diagnosis: 'illisible',
      hint: 'Je ne lis pas ta réponse. Écris par exemple 150 ou 2 h 30 min.',
    };
  }
  if (ratEq(hers, conversion.seconds)) return { status: 'juste', diagnosis: 'juste', hint: 'Ta réponse est juste.' };

  // « 3.600 s », « 86.400 » : le point sépare parfois les milliers (clavier anglais) ; lue ainsi, la réponse peut être la bonne, et la juste l'emporte.
  const thousandsRead = answerRaw.replace(/(?<![\d.,])(\d{1,3})\.(\d{3})(?![\d.,])/gu, '$1$2');
  if (thousandsRead !== answerRaw) {
    const alternative = parseDurationAnswer(thousandsRead, conversion.to);
    if (alternative && ratEq(alternative, conversion.seconds)) return { status: 'juste', diagnosis: 'juste', hint: 'Ta réponse est juste.' };
  }

  // Le piège du décimal : « 2,30 h » pour 2 h 30 min.
  const decimal = /^\s*(\d+)[.,](\d+)\s*[a-zA-Z]*\s*$/.exec(answerRaw);
  if (decimal && conversion.parts && conversion.parts.length > 1) {
    const [first, second] = conversion.parts;
    if (Number(decimal[1]) === first.amount && Number(decimal[2]) === second.amount) {
      return {
        status: 'pas-encore',
        diagnosis: 'decimal-piege',
        hint: `« ${decimal[1]},${decimal[2]} ${first.unit} » ne veut pas dire ${first.amount} ${first.unit} ${second.amount} ${second.unit}, car ${ruleFor(first.unit, second.unit)}, pas 100 ${second.unit}. Écris plutôt « ${first.amount} ${first.unit} ${second.amount} ${second.unit} ».`,
      };
    }
  }

  if (conversion.from && conversion.from !== conversion.to) {
    const fromS = unitDef(conversion.from).seconds;
    const toS = unitDef(conversion.to).seconds;
    const goesBigger = fromS > toS;
    const typed = ratFromDecimal(conversion.given.split(' ')[0]);
    if (typed) {
      // Le nombre a été multiplié au lieu d'être divisé, ou l'inverse.
      const factor = ratInt(Math.max(fromS, toS) / Math.min(fromS, toS));
      const opposite = goesBigger ? ratDiv(typed, factor) : ratMul(typed, factor);
      const asTarget = ratDiv(hers, ratInt(toS));
      if (ratEq(asTarget, opposite)) {
        return {
          status: 'pas-encore',
          diagnosis: 'mauvais-sens',
          hint: goesBigger
            ? `${capital(ONE[conversion.to])} est plus court${feminine(conversion.to)} qu’${ONE[conversion.from]} : il en faut plus, donc on multiplie. Rappel : ${conversion.rule}.`
            : `${capital(ONE[conversion.to])} est plus long${conversion.to === 'j' ? '' : 'ue'} qu’${ONE[conversion.from]} : il en faut moins, donc on divise. Rappel : ${conversion.rule}.`,
        };
      }
    }
  }
  return {
    status: 'pas-encore',
    diagnosis: 'autre',
    hint: conversion.rule ? `Rappel : ${conversion.rule}. Refais ton calcul.` : 'Regarde les égalités « À retenir », puis refais ton calcul.',
  };
}
