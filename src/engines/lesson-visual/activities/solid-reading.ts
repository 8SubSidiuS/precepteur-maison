import type { ActivityOf, WorkshopResponse } from './schema';

type Solid = ActivityOf<'solid_net'>;
type Key = Extract<WorkshopResponse, { type: 'number' }>;

export function solidFacts({ width: w, height: h, depth: d }: Solid) {
  const opposite_pairs = [
    { faces: 'fond et couvercle', lengths_cm: [w, h], area_cm2: w * h },
    { faces: 'gauche et droite', lengths_cm: [h, d], area_cm2: h * d },
    { faces: 'avant et arrière', lengths_cm: [w, d], area_cm2: w * d },
  ];
  return {
    shape: w === h && h === d ? 'cube' : 'pavé droit', dimensions_cm: [w, h, d],
    faces: 6, vertices: 8, edges: 12, opposite_pairs,
    surface_area: 2 * opposite_pairs.reduce((sum, pair) => sum + pair.area_cm2, 0), surface_unit: 'cm²',
    volume: w * h * d, unit: 'cm³',
  };
}

// A question about the whole closed solid is different from one about the
// visible faces, a single panel, a lidless box or the perimeter of its net.
const object = '(?:cube|pavé(?: droit)?|parallélépipède rectangle|solide|boîte)';
const ofSolid = '(?: (?:du|de ce|de la|de cette) ' + object + ')?';
const measure = new RegExp('^(?:(?:quel(?:le)? est|calcule|trouve|détermine|donne) )?(?:le |la |l’)?(volume|aire totale|surface totale|aire|superficie totale)' + ofSolid + '$', 'u');
const count = new RegExp('^(?:' +
  '(?:compte (?:les )?|(?:quel est |donne |trouve )?le nombre (?:de |d’))(faces|arêtes|sommets)' + ofSolid +
  '|combien (?:de |d’)(faces|arêtes|sommets)(?: (?:possède|a|compte|comporte|comptes-tu sur) (?:ce|cette|le|la|un|une) ' + object + '| (?:a|possède)-t-(?:il|elle))?)$', 'u');
const suffix = / \(?en ((?:mm|cm|dm|m)(?:[²³]|\^?[23])|ml|cl|dl|l)\)?$/u;
const power = (u: string) => u.replace(/\^?2$/u, '²').replace(/\^?3$/u, '³').replace(/l$/u, 'L');
const volumeUnits = new Map([['mm³', 3], ['cm³', 0], ['dm³', -3], ['m³', -6], ['mL', 0], ['cL', -1], ['dL', -2], ['L', -3]]);
const areaUnits = new Map([['mm²', 2], ['cm²', 0], ['dm²', -2], ['m²', -4]]);

function solidQuestion(text: string) {
  const prompt = text.normalize('NFC').trim().toLowerCase().replace(/'/gu, '’')
    .replace(/\s+/gu, ' ').replace(/\s*[.!?]$/u, '');
  const question = prompt.replace(suffix, '');
  const parts = count.exec(question);
  return { prompt, question, part: parts?.[1] ?? parts?.[2] };
}

export function flatNetHint(text: string) {
  const { part } = solidQuestion(text);
  if (part === 'arêtes') return 'Ferme la boîte pour compter les arêtes. Deux bords du patron peuvent former une seule arête.';
  if (part === 'sommets') return 'Ferme la boîte pour compter les sommets. Plusieurs coins du patron se rejoignent.';
}

export function inspectSolid(a: Solid, key: Key) {
  const { prompt, question, part } = solidQuestion(key.prompt);
  const size = measure.exec(question)?.[1];
  if (!size && !part) return;
  const facts = solidFacts(a);
  if (question.endsWith('cube') && facts.shape !== 'cube') {
    return { error: 'Le pavé de ' + facts.dimensions_cm.join(' × ') + ' cm n’est pas un cube. Vérifier ses trois dimensions.' };
  }
  const requested = power(prompt.match(suffix)?.[1] ?? '');
  let expected: number;
  let explanation: string;
  let increment = 1;
  if (part) {
    expected = part === 'sommets' ? facts.vertices : part === 'arêtes' ? facts.edges : facts.faces;
    explanation = 'La boîte fermée possède ' + expected + ' ' + part + '.';
    if (requested || (key.unit && key.unit.toLowerCase() !== part)) return { error: explanation + ' Vérifier l’unité.' };
  } else {
    const volume = size === 'volume';
    const value = volume ? facts.volume : facts.surface_area;
    const base = volume ? facts.unit : facts.surface_unit;
    const unit = power(key.unit) || requested || base;
    const exponent = (volume ? volumeUnits : areaUnits).get(unit);
    const formula = volume ? facts.dimensions_cm.join(' × ')
      : '2 × (' + facts.opposite_pairs.map(p => p.area_cm2).join(' + ') + ')';
    explanation = (volume ? 'Volume' : 'Aire totale') + ' = ' + formula + ' = ' + value + ' ' + base;
    if (exponent === undefined || (requested && requested !== unit)) {
      return { error: explanation + '. Vérifier les unités de la question et de la réponse.' };
    }
    increment = 10 ** exponent;
    expected = Number(value + 'e' + exponent);
    if (unit !== base) explanation += ' = ' + expected.toLocaleString('fr-FR', { maximumFractionDigits: 6 }) + ' ' + unit;
    explanation += '.';
  }
  const error = key.value !== expected ? explanation + ' Corriger la réponse attendue.'
    : key.tolerance >= increment ? explanation + ' Pour ce résultat exact, utiliser une tolérance nulle.' : undefined;
  return { expected, error };
}

// Old published workshops may contain an erroneous answer. Leave the stored
// document intact and use the exact reading only when the question is unambiguous.
export function solidResponse(a: Solid, response?: WorkshopResponse) {
  if (response?.type !== 'number') return response;
  const check = inspectSolid(a, response);
  return check?.error && check.expected !== undefined
    ? { ...response, value: check.expected, tolerance: 0 }
    : response;
}
