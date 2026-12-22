/**
 * Lire un énoncé de problème : repérer les nombres avec leur unité (« 3,5 m », « 375 cm », « 5 billes »),
 * retrouver la question, vérifier qu'une phrase-réponse contient le résultat et son unité.
 * Rien n'est codé pour un problème précis. Fonctions pures, sans React.
 */

import { recomposePastedHomework } from '../pasted-text';
import { maskAbbreviationDots, unmaskDots } from '../scaffolding-6e/abbreviation-dots';
import { ratEq, ratFromDecimal, ratMul, ratRound, type Rat } from './rational';

/* ------------------------------------------------------------------------- */
/* Unités reconnues                                                           */
/* ------------------------------------------------------------------------- */

export type Dimension =
  | 'longueur'
  | 'masse'
  | 'contenance'
  | 'aire'
  | 'durée'
  | 'argent'
  | 'vitesse'
  | 'pourcentage'
  | 'température'
  | 'angle'
  | 'volume'
  | 'débit'
  | 'consommation'
  | 'masse volumique'
  | 'prix au kilo'
  | 'prix au litre';

interface UnitInfo {
  symbol: string;
  dimension: Dimension;
  /** Écritures reconnues après un nombre, en minuscules. */
  names: string[];
}

const UNIT_REGISTRY: UnitInfo[] = [
  { symbol: 'km', dimension: 'longueur', names: ['kilomètres', 'kilomètre', 'kilometres', 'kilometre', 'km'] },
  { symbol: 'hm', dimension: 'longueur', names: ['hectomètres', 'hectomètre', 'hm'] },
  { symbol: 'dam', dimension: 'longueur', names: ['décamètres', 'décamètre', 'dam'] },
  { symbol: 'm', dimension: 'longueur', names: ['mètres', 'mètre', 'metres', 'metre', 'm'] },
  { symbol: 'dm', dimension: 'longueur', names: ['décimètres', 'décimètre', 'dm'] },
  { symbol: 'cm', dimension: 'longueur', names: ['centimètres', 'centimètre', 'centimetres', 'centimetre', 'cm'] },
  { symbol: 'mm', dimension: 'longueur', names: ['millimètres', 'millimètre', 'millimetres', 'millimetre', 'mm'] },
  { symbol: 'km²', dimension: 'aire', names: ['km²', 'km2', 'kilomètres carrés', 'kilomètre carré'] },
  { symbol: 'hm²', dimension: 'aire', names: ['hm²', 'hm2', 'hectomètres carrés', 'hectomètre carré'] },
  { symbol: 'dam²', dimension: 'aire', names: ['dam²', 'dam2', 'décamètres carrés', 'décamètre carré'] },
  { symbol: 'm²', dimension: 'aire', names: ['m²', 'm2', 'mètres carrés', 'mètre carré'] },
  { symbol: 'dm²', dimension: 'aire', names: ['dm²', 'dm2', 'décimètres carrés', 'décimètre carré'] },
  { symbol: 'cm²', dimension: 'aire', names: ['cm²', 'cm2', 'centimètres carrés', 'centimètre carré'] },
  { symbol: 'mm²', dimension: 'aire', names: ['mm²', 'mm2', 'millimètres carrés', 'millimètre carré'] },
  // Un volume (« 50 m³ », « 27 cm3 ») n'est pas une longueur : « 50 m » donnerait une pastille fausse.
  { symbol: 'm³', dimension: 'volume', names: ['m³', 'm3', 'mètres cubes', 'mètre cube', 'metres cubes', 'metre cube'] },
  { symbol: 'dm³', dimension: 'volume', names: ['dm³', 'dm3', 'décimètres cubes', 'décimètre cube'] },
  { symbol: 'cm³', dimension: 'volume', names: ['cm³', 'cm3', 'centimètres cubes', 'centimètre cube'] },
  { symbol: 'mm³', dimension: 'volume', names: ['mm³', 'mm3', 'millimètres cubes', 'millimètre cube'] },
  // Les unités composées : « 12 L/min » n'est pas « 12 L », « 6,5 L/100 km » ne contient pas une longueur de 100 km.
  { symbol: 'L/min', dimension: 'débit', names: ['l/min'] },
  { symbol: 'L/100 km', dimension: 'consommation', names: ['l/100 km', 'l/100km'] },
  { symbol: 'g/cm³', dimension: 'masse volumique', names: ['g/cm³', 'g/cm3'] },
  { symbol: '€/kg', dimension: 'prix au kilo', names: ['€/kg', '€ / kg'] },
  { symbol: '€/L', dimension: 'prix au litre', names: ['€/l', '€ / l'] },
  { symbol: 't', dimension: 'masse', names: ['tonnes', 'tonne', 't'] },
  { symbol: 'q', dimension: 'masse', names: ['quintaux', 'quintal', 'q'] },
  { symbol: 'kg', dimension: 'masse', names: ['kilogrammes', 'kilogramme', 'kilos', 'kilo', 'kg'] },
  { symbol: 'hg', dimension: 'masse', names: ['hectogrammes', 'hectogramme', 'hg'] },
  { symbol: 'dag', dimension: 'masse', names: ['décagrammes', 'décagramme', 'dag'] },
  { symbol: 'g', dimension: 'masse', names: ['grammes', 'gramme', 'g'] },
  { symbol: 'dg', dimension: 'masse', names: ['décigrammes', 'décigramme', 'dg'] },
  { symbol: 'cg', dimension: 'masse', names: ['centigrammes', 'centigramme', 'cg'] },
  { symbol: 'mg', dimension: 'masse', names: ['milligrammes', 'milligramme', 'mg'] },
  { symbol: 'kL', dimension: 'contenance', names: ['kilolitres', 'kilolitre', 'kl'] },
  { symbol: 'hL', dimension: 'contenance', names: ['hectolitres', 'hectolitre', 'hl'] },
  { symbol: 'daL', dimension: 'contenance', names: ['décalitres', 'décalitre', 'dal'] },
  { symbol: 'L', dimension: 'contenance', names: ['litres', 'litre', 'l'] },
  { symbol: 'dL', dimension: 'contenance', names: ['décilitres', 'décilitre', 'dl'] },
  { symbol: 'cL', dimension: 'contenance', names: ['centilitres', 'centilitre', 'cl'] },
  { symbol: 'mL', dimension: 'contenance', names: ['millilitres', 'millilitre', 'ml'] },
  { symbol: 'j', dimension: 'durée', names: ['jours', 'jour', 'j'] },
  { symbol: 'h', dimension: 'durée', names: ['heures', 'heure', 'h'] },
  { symbol: 'min', dimension: 'durée', names: ['minutes', 'minute', 'min', 'mn'] },
  { symbol: 's', dimension: 'durée', names: ['secondes', 'seconde', 'sec', 's'] },
  { symbol: '€', dimension: 'argent', names: ['euros', 'euro', '€'] },
  { symbol: 'centimes', dimension: 'argent', names: ['centimes', 'centime'] },
  { symbol: 'km/h', dimension: 'vitesse', names: ['km/h'] },
  { symbol: 'm/s', dimension: 'vitesse', names: ['m/s'] },
  { symbol: '%', dimension: 'pourcentage', names: ['%', 'pour cent'] },
  // « 12 degrés » est une température, sauf dans un problème de géométrie (voir `ANGLE_CONTEXT`) ; « 90° » est un angle.
  { symbol: '°C', dimension: 'température', names: ['°c', 'degrés celsius', 'degré celsius', 'degrés', 'degré'] },
  { symbol: '°', dimension: 'angle', names: ['°'] },
];

const UNIT_BY_NAME = new Map<string, UnitInfo>();
for (const info of UNIT_REGISTRY) for (const name of info.names) UNIT_BY_NAME.set(name, info);

/** « mètres », « cm », « Kg » → le symbole : « m », « cm », « kg ». `null` si ce n'est pas une unité connue. */
export function canonicalUnit(text: string): string | null {
  return UNIT_BY_NAME.get(text.trim().toLowerCase())?.symbol ?? null;
}

/** La grandeur mesurée par une unité : « longueur » pour cm, « durée » pour min. */
export function dimensionOf(symbol: string | null | undefined): Dimension | null {
  if (!symbol) return null;
  return UNIT_REGISTRY.find((u) => u.symbol === symbol)?.dimension ?? null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

const UNIT_AFTER_NUMBER_RE = (() => {
  const all = UNIT_REGISTRY.flatMap((u) => u.names).sort((a, b) => b.length - a.length);
  const alternatives = all.map((name) => escapeRegExp(name).replace(/ /g, '\\s+')).join('|');
  // Une unité n'est pas le début d'un mot (« 3 mètres », pas « 3 mercredis »), ni une lettre élidée (« 3 l'après-midi »),
  // ni le début d'un mot composé (« 3 t-shirts »).
  return new RegExp(`^\\s?(${alternatives})(?![\\p{L}\\d]|['’-]\\p{L})`, 'iu');
})();

/** L'heure écrite d'un seul tenant, la plus courante en français : « 14h30 », « 8h05 » (le « h » est collé aux minutes). */
const COMPACT_HOUR_RE = /^(h)(?=\d{2}(?![\d\p{L}]))/iu;

/** « 6e », « 1er », « 1re », « 2ème », « 2nde » : un rang (la classe, le jour, la question), pas une quantité. */
const ORDINAL_SUFFIX_RE = /^(?:er|re|[èe]re|e|[èe]me|nde?)(?![\p{L}\d])/iu;

/* ------------------------------------------------------------------------- */
/* Nombres d'un énoncé                                                        */
/* ------------------------------------------------------------------------- */

export interface Quantity {
  /** Stable tant que le nombre est dans le texte (sa valeur, son unité, et son rang parmi les identiques). */
  id: string;
  kind: 'nombre' | 'fraction';
  start: number;
  end: number;
  /** Le nombre normalisé (« 3,5 »). Pour une fraction : « 3/4 ». */
  numberText: string;
  /** Le symbole de l'unité (« m »), ou `null`. */
  unit: string | null;
  dimension: Dimension | null;
  /** Le mot qui suit un nombre sans unité : « billes » dans « 5 billes ». */
  noun: string | null;
  /** Ce que lit l'enfant sur la pastille : « 3,5 m », « 5 billes », « 8 ». */
  label: string;
  /** Ce que la pastille écrit dans le calcul : « 3,5 », ou « (3 ÷ 4) » pour une fraction. */
  expr: string;
  /** Un extrait de l'énoncé autour du nombre, pour s'y retrouver. */
  context: string;
}

const STOP_WORDS = new Set(
  [
    'de', 'des', 'du', 'd', 'la', 'le', 'les', 'l', 'un', 'une', 'et', 'ou', 'par', 'pour', 'sur', 'sous', 'dans', 'en',
    'à', 'a', 'au', 'aux', 'avec', 'sans', 'puis', 'il', 'elle', 'ils', 'elles', 'on', 'qui', 'que', 'qu', 'est', 'sont',
    'ont', 'as', 'avons', 'avez', 'ai', 'fait', 'font', 'plus', 'moins', 'chaque', 'ce', 'cet', 'cette', 'ces', 'son',
    'sa', 'ses', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'leur', 'leurs', 'se', 'si', 'ne', 'n', 'ni', 'mais', 'donc',
    'car', 'or', 'y', 'ça', 'ca', 'à', 'pas', 'sont', 'était', 'etait', 'sera', 'seront', 'reste', 'restent', 'coûte',
    'coute', 'coûtent', 'coutent', 'mesure', 'mesurent', 'pèse', 'pese', 'pèsent', 'pesent', 'vaut', 'valent',
    // Les adverbes de temps et de degré ne sont pas ce qu'on compte : « 135 aujourd'hui » (« aujourd » avant l'apostrophe), « 120 hier ».
    'aujourd', 'hier', 'demain', 'maintenant', 'ensuite', 'avant', 'après', 'apres', 'alors', 'déjà', 'deja', 'encore', 'toujours',
    'souvent', 'environ', 'exactement', 'seulement', 'soit', 'contre', 'bien', 'très', 'tres',
    // « 753 av. J.-C. » : l'ère d'une date, pas ce qu'on compte (« 753 av » n'est pas une donnée).
    'av', 'apr',
  ].map((w) => w.toLowerCase())
);

// Un signe moins collé au nombre (« −3 °C ») en fait un nombre négatif, à condition de ne pas suivre un chiffre ou une lettre
// (« 5-3 » et « 3–5 ans » sont deux nombres positifs).
const NUMBER_RE = /(?:(?<=^|[\s(:;«])[-−–])?(?<![\p{L}\d.,])(\d{1,3}(?:[   ]\d{3})+(?![\d])|\d+)(?:[.,]\d+)?(?![\d])/gu;
// Le dénominateur peut avoir des espaces de milliers : l'échelle d'une carte (« 1/50 000 ») est une seule fraction, pas « 1/50 » puis « 000 ».
const FRACTION_RE = /(?<![\d/.,])(\d+)\s?\/\s?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?![\d])|\d+)(?![\d/])/g;
const DATE_RE = /(?<![\d/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\d/])/g;
/** « mardi 20 octobre », « le 1er septembre » : la date d'un devoir, pas une donnée. */
const WORDED_DATE_RE = /(?<![\p{L}\d/])\d{1,2}(?:er)?\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?![\p{L}])/giu;
/** « Exercice 12 p. 85 », « exercices 4 et 5 », « question 3 », « n° 5 », « fig. 2 » : des numéros d'exercice ou de page, pas des données. */
const REFERENCE_RE =
  /(?<![\p{L}\d])(?:(?:exercices?|exos?|ex|questions?|probl[èe]mes?|activit[ée]s?)\.?\s*(?:n°\s*)?\d+(?:\s*(?:,|et|à)\s*\d+)*|(?:pp?|pages?|fig|figs|n°)\.?\s*\d+(?:\s*(?:,|et|à|-|–)\s*\d+)*)(?![\p{L}\d])/giu;

/** Un degré dans un problème de géométrie est un angle, pas une température. */
const ANGLE_CONTEXT = /(?<![\p{L}])(?:angles?|triangles?|rapporteur|[ée]querre|droit|aigu|obtus|plat|polygone|losange|rectangle|carr[ée])(?![\p{L}])/iu;

function normalizeNumberText(raw: string): string {
  return raw.replace(/[   ]/g, '').replace(/^[-−–]/, '−').replace('.', ',');
}

function wordsBefore(text: string, index: number, count: number): string {
  const before = text.slice(0, index).trimEnd();
  return before.split(/\s+/).slice(-count).join(' ');
}

function wordsAfter(text: string, index: number, count: number): string {
  return text.slice(index).trimStart().split(/\s+/).slice(0, count).join(' ');
}

/** Repère les nombres d'un énoncé, avec leur unité ou le nom qui les suit. */
export function extractQuantities(rawText: string): Quantity[] {
  // Un énoncé collé avec des accents décomposés ou des ligatures ne reconnaîtrait ni « é » ni « fi » dans les noms et les unités.
  const text = recomposePastedHomework(rawText);
  const found: Quantity[] = [];
  const consumed: Array<[number, number]> = [];
  const isConsumed = (s: number, e: number) => consumed.some(([a, b]) => s < b && e > a);

  // Les dates (17/10/2026) ne sont pas des données.
  for (const m of text.matchAll(DATE_RE)) consumed.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(WORDED_DATE_RE)) consumed.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(REFERENCE_RE)) consumed.push([m.index, m.index + m[0].length]);

  // Les fractions écrites avec une barre (3/4).
  for (const m of text.matchAll(FRACTION_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    consumed.push([start, end]);
    const denominator = m[2].replace(/[ \u00a0\u202f]/g, '');
    const numberText = `${m[1]}/${denominator}`;
    found.push({
      id: '',
      kind: 'fraction',
      start,
      end,
      numberText,
      unit: null,
      dimension: null,
      noun: null,
      label: numberText,
      expr: `(${m[1]} ÷ ${denominator})`,
      context: `${wordsBefore(text, start, 3)} ${numberText} ${wordsAfter(text, end, 2)}`.trim(),
    });
  }

  for (const m of text.matchAll(NUMBER_RE)) {
    const start = m.index;
    let end = start + m[0].length;
    if (isConsumed(start, end)) continue;
    const numberText = normalizeNumberText(m[0]);
    if (numberText.length > 16) continue;

    let unit: string | null = null;
    let noun: string | null = null;
    const rest = text.slice(end);
    // « classe de 6e », « le 1er mai » : un rang, pas une donnée du problème.
    if (ORDINAL_SUFFIX_RE.test(rest)) continue;
    const unitMatch = UNIT_AFTER_NUMBER_RE.exec(rest) ?? COMPACT_HOUR_RE.exec(rest);
    if (unitMatch) {
      unit = canonicalUnit(unitMatch[1].replace(/\s+/g, ' '));
      // « un angle de 90 degrés » : des degrés d'angle, pas des degrés Celsius.
      if (unit === '°C' && /^degr/i.test(unitMatch[1]) && !/celsius/i.test(unitMatch[1]) && ANGLE_CONTEXT.test(text)) unit = '°';
      end += unitMatch[0].length;
    } else {
      const nounMatch = /^\s([\p{L}][\p{L}'’-]*)/u.exec(rest);
      if (nounMatch) {
        const word = nounMatch[1].replace(/['’-]+$/, '');
        const key = word.toLowerCase().split(/['’]/)[0];
        if (word.length >= 2 && !STOP_WORDS.has(word.toLowerCase()) && !STOP_WORDS.has(key)) noun = word;
      }
    }
    consumed.push([start, end]);
    const context = `${wordsBefore(text, start, 3)} ${text.slice(start, end)} ${wordsAfter(text, end, 3)}`.replace(/\s+/g, ' ').trim();
    found.push({
      id: '',
      kind: 'nombre',
      start,
      end,
      numberText,
      unit,
      dimension: dimensionOf(unit),
      noun,
      label: unit ? `${numberText} ${unit}` : noun ? `${numberText} ${noun}` : numberText,
      // Un nombre négatif se met entre parenthèses dans le calcul : « 5 − (−3) ».
      expr: numberText.startsWith('−') ? `(${numberText})` : numberText,
      context,
    });

    // « 14 h 30 » : les 30 sont des minutes, une donnée de plus.
    if (unit === 'h') {
      const minutes = /^\s?(\d{1,2})(?![\d\p{L}])/u.exec(text.slice(end));
      if (minutes && !isConsumed(end, end + minutes[0].length)) {
        const mStart = end + minutes[0].length - minutes[1].length;
        const mEnd = end + minutes[0].length;
        consumed.push([mStart, mEnd]);
        found.push({
          id: '',
          kind: 'nombre',
          start: mStart,
          end: mEnd,
          numberText: minutes[1],
          unit: 'min',
          dimension: 'durée',
          noun: null,
          label: `${minutes[1]} min`,
          expr: minutes[1],
          context,
        });
      }
    }
  }

  found.sort((a, b) => a.start - b.start);
  const seen = new Map<string, number>();
  for (const q of found) {
    const base = `${q.numberText}|${q.unit ?? q.noun ?? ''}`;
    const rank = seen.get(base) ?? 0;
    seen.set(base, rank + 1);
    q.id = `${base}#${rank}`;
  }
  return found;
}

/** Une donnée ajoutée à la main par l'enfant (« 3,75 m » qu'elle vient de convertir). */
export function makeQuantity(numberTextRaw: string, unitRaw: string | null, id: string): Quantity {
  const numberText = normalizeNumberText(numberTextRaw.trim());
  const unit = unitRaw ? (canonicalUnit(unitRaw) ?? unitRaw.trim()) : null;
  return {
    id,
    kind: 'nombre',
    start: -1,
    end: -1,
    numberText,
    unit: unit || null,
    dimension: dimensionOf(unit),
    noun: null,
    label: unit ? `${numberText} ${unit}` : numberText,
    expr: numberText.startsWith('−') ? `(${numberText})` : numberText,
    context: 'Ajouté par toi',
  };
}

/** Les unités différentes d'une même grandeur parmi ces données (« m » et « cm » : à convertir avant de calculer). */
export function mixedUnits(quantities: Quantity[]): Array<{ dimension: Dimension; units: string[] }> {
  const byDimension = new Map<Dimension, Set<string>>();
  for (const q of quantities) {
    if (!q.unit || !q.dimension) continue;
    const set = byDimension.get(q.dimension) ?? new Set<string>();
    set.add(q.unit);
    byDimension.set(q.dimension, set);
  }
  return [...byDimension.entries()].filter(([, units]) => units.size > 1).map(([dimension, units]) => ({ dimension, units: [...units] }));
}

/* ------------------------------------------------------------------------- */
/* La question et la phrase-réponse                                           */
/* ------------------------------------------------------------------------- */

/** La question de l'énoncé : la dernière phrase qui finit par « ? », ou qui commence comme une consigne. */
export function extractQuestion(text: string): string | null {
  // Le point de « M. Durand », « env. 12 km » ou « 753 av. J.-C. » ne finit pas la phrase : « Combien de billes a M. Durand ? » n'est pas coupée après « M. ».
  const sentences = maskAbbreviationDots(text.replace(/\s+/g, ' '), false)
    .split(/(?<=[.!?…])\s+/)
    .map((s) => unmaskDots(s).trim())
    .filter(Boolean);
  for (let i = sentences.length - 1; i >= 0; i--) {
    if (sentences[i].endsWith('?')) return sentences[i];
  }
  for (let i = sentences.length - 1; i >= 0; i--) {
    if (/^(combien|quel|quelle|quels|quelles|calcule|calculer|trouve|trouver|détermine|déterminer|que|quand)(?![\p{L}])/iu.test(sentences[i])) return sentences[i];
  }
  return null;
}

/** Le nom que la question demande : « voitures » dans « Combien de voitures peut-on garer ? ». */
export function questionNoun(question: string | null): string | null {
  if (!question) return null;
  const m = /combien\s+(?:de|d['’])\s*([\p{L}][\p{L}'’-]*)/iu.exec(question);
  if (!m) return null;
  const word = m[1].toLowerCase();
  // « Combien de temps » : ce n'est pas un objet qu'on compte.
  return word === 'temps' ? null : word;
}

export interface SentenceCheck {
  status: 'complete' | 'pas-encore' | 'vide';
  kind: 'ok' | 'vide' | 'sans-nombre' | 'autre-nombre' | 'sans-unite';
  /** Un indice court, sans « Pas encore ». */
  hint: string;
}

// Le signe moins collé au nombre compte (« −3 degrés »), pas celui d'une soustraction ou d'un intervalle (« 5-3 »).
const SENTENCE_NUMBER_RE = /((?:(?<![\p{L}\d])[-−–])?(?:\d{1,3}(?:[   ]\d{3})+(?![\d])|\d+))(?:[.,]\d+)?/gu;

/**
 * La phrase-réponse contient-elle le résultat de l'enfant, suivi de son unité (ou de ce qu'on compte) ?
 * Le résultat peut être arrondi à 3 décimales près. Aucune « bonne réponse » n'est attendue.
 */
export function checkSentence(sentence: string, result: Rat | null, resultText: string): SentenceCheck {
  const text = sentence.trim();
  if (text === '') return { status: 'vide', kind: 'vide', hint: 'Écris ta phrase-réponse.' };
  const matches = [...text.matchAll(SENTENCE_NUMBER_RE)];
  if (matches.length === 0) {
    return { status: 'pas-encore', kind: 'sans-nombre', hint: `Ta phrase doit contenir ton résultat${resultText ? ` : ${resultText}` : ''}.` };
  }
  const candidates: Rat[] = [];
  if (result) {
    candidates.push(result);
    for (let decimals = 0; decimals <= 3; decimals++) {
      candidates.push(ratRound(result, decimals));
    }
  }
  const hit = matches.find((m) => {
    const value = ratFromDecimal(m[0]);
    return value ? candidates.some((c) => ratEq(c, value)) : false;
  });
  if (!hit) {
    return {
      status: 'pas-encore',
      kind: 'autre-nombre',
      hint: `Ton calcul donne ${resultText}, mais ta phrase dit autre chose. Vérifie le nombre.`,
    };
  }
  const after = text.slice((hit.index ?? 0) + hit[0].length);
  // L'unité peut s'écrire avec un symbole : « 36 € », « 25 % », « 90° ».
  if (!/[\p{L}€%°]/u.test(after)) {
    return {
      status: 'pas-encore',
      kind: 'sans-unite',
      hint: `${hit[0]}… quoi ? Ajoute l’unité ou ce que l’on compte, par exemple « ${hit[0]} mètres » ou « ${hit[0]} billes ».`,
    };
  }
  return { status: 'complete', kind: 'ok', hint: 'Ta réponse est complète : un nombre et son unité.' };
}

/** Les débuts de phrase proposés, avec le nombre déjà écrit. Pas de fin : l'unité reste à elle. */
export function sentenceModels(resultText: string): Array<{ id: string; text: string }> {
  return [
    { id: 'il-y-a', text: `Il y a ${resultText} ` },
    { id: 'il-faut', text: `Il faut ${resultText} ` },
    { id: 'il-reste', text: `Il reste ${resultText} ` },
    { id: 'en-tout', text: `En tout, il y a ${resultText} ` },
    { id: 'resultat', text: `Le résultat est ${resultText} ` },
  ];
}

/** Valeur exacte d'un nombre d'énoncé, pour l'analyse d'unités. */
export function quantityValue(q: Quantity): Rat | null {
  if (q.kind === 'fraction') {
    const [n, d] = q.numberText.split('/');
    const a = ratFromDecimal(n);
    const b = ratFromDecimal(d);
    if (!a || !b || b.n === BigInt(0)) return null;
    return ratMul(a, { n: b.d, d: b.n });
  }
  return ratFromDecimal(q.numberText);
}
