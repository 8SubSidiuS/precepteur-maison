import { DRAWERS, TOOLS, toolFitsGrade, type ToolMeta } from './registry';
import { searchable } from './searchTerms';

// Les enfants cherchent souvent le geste ou l’objet avant de connaître le nom de l’outil.
const synonyms: Record<ToolMeta['id'], string> = {
  operations: 'calcul calculer calculatrice compter additionner addition ajouter plus soustraire soustraction moins enlever multiplier multiplication diviser division poser posée retenue quotient reste opérations posées euros argent monnaie somme différence nombres virgule',
  tables: 'réviser apprendre fois multiplier multiplication multiplicateur produit double pythagore cache cache',
  conversions: 'convertir conversion mesurer unités longueurs mètres kilomètres centimètres masses poids grammes kilos litres contenances volumes cubes aires surfaces hectares durées heures minutes secondes horloge temps problèmes résoudre km hm dam cm mm kg mg ml cl',
  geometrie: 'dessiner tracer mesurer figure angle droite segment cercle triangle carré rectangle losange perpendiculaire parallèle règle équerre compas rapporteur',
  fractions: 'partager parts partage moitié demi tiers quart quarts disques gâteau pizza numérateur dénominateur comparer simplifier égales quantité',
  droite: 'ranger encadrer comparer nombres décimaux virgule abscisse centièmes dixièmes graduations graduée',
  lecteur: 'lire lecture relire texte phrases syllabes lettres règle dyslexie',
  conjugaison: 'conjuguer verbes présent passé composé simple futur imparfait impératif conditionnel terminaisons infinitif temps grammaire',
  anglais: 'écouter prononcer prononciation anglais english mots vocabulaire langue',
  globe: 'carte terre monde planisphère continents océans mers pays latitude longitude équateur frontières',
  micro: 'inventer invention fabriquer créer outil',
};

/** Les mots qui entourent une recherche d'enfant (« comment je fais une division », « aide-moi pour ma table »). */
const FILLER = /^(?:un|une|les?|la|des?|du|mon|ma|mes|je|j|tu|on|veux|veut|dois|peux|peut|faire|fais|fait|voir|sur|en|au|aux|et|a|l|d|c|s|est|ce|que|qu|qui|avec|pour|dans|comment|quoi|moi|aide|aider|besoin|comprends|comprendre|pas|chercher|cherche|ouvrir|trouver|retrouver)$/u;

export function meaningfulWords(terms: string[]) {
  const words = terms.filter(term => !FILLER.test(term));
  return words.length ? words : terms;
}

/** Une lettre en trop, en moins, changée ou deux lettres échangées : « tabel », « conjugaisson », « fration ». */
export function oneSlipApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  if (a.slice(start + 1) === b.slice(start + 1) || a.slice(start) === b.slice(start + 1) || a.slice(start + 1) === b.slice(start)) return true;
  return a[start] === b[start + 1] && a[start + 1] === b[start] && a.slice(start + 2) === b.slice(start + 2);
}

/** Même mot, commencé (« conju ») ou accordé (« divisions »). */
const sameWord = (word: string, token: string) =>
  word === token || (word.length >= 2 && token.startsWith(word)) || (token.length >= 4 && (word === `${token}s` || word === `${token}x`));

interface Entry { tool: ToolMeta; title: string[]; hints: string[]; text: string[] }
const entries: Entry[] = TOOLS.map((tool) => ({
  tool,
  title: searchable(tool.title).split(' '),
  hints: searchable(`${DRAWERS.find((drawer) => drawer.id === tool.drawer)?.label ?? ''} ${synonyms[tool.id]}`).split(' '),
  text: searchable([...Object.values(tool.description), ...Object.values(tool.lead)].join(' ')).split(' '),
}));

function score(entry: Entry, word: string, typo: boolean): number {
  const matches = (tokens: string[]) => tokens.some((token) => typo
    ? word.length >= 5 && token.length >= 5 && word[0] === token[0] && (oneSlipApart(word, token) || oneSlipApart(word, token.replace(/[sx]$/u, '')))
    : sameWord(word, token));
  if (matches(entry.title)) return 3;
  if (matches(entry.hints)) return 2;
  return !typo && word.length >= 4 && matches(entry.text) ? 1 : 0;
}

/** Les outils qui répondent à tous les mots, le plus proche d'abord. Une faute de frappe ne compte que si rien d'autre ne va. */
export function findTools(words: string[], grade: string | null | undefined, age: number | null): ToolMeta[] {
  // « table de 7 » : le nombre ne change pas l'outil.
  const asked = words.some((word) => /\p{L}/u.test(word)) ? words.filter((word) => !/^\d+$/u.test(word)) : words;
  if (!asked.length) return [];
  const available = entries.filter((entry) => toolFitsGrade(entry.tool, grade, age));
  for (const typo of [false, true]) {
    const found = available
      .map((entry) => ({ tool: entry.tool, scores: asked.map((word) => score(entry, word, false) || (typo ? score(entry, word, true) : 0)) }))
      .filter(({ scores }) => scores.every(Boolean))
      .map(({ tool, scores }) => ({ tool, total: scores.reduce((sum, value) => sum + value, 0) }))
      .sort((a, b) => b.total - a.total);
    if (found.length) return found.map(({ tool }) => tool);
  }
  return [];
}

/** L'outil qui existe déjà pour une idée racontée en une phrase (« un outil pour réviser mes tables »). */
export function toolForIdea(idea: string, grade: string | null | undefined, age: number | null): ToolMeta | null {
  const words = meaningfulWords(searchable(idea).split(' ')).filter((word) => word.length >= 4);
  let best: { tool: ToolMeta; total: number } | null = null;
  for (const entry of entries) {
    if (entry.tool.id === 'micro' || !toolFitsGrade(entry.tool, grade, age)) continue;
    const total = words.reduce((sum, word) => sum + Math.max(0, score(entry, word, false) - 1), 0);
    if (total > (best?.total ?? 0)) best = { tool: entry.tool, total };
  }
  return best?.tool ?? null;
}
