/**
 * Fractions : pgcd, simplification, comparaison, fractions égales et lecture en toutes lettres
 * (« trois quarts », « un demi », « sept dixièmes »). Fonctions pures, sans React.
 */

import { ratFromDecimal, ratToDecimal, rat, ratInt, decimalPlaces, type Rat } from './rational';

export interface Fraction {
  /** Numérateur : le nombre de parts prises. */
  n: number;
  /** Dénominateur : le nombre de parts égales du tout. */
  d: number;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    [x, y] = [y, x % y];
  }
  return x;
}

export function lcm(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs(a * b) / gcd(a, b);
}

/** La fraction réduite et le nombre par lequel on a divisé en haut et en bas. */
export function simplifyFraction(f: Fraction): Fraction & { factor: number } {
  const factor = gcd(f.n, f.d) || 1;
  return { n: f.n / factor, d: f.d / factor, factor };
}

export function isSimplified(f: Fraction): boolean {
  return simplifyFraction(f).factor === 1;
}

/** Multiplie en haut et en bas par le même nombre : 3/4 → 6/8 (par 2). */
export function scaleFraction(f: Fraction, k: number): Fraction {
  return { n: f.n * k, d: f.d * k };
}

/** Compare deux fractions : -1 si a < b, 0 si elles sont égales, 1 si a > b. */
export function compareFractions(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Les deux fractions écrites avec le même dénominateur (le plus petit possible). */
export function commonDenominator(a: Fraction, b: Fraction): { d: number; a: Fraction; b: Fraction } {
  const d = lcm(a.d, b.d);
  return { d, a: { n: a.n * (d / a.d), d }, b: { n: b.n * (d / b.d), d } };
}

/** 7/4 → 1 entier et 3/4. */
export function wholeAndRest(f: Fraction): { whole: number; rest: Fraction } {
  const whole = Math.floor(f.n / f.d);
  return { whole, rest: { n: f.n - whole * f.d, d: f.d } };
}

/** La valeur de la fraction en décimal (« 0,75 »), ou `null` si elle ne tombe pas juste (1/3). */
export function fractionAsDecimal(f: Fraction): string | null {
  if (f.d <= 0) return null;
  const value: Rat = rat(BigInt(f.n), BigInt(f.d));
  const places = decimalPlaces(value);
  return places >= 0 && places <= 6 ? ratToDecimal(value).text : null;
}

/** Une fraction en nombre exact, pour la droite graduée. */
export function fractionToRat(f: Fraction): Rat {
  return rat(BigInt(f.n), BigInt(f.d));
}

/** « 3/4 » ou « 1 1/4 » → la fraction, ou `null`. */
export function parseFraction(text: string): Fraction | null {
  const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(text);
  if (!m) return null;
  const f = { n: Number(m[1]), d: Number(m[2]) };
  return f.d > 0 ? f : null;
}

/* ------------------------------------------------------------------------- */
/* Lecture en toutes lettres                                                  */
/* ------------------------------------------------------------------------- */

const SMALL = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

/** Un nombre entier en lettres (0 à 999 999) : 21 → « vingt et un », 80 → « quatre-vingts ». */
export function numberToFrench(n: number, final = true): string {
  if (!Number.isInteger(n) || n < 0) return String(n);
  if (n < 17) return SMALL[n];
  if (n < 20) return `dix-${SMALL[n - 10]}`;
  if (n < 70) {
    const tens = TENS[Math.floor(n / 10)];
    const unit = n % 10;
    if (unit === 0) return tens;
    return unit === 1 ? `${tens} et un` : `${tens}-${SMALL[unit]}`;
  }
  if (n < 80) return n === 71 ? 'soixante et onze' : `soixante-${numberToFrench(n - 60, final)}`;
  if (n < 100) {
    if (n === 80) return final ? 'quatre-vingts' : 'quatre-vingt';
    return `quatre-vingt-${numberToFrench(n - 80, final)}`;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    const head = hundreds === 1 ? 'cent' : `${SMALL[hundreds]} cent`;
    if (rest === 0) return hundreds === 1 || !final ? head : `${head}s`;
    return `${head} ${numberToFrench(rest, final)}`;
  }
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    const head = thousands === 1 ? 'mille' : `${numberToFrench(thousands, false)} mille`;
    return rest === 0 ? head : `${head} ${numberToFrench(rest, final)}`;
  }
  return String(n);
}

/** « quart », « cinquième », « vingt et unième », « centième » (le mot du dénominateur, au singulier). */
function ordinalWord(d: number): string {
  const base = numberToFrench(d, false);
  if (base.endsWith('cinq')) return `${base}uième`;
  if (base.endsWith('neuf')) return `${base.slice(0, -1)}vième`;
  if (base.endsWith('e')) return `${base.slice(0, -1)}ième`;
  return `${base}ième`;
}

/** Le mot du dénominateur : « demi », « tiers », « quart », « cinquième »…, au pluriel si on en prend plusieurs. */
export function denominatorWord(d: number, plural: boolean): string {
  if (d === 1) return plural ? 'entiers' : 'entier';
  if (d === 2) return plural ? 'demis' : 'demi';
  if (d === 3) return plural ? 'tiers' : 'tiers';
  if (d === 4) return plural ? 'quarts' : 'quart';
  const word = ordinalWord(d);
  return plural ? `${word}s` : word;
}

/**
 * 3/4 → « trois quarts », 1/2 → « un demi », 7/10 → « sept dixièmes ».
 * Le numérateur est suivi d'un nom (« quarts », « centièmes »), pas d'un autre nombre : « quatre-vingts centièmes »,
 * « deux cents millièmes » prennent leur s.
 */
export function readFraction(f: Fraction): string {
  if (f.d <= 0) return '';
  if (f.n === 0) return 'zéro';
  return `${numberToFrench(f.n, true)} ${denominatorWord(f.d, f.n > 1)}`;
}

/** Comme `readFraction`, avec ce que ça fait en entiers : « cinq quarts, soit un entier et un quart ». */
export function readFractionLong(f: Fraction): string {
  const base = readFraction(f);
  // Un nombre entier de touts (6/1) se lit déjà « six entiers » : rien à ajouter.
  if (f.d <= 0 || f.n < f.d || f.d === 1) return base;
  const { whole, rest } = wholeAndRest(f);
  const wholeText = whole === 1 ? 'un entier' : `${numberToFrench(whole, true)} entiers`;
  return rest.n === 0 ? `${base}, soit ${wholeText}` : `${base}, soit ${wholeText} et ${readFraction(rest)}`;
}

/** « 3/4 » avec une vraie barre de fraction pour la lecture à l'écran : « 3 sur 4 ». */
export function fractionLabel(f: Fraction): string {
  return `${f.n} sur ${f.d}`;
}

/* ------------------------------------------------------------------------- */
/* Comparaison expliquée                                                      */
/* ------------------------------------------------------------------------- */

export interface Comparison {
  order: -1 | 0 | 1;
  symbol: '<' | '=' | '>';
  /** « 3/4 est plus grand que 2/3. » */
  sentence: string;
  /** Comment on peut le voir sans dessin. */
  method: string;
}

const text = (f: Fraction) => `${f.n}/${f.d}`;

export function describeComparison(a: Fraction, b: Fraction): Comparison {
  const order = compareFractions(a, b);
  const symbol = order < 0 ? '<' : order > 0 ? '>' : '=';
  const sentence =
    order === 0 ? `${text(a)} et ${text(b)} sont égales.` : order > 0 ? `${text(a)} est plus grand que ${text(b)}.` : `${text(a)} est plus petit que ${text(b)}.`;

  let method: string;
  if (a.d === b.d) {
    method = `Les parts ont la même taille (des ${denominatorWord(a.d, true)}) : on compare le nombre de parts, ${a.n} et ${b.n}.`;
  } else if (a.n === b.n && a.n > 0) {
    method = `Tu prends autant de parts dans les deux. Mais plus on coupe le tout en parts, plus les parts sont petites : les ${denominatorWord(Math.max(a.d, b.d), true)} sont plus petits que les ${denominatorWord(Math.min(a.d, b.d), true)}.`;
  } else {
    const common = commonDenominator(a, b);
    method = `On écrit les deux fractions avec le même dénominateur (le nombre du bas) : ${text(a)} = ${text(common.a)} et ${text(b)} = ${text(common.b)}. Puis on compare ${common.a.n} et ${common.b.n}.`;
  }
  return { order, symbol, sentence, method };
}

/** Une fraction et ses fractions égales (3/4 → 3/4, 6/8, 9/12…). */
export function equalFractions(f: Fraction, count: number): Fraction[] {
  return Array.from({ length: count }, (_, i) => scaleFraction(f, i + 1));
}

/** Pour la droite graduée : où tombe la fraction (un décimal lisible, ou `null`). */
export function fractionValue(f: Fraction): Rat {
  return f.d === 0 ? ratInt(0) : fractionToRat(f);
}

/**
 * Lit « 0,75 » et rend la fraction décimale 75/100 (le nombre des chiffres tels qu'écrits sur 10, 100, 1 000…), pas la fraction simplifiée 3/4 : c'est ainsi qu'on relie un nombre
 * décimal à sa fraction. « 1,5 » donne 15/10, « 3 » donne 3/1, « ,5 » donne 5/10. `null` pour un nombre négatif, un texte qui n'est pas un nombre ou plus de neuf chiffres.
 */
export function decimalToFraction(textValue: string): Fraction | null {
  if (/^\s*[−–—-]/u.test(textValue)) return null;
  const match = /^\s*(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d*)(?:[.,](\d*))?\s*$/u.exec(textValue);
  if (!match) return null;
  const whole = match[1].replace(/[\s\u00a0\u202f]/gu, '');
  const decimals = match[2] ?? '';
  if (whole === '' && decimals === '') return null;
  const digits = `${whole}${decimals}`.replace(/^0+(?=\d)/u, '');
  if (decimals.length > 9 || digits.length > 15) return null;
  return { n: Number(digits), d: 10 ** decimals.length };
}
