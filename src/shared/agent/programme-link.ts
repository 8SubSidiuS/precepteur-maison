import sections from '@/server/agent/programmes/index.json';
import sources from '../../../scripts/programmes/sources-2026-2027.json';
import type { ProgrammeReference } from './programme';

export function programmeLink(reference: ProgrammeReference) {
  if (['lsf-c3', 'lsf-c4'].includes(reference.section))
    return 'https://www.legifrance.gouv.fr/loda/id/LEGITEXT000035436160';
  const selected = sections[reference.section as keyof typeof sections];
  const source = selected && sources[selected.source as keyof typeof sources];
  return source && reference.page ? source.url + '#page=' + reference.page : undefined;
}
