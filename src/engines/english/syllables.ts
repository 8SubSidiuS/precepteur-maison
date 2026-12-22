/**
 * Découpage « visuel » des mots anglais en syllabes, pour aider à les lire et à les répéter.
 *
 * C'est APPROXIMATIF, et l'écran doit le dire : l'anglais n'a pas de règle simple (« lemon » se coupe
 * « lem-on », « tiger » se coupe « ti-ger »). Le moteur combine, dans cet ordre :
 * - un dictionnaire de mots que les règles coupent mal (voyelle brève devant une consonne seule : « lem-on », « ov-en », « bod-y » ; mots dont la coupe
 *   contredit la prononciation : « I-ta-ly »), voir `syllables-lexique.ts` ;
 * - les formes dérivées d'un mot de base connu : « visiting », « finished », « teacher », « helpless », « quickly », « careful », « studies ». La coupe suit le mot
 *   de base (« vis-it-ing », « fin-ished », « teach-er ») et non la prononciation seule (« tea-cher ») ;
 * - les mots composés de deux mots connus : « base-ball », « fire-works », « hair-dress-er » (le « e » muet du milieu ne fait pas une syllabe) ;
 * - des règles pour les autres : un groupe de voyelles = une syllabe, le « e » muet final et les terminaisons « -es », « -ed » muettes
 *   ne comptent pas, mais « -ble », « -ple », « -tle »… forment une syllabe ; une consonne seule ouvre la syllabe
 *   suivante (« ti-ger »), une consonne double se coupe en deux (« rab-bit »), « ch », « sh », « th », « ck »
 *   ferment la syllabe d'avant (« fish-ing ») ; « ng » devant une voyelle se coupe (« fin-ger », « an-gry ») ; « s » + consonne reste avec la syllabe d'après
 *   quand trois consonnes se suivent (« ham-ster », « in-stead ») ; deux voyelles qui ne forment pas un son se séparent (« ra-di-o », « sta-di-um ») ;
 *   « -less », « -ness », « -ment », « -ful », « -ship », « -hood », « -ish » sont des syllabes à part (« help-less »).
 * - « -ing » (le présent en cours : « reading », « cooking ») fait toujours sa propre syllabe, et la consonne du radical reste avec lui
 *   (« cook-ing », « mak-ing ») ; une consonne doublée par la règle du radical se coupe (« run-ning », « sit-ting »).
 * Il ne dit rien de l'accent tonique ni de la prononciation. Les syllabes rendues recollent exactement le mot écrit.
 */

import { hyphenationPoints } from './hyphenation-en';
import { DICTIONARY_SOURCE, STEMS_SOURCE } from './syllables-lexique';

/**
 * Mots courants, déjà coupés (clé en minuscules). Une `Map` et non un objet : « constructor » ou « toString », dans un
 * texte collé, retrouveraient sinon les propriétés héritées d'`Object` au lieu de n'être « pas dans le dictionnaire ».
 */
const DICTIONARY: ReadonlyMap<string, string> = new Map(
  DICTIONARY_SOURCE.trim()
    .split(/\s+/)
    .map((entry): [string, string] => [entry.replace(/-/g, '').toLowerCase(), entry])
);

/** Mots de base dont on reconnaît les dérivés et les composés. */
const STEMS: ReadonlySet<string> = new Set(STEMS_SOURCE.trim().split(/\s+/));

/** Vrai si le mot est dans le dictionnaire ou dans la liste des mots de base. */
export function isKnownEnglishWord(word: string): boolean {
  const lower = word.toLowerCase();
  return DICTIONARY.has(lower) || STEMS.has(lower);
}

/** Les voyelles, accentuées comprises : les mots empruntés au français (« café », « résumé ») se coupent comme les autres. */
const VOWELS = new Set('aeiouyàâäéèêëîïôöùûüÿœæ'.split(''));
/** Groupes de lettres qui forment un seul son consonne : ils ne se coupent pas et ferment la syllabe d'avant. */
const DIGRAPHS = ['tch', 'ch', 'sh', 'th', 'ph', 'wh', 'ck', 'ng', 'gh', 'qu'];
const CLOSING_DIGRAPHS = new Set(['tch', 'ch', 'sh', 'th', 'ck', 'ng', 'x']);
const ONSET_FIRST = new Set(['b', 'c', 'd', 'f', 'g', 'p', 't', 'k', 'z', 'w']);
const ONSET_SECOND = new Set(['l', 'r']);
/** Deux voyelles qui s'écrivent ensemble pour un seul son : « boat », « tree », « rain », « boy », « blue ». Toute autre paire (« io », « ia », « eo ») se sépare. */
const VOWEL_PAIRS = new Set(['ai', 'ay', 'au', 'aw', 'ea', 'ee', 'ei', 'eu', 'ew', 'ey', 'ie', 'oa', 'oe', 'oi', 'oo', 'ou', 'ow', 'oy', 'ue', 'ui', 'uy']);
/** Devant ces consonnes, « ia », « io », « iu » ne forment qu'un son (« na-tion », « spe-cial », « Aus-tra-lia », « mil-lion ») ; après les autres, on les sépare (« ra-di-o »). */
const GLIDE_BEFORE_I = new Set(['t', 's', 'c', 'x', 'g', 'l', 'n', 'h']);

interface Unit {
  s: number;
  e: number;
  v: boolean;
  t: string;
}

function isVowelAt(w: string, i: number): boolean {
  const c = w[i];
  if (c === undefined) return false;
  if (c === 'y') return i > 0 || !VOWELS.has(w[1] ?? '#');
  return VOWELS.has(c);
}

/**
 * Coupe un groupe de voyelles qui ne forme pas un seul son : « io » dans « radio » (ra-di-o), « iu » dans « stadium », « ia » dans « idea » (i-de-a),
 * « y » suivi d'une voyelle dans « player » (play-er). Renvoie les morceaux, chacun étant un noyau de syllabe.
 */
function splitVowelGroup(w: string, from: number, to: number): Array<[number, number]> {
  const group = w.slice(from, to);
  if (group.length < 2) return [[from, to]];
  const parts: Array<[number, number]> = [];
  let start = from;
  for (let i = from + 1; i < to; i += 1) {
    const pair = w.slice(i - 1, i + 1);
    const before = w[from - 1] ?? '';
    // « y » suivi d'une voyelle : « play-er », « roy-al », « buy-er » (pas « ey » : « be-yond »).
    const yThenVowel = w[i - 1] === 'y' && i - 1 > from && 'aou'.includes(w[i - 2]) && w[i] !== 'y';
    const hiatus =
      yThenVowel ||
      (!VOWEL_PAIRS.has(pair) &&
        /^(?:ia|io|iu|eo|ua|uo|ae|ao|ii|aa)$/u.test(pair) &&
        !(i - 1 === from && GLIDE_BEFORE_I.has(before) && /^(?:ia|io|iu)$/u.test(pair)) &&
        // « pigeon », « surgeon », « luncheon » : « eo » derrière g ou ch ne fait qu'un son.
        !(pair === 'eo' && i - 1 === from && (before === 'g' || before === 'h')));
    if (hiatus) {
      parts.push([start, i]);
      start = i;
    }
  }
  parts.push([start, to]);
  return parts;
}

function toUnits(w: string): Unit[] {
  const units: Unit[] = [];
  let i = 0;
  while (i < w.length) {
    if (isVowelAt(w, i)) {
      let j = i + 1;
      while (j < w.length && isVowelAt(w, j)) j += 1;
      // « ow », « aw », « ew » : le w appartient à la voyelle quand aucune voyelle ne le suit,
      // ou quand il précède « er » / « el » (« flow-er », « vow-el »).
      if (w[j] === 'w' && w[j + 1] !== 'r' && (!isVowelAt(w, j + 1) || /^e[rl]/.test(w.slice(j + 1)))) j += 1;
      // Une voyelle muette à la fin de « tongue », « league », « unique » : « ue » après g ou q ne fait pas de syllabe.
      if (j === w.length && w.slice(i, j) === 'ue' && /[gq]$/.test(w.slice(0, i)) && i >= 2) {
        units.push({ s: i, e: j, v: false, t: 'ue' });
        i = j;
        continue;
      }
      for (const [a, b] of splitVowelGroup(w, i, j)) units.push({ s: a, e: b, v: true, t: w.slice(a, b) });
      i = j;
      continue;
    }
    // « ng » devant une voyelle ou « l », « r » se coupe : « fin-ger », « an-gry », « sin-gle ». Ailleurs il reste d'un bloc (« king », « strength »).
    if (w.startsWith('ng', i) && (isVowelAt(w, i + 2) || /^[lr]/.test(w.slice(i + 2)))) {
      units.push({ s: i, e: i + 1, v: false, t: 'n' });
      i += 1;
      continue;
    }
    const digraph = DIGRAPHS.find((d) => w.startsWith(d, i));
    const len = digraph ? digraph.length : 1;
    units.push({ s: i, e: i + len, v: false, t: w.slice(i, i + len) });
    i += len;
  }
  return units;
}

/** Retire de la liste des noyaux le « e » muet final, « -es » et « -ed » muets. */
function dropSilentEndings(units: Unit[], w: string): number | null {
  const L = units.length;
  if (units.filter((u) => u.v).length < 2) return null;
  const last = units[L - 1];
  const before = units[L - 2];
  // -e muet : « make », « like », mais « table », « little » gardent leur syllabe.
  if (last.v && last.t === 'e' && before && !before.v) {
    const consonantLe = /[bcdfgkptz]l$/.test(w.slice(0, last.s));
    if (!consonantLe) last.v = false;
    return null;
  }
  // -es muet : « makes » ; syllabe gardée après s, x, z, c, g, ch, sh (« boxes », « places »).
  if (!last.v && last.t === 's' && before?.v && before.t === 'e' && L >= 3 && !units[L - 3].v) {
    if (!/(?:s|x|z|c|g|ch|sh)$/.test(w.slice(0, before.s))) before.v = false;
    else return L - 2;
    return null;
  }
  // -ed muet : « jumped », « played » ; syllabe gardée après t ou d (« wanted », « needed »).
  if (!last.v && last.t === 'd' && before?.v && before.t === 'e' && L >= 3 && !units[L - 3].v) {
    if (!/[td]$/.test(w.slice(0, before.s))) before.v = false;
    else return L - 2;
  }
  return null;
}

function isOnset(a: Unit, b: Unit, next?: Unit, isLast?: boolean): boolean {
  // « tl » et « dl » n'ouvrent une syllabe que dans une terminaison en -le (« bot-tle », « han-dle ») : « at-las », « ad-lib » se coupent entre les deux.
  if ((a.t === 't' || a.t === 'd') && b.t === 'l') return next?.t === 'e' && isLast === true;
  return ONSET_FIRST.has(a.t) && ONSET_SECOND.has(b.t);
}

/** Consonnes que la règle du radical double devant « -ing » : « run-ning », « sit-ting », « swim-ming ». */
const DOUBLED_BEFORE_ING = new Set(['b', 'd', 'g', 'm', 'n', 'p', 'r', 't']);
/** Début de syllabe « consonne + l » d'un verbe en -le : « hand-ling », « spar-kling », « whis-tling ». */
const LE_VERB_ONSET = /[bcdfgkpt]l$/;

/**
 * Les mots en « -ing » (et « -ings ») : le suffixe fait sa propre syllabe, le radical est coupé comme un mot seul.
 * Renvoie `null` quand le mot n'est pas un radical + « -ing » (« king », « ring », « bring » : pas de voyelle avant).
 */
function splitIngForm(word: string): string[] | null {
  const m = /^(.*?)(ings?)$/i.exec(word);
  if (!m || m[1].length < 2) return null;
  const stem = m[1];
  const lower = stem.toLowerCase();
  if (!toUnits(lower).some((u) => u.v)) return null;
  let rest = m[2];
  let base = stem;
  const last = lower[lower.length - 1];
  if (lower.length >= 3 && last === lower[lower.length - 2] && DOUBLED_BEFORE_ING.has(last) && lower !== 'add') {
    // « running » : le radical est « run », la deuxième consonne ouvre « ning ».
    base = stem.slice(0, -1);
    rest = stem.slice(-1) + rest;
  } else if (LE_VERB_ONSET.test(lower)) {
    // « handling » : le verbe « handle » perd son e, « ling » ouvre la dernière syllabe.
    base = stem.slice(0, -2);
    rest = stem.slice(-2) + rest;
  }
  const head = base.length > 0 ? splitEnglishWord(base) : [];
  return [...head, rest];
}

/**
 * Suffixes qui font une ou plusieurs syllabes à part, derrière un radical qui a une voyelle : « help-less », « kind-ness », « mo-ment », « care-ful », « friend-ship »,
 * « child-hood », « Span-ish ». « -ish » n'est pas coupé après « l » (« pub-lish », « es-tab-lish » se coupent comme les autres).
 */
const SUFFIX_UNITS = /^(.*[^l]?[aeiouy].*?)(less|ness|ment|ments|ful|ship|hood|ish)$/;

function splitHeuristic(word: string): string[] {
  const ing = splitIngForm(word);
  if (ing) return ing;
  const w = word.toLowerCase();
  const suffix = SUFFIX_UNITS.exec(w);
  if (suffix && suffix[1].length >= 2 && toUnits(suffix[1]).some((u) => u.v) && !(suffix[2] === 'ish' && /l$/.test(suffix[1]))) {
    const stemLength = suffix[1].length;
    const stem = splitHeuristic(word.slice(0, stemLength));
    return [...stem, word.slice(stemLength)];
  }
  // « -ology », « -ography », « -ometer » : la fin se dit « ol-o-gy », « og-ra-phy », « om-e-ter » (« bi-ol-o-gy », « ther-mom-e-ter »).
  const science = /^(.{2,}?)(ology|ography|ometer)$/.exec(w);
  if (science) {
    const tail = science[2] === 'ology' ? ['o', 'gy'] : science[2] === 'ography' ? ['ra', 'phy'] : ['e', 'ter'];
    const headLength = w.length - tail.join('').length;
    return [...splitHeuristic(word.slice(0, headLength)), ...withCase(word.slice(headLength), tail)!];
  }
  // « geology », « geometry » : « ge-ol-o-gy », « ge-om-e-try » (« geo » devant l ou m se lit en deux syllabes).
  if (/^geo(?:l|m|graph|physic)/.test(w)) return [word.slice(0, 2), ...splitHeuristic(word.slice(2))];
  // « goldfish », « starfish » : un mot composé avec « fish », pas « gold » + « -ish ».
  const fish = /^(.{3,})fish$/.exec(w);
  if (fish && toUnits(fish[1]).some((u) => u.v)) return [...splitHeuristic(word.slice(0, fish[1].length)), word.slice(fish[1].length)];
  // « lonely », « finally », « only », « quickly » : « -ly » est une syllabe à part, sauf derrière b, c, f, g, k, p (« ap-ply », « re-ply », « pos-si-bly » se coupent comme les autres).
  const ly = /^(.*[aeiouy].*)ly$/.exec(w);
  if (ly && ly[1].length >= 2 && (!/[bcfgkp]$/.test(ly[1]) || /ck$/.test(ly[1]))) {
    return [...splitHeuristic(word.slice(0, ly[1].length)), word.slice(ly[1].length)];
  }
  const units = toUnits(w);
  const suffixAt = dropSilentEndings(units, w);
  const nuclei: number[] = [];
  units.forEach((u, idx) => {
    if (u.v) nuclei.push(idx);
  });
  if (nuclei.length <= 1) return [word];

  const cuts: number[] = [];
  for (let n = 0; n < nuclei.length - 1; n += 1) {
    const from = nuclei[n];
    const to = nuclei[n + 1];
    const cluster = units.slice(from + 1, to);
    // Les unités non voyelles entre deux noyaux peuvent contenir un « e » muet devenu consonne : on les garde.
    let splitAt: number;
    if (cluster.length === 0) {
      cuts.push(units[to].s);
      continue;
    }
    if (to === suffixAt) {
      // Terminaison qui se prononce (« want-ed », « plac-es ») : elle forme sa propre syllabe.
      splitAt = cluster.length;
    } else if (cluster.length === 1) {
      // « tion », « sion » : le n reste avec le « io » (« na-tion-al »).
      splitAt = CLOSING_DIGRAPHS.has(cluster[0].t) || units[from].t === 'io' ? 1 : 0;
    } else if (
      cluster.length >= 3 &&
      cluster[cluster.length - 2].t === 's' &&
      cluster[cluster.length - 3].t !== 's' &&
      /^[tpkc]$/.test(cluster[cluster.length - 1].t)
    ) {
      // Trois consonnes dont « s » + occlusive : « s » ouvre la syllabe d'après (« ham-ster », « in-stead », « un-der-stand »).
      splitAt = cluster.length - 2;
    } else if (
      cluster.length >= 3 &&
      cluster[cluster.length - 3].t === 's' &&
      ((cluster[cluster.length - 2].t === 'c' && cluster[cluster.length - 1].t === 'r') ||
        (cluster.length >= 4 && cluster[cluster.length - 2].t === 't' && cluster[cluster.length - 1].t === 'r'))
    ) {
      // « scr » ouvre toujours la syllabe (« de-scrip-tion »), « str » aussi derrière deux consonnes (« con-struc-tion », « ab-stract »).
      splitAt = cluster.length - 3;
    } else if (isOnset(cluster[cluster.length - 2], cluster[cluster.length - 1], units[to], to === units.length - 1)) {
      splitAt = cluster.length - 2;
    } else {
      splitAt = cluster.length - 1;
    }
    const cutUnit = cluster[splitAt] ?? units[to];
    cuts.push(cutUnit.s);
  }

  const out: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    out.push(word.slice(start, cut));
    start = cut;
  }
  out.push(word.slice(start));
  return out;
}

const DIGRAPH_PAIRS = /^(?:th|sh|ch|ph|ck|ng|wh|gh|qu)$/;

/**
 * Corrige la coupe des règles avec la césure d'un dictionnaire d'imprimeur (`hyphenation-en.ts`) : là où elle coupe et pas les règles, on coupe, et quand les règles coupent juste
 * avant la consonne (« da-mage ») et elle juste après (« dam-age »), la voyelle est brève et la consonne ferme la syllabe. On ne coupe jamais un « th », « sh », « ch »… en deux,
 * ni une terminaison « -ed », « -es », « -e » muette : les règles les connaissent mieux.
 */
function refineWithHyphenation(word: string, parts: string[]): string[] {
  // Un mot de plus de 40 lettres n'est pas de l'anglais courant (un texte collé sans espaces) : les règles suffisent, la comparaison des coupes ne doit pas figer l'écran.
  if (word.length > 40) return parts;
  const lower = word.toLowerCase();
  const isVowelLetter = (letter: string): boolean => 'aeiouy'.includes(letter);
  const breaks = new Set<number>();
  let rank = 0;
  for (const part of parts.slice(0, -1)) {
    rank += part.length;
    breaks.add(rank);
  }
  let changed = false;
  const SOLID_GROUPS = [...lower.matchAll(/tion|sion|cion|tial|cial|tious|cious|geous|gion|ture|sure/gu)].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
  const points = new Set(hyphenationPoints(lower));
  for (const point of points) {
    if (breaks.has(point)) continue;
    if (DIGRAPH_PAIRS.test(lower.slice(point - 1, point + 1))) continue;
    if (/^(?:e|ed|es)$/.test(lower.slice(point))) continue;
    // Un groupe qui se lit d'un seul souffle (« -tion », « -cious », « -ture ») ne se coupe pas en deux : « dic-tion-a-ry », jamais « dic-tio-na-ry ».
    if (SOLID_GROUPS.some((group) => group.start < point && point < group.end)) continue;
    // Les règles coupent devant des consonnes que le dictionnaire garde avec la syllabe d'avant (« da-mage », « fa-ther », « far-mer » contre « dam-age », « fath-er », « farm-er ») : la coupe avance.
    const before = [...breaks].filter((cut) => cut < point && point - cut <= 3 && [...lower.slice(cut, point)].every((letter) => !isVowelLetter(letter)));
    // Les règles coupent après des consonnes que le dictionnaire met devant (« des-pite » contre « de-spite ») : la coupe recule.
    const after = [...breaks].filter((cut) => cut > point && cut - point <= 3 && [...lower.slice(point, cut)].every((letter) => !isVowelLetter(letter)));
    if (after.length > 0) breaks.delete(after[0]);
    if (before.length > 0) {
      breaks.delete(before[before.length - 1]);
    }
    breaks.add(point);
    changed = true;
  }
  // Le « e » muet d'un mot composé n'est pas une syllabe : « ho-me-work » est « home-work », « ni-ne-teen » « nine-teen ». Une syllabe « consonne + e » devant une consonne, que la césure n'a pas
  // demandée, est rendue à la syllabe d'avant.
  const sorted = [...breaks].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i += 1) {
    const cut = sorted[i];
    if (points.has(cut)) continue;
    const next = sorted[i + 1] ?? lower.length;
    const segment = lower.slice(cut, next);
    if (/^[^aeiouy]e$/.test(segment) && next < lower.length && !isVowelLetter(lower[next]) && isVowelLetter(lower[cut - 1] ?? '')) {
      breaks.delete(cut);
      changed = true;
    }
  }
  if (!changed) return parts;
  const out: string[] = [];
  let start = 0;
  for (const cut of [...breaks].sort((a, b) => a - b)) {
    out.push(word.slice(start, cut));
    start = cut;
  }
  out.push(word.slice(start));
  return out;
}

/** Le plus long mot anglais courant fait une quarantaine de lettres (« pneumonoultramicroscopicsilicovolcanoconiosis » en a 45) : au-delà, c'est un texte collé sans espaces. */
const LONGEST_WORD_LETTERS = 45;

/**
 * Les règles seules, sans dictionnaire ni mot de base : ce que le moteur fait d'un mot qu'il ne connaît pas (le banc des mots hors liste s'en sert).
 * Un « mot » de plus de 45 lettres est coupé en tranches de 45 lettres, chacune traitée par les règles : le coût des règles grossit plus vite que le mot (« ly » répété
 * 4 000 fois prend 4 secondes) et leur récursion déborde la pile sur « ness » ou « ings » répétés. Les syllabes recollent le mot, comme toujours.
 */
export function splitByRules(word: string): string[] {
  if (word.length <= LONGEST_WORD_LETTERS) return refineWithHyphenation(word, splitHeuristic(word));
  const parts: string[] = [];
  for (let at = 0; at < word.length; at += LONGEST_WORD_LETTERS) parts.push(...splitByRules(word.slice(at, at + LONGEST_WORD_LETTERS)));
  return parts;
}

/* ------------------------------------------------------------------------- */
/* Formes dérivées et mots composés d'un mot connu                           */
/* ------------------------------------------------------------------------- */

/** Les syllabes d'un mot du dictionnaire ou de la liste des mots de base, en minuscules ; `null` s'il n'y est pas. */
function knownParts(lower: string): string[] | null {
  const entry = DICTIONARY.get(lower);
  if (entry) return entry.toLowerCase().split('-');
  if (STEMS.has(lower)) return splitHeuristic(lower);
  return null;
}

/** Un mot connu, ou la forme dérivée d'un mot connu (au plus deux dérivations : « careful-ly », « train-er-s »). */
function derivedOrKnown(lower: string, depth: number): string[] | null {
  return knownParts(lower) ?? (depth < 2 ? splitDerived(lower, depth + 1) : null);
}

const SIBILANT_END = /(?:s|x|z|ch|sh)$/;
const SOFT_E_END = /(?:c|g|s|z|ch|sh|x)e$/;

/** Retire le « e » muet final de la dernière syllabe (« bake » → « bak »). Une syllabe réduite à « e » disparaît. */
function dropFinalE(parts: string[]): string[] {
  const out = [...parts];
  const last = out[out.length - 1];
  if (!last.endsWith('e')) return out;
  const cut = last.slice(0, -1);
  if (cut === '') out.pop();
  else out[out.length - 1] = cut;
  return out;
}

/** Ajoute des lettres à la dernière syllabe (« play » + « s »). */
function append(parts: string[], letters: string): string[] {
  const out = [...parts];
  out[out.length - 1] += letters;
  return out;
}

/** Remplace le « y » final du mot de base (« study » → « stud » + « ies »). */
function replaceFinalY(parts: string[], by: string): string[] | null {
  const last = parts[parts.length - 1];
  if (!last.endsWith('y') || last.length < 1) return null;
  const head = last.slice(0, -1);
  const out = parts.slice(0, -1);
  out.push(head + by);
  return out;
}

/**
 * Analyse « mot de base + terminaison » (-s, -es, -ies, -ing, -ed, -ied, -er, -or, -est, -ly, -ful, -less, -ness, -ment, -ship, -hood, -ist).
 * Le mot de base doit être connu : « corner » n'est pas « corn » + « er » sauf si « corn » est dans la liste, « number » n'est pas « numb » + « er ».
 * Renvoie les syllabes en minuscules, ou `null`.
 */
function splitDerived(lower: string, depth = 0): string[] | null {
  if (lower.length < 4) return null;

  // Le pluriel d'un mot du dictionnaire se coupe comme lui (« evenings » = « eve-ning » + s, pas « even » + « -ings »).
  const singular = lower.slice(0, -1);
  if (lower.endsWith('s') && !lower.endsWith('ss') && DICTIONARY.has(singular)) return append(knownParts(singular) ?? [singular], 's');

  // Le mot de base d'un radical : « mak » → « make », « runn » → « run », « studi » → « study ».
  const bases = (stem: string): Array<{ parts: string[]; how: 'plain' | 'e' | 'doubled' | 'y' }> => {
    const found: Array<{ parts: string[]; how: 'plain' | 'e' | 'doubled' | 'y' }> = [];
    const plain = stem.length >= 2 ? derivedOrKnown(stem, depth) : null;
    if (plain) found.push({ parts: plain, how: 'plain' });
    const withE = stem.length >= 2 ? derivedOrKnown(`${stem}e`, depth) : null;
    if (withE) found.push({ parts: withE, how: 'e' });
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1])) {
      const single = derivedOrKnown(stem.slice(0, -1), depth);
      if (single) found.push({ parts: single, how: 'doubled' });
    }
    if (stem.endsWith('i')) {
      const withY = derivedOrKnown(`${stem.slice(0, -1)}y`, depth);
      if (withY) found.push({ parts: withY, how: 'y' });
    }
    return found;
  };

  // -ies, -ied, -ier, -iest, -ily, -iness : « studies », « carried », « happier », « happiest », « happily », « happiness ».
  const yForms = /^(.+)(ies|ied|ier|iest|ily|iness|iers)$/.exec(lower);
  if (yForms) {
    const withY = derivedOrKnown(`${yForms[1]}y`, depth);
    if (withY) {
      const tail = yForms[2];
      if (tail === 'ies') return replaceFinalY(withY, 'ies');
      if (tail === 'ied') return replaceFinalY(withY, 'ied');
      const swapped = replaceFinalY(withY, 'i');
      if (!swapped) return null;
      if (tail === 'ier') return [...swapped, 'er'];
      if (tail === 'iers') return [...swapped, 'ers'];
      if (tail === 'iest') return [...swapped, 'est'];
      if (tail === 'ily') return [...swapped, 'ly'];
      return [...swapped, 'ness'];
    }
  }

  // Terminaisons qui font une syllabe de plus (« help-ful », « care-less », « kind-ness », « a-gree-ment », « friend-ship », « child-hood », « art-ist »).
  const addOn = /^(.+?)(ful|less|ness|ment|ments|ship|hood|ist|ists|ress)$/.exec(lower);
  if (addOn) {
    for (const base of bases(addOn[1])) {
      if (base.how === 'doubled') continue;
      const stem = base.how === 'plain' || base.how === 'e' ? base.parts : replaceFinalY(base.parts, 'i');
      if (stem) return [...stem, addOn[2]];
    }
  }

  // -ing : le radical garde sa consonne (« mak-ing »), une consonne doublée ouvre « ning » (« run-ning »).
  if (lower.endsWith('ing') || lower.endsWith('ings')) {
    const tail = lower.endsWith('ings') ? 'ings' : 'ing';
    for (const base of bases(lower.slice(0, -tail.length))) {
      if (base.how === 'e') {
        const head = dropFinalE(base.parts);
        // « cycle » perd son e et sa dernière syllabe, sans voyelle, passe devant « ing » : « cy-cling », « han-dling ».
        if (!/[aeiouy]/.test(head[head.length - 1])) return append(head, tail);
        return [...head, tail];
      }
      if (base.how === 'doubled') {
        const doubled = base.parts[base.parts.length - 1].slice(-1);
        return [...base.parts, `${doubled}${tail}`];
      }
      if (base.how === 'plain') return [...base.parts, tail];
    }
  }

  // -ed : muet derrière la plupart des consonnes (« walked »), syllabe à part après t ou d (« want-ed », « hat-ed »).
  if (lower.endsWith('ed')) {
    for (const base of bases(lower.slice(0, -2))) {
      if (base.how === 'doubled') return append(base.parts, `${base.parts[base.parts.length - 1].slice(-1)}ed`);
      const core = base.how === 'e' ? dropFinalE(base.parts) : base.parts;
      if (/[td]$/.test(core[core.length - 1] ?? '')) return [...core, 'ed'];
      return append(core, base.how === 'e' ? 'd' : 'ed');
    }
  }

  // -er, -or, -ers, -ors, -est : « teach-er », « bak-er », « run-ner », « sail-or », « tall-est ».
  const agent = /^(.{3,}?)(ers|er|ors|or|est)$/.exec(lower);
  if (agent) {
    for (const base of bases(agent[1])) {
      if (base.how === 'y') continue;
      if (base.how === 'doubled') return [...base.parts, `${base.parts[base.parts.length - 1].slice(-1)}${agent[2]}`];
      return [...(base.how === 'e' ? dropFinalE(base.parts) : base.parts), agent[2]];
    }
  }

  // -ly : « slow-ly », « care-ful-ly », « nice-ly ».
  if (lower.endsWith('ly')) {
    const base = derivedOrKnown(lower.slice(0, -2), depth);
    if (base) return [...base, 'ly'];
  }

  // -es, -s : une syllabe de plus derrière s, x, z, ch, sh (« watch-es », « box-es ») ou derrière un e muet après c, g, s, z (« plac-es », « chang-es »).
  if (lower.endsWith('es') && lower.length > 4) {
    const stem = lower.slice(0, -2);
    const plain = derivedOrKnown(stem, depth);
    if (plain && SIBILANT_END.test(stem)) return [...plain, 'es'];
    if (plain && /[^aeiou]$/.test(stem) === false) return append(plain, 'es');
    const withE = derivedOrKnown(`${stem}e`, depth);
    if (withE && SOFT_E_END.test(`${stem}e`)) return [...dropFinalE(withE), 'es'];
    if (withE) return append(withE, 's');
  }
  if (lower.endsWith('s') && !lower.endsWith('ss')) {
    const plain = derivedOrKnown(lower.slice(0, -1), depth);
    if (plain) return append(plain, 's');
  }
  return null;
}

/** Deux mots connus mis bout à bout : « foot-ball », « base-ball », « fire-works », « pine-ap-ple ». */
function splitCompound(lower: string): string[] | null {
  let best: { parts: string[]; derived: number } | null = null;
  for (let at = 3; at <= lower.length - 3; at += 1) {
    const leftKnown = knownParts(lower.slice(0, at));
    const left = leftKnown ?? splitDerived(lower.slice(0, at), 1);
    if (!left) continue;
    const rightKnown = knownParts(lower.slice(at));
    const right = rightKnown ?? splitDerived(lower.slice(at), 1);
    if (!right) continue;
    // Deux mots de base valent mieux qu'un mot de base et une forme dérivée (« book-shop », pas « books-hop »).
    const derived = Number(leftKnown === null) + Number(rightKnown === null);
    if (best === null || derived < best.derived) best = { parts: [...left, ...right], derived };
  }
  return best?.parts ?? null;
}

/** Redonne la casse d'origine, lettre à lettre, aux syllabes d'un mot écrit en minuscules. */
function withCase(word: string, parts: string[]): string[] | null {
  if (parts.join('').length !== word.length) return null;
  const out: string[] = [];
  let at = 0;
  for (const part of parts) {
    out.push(word.slice(at, at + part.length));
    at += part.length;
  }
  return out;
}

const cache = new Map<string, string[]>();

/**
 * Les syllabes d'un mot anglais (approximatives). `splitEnglishWord('banana')` donne `['ba', 'na', 'na']`.
 * Un mot avec apostrophe (« don't ») reste d'un seul tenant sur sa dernière syllabe.
 */
export function splitEnglishWord(word: string): string[] {
  if (word.length === 0) return [];
  const apostrophe = word.search(/['’]/);
  if (apostrophe > 0) {
    const head = splitEnglishWord(word.slice(0, apostrophe));
    const tail = word.slice(apostrophe);
    if (head.length === 0) return [word];
    return [...head.slice(0, -1), head[head.length - 1] + tail];
  }
  const cached = cache.get(word);
  if (cached) return [...cached];
  const lower = word.toLowerCase();
  const found =
    (DICTIONARY.has(lower) ? knownParts(lower) : null) ??
    // Un mot de plus de 30 lettres n'est pas de l'anglais courant : pas de recherche de mot de base, pour qu'un texte collé sans espaces ne fige pas l'écran.
    (lower.length <= 30 ? splitDerived(lower) : null) ??
    (lower.length > 5 && lower.length <= 30 ? splitCompound(lower) : null);
  const parts = (found && withCase(word, found)) ?? splitByRules(word);
  if (cache.size > 5000) cache.clear();
  if (word.length <= 40) cache.set(word, parts);
  return [...parts];
}

export interface EnglishToken {
  text: string;
  isWord: boolean;
  syllables: string[];
}

/** Découpe une phrase en mots (avec leurs syllabes) et séparateurs. */
export function splitEnglishText(text: string): EnglishToken[] {
  const tokens: EnglishToken[] = [];
  for (const match of text.matchAll(/\p{L}+(?:['’]\p{L}+)*|[^\p{L}]+/gu)) {
    const piece = match[0];
    if (/^\p{L}/u.test(piece)) tokens.push({ text: piece, isWord: true, syllables: splitEnglishWord(piece) });
    else tokens.push({ text: piece, isWord: false, syllables: [piece] });
  }
  return tokens;
}
