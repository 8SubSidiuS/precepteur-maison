/**
 * De la forme conjuguée au verbe : « mangeais » → manger, « suis » → être ou suivre.
 * C'est le mot que l'enfant a sous les yeux dans son texte. On lui rend le verbe, jamais le temps ni la personne :
 * les retrouver est justement son exercice.
 */

import { FREQUENT_VERBS } from './groupe3';
import { conjugateAll, knownInfinitives, resolveVerb } from './moteur';
import { stripAccents } from './utils';

const SUBJECT = /^(?:j'|(?:je|tu|il|elle|on|nous|vous|ils|elles|ca|cela|qui)\s+)(?:(?:me|te|se|nous|vous|ne)\s+|[mtsn]')*/;

let index: Map<string, Set<string>> | null = null;

/** Construit une seule fois, à la première forme demandée. */
function forms(): Map<string, Set<string>> {
  if (index) return index;
  index = new Map();
  const add = (form: string, infinitive: string) => {
    const key = stripAccents(form.toLowerCase());
    const verbs = index!.get(key);
    if (verbs) verbs.add(infinitive);
    else index!.set(key, new Set([infinitive]));
  };
  for (const infinitive of knownInfinitives()) {
    const result = resolveVerb(infinitive);
    if (!result.ok) continue;
    for (const table of conjugateAll(result.verb)) {
      for (const row of table.rows) if (!row.missing) for (const form of row.accepted) add(form, infinitive);
    }
    for (const agreement of ['', 'e', 's', 'es']) add(result.verb.participle + agreement, infinitive);
  }
  return index;
}

const rank = new Map(FREQUENT_VERBS.map((verb, i) => [verb, i]));
const byFrequency = (a: string, b: string) => (rank.get(a) ?? 9999) - (rank.get(b) ?? 9999) || a.localeCompare(b, 'fr');

/** Les verbes d'où peut venir cette forme, les plus courants d'abord. Le pronom est facultatif : « je mange » ou « mange ». */
export function verbsFromForm(input: string, limit = 3): string[] {
  const typed = stripAccents(input.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[.!?]+\s*$/u, '').replace(/\s+/g, ' ').trim());
  const bare = typed.replace(SUBJECT, '');
  const found = forms().get(typed) ?? forms().get(bare);
  return found ? [...found].sort(byFrequency).slice(0, limit) : [];
}
