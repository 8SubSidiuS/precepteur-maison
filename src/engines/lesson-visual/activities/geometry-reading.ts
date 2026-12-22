import { angleBetween, distanceMm, formatDeg, formatLength, roundDeg, roundMm } from '@/engines/geometry/measure';
import type { ActivityOf, Workshop } from './schema';
import { withinTolerance } from './measurement';

type Geometry = ActivityOf<'geometry'>;
type Target = Geometry['lengths'][number] | Geometry['angles'][number];
type Key = { prompt: string; value: number; unit: string; tolerance: number };

const same = (a: Target, b: Target) => a.length === b.length &&
  (a.every((p, i) => p === b[i]) || a.every((p, i) => p === b[b.length - i - 1]));

// Only direct readings of a single named object. A calculation that uses EF
// (a sum, a scale drawing, the perimeter of EFK…) need not equal its length.
const opening = /^(?:mesure(?:r|z)?|lis|lire|combien mesure|quelle est (?:la )?(?:mesure|longueur)(?: de| du)?|donne la mesure de) /iu;
const suffix = /(?: (?:avec (?:la règle|le rapporteur)|au rapporteur|à la règle|au degré près|au millimètre près))?(?: \(?en (?:cm|mm|dm|m|centimètres?|millimètres?|degrés?|°)\)?)?\s*[?.!]?$/iu;
const genericReading = /^(?:quelle (?:est la |est ta )?mesure|combien (?:mesure-t-il|mesure-t-elle|trouves-tu)|(?:donne|écris|indique) (?:ta |la )?(?:mesure|réponse))$/iu;
const clean = (text: string) => text.normalize('NFC').replace(/'/gu, '’').replace(/\s+/gu, ' ').trim().replace(suffix, '');

export function directTarget(text: string): Target | undefined {
  const request = clean(text);
  if (!opening.test(request)) return;
  const object = request.replace(opening, '');
  const match = /((?:[A-Z]\d?){2,3})\]?$/u.exec(object);
  if (!match) return;
  const prefix = object.slice(0, match.index).trim();
  const names = match[1].match(/[A-Z]\d?/gu)!;
  if (names.length === 2 && /^(?:(?:la )?longueur(?: de| du)? ?)?(?:(?:le )?segment ?)?\[?$/iu.test(prefix)) {
    return [names[0], names[1]];
  }
  if (names.length === 3 && /^(?:(?:l’ouverture de )?(?:l’)?angle|∠)$/iu.test(prefix)) {
    return [names[0], names[1], names[2]];
  }
}

function unitName(text: string) {
  return text.trim().toLowerCase().replace(/^degrés?$/u, '°').replace(/^centimètres?$/u, 'cm').replace(/^millimètres?$/u, 'mm');
}

const lengthFactors = new Map([['mm', 10], ['cm', 1], ['dm', 0.1], ['m', 0.01]]);

function withoutTarget(a: Geometry, target: Target) {
  const lengths = a.lengths.filter(pair => !same(pair, target));
  const angles = a.angles.filter(triple => !same(triple, target));
  return lengths.length === a.lengths.length && angles.length === a.angles.length ? a : { ...a, lengths, angles };
}

export function inspectMeasurement({ activity: a, instruction, response }: Workshop, written?: Key) {
  if (a.type !== 'geometry' || a.move || a.construction) return;
  const key = written ?? (response?.type === 'number' ? response : undefined);
  // A worksheet may carry the answer outside the drawing. A demonstration
  // ("Lis…", "Observe…") with no question must keep its printed measurements.
  if (!key && (response || !/^mesure(?:r|z)? /iu.test(instruction))) return;
  const requested = directTarget(instruction);
  const asked = key && directTarget(key.prompt);
  if (written && !asked) return;
  if (!written && requested && asked && !same(requested, asked)) {
    return { error: 'La consigne demande ' + requested.join('') + ' et la question demande ' + asked.join('') + '. Choisir une seule mesure.' };
  }
  const names = asked ?? requested;
  if (!names || (key && !asked && !genericReading.test(clean(key.prompt)))) return;
  const points = names.map(name => a.points.find(p => p.name === name));
  const missing = names.filter((_, i) => !points[i]);
  if (missing.length) return { error: 'Point absent de la figure : ' + missing.join(', ') + '. Vérifier les noms et les coordonnées.' };
  const [first, second, third] = points;
  if (!first || !second || new Set(names).size !== names.length) return { error: 'Choisir des points distincts à mesurer.' };
  const target = names.join('');
  const angle = third && angleBetween(first, second, third);
  if (angle === null) return { error: 'Les points sont trop proches pour mesurer cet angle.' };
  const value = angle === undefined ? distanceMm(first, second) : roundDeg(angle);
  const reading = third ? formatDeg(value) : formatLength(value);
  const description = third ? 'L’angle ' + target + ' (sommet ' + second.name + ') mesure ' : 'Le segment [' + target + '] mesure ';
  if (key) {
    const promptUnit = key.prompt.match(/\ben (cm|mm|dm|m|centimètres?|millimètres?|degrés?|°)(?!\p{L})/iu)?.[1];
    const unit = unitName(key.unit || promptUnit || (third ? '°' : 'cm'));
    const factor = third ? (unit === '°' ? 1 : undefined) : lengthFactors.get(unit);
    if (!factor || (!written && promptUnit && unitName(promptUnit) !== unit)) {
      return { error: description + reading + '. Vérifier l’unité de la question et celle du corrigé.' };
    }
    const expected = value * factor;
    // The device reading must be accepted. A broad tolerance must not validate a wrong key.
    const roundedKey = third ? roundDeg(key.value) : roundMm(key.value / factor);
    if (roundedKey !== value || !withinTolerance(expected, key)) {
      const converted = factor === 1 ? '' : ' (' + Number(expected.toFixed(5)).toLocaleString('fr') + ' ' + unit + ')';
      return { error: description + reading + converted + '. Vérifier ' +
        (written ? 'la réponse attendue dans le devoir.' : 'response.value et response.tolerance pour accepter la lecture de l’instrument.') };
    }
  }
  const initial = withoutTarget(a, names);
  const solved = names.length === 2 ? { ...initial, lengths: [...initial.lengths, names] }
    : { ...initial, angles: [...initial.angles, names] };
  return {
    initial, solved, names,
    check: { target, ...(third && { vertex: second.name }), reading, hidden: initial !== a },
  };
}

export function studentActivity(visual: Workshop) {
  return inspectMeasurement(visual)?.initial ?? visual.activity;
}
