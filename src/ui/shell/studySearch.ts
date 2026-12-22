import { searchable } from '@/ui/outils/searchTerms';

/** « Ex. 4 p. 52 » et « exercice 4 page 52 » désignent la même consigne. */
export function studySearch(text: string) {
  return searchable(text).replace(/\b(?:ex|exo|exercice)\s*(?=\d)/gu, 'exercice ').replace(/\bp(?:age)?\s*(?=\d)/gu, 'page ');
}

/** On peut chercher « je veux réviser les plantes » ou juste « plantes ».
 * Les références chiffrées et les titres courts restent utilisables. */
export function studyTerms(query: string) {
  const tokens = studySearch(query).split(' ').filter(Boolean);
  const words = tokens.filter(word => !/^(?:a|l|le|la|les|d|de|du|des|un|une|mon|ma|mes|pour|en|sur|je|veux|faire|voir|revoir|lire|reviser|apprendre|reprendre|chercher|retrouver)$/u.test(word));
  const terms: string[] = [];
  for (const word of words.length ? words : tokens) {
    // Ne pas confondre « ex. 5 p. 4 » avec « ex. 4 p. 52 ».
    const last = terms.at(-1);
    if ((last === 'exercice' || last === 'page') && /^\d+$/u.test(word)) {
      terms[terms.length - 1] = ' ' + last + ' ' + word + ' ';
    } else {
      terms.push(/^(?:devoirs|lecons|exercices|controles)$/u.test(word) ? word.slice(0, -1) : word);
    }
  }
  return terms;
}

export function matchesStudy(text: string, terms: string[]) {
  const title = ' ' + studySearch(text) + ' ';
  return terms.every(term => title.includes(term));
}
