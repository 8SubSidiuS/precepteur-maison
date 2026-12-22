/**
 * Nombres décimaux à la française pour les opérations posées : « 23,4 » est lu, vérifié et mis en forme
 * sans jamais passer par un nombre à virgule flottante (donc sans erreur d'arrondi).
 *
 * Un nombre est gardé comme il est écrit : « 3,50 » reste « 3,50 » (les zéros de la fin comptent quand on
 * pose une multiplication ou une soustraction). Seuls les zéros inutiles DEVANT sont retirés (« 007 » → « 7 »).
 */

/** Chiffres avant la virgule, au maximum. */
export const MAX_INT_DIGITS = 7;
/** Chiffres après la virgule, au maximum. */
export const MAX_FRAC_DIGITS = 3;

export interface Operand {
  /** Le nombre écrit proprement : « 23,4 ». */
  text: string;
  /** Partie entière, sans zéros devant (« 0 » si elle est vide). */
  int: string;
  /** Chiffres après la virgule, tels qu'ils sont écrits (« 50 » pour 3,50). */
  frac: string;
  /** Tous les chiffres sans la virgule et sans zéros devant (« 234 » pour 23,4 ; « 0 » pour zéro). */
  digits: string;
  /** Nombre de chiffres après la virgule. */
  scale: number;
}

export type OperandIssue = 'vide' | 'format' | 'trop-grand' | 'trop-decimales';

export type ParsedOperand =
  | { ok: true; value: Operand }
  | { ok: false; issue: OperandIssue; message: string };

/** Retire les zéros inutiles devant un entier écrit en chiffres (« 0042 » → « 42 », « 000 » → « 0 »). */
export function stripLeadingZeros(digits: string): string {
  const stripped = digits.replace(/^0+/, '');
  return stripped === '' ? '0' : stripped;
}

/** Fabrique un opérande à partir de sa partie entière et de sa partie après la virgule. */
export function makeOperand(int: string, frac: string): Operand {
  const cleanInt = stripLeadingZeros(int);
  return {
    text: frac ? `${cleanInt},${frac}` : cleanInt,
    int: cleanInt,
    frac,
    digits: stripLeadingZeros(int + frac),
    scale: frac.length,
  };
}

/**
 * Lit un nombre tapé par l'enfant : virgule ou point, espaces (« 4 008 ») ignorés.
 * Renvoie un message doux, jamais une erreur technique.
 */
export function parseOperand(raw: string): ParsedOperand {
  const compact = raw.replace(/[\s  ]/g, '').replace(/\./g, ',');
  if (compact === '' || compact === ',') {
    return { ok: false, issue: 'vide', message: 'Écris un nombre.' };
  }
  if (!/^\d*(,\d*)?$/.test(compact)) {
    return {
      ok: false,
      issue: 'format',
      message: 'Écris seulement des chiffres, avec une seule virgule si besoin.',
    };
  }
  const [intPart = '', fracPart = ''] = compact.split(',');
  const int = stripLeadingZeros(intPart);
  if (int.length > MAX_INT_DIGITS) {
    return {
      ok: false,
      issue: 'trop-grand',
      message: `Ce nombre est trop grand : ${MAX_INT_DIGITS} chiffres avant la virgule, au maximum.`,
    };
  }
  if (fracPart.length > MAX_FRAC_DIGITS) {
    return {
      ok: false,
      issue: 'trop-decimales',
      message: `Il y a trop de chiffres après la virgule : ${MAX_FRAC_DIGITS} au maximum.`,
    };
  }
  return { ok: true, value: makeOperand(int, fracPart) };
}

/** Met la virgule : (« 2808 », 1) → « 280,8 » ; (« 6 », 2) → « 0,06 ». `trim` retire les zéros de la fin après la virgule. */
export function formatDigits(digits: string, scale: number, trim = false): string {
  const clean = stripLeadingZeros(digits);
  const padded = clean.padStart(scale + 1, '0');
  const int = padded.slice(0, padded.length - scale);
  let frac = scale > 0 ? padded.slice(padded.length - scale) : '';
  if (trim) frac = frac.replace(/0+$/, '');
  return frac ? `${int},${frac}` : int;
}

/** Sépare les milliers avec une espace fine insécable : « 4008,5 » → « 4 008,5 ». Pour l'affichage. */
export function groupThousands(text: string): string {
  const [int, frac] = text.split(',');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return frac !== undefined ? `${grouped},${frac}` : grouped;
}

/** Valeur exacte d'un opérande, multipliée par 10^scale (donc un entier). */
export function toScaledBigInt(operand: Operand): bigint {
  return BigInt(operand.digits);
}

const PLACE_NAMES: Record<number, string> = {
  0: 'unités',
  1: 'dizaines',
  2: 'centaines',
  3: 'milliers',
  4: 'dizaines de mille',
  5: 'centaines de mille',
  6: 'millions',
  7: 'dizaines de millions',
  8: 'centaines de millions',
  9: 'milliards',
  10: 'dizaines de milliards',
  11: 'centaines de milliards',
  12: 'billions',
  13: 'dizaines de billions',
  14: 'centaines de billions',
  '-1': 'dixièmes',
  '-2': 'centièmes',
  '-3': 'millièmes',
  '-4': 'dix-millièmes',
  '-5': 'cent-millièmes',
  '-6': 'millionièmes',
} as Record<number, string>;

/** Nom de la colonne de rang `power` (0 : unités, 1 : dizaines, −1 : dixièmes…). */
export function placeName(power: number): string {
  return PLACE_NAMES[power] ?? (power >= 0 ? `rang ${power}` : `rang −${-power}`);
}

/** « la colonne des dizaines » — la façon dont les indices nomment une colonne. */
export function columnPhrase(power: number): string {
  return `la colonne des ${placeName(power)}`;
}

const SHORT_NAMES: Record<number, string> = {
  0: 'U',
  1: 'D',
  2: 'C',
  3: 'M',
  4: 'DM',
  5: 'CM',
  6: 'Mi',
  7: 'DMi',
  8: 'CMi',
  '-1': 'd',
  '-2': 'c',
  '-3': 'm',
} as Record<number, string>;

/** Lettre de l'en-tête d'une colonne (U, D, C, M… et d, c, m après la virgule). */
export function placeShort(power: number): string {
  return SHORT_NAMES[power] ?? '';
}
