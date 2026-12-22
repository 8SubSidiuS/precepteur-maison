/**
 * Le tableau de conversion, côté calcul. On ne « calcule » pas : on pose les chiffres de l'enfant colonne par
 * colonne (le chiffre des unités dans la colonne de départ), la virgule se range entre deux colonnes, puis elle
 * glisse jusqu'à la colonne d'arrivée. Les zéros qui manquent sont listés à part : c'est l'enfant qui les valide.
 * Fonctions pures, sans React.
 */

import { joinDigits, parseDigits, zeroForLetterO, type DecimalDigits } from './decimal';
import {
  formatRat,
  groupThousands,
  ratAdd,
  ratDiv,
  ratEq,
  ratFromDecimal,
  ratIsInt,
  ratIsZero,
  ratMul,
  ratPow10,
  type Rat,
} from './rational';
import { canonicalUnit } from './statement';
import {
  findUnit,
  tableColumns,
  tablePositions,
  UNIT_SYSTEMS,
  type SystemId,
  type TableColumn,
  type UnitDef,
  type UnitSystem,
} from './units';

export interface PlacedDigit {
  /** Rang du chiffre (0 pour l'unité de base). */
  pos: number;
  digit: string;
}

export interface ResultCell {
  pos: number;
  digit: string;
  /** `saisi` : un chiffre de l'enfant. `zero` : un zéro à compléter. */
  kind: 'saisi' | 'zero';
}

export interface ConversionInput {
  system: SystemId;
  /** Le nombre tel que l'enfant l'a tapé (« 375 », « 4,2 »). */
  value: string;
  from: string;
  /** L'unité d'arrivée, ou `null` tant que l'enfant ne l'a pas choisie. */
  to: string | null;
  /** Afficher aussi la tonne et le quintal. */
  withOptional?: boolean;
}

export interface ConversionProblem {
  kind: 'vide' | 'unite' | 'hors-tableau';
  message: string;
}

export interface ConversionPlan {
  ok: boolean;
  problem?: ConversionProblem;
  system: UnitSystem;
  columns: TableColumn[];
  /** Tous les rangs du tableau, de gauche à droite. */
  positions: number[];
  from: UnitDef;
  to: UnitDef | null;
  digits: DecimalDigits | null;
  /** Le nombre normalisé, tel qu'il est lu : « 375 », « 4,2 », « 0,5 ». */
  typed: string;
  /** Les chiffres posés, du plus à gauche au plus à droite. */
  placed: PlacedDigit[];
  /** La virgule se range après ce rang : la colonne de départ. */
  commaFrom: number;
  /** Après ce rang : la colonne d'arrivée (`null` tant qu'elle n'est pas choisie). */
  commaTo: number | null;
  /** Rangs où un zéro doit être complété, de gauche à droite. */
  zeros: number[];
  /** Le résultat, quand l'unité d'arrivée est connue. */
  result: { value: string; cells: ResultCell[] } | null;
  isZero: boolean;
  /** Le nombre grandit (vers une plus petite unité), diminue, ou reste le même. */
  direction: 'grandit' | 'diminue' | 'egal' | null;
  /** De combien de rangs la virgule se déplace (toujours positif). */
  shift: number;
}

function emptyPlan(system: UnitSystem, from: UnitDef, problem: ConversionProblem, withOptional: boolean): ConversionPlan {
  const columns = tableColumns(system, withOptional);
  return {
    ok: false,
    problem,
    system,
    columns,
    positions: tablePositions(columns),
    from,
    to: null,
    digits: null,
    typed: '',
    placed: [],
    commaFrom: from.exp,
    commaTo: null,
    zeros: [],
    result: null,
    isZero: false,
    direction: null,
    shift: 0,
  };
}

/** Pose un nombre dans le tableau et prévoit où la virgule va glisser et quels zéros il faudra compléter. */
export function planConversion(input: ConversionInput): ConversionPlan {
  const system = UNIT_SYSTEMS[input.system];
  const from = findUnit(system, input.from) ?? system.units[0];
  const to = input.to ? (findUnit(system, input.to) ?? null) : null;
  const withOptional = Boolean(input.withOptional || from.optional || to?.optional);

  const digits = parseDigits(input.value);
  if (!digits) {
    return emptyPlan(system, from, { kind: 'vide', message: 'Tape un nombre pour commencer.' }, withOptional);
  }
  if (!findUnit(system, input.from)) {
    return emptyPlan(system, from, { kind: 'unite', message: 'Choisis une unité de départ.' }, withOptional);
  }

  const columns = tableColumns(system, withOptional);
  const positions = tablePositions(columns);
  const minPos = positions[positions.length - 1];

  // Un zéro tapé à la fin, plus loin que la dernière colonne du tableau, ne change rien au nombre : on ne le pose pas.
  let frac = digits.frac;
  while (from.exp - frac.length < minPos && frac.endsWith('0')) frac = frac.slice(0, -1);
  digits.frac = frac;

  const hi = from.exp + digits.int.length - 1;
  const lo = from.exp - digits.frac.length;
  const typed = joinDigits(digits.int, digits.frac);

  const base = { system, columns, positions, from, to, digits, typed, commaFrom: from.exp };

  if (lo < minPos) {
    return {
      ...emptyPlan(system, from, { kind: 'hors-tableau', message: 'Ce nombre a trop de chiffres après la virgule pour ce tableau.' }, withOptional),
      ...base,
      ok: false,
      problem: { kind: 'hors-tableau', message: 'Ce nombre a trop de chiffres après la virgule pour ce tableau.' },
    };
  }

  // Les chiffres, de gauche à droite : la partie entière puis la partie décimale.
  const placed: PlacedDigit[] = [];
  for (let i = 0; i < digits.int.length; i++) placed.push({ pos: hi - i, digit: digits.int[i] });
  for (let j = 0; j < digits.frac.length; j++) placed.push({ pos: from.exp - 1 - j, digit: digits.frac[j] });

  const isZero = /^0*$/.test(digits.int + digits.frac);
  const direction = to ? (from.exp > to.exp ? 'grandit' : from.exp < to.exp ? 'diminue' : 'egal') : null;
  const shift = to ? Math.abs(from.exp - to.exp) : 0;

  let zeros: number[] = [];
  let result: ConversionPlan['result'] = null;
  if (to) {
    const top = Math.max(hi, to.exp);
    const bottom = Math.min(lo, to.exp);
    const typedAt = new Map(placed.map((p) => [p.pos, p.digit]));
    const cells: ResultCell[] = [];
    for (let p = top; p >= bottom; p--) {
      const digit = typedAt.get(p);
      cells.push(digit !== undefined ? { pos: p, digit, kind: 'saisi' } : { pos: p, digit: '0', kind: 'zero' });
    }
    const intStr = cells
      .filter((c) => c.pos >= to.exp)
      .map((c) => c.digit)
      .join('')
      .replace(/^0+(?=\d)/, '');
    const fracStr = cells
      .filter((c) => c.pos < to.exp)
      .map((c) => c.digit)
      .join('')
      .replace(/0+$/, '');
    zeros = isZero ? [] : cells.filter((c) => c.kind === 'zero').map((c) => c.pos);
    result = { value: isZero ? '0' : joinDigits(intStr === '' ? '0' : intStr, fracStr), cells };
  }

  return { ...base, ok: true, placed, commaTo: to ? to.exp : null, zeros, result, isZero, direction, shift };
}

/** Un nombre à lire : les milliers sont regroupés à partir de 5 chiffres (« 12 500 »). */
export function displayNumber(value: string): string {
  const [int, frac] = value.split(',');
  return `${groupThousands(int)}${frac !== undefined ? `,${frac}` : ''}`;
}

/** « 375 cm = 3,75 m » : la phrase que l'enfant lit (et copie) à la fin. */
export function readingLine(plan: ConversionPlan): string {
  if (!plan.ok || !plan.to || !plan.result) return '';
  return `${displayNumber(plan.typed)} ${plan.from.symbol} = ${displayNumber(plan.result.value)} ${plan.to.symbol}`;
}

/** Le rappel qui explique le geste : « Le m est 100 fois plus grand que le cm : le nombre devient 100 fois plus petit. » */
export function explainShift(plan: ConversionPlan): string {
  if (!plan.ok || !plan.to) return '';
  const { from, to, shift, system } = plan;
  if (plan.direction === 'egal') return `C’est la même unité (${from.symbol}) : le nombre ne change pas.`;
  const factor = groupThousands(`1${'0'.repeat(shift)}`);
  const columns = shift / system.width;
  const columnWord = `colonne${columns > 1 ? 's' : ''}`;
  if (plan.direction === 'grandit') {
    return `Le ${to.symbol} est ${factor} fois plus petit que le ${from.symbol} : il en faut ${factor} fois plus. La virgule avance de ${columns} ${columnWord} vers la droite.`;
  }
  return `Le ${to.symbol} est ${factor} fois plus grand que le ${from.symbol} : il en faut ${factor} fois moins. La virgule recule de ${columns} ${columnWord} vers la gauche.`;
}

/* ------------------------------------------------------------------------- */
/* Vérifier sa propre réponse                                                 */
/* ------------------------------------------------------------------------- */

export type AnswerDiagnosis =
  | 'juste'
  | 'vide'
  | 'illisible'
  | 'mauvaise-unite'
  | 'mauvais-sens'
  | 'zeros-oublies'
  | 'virgule-droite'
  | 'virgule-gauche'
  | 'autre';

export interface ConversionCheck {
  status: 'juste' | 'pas-encore' | 'vide';
  diagnosis: AnswerDiagnosis;
  /** Un indice court, sans « Pas encore » (l'écran l'ajoute). */
  hint: string;
}

/** « dm2 », « dm^2 », « m 2 » s'écrivent « dm² », « m² » ; « m3 » est « m³ ». */
const squared = (unit: string): string => unit.trim().replace(/\s*\^?\s*2$/u, '²').replace(/\s*\^?\s*3$/u, '³');

/** Retire l'unité écrite après le nombre (« 3,75 m », « 300 dm2 ») et la renvoie à part. */
function splitAnswer(raw: string): { number: string; unit: string } {
  const m = /^\s*([0-9][0-9\s  .,]*|[.,]\d+)\s*([^\d\s.,][^\d]*(?:\^?\s*[23])?)\s*$/.exec(raw);
  if (!m) return { number: raw.trim(), unit: '' };
  return { number: m[1].trim(), unit: squared(m[2] ?? '') };
}

/** L'unité sous-entendue du dernier morceau d'une mesure écrite sans elle (« 2 m 50 » : 50 cm) et le nombre de chiffres qu'il a alors. */
const IMPLIED_TAIL_UNIT: Record<string, { unit: string; digits: number; system: string }> = {
  km: { unit: 'm', digits: 3, system: 'longueur' },
  m: { unit: 'cm', digits: 2, system: 'longueur' },
  kg: { unit: 'g', digits: 3, system: 'masse' },
  t: { unit: 'kg', digits: 3, system: 'masse' },
};

/**
 * « 3 m 75 cm », « 3m75cm », « 2 kg et 500 g », « 4 km 200 m » : une mesure écrite en plusieurs morceaux, chacun avec son unité, toutes du même tableau. Renvoie la mesure en unité
 * d'arrivée, ou `null` si la réponse n'a pas cette forme (un seul morceau, une unité d'un autre tableau, du texte autour).
 */
function readComposite(raw: string, plan: ConversionPlan): Rat | null {
  if (!plan.to) return null;
  let text = raw.replace(/(?<![\p{L}])et(?![\p{L}])|\+/giu, ' ').trim().replace(/\.+$/u, '');
  // « 2 m 50 », « 4 kg 200 », « 3 km 250 » : le dernier morceau, sans unité, se lit dans celle qu'on écrit toujours derrière (cm derrière m, g derrière kg, m derrière km)
  // et il a tous ses chiffres (« 2 m 50 », pas « 2 m 5 »).
  const bare = /^(.*\d\s*([^\d\s.,]+))\s*(\d+)$/u.exec(text);
  if (bare) {
    const written = canonicalUnit(bare[2]);
    const implied = written ? IMPLIED_TAIL_UNIT[written] : undefined;
    if (implied && implied.system === plan.system.id && bare[3].length === implied.digits) text = `${bare[1]} ${bare[3]} ${implied.unit}`;
  }
  // Le chiffre 2 ou 3 derrière une unité en est l'exposant (« dm 2 », « m3 »), sauf quand une autre unité suit : « 1 cm 2 mm » est 1 cm et 2 mm.
  const parts = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*([^\d\s.,]+(?:\s*\^?\s*[23](?!\d)(?!\s*\p{L})(?!\s*[\d.,]))?)/gu)];
  if (parts.length < 2) return null;
  if (parts.map((part) => part[0]).join('').replace(/\s+/gu, '') !== text.replace(/\s+/gu, '')) return null;
  let total: Rat | null = null;
  for (const part of parts) {
    const symbol = canonicalUnit(squared(part[2]));
    const unit = symbol ? findUnit(plan.system, symbol) : undefined;
    const value = ratFromDecimal(part[1]);
    if (!unit || !value) return null;
    const inTarget = ratMul(value, ratPow10(unit.exp - plan.to.exp));
    total = total === null ? inTarget : ratAdd(total, inTarget);
  }
  return total;
}

function powerOfTen(ratio: Rat): number | null {
  for (let k = -15; k <= 15; k++) {
    if (k !== 0 && ratEq(ratio, ratPow10(k))) return k;
  }
  return null;
}

/** « d’un chiffre », « de 2 colonnes » : de combien décaler la virgule. */
function rangsText(system: UnitSystem, k: number): string {
  const n = Math.abs(k);
  const [count, word] = system.width > 1 && n % system.width === 0 ? [n / system.width, 'colonne'] : [n, 'chiffre'];
  return count === 1 ? `d’un${word === 'colonne' ? 'e' : ''} ${word}` : `de ${count} ${word}s`;
}

/** Ce qui ne va pas quand les chiffres sont bons. Sans virgule écrite (3 000 au lieu de 300), on parle des zéros, pas d'une virgule absente. */
function shiftHint(system: UnitSystem, k: number, hers: Rat, right: Rat): string {
  const n = Math.abs(k);
  const zeros = n === 1 ? 'un zéro' : `${n} zéros`;
  if (ratIsInt(hers) && ratIsInt(right)) return k > 0 ? `il y a ${zeros} de trop.` : `il manque ${zeros}.`;
  if (ratIsInt(hers)) return 'il faut une virgule dans ta réponse.';
  return k > 0
    ? `ta virgule est trop à droite. Décale-la ${rangsText(system, k)} vers la gauche.`
    : `ta virgule est trop à gauche. Décale-la ${rangsText(system, k)} vers la droite.`;
}

/**
 * Compare la réponse de l'enfant au résultat du tableau et, si elle est fausse, devine ce qui s'est passé :
 * virgule mal placée, zéros oubliés, conversion dans le mauvais sens. Un indice, jamais la solution.
 */
export function checkConversionAnswer(plan: ConversionPlan, rawAnswer: string): ConversionCheck {
  // Un point final (« 1,25. » : la tablette l'ajoute derrière deux espaces) n'est pas une virgule de plus.
  const answerRaw = zeroForLetterO(rawAnswer).replace(/(\S)\s*\.+\s*$/u, '$1');
  if (!plan.ok || !plan.to || !plan.result) {
    return { status: 'vide', diagnosis: 'vide', hint: 'Choisis d’abord le nombre et les deux unités.' };
  }
  if (answerRaw.trim() === '') {
    return { status: 'vide', diagnosis: 'vide', hint: 'Écris d’abord ta réponse.' };
  }
  const composite = readComposite(answerRaw, plan);
  const { number, unit } = splitAnswer(answerRaw);
  // « 4.200 » : le point sépare parfois les milliers (« 4.200 m » pour 4 200 m). Le nombre est lu des deux façons, la juste l'emporte.
  const thousands = /^\d{1,3}\.\d{3}$/u.test(number) ? ratFromDecimal(number.replace('.', '')) : null;
  const hers = composite ?? (thousands && plan.result && ratEq(thousands, ratFromDecimal(plan.result.value) ?? thousands) ? thousands : ratFromDecimal(number));
  if (!hers) {
    return { status: 'pas-encore', diagnosis: 'illisible', hint: 'Écris seulement des chiffres, avec une virgule si besoin. Par exemple : 12,5.' };
  }
  const { system, from, to } = plan;
  // L'unité écrite après le nombre se lit comme dans un énoncé : « ml », « KM », « millilitres » sont des unités (la liste ne connaissait que « mL » et « km »,
  // et tout le reste passait pour « pas d'unité ») ; une unité d'une autre grandeur (« kg » pour une longueur) n'est pas l'unité d'arrivée non plus.
  if (unit && composite === null) {
    const given = canonicalUnit(unit);
    if (given && given !== to.symbol) {
      return {
        status: 'pas-encore',
        diagnosis: 'mauvaise-unite',
        hint: `Ta réponse doit être en ${to.symbol} (l’unité d’arrivée), pas en ${given}.`,
      };
    }
  }

  const right = ratFromDecimal(plan.result.value);
  const typed = ratFromDecimal(plan.typed);
  if (!right || !typed) return { status: 'vide', diagnosis: 'vide', hint: '' };
  if (ratEq(hers, right)) return { status: 'juste', diagnosis: 'juste', hint: 'Ta réponse est juste.' };

  const relation = `1 ${from.exp > to.exp ? from.symbol : to.symbol} = ${groupThousands(`1${'0'.repeat(Math.abs(from.exp - to.exp))}`)} ${from.exp > to.exp ? to.symbol : from.symbol}`;

  // Converti dans le mauvais sens : le nombre a été multiplié au lieu d'être divisé (ou l'inverse).
  if (from.exp !== to.exp) {
    const otherWay = ratMul(typed, ratPow10(to.exp - from.exp));
    if (ratEq(hers, otherWay)) {
      return {
        status: 'pas-encore',
        diagnosis: 'mauvais-sens',
        hint:
          plan.direction === 'grandit'
            ? `Le ${to.symbol} est plus petit que le ${from.symbol} : il en faut plus, donc ton nombre doit grandir. Rappel : ${relation}.`
            : `Le ${to.symbol} est plus grand que le ${from.symbol} : il en faut moins, donc ton nombre doit diminuer. Rappel : ${relation}.`,
      };
    }
  }

  if (!ratIsZero(right) && !ratIsZero(hers)) {
    const k = powerOfTen(ratDiv(hers, right));
    if (k !== null) {
      // Les zéros « de droite » : ceux qui se posent après le dernier chiffre tapé.
      const lowestTyped = plan.placed[plan.placed.length - 1]?.pos ?? from.exp;
      const missingZeros = plan.result.cells.filter((c) => c.kind === 'zero' && c.pos < lowestTyped).length;
      // « 3,00 » pour 300 : les zéros sont écrits, mais derrière la virgule. « Il manque des zéros » tromperait.
      const zerosAfterComma =
        k < 0 && composite === null && ratIsInt(right) && /[.,]0+$/u.test(number)
          ? `Les zéros écrits après la virgule ne changent pas le nombre : ${number.replace('.', ',')} est égal à ${formatRat(hers)}.`
          : '';
      if (k < 0 && -k === missingZeros && missingZeros > 0) {
        return {
          status: 'pas-encore',
          diagnosis: 'zeros-oublies',
          hint: zerosAfterComma
            ? `${zerosAfterComma} Regarde ${missingZeros === 1 ? 'la case' : 'les cases'} en pointillé dans le tableau.`
            : `Les chiffres sont bons, mais il manque ${missingZeros === 1 ? 'un zéro. Regarde la case' : 'des zéros. Regarde les cases'} en pointillé dans le tableau.`,
        };
      }
      return k > 0
        ? {
            status: 'pas-encore',
            diagnosis: 'virgule-droite',
            hint: `Les chiffres sont bons, mais ${shiftHint(system, k, hers, right)} Rappel : ${relation}.`,
          }
        : {
            status: 'pas-encore',
            diagnosis: 'virgule-gauche',
            hint: zerosAfterComma ? `${zerosAfterComma} Rappel : ${relation}.` : `Les chiffres sont bons, mais ${shiftHint(system, k, hers, right)} Rappel : ${relation}.`,
          };
    }
  }
  return {
    status: 'pas-encore',
    diagnosis: 'autre',
    hint: `Regarde ${displayNumber(plan.typed)} dans le tableau : son chiffre des unités est dans la colonne ${from.symbol}. La virgule se place ensuite juste après la colonne ${to.symbol}.`,
  };
}
