import type { StudySupport } from '@/shared/agent/study-support';
import { readMapQuestion, normalizeMapLabel as normalize } from '@/shared/agent/map-question';
export { readMapQuestion };

export function reviewMapAnswers(path: string, instruction: string, support: StudySupport | undefined, answers: string[], short?: string, synonyms: string[] = []) {
  const full = readMapQuestion(instruction, support);
  if (!support || !full || full.message || full.reading.matches.length !== 1) return [];
  const { document, kind, matches: [expected] } = full.reading;
  const map = (document === 'primary' ? support : support.companion)?.content;
  if (map?.type !== 'map') return [];
  const reduced = short && readMapQuestion(short, support);
  const findings = [];
  if (reduced && !reduced.message && reduced.reading.matches.length === 1 && normalize(reduced.reading.matches[0]) !== normalize(expected)) {
    findings.push({ path: path + '.instruction_short', medium: 'map', message: 'La consigne courte mène à « ' + reduced.reading.matches[0] + ' » et la consigne complète à « ' + expected + ' ». Vérifier le critère et le document.' });
  }
  const values = kind === 'places' ? map.places.map(p => p.label)
    : kind === 'flow' ? (map.flows ?? []).map(f => f.meaning) : Object.values(map.legend ?? {});
  const wrong = (a: string) => normalize(a) !== normalize(expected) && values.some(v => v && normalize(v) === normalize(a));
  for (const [field, entries] of [[short === undefined ? '.fog_answer' : '.answer_forms', answers], ['.answer_synonyms', synonyms]] as const) {
    const value = entries.find(wrong);
    if (value) findings.push({ path: path + field, medium: 'map',
      message: 'La carte indique « ' + expected + ' ». Vérifier « ' + value + ' » dans les réponses acceptées.' });
  }
  return findings;
}
