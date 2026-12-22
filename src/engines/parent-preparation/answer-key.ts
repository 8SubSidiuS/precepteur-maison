import { z } from 'zod';

/** Pure local comparison. This module deliberately imports no provider, store or mission schema. */
export const PARENT_ANSWER_UNITS = ['', 'L', 'cL', 'mL', 'm', 'cm', 'mm', 'km', 'kg', 'g', '€', '%', 'h', 'min', 's'] as const;
type Fraction = { numerator: bigint; denominator: bigint };

const decimalPattern = '[+-]?(?:\\d+(?:[.,]\\d+)?|[.,]\\d+)';
const numberPattern = `${decimalPattern}(?:\\s*[/⁄]\\s*${decimalPattern})?`;
const numberOnly = new RegExp(`^${numberPattern}$`);
const numberWithUnit = new RegExp(`^(${numberPattern})\\s*([^0-9.,/⁄+*=<>−-]*)$`, 'u');

function normalizedNumber(raw: string): string {
  return raw.trim().replace(/\u2212/g, '-').replace(/[\u00a0\u202f]/g, ' ');
}

function decimal(value: string): Fraction {
  const [integer, fraction = ''] = value.replace(',', '.').split('.');
  const negative = integer.startsWith('-');
  const digits = integer.replace(/^[+-]/, '') || '0';
  return { numerator: BigInt(`${negative ? '-' : ''}${digits}${fraction}`), denominator: 10n ** BigInt(fraction.length) };
}

/** Exact rational arithmetic: neither floating-point tolerance nor inferred rounding. */
function parseNumber(raw: string): Fraction | null {
  if (raw.length > 80) return null;
  const value = normalizedNumber(raw);
  if (!numberOnly.test(value)) return null;
  const [left, right] = value.split(/\s*[/⁄]\s*/);
  const first = decimal(left);
  if (!right) return first;
  const second = decimal(right);
  if (second.numerator === 0n) return null;
  return { numerator: first.numerator * second.denominator, denominator: first.denominator * second.numerator };
}

const nonblank = z.string().max(240).refine(value => normalizeText(value).length > 0, 'Une réponse est nécessaire.');
export const parentAnswerRuleSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('self-check') }).strict(),
  z.object({
    kind: z.literal('number'),
    expected: z.string().max(80).refine(value => parseNumber(value) !== null, 'Saisissez un nombre ou une fraction simple, sans unité.'),
    unit: z.enum(PARENT_ANSWER_UNITS),
  }).strict(),
  z.object({ kind: z.literal('accepted-text'), answers: z.array(nonblank).min(1).max(10) }).strict(),
]);
export const parentAnswerKeySchema = z.object({ steps: z.array(parentAnswerRuleSchema).min(1).max(12) }).strict();
export type ParentAnswerRule = z.infer<typeof parentAnswerRuleSchema>;
export type ParentAnswerKey = z.infer<typeof parentAnswerKeySchema>;
export type ParentAnswerVerdict = { status: 'correct' | 'retry' | 'unrecognized' | 'manual'; feedback: string };

function normalizeText(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase('fr')
    .replace(/[’‘]/g, "'").trim().replace(/[.!?…]+$/u, '').trim().replace(/\s+/g, ' ');
}

const unitSymbols: Record<string, typeof PARENT_ANSWER_UNITS[number]> = Object.fromEntries(
  PARENT_ANSWER_UNITS.map(unit => [unit, unit]),
);
Object.assign(unitSymbols, { l: 'L', cl: 'cL', ml: 'mL' });
const unitAliases: Record<string, typeof PARENT_ANSWER_UNITS[number]> = {};
for (const [unit, aliases] of [
  ['L', ['litre', 'litres']], ['cL', ['centilitre', 'centilitres']],
  ['mL', ['millilitre', 'millilitres']], ['m', ['mètre', 'mètres']],
  ['cm', ['centimètre', 'centimètres']], ['mm', ['millimètre', 'millimètres']],
  ['km', ['kilomètre', 'kilomètres']], ['kg', ['kilogramme', 'kilogrammes']],
  ['g', ['gramme', 'grammes']], ['€', ['euro', 'euros']], ['%', ['pour cent']],
  ['h', ['heure', 'heures']], ['min', ['minute', 'minutes']], ['s', ['seconde', 'secondes']],
] as const) {
  for (const alias of aliases) unitAliases[normalizeText(alias)] = unit;
}

export function hasReviewedParentAnswerKey(mission: {
  sourceOrigin: string;
  parentPreparation?: { evaluation: string; answerKeyReviewedAt?: string };
}): boolean {
  return mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED'
    && mission.parentPreparation?.evaluation === 'parent-key'
    && z.string().datetime().safeParse(mission.parentPreparation.answerKeyReviewedAt).success;
}

/** Never interprets prose, executes expressions, infers units or reveals the stored answer. */
export function evaluateParentAnswer(rule: ParentAnswerRule, answer: string): ParentAnswerVerdict {
  if (!parentAnswerRuleSchema.safeParse(rule).success || rule.kind === 'self-check') {
    return { status: 'manual', feedback: 'Cette réponse se vérifie avec ton cours ou un adulte.' };
  }
  if (!answer.trim()) return { status: 'retry', feedback: 'Prends ton temps : écris une réponse pour essayer.' };
  if (answer.length > 1000) return { status: 'unrecognized', feedback: 'Je ne sais pas lire cette réponse. Elle peut être juste. Tu peux écrire seulement ton résultat ou le vérifier avec un adulte.' };
  if (rule.kind === 'accepted-text') {
    const matches = rule.answers.some(expected => normalizeText(expected) === normalizeText(answer));
    return matches
      ? { status: 'correct', feedback: 'Ta réponse correspond au corrigé vérifié.' }
      : { status: 'unrecognized', feedback: 'Ta réponse n’est pas dans la liste prévue. Elle peut être juste. Écris-la autrement ou montre-la à un adulte.' };
  }
  const match = numberWithUnit.exec(normalizedNumber(answer));
  const actual = match && parseNumber(match[1]);
  if (!match || !actual) return { status: 'unrecognized', feedback: 'Je ne sais pas lire cette réponse. Elle peut être juste. Écris seulement ton résultat et son unité, ou garde ton explication pour un adulte.' };
  const symbol = match[2].trim();
  const unitName = normalizeText(symbol);
  // SI prefix case is meaningful: mL is a millilitre, ML is a megalitre.
  const unit = Object.prototype.hasOwnProperty.call(unitSymbols, symbol) ? unitSymbols[symbol]
    : Object.prototype.hasOwnProperty.call(unitAliases, unitName) ? unitAliases[unitName] : undefined;
  if (unit === undefined) return { status: 'unrecognized', feedback: 'Je ne reconnais pas cette unité. Tu peux reprendre celle de la consigne ou vérifier avec un adulte.' };
  if (unit !== rule.unit) return {
    status: 'retry',
    feedback: !unit && rule.unit ? 'Ton résultat a besoin de l’unité demandée. Ajoute-la, puis réessaie.' : 'Regarde l’unité demandée dans la consigne. Vérifie ton résultat dans cette unité, puis réessaie.',
  };
  const expected = parseNumber(rule.expected)!;
  return actual.numerator * expected.denominator === expected.numerator * actual.denominator
    ? { status: 'correct', feedback: 'Ta réponse correspond au corrigé vérifié.' }
    : { status: 'retry', feedback: 'Ce résultat ne correspond pas encore au corrigé vérifié. Tu peux reprendre une étape avec un indice, à ton rythme.' };
}
