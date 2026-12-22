import type { ActivityOf, WorkshopResponse } from './schema';
import { withinTolerance } from './measurement';

type Simulation = ActivityOf<'simulation'>;
type Key = Extract<WorkshopResponse, { type: 'number' }>;
const formatter = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 12, useGrouping: false });
export const gearNumber = (n: number) => formatter.format(n);
export const turnsLabel = (n: number) => gearNumber(n) + (n < 2 ? ' tour' : ' tours');

// Only show teeth when both wheels fit the drawing at the same tooth pitch.
// Prefer a diagram with about 36 teeth in total so the teeth remain countable.
export function gearTeeth(factor: number) {
  let best: { driver: number; driven: number } | undefined;
  for (let driver = 8; driver <= 48; driver++) {
    const driven = Math.round(driver * factor);
    if (driven < 8 || driven > 48 || driven / driver !== factor) continue;
    if (!best || Math.abs(driver + driven - 36) < Math.abs(best.driver + best.driven - 36)) best = { driver, driven };
  }
  return best ?? null;
}

// A quarter turn of wheel 1 may be a whole turn of wheel 2. Interpolate
// short moves to show it. Skip long jumps instead of spinning rapidly.
export function gearDuration(from: number, to: number, factor: number) {
  const turns = Math.abs(to - from) / Math.min(1, factor);
  return turns === 0 || turns > 2 ? 0 : Math.max(0.18, turns * 0.45);
}

export function gearReading(a: Simulation, input: number) {
  const factor = a.factor ?? 2;
  const teeth = gearTeeth(factor);
  const output = teeth ? input * teeth.driver / teeth.driven : input / factor;
  const calculation = gearNumber(input) + (teeth ? ' × ' + teeth.driver + ' ÷ ' + teeth.driven : ' ÷ ' + gearNumber(factor));
  const exact = withinTolerance(Number(gearNumber(output).replace(',', '.')), { value: output, tolerance: 0 });
  return { input, output, factor, teeth, direction: 'opposite' as const,
    calculation: calculation + (exact ? ' = ' : ' ≈ ') + turnsLabel(output) };
}

// These are direct questions about wheel 2. A sum, the reverse calculation,
// elapsed time or a question about the direction needs its own answer.
const driver = '(?:la (?:première|1re|1ère)(?: roue)?|la roue (?:1|motrice|qui pousse|de gauche))';
const driven = '(?:la (?:deuxième|seconde|2e|2ème)(?: roue)?|la roue (?:2|entraînée|de droite))';
const given = '(?:quand|lorsque|si) ' + driver + ' (?:fait|effectue|réalise) (un|[0-9]+(?:[.,][0-9]+)?) tours?';
const ask = 'combien de tours (?:fait|effectue|réalise) ' + driven;
const direct = new RegExp('^(?:' + ask + ',? ' + given + '|' + given + '[,.]? ' + ask + ')$', 'u');
const twoSentences = new RegExp('^' + driver + ' (?:fait|effectue) (un|[0-9]+(?:[.,][0-9]+)?) tours?[.,] (?:' +
  ask + '|combien (?:de tours )?pour ' + driven + ')$', 'u');

export function gearQuestion(prompt: string) {
  const text = prompt.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/\s*[.!?]$/u, '');
  const match = direct.exec(text) ?? twoSentences.exec(text);
  if (!match) return;
  const n = match[1] ?? match[2];
  return n === 'un' ? 1 : Number(n.replace(',', '.'));
}

// The question can be the instruction itself, followed by a generic input label.
export function gearPrompt(instruction: string, response?: WorkshopResponse) {
  if (response?.type !== 'number') return instruction;
  const generic = /^(?:ta réponse|réponse|(?:quel est )?le nombre de tours|nombre de tours|combien de tours)\s*[?!.]?$/iu;
  return generic.test(response.prompt.trim()) ? instruction : response.prompt;
}

export function gearInputIssue(input: number) {
  if (input < 0 || input > 20 || !Number.isInteger(4 * input)) {
    return 'Choisir de 0 à 20 tours pour la première roue, par pas de 0,25 tour comme sur le curseur.';
  }
}

export function inspectGear(a: Simulation, key: Key) {
  const input = gearQuestion(key.prompt);
  if (input === undefined) return;
  const issue = gearInputIssue(input);
  if (issue) return { error: issue };
  const { output, calculation } = gearReading(a, input);
  const explanation = 'Roue 2 · ' + calculation + '. ';
  const distanceToNextTick = 0.25 / (a.factor ?? 2);
  const error = key.unit && !/^tours?$/iu.test(key.unit)
    ? explanation + 'Utiliser tour ou tours comme unité.'
    : !withinTolerance(output, key) ? explanation + 'Corriger la réponse attendue.'
    : key.tolerance + Math.abs(output - key.value) >= distanceToNextTick
      ? explanation + 'La tolérance accepterait aussi un autre réglage. La réduire ou utiliser zéro pour une réponse exacte.'
    : undefined;
  return { output, calculation, error };
}

// An old key may still contain the reciprocal ratio. Do not write to the lesson.
export function gearResponse(a: Simulation, prompt: string, response?: WorkshopResponse) {
  if (response?.type !== 'number') return response;
  const check = inspectGear(a, { ...response, prompt });
  if (!check?.error || check.output === undefined) return response;
  const value = Number(gearNumber(check.output).replace(',', '.'));
  return { ...response, value, tolerance: 0, unit: response.unit ? (value < 2 ? 'tour' : 'tours') : '' };
}
