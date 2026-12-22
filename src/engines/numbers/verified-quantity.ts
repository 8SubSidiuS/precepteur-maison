import { findUnit, systemOfUnit, UNIT_SYSTEMS } from './units';
import { canonicalUnit, dimensionOf } from './statement';

// Seulement un scalaire et son unité. Aucun calcul exécuté, aucune recherche de
// sous-chaîne dans une justification ou un choix de plusieurs résultats.
const scalar = /^([+−-]?)(\d{1,40}|\d{1,3}(?:[ \u00a0\u202f]\d{3}){1,12})(?:[,.](\d{1,30}))?\s*([\p{L}²³°%€]+(?:\s+[\p{L}]+)?)?\.?$/u;
const formTask = /recopi|exactement|chiffres? (?:après|significati)|décimales?|virgule|notation|écriture|symbole|en lettres|en chiffres|arrondi|précision|signe|forme (?:de|scientifique)|complète|décompos|\bcode\b|identifiant|numéro|chiffres? imposés?|format|dixi[eè]me|centi[eè]me|milli[eè]me|simplifi|fraction|irréductible/iu;
const statement = /^(?:(?:(?:le (?:résultat|total)|la (?:réponse|somme|différence)|le (?:produit|quotient)) (?:est(?: de)?|vaut)|j['’]obtiens|je trouve|cela (?:fait|donne)|c['’]est)(?:\s*[:=]\s*|\s+)|=\s*)/iu;
const wrappers: Record<string, RegExp> = {
  longueur: /^(?:le périmètre|la longueur|la distance|le tour) (?:mesure|vaut|est de|est)\s+/iu,
  aire: /^(?:l['’]aire|la surface) (?:mesure|vaut|est de|est)\s+/iu,
  masse: /^la masse (?:vaut|est de|est)\s+/iu,
  volume: /^le volume (?:vaut|est de|est)\s+/iu,
};

export function quantity(text: string, unit: string) {
  const match = scalar.exec(text.trim());
  if (!match) return;
  const [, sign, integer, fraction = '', symbol = ''] = match;
  if (symbol !== unit && !(symbol.length >= 4 && canonicalUnit(symbol) === unit)) return;
  return (sign === '−' ? '-' : sign === '+' ? '' : sign) + integer.replace(/\s/gu, '').replace(/^0+(?=\d)/u,'') + '.' + fraction.replace(/0+$/u,'');
}

// Compare deux décimaux sans arrondi et sans interpréter une expression.
export function sameMeasure(expected:string, candidate:string, unit:string) {
  const system = systemOfUnit(unit);
  if (!system) return false;
  function normalize(text:string, target?:string) {
    const symbol = scalar.exec(text.trim())?.[4];
    if (!symbol || !system) return;
    const def = findUnit(UNIT_SYSTEMS[system],symbol) ??
      (symbol.length >= 4 ? findUnit(UNIT_SYSTEMS[system],canonicalUnit(symbol) ?? '') : undefined);
    if (!def || (target && def.symbol !== target)) return;
    const number = quantity(text,def.symbol);
    if (!number) return;
    const [digits,part] = number.replace(/^[+-]/u,'').split('.');
    const significant = (digits + part).replace(/^0+/u,'');
    if (!significant) return '0';
    const mantissa = significant.replace(/0+$/u,'');
    return (number.startsWith('-') ? '-' : '') + mantissa + 'e' + (def.exp - part.length + significant.length - mantissa.length);
  }
  const exact = normalize(expected,unit);
  return !!exact && normalize(candidate) === exact;
}

/** Reconnaît seulement les introductions simples, sans calculer une expression. */
export function statedNumber(text: string, unit: string) {
  const answer = text.trim().replace(statement, '');
  return answer.replace(wrappers[dimensionOf(unit) ?? ''] ?? /^(?:la somme|la différence|le produit|le quotient) (?:vaut|est de|est)\s+/iu, '');
}

// Les entiers restent exacts même au-delà de Number.MAX_SAFE_INTEGER.
// Les fractions simples n'autorisent ni expressions libres ni dénominateur nul.
const fractionPattern = /^([+−-]?\d{1,40})\s*[/⁄]\s*([+−-]?\d{1,40})\.?$/u;
export function rational(text:string) {
  const match = fractionPattern.exec(text.trim().replaceAll('−','-'));
  if (match) {
    const denominator = BigInt(match[2]);
    return denominator ? {n:BigInt(match[1]),d:denominator,fraction:true} : undefined;
  }
  const decimal = quantity(text,'');
  if (!decimal) return;
  const [whole,part] = decimal.split('.');
  return {n:BigInt(whole+part),d:10n**BigInt(part.length),fraction:false};
}

export function sameNumber(a:string, b:string) {
  const x = rational(a), y = rational(b);
  return !!x && !!y && x.n*y.d === x.d*y.n;
}

export const invalidFraction = (text:string) => fractionPattern.test(text.trim()) && !rational(text);

/** Les variantes déclarées doivent respecter la forme demandée elles aussi. */
export function fractionFormConflict(expected:string, candidate:string, instruction:string) {
  const a = statedNumber(expected,''), b = statedNumber(candidate,'');
  const x = rational(a), y = rational(b);
  if (!x || !y || (!x.fraction && !y.fraction)) return false;
  if (x.fraction && !y.fraction && /fraction/iu.test(instruction)) return true;
  if (/irréductible|simplifi|rédui[ts]/iu.test(instruction) && y.fraction) {
    let n = y.n, d = y.d;
    while (d) [n,d] = [d,n%d];
    if (n !== 1n && n !== -1n) return true;
  }
  if (a === b) return false;
  return formTask.test(instruction.replace(/\bfractions?\b/giu,'')) ||
    /dénominateur|numérateur|rédui|décimal|pourcentage|date|heure/iu.test(instruction);
}

const operations = [
  ['somme', /somme|addition|\d\s*\+/iu],
  ['différence', /différence|soustra|\d\s*[-−]/iu],
  ['produit', /produit|multipli|\d\s*[×*x]/iu],
  ['quotient', /quotient|divis|\d\s*[÷/:]/iu],
] as const;

export function wrongOperation(text:string, instruction:string) {
  const word = /^(?:la (somme|différence)|le (produit|quotient))\s+(?:vaut|est)\b/iu.exec(text.trim());
  if (!word) return false;
  const operation = (word[1] ?? word[2]).toLowerCase();
  const possible = operations.filter(([,pattern])=>pattern.test(instruction));
  return possible.length !== 1 || possible[0][0] !== operation;
}

export function equivalentQuantity(expected: string, candidate: string, unit: string, instruction: string, model = '', convert = false) {
  if (wrongOperation(candidate,instruction)) return false;
  if (!unit) {
    const a=statedNumber(expected,''), b=statedNumber(candidate,'');
    const x=rational(a), y=rational(b);
    if (x && y && (x.fraction || y.fraction)) {
      return !fractionFormConflict(expected,candidate,instruction) && x.n*y.d===x.d*y.n;
    }
  }
  if (formTask.test(instruction) || (unit && canonicalUnit(unit) !== unit)) return false;
  const result = quantity(expected, unit);
  if (!result) return false;
  let answer = candidate.trim().replace(statement, '');
  const prefix = wrappers[dimensionOf(unit) ?? '']?.exec(answer)?.[0];
  if (prefix) {
    // Une longueur et un périmètre sont tous deux en mètres. Contrôler aussi le nom.
    const noun = prefix.split(/\s+/u).slice(0,2).join(' ').toLowerCase();
    if (!(instruction + ' ' + model).toLowerCase().includes(noun)) return false;
    answer = answer.slice(prefix.length);
  }
  return quantity(answer, unit) === result || (convert && sameMeasure(expected,answer,unit));
}

export function ambiguousQuantity(expected: string, candidate: string, unit: string) {
  // Un résultat explicite comme « Je trouve 21 » doit recevoir le même indice que « 21 ».
  if (quantity(statedNumber(candidate,unit),unit)) return false;
  return !!quantity(expected, unit) && !scalar.test(candidate.trim()) && /\d/u.test(candidate) &&
    /(?:\p{L}{3,}|=|\bou\b|\d.*\s+\d)/u.test(candidate);
}

// Le parent peut essayer les mêmes variantes en dry_run sans aucune saisie personnelle.
export function quantityProbes(expected: string, unit: string) {
  const match = scalar.exec(expected.trim());
  if (!match || !quantity(expected, unit)) return [];
  const [,sign,integer,fraction] = match;
  const value = sign + integer + (fraction ? ',' + fraction : '');
  const expanded = value + (fraction ? '0' : ',0');
  const label: Record<string,string> = { m: 'mètres', cm: 'centimètres', km: 'kilomètres', g: 'grammes', kg: 'kilogrammes', L: 'litres', '€': 'euros' };
  const wrong = !fraction && /^\d{1,12}$/u.test(integer) ? String(Number(integer) + 1) : integer + ',' + (fraction ?? '') + '1';
  return [...(unit ? [value] : []), expanded + ' ' + unit, ...(label[unit] ? [value + ' ' + label[unit]] : []),
    ...(unit === 'm' ? [value + ' cm', value + ' m²'] : unit ? [value + ' m'] : []),
    sign + wrong + ' ' + unit].map(s => s.trim());
}
