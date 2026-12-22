import { mapReadings, symbolNames } from '@/engines/lesson-visual/activities/map-reading';
import { mapSymbol, type StudyMap } from '@/engines/lesson-visual/activities/schema';
import { documentsForInstruction } from '@/shared/agent/support-references';
import { studyDocumentHeading, type StudySupport } from '@/shared/agent/study-support';

export const normalizeMapLabel = (s: string) => s.normalize('NFC').trim().replace(/\s+/gu, ' ').replaceAll("'", '’').toLocaleLowerCase('fr');
const names = new Intl.ListFormat('fr');
const shapes = mapSymbol.options.map(symbol => ({ symbol, name: normalizeMapLabel(symbolNames[symbol]) }));
const direction = /^(quelle ville|quel lieu|quel point|quel repère|quelles villes|quels lieux|quels points|quels repères|laquelle|lequel|lesquelles|lesquels) (?:est|sont|se trouve(?:nt)?|se situe(?:nt)?) (?:le|la|les) plus (?:au |à l’)(nord|sud|est|ouest)$/u;
const byShape = /^(quelle ville|quel lieu|quel point|quel repère|quelles villes|quels lieux|quels points|quels repères) (?:est|sont) (?:marqué|indiqué|représenté|signalé)e?s? par (?:un|le|des|les) (\p{L}+)$/u;
const subset = /^parmi les (?:villes|lieux|points|repères) (?:marqué|indiqué|représenté|signalé)e?s? par (?:un|le|des|les) (\p{L}+),? (.+)$/u;
const legend = /^que (?:représente|signifie|indique|symbolise) (?:le|un) (\p{L}+)$/u;
const arrow = /^(?:quel (?:moyen de )?transport|que) (?:indique|représente|montre|symbolise) la flèche (.+)$/u;

function routeMatches(route: string, from: string, to: string) {
  const x = normalizeMapLabel(from), y = normalizeMapLabel(to);
  return route === x + ' → ' + y || ['de ', 'd’'].some(prefix =>
    route === prefix + x + ' vers ' + y || route === prefix + x + ' à ' + y);
}

function readRoute(map: StudyMap, route: string) {
  const flows = map.flows ?? [];
  const number = /^(?:n° ?|numéro )?(\d+)$/u.exec(route);
  const links = flows.filter((f, index) => number ? index + 1 === Number(number[1]) : routeMatches(route, f.from, f.to));
  const matches = [...new Set(links.map(f => f.meaning))];
  if (matches.length === 1) return { matches };
  if (matches.length > 1) return { matches, problem: 'Plusieurs trajets correspondent. Préciser le numéro de la flèche.' };
  const reverse = flows.find(f => routeMatches(route, f.to, f.from));
  if (reverse) return { matches, problem: 'La flèche va dans l’autre sens (« ' + reverse.from + ' vers ' + reverse.to + ' »). Vérifier le départ et l’arrivée.' };
  // Do not guess at a route described by a landmark, a colour or several clauses.
  if (number || map.places.some(p => map.places.some(q => routeMatches(route, p.label, q.label)))) {
    return { matches, problem: 'Cette flèche ne figure pas sur la carte. Vérifier son numéro ou ses deux extrémités.' };
  }
}

/** Lecture locale commune au brouillon et au devoir. Restrict inference to one map and one explicit question. */
export function readMapQuestion(instruction: string, support?: StudySupport) {
  if (!support) return;
  const maps = documentsForInstruction(instruction, support).filter(d => d.content.type === 'map');
  const [doc] = maps;
  if (maps.length !== 1 || doc.content.type !== 'map') return;
  const map = doc.content;
  const heading = studyDocumentHeading(doc);
  const document = doc === support ? 'primary' : 'companion';
  function result(kind: 'flow' | 'places' | 'legend', matches: string[], problem?: string) {
    return { reading: { document, heading, kind, matches }, message: problem && '« ' + heading + ' » ' + problem };
  }
  const prompt = normalizeMapLabel(instruction).replace(/ ?\?$/u, '')
    .replace(/^(?:sur (?:la|cette) carte|(?:d’après|selon) la légende)(?: du document [a-z0-9]+)?,? /u, '');
  const flow = arrow.exec(prompt);
  if (flow) {
    const route = readRoute(map, flow[1]);
    return route && result('flow', route.matches, route.problem);
  }

  const meaning = legend.exec(prompt);
  const group = subset.exec(prompt);
  const extreme = direction.exec(group?.[2] ?? prompt);
  const symbolQuestion = byShape.exec(prompt);
  const question = extreme ?? symbolQuestion;
  if (!meaning && !question) return;
  if (extreme && !group && /^l/u.test(extreme[1])) return;
  const requested = meaning?.[1] ?? symbolQuestion?.[2] ?? group?.[1];
  const shape = shapes.find(s => requested === s.name || requested === s.name + 's');
  if (requested && !shape) return;
  // Unthemed pins look round by default but carry no category.
  if (!meaning && !map.legend && shape?.symbol === 'circle') return;
  if (meaning && shape) {
    const value = map.legend?.[shape.symbol];
    return value ? result('legend', [value]) : result('legend', [], 'La légende ne définit pas le ' + shape.name + '. Vérifier le symbole ou le document cité.');
  }
  if (!question) return;
  let matches = map.places.filter(p => !shape || p.symbol === shape.symbol).map(p => p.label);
  if (shape && !matches.length) return result('places', [], 'Aucun lieu ne porte de ' + shape.name + '. Vérifier les symboles de la carte.');
  if (extreme) {
    const side = extreme[2];
    const { north_to_south, west_to_east } = mapReadings(map);
    const order = side === 'nord' || side === 'sud' ? north_to_south : west_to_east;
    const groups = order.map(row => row.filter(label => matches.includes(label))).filter(row => row.length);
    matches = side === 'sud' || side === 'est' ? groups[groups.length - 1] : groups[0];
  }
  const singular = /^(?:quelle ville|quel |laquelle|lequel)/u.test(question[1]);
  return result('places', matches, singular && matches.length > 1
    ? names.format(matches) + ' correspondent à la question. Utiliser le pluriel ou ajouter un critère.' : undefined);
}
