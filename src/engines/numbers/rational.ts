/**
 * Nombres exacts (fractions d'entiers) pour les outils de maths : « 0,1 + 0,2 » vaut exactement 0,3,
 * « 142,5 ÷ 3,75 » vaut exactement 38. Aucune erreur d'arrondi de flottant, jamais.
 * Fonctions pures, sans React.
 */

export interface Rat {
  /** Numérateur (porte le signe). */
  n: bigint;
  /** Dénominateur, toujours strictement positif. */
  d: bigint;
}

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const FIVE = BigInt(5);
const TEN = BigInt(10);

const abs = (a: bigint): bigint => (a < ZERO ? -a : a);

export function gcdBig(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y !== ZERO) {
    [x, y] = [y, x % y];
  }
  return x;
}

/** Fraction réduite `n / d`. Lève une `RangeError` si `d` vaut 0. */
export function rat(n: bigint, d: bigint = ONE): Rat {
  if (d === ZERO) throw new RangeError('Division par zéro');
  let num = n;
  let den = d;
  if (den < ZERO) {
    num = -num;
    den = -den;
  }
  const g = gcdBig(num, den);
  return g > ONE ? { n: num / g, d: den / g } : { n: num, d: den };
}

export const ratInt = (n: number): Rat => rat(BigInt(n));
export const ratAdd = (a: Rat, b: Rat): Rat => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const ratSub = (a: Rat, b: Rat): Rat => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const ratMul = (a: Rat, b: Rat): Rat => rat(a.n * b.n, a.d * b.d);
export const ratNeg = (a: Rat): Rat => ({ n: -a.n, d: a.d });
export const ratIsZero = (a: Rat): boolean => a.n === ZERO;
export const ratIsInt = (a: Rat): boolean => a.d === ONE;

/** Division exacte ; lève une `RangeError` si `b` vaut 0. */
export function ratDiv(a: Rat, b: Rat): Rat {
  if (b.n === ZERO) throw new RangeError('Division par zéro');
  return rat(a.n * b.d, a.d * b.n);
}

export function ratCmp(a: Rat, b: Rat): -1 | 0 | 1 {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left < right ? -1 : left > right ? 1 : 0;
}

export const ratEq = (a: Rat, b: Rat): boolean => ratCmp(a, b) === 0;

export function ratToNumber(a: Rat): number {
  return Number(a.n) / Number(a.d);
}

/** Puissance de dix (exposant entier relatif) sous forme de fraction. */
export function ratPow10(exp: number): Rat {
  return exp >= 0 ? rat(TEN ** BigInt(exp)) : rat(ONE, TEN ** BigInt(-exp));
}

/**
 * Lit un nombre écrit à la française ou à l'anglaise : « 3,75 », « 3.75 », « 1 200 », « −2,5 ».
 * Renvoie `null` si le texte n'est pas un nombre.
 */
export function ratFromDecimal(text: string): Rat | null {
  const cleaned = text.trim().replace(/[−–—]/g, '-');
  const m = /^(-)?\s*(\d{1,3}(?:[   ]\d{3})+|\d+)?(?:[.,](\d*))?$/.exec(cleaned);
  if (!m) return null;
  const intRaw = (m[2] ?? '').replace(/[   ]/g, '');
  const fracRaw = m[3] ?? '';
  if (intRaw === '' && fracRaw === '') return null;
  const digits = `${intRaw || '0'}${fracRaw}`;
  const value = rat(BigInt(digits), TEN ** BigInt(fracRaw.length));
  return m[1] ? ratNeg(value) : value;
}

function removeFactor(value: bigint, factor: bigint): { rest: bigint; count: number } {
  let rest = value;
  let count = 0;
  while (rest % factor === ZERO) {
    rest /= factor;
    count += 1;
  }
  return { rest, count };
}

/** Un nombre décimal exact a un dénominateur de la forme 2^a × 5^b. Renvoie le nombre de décimales, ou -1. */
export function decimalPlaces(a: Rat): number {
  const twos = removeFactor(a.d, TWO);
  const fives = removeFactor(twos.rest, FIVE);
  return fives.rest === ONE ? Math.max(twos.count, fives.count) : -1;
}

function trimFraction(frac: string): string {
  return frac.replace(/0+$/, '');
}

/**
 * Écrit une fraction en décimal à la française (virgule). Exacte quand c'est possible (jusqu'à 9 décimales),
 * sinon arrondie à `maxDecimals` décimales (`exact` vaut alors faux).
 */
export function ratToDecimal(a: Rat, maxDecimals = 6): { text: string; exact: boolean } {
  const negative = a.n < ZERO;
  const absN = abs(a.n);
  const places = decimalPlaces(a);
  const exact = places >= 0 && places <= 9;
  const decimals = exact ? places : maxDecimals;
  const scale = TEN ** BigInt(decimals);
  // Arrondi « moitié vers le haut » sur la valeur absolue.
  const scaled = exact ? (absN * scale) / a.d : (absN * scale * TWO + a.d) / (a.d * TWO);
  const digits = scaled.toString().padStart(decimals + 1, '0');
  const intPart = digits.slice(0, digits.length - decimals);
  const frac = trimFraction(digits.slice(digits.length - decimals));
  const isZero = scaled === ZERO;
  const body = frac ? `${intPart},${frac}` : intPart;
  return { text: negative && !isZero ? `−${body}` : body, exact };
}

/** Arrondit à `decimals` décimales (moitié vers le haut sur la valeur absolue). */
export function ratRound(a: Rat, decimals: number): Rat {
  const scale = TEN ** BigInt(decimals);
  const absN = abs(a.n);
  const scaled = (absN * scale * TWO + a.d) / (a.d * TWO);
  return rat(a.n < ZERO ? -scaled : scaled, scale);
}

/** Regroupe les milliers par une espace fine insécable (à partir de 5 chiffres : « 12 500 », mais « 4200 »). */
export function groupThousands(intDigits: string): string {
  if (intDigits.length < 5) return intDigits;
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Un nombre décimal prêt à lire : « 12 500,5 », « −3,75 ». */
export function formatRat(a: Rat, options: { maxDecimals?: number; group?: boolean } = {}): string {
  const { text } = ratToDecimal(a, options.maxDecimals ?? 6);
  if (options.group === false) return text;
  const negative = text.startsWith('−');
  const body = negative ? text.slice(1) : text;
  const [intPart, frac] = body.split(',');
  const grouped = groupThousands(intPart);
  return `${negative ? '−' : ''}${grouped}${frac !== undefined ? `,${frac}` : ''}`;
}
