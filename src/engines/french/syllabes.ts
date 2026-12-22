/**
 * Découpage en syllabes écrites du français (aide à la lecture, façon « lecture en couleur »).
 *
 * C'est une HEURISTIQUE à base de règles, pure, locale, sans dictionnaire : elle découpe comme on le
 * fait à l'école (« ta-ble », « mai-son », « mon-ta-gne »), pas comme un phonéticien.
 *
 * Ce que le moteur sait faire
 * - les digrammes et trigrammes de voyelles : ai, ei, au, eu, ou, oi, ui, eau, œu, oui… (jamais coupés) ;
 * - les voyelles nasales : an, en, on, in, un, ain, ein, oin… (le n/m reste dans la voyelle sauf devant
 *   une voyelle ou en cas de double consonne : « ba-ne », « an-née ») ;
 * - les consonnes qui font un seul son : ch, ph, th, gn, qu, gu (devant e, i, y), ge (devant a, o, u) ;
 * - les consonnes doubles, coupées au milieu : « bal-lon », « pom-me », « mis-sion » ;
 * - les groupes consonantiques qui commencent une syllabe : bl, br, cl, cr, dr, fl, fr, gl, gr, pl, pr, tr, vr
 *   (« ta-ble », « a-pri-cot », « ar-bre »), mais coupés ailleurs : « jar-din », « ins-pi-rer » ;
 * - l'e muet final, qui se range avec la syllabe d'avant quand il suit une voyelle (« joie », « rue », « idée »),
 *   et qui forme sa propre syllabe écrite après une consonne (« ta-ble », « por-te »), comme on le compte à l'école ;
 * - le « -ent » muet des verbes après une voyelle (« ils jouent ») et le « -es » (« les rues »).
 *
 * Ses limites (à dire sans détour)
 * - Il ne connaît pas la prononciation : « fils », « moment », « ressembler », « examen »… peuvent être
 *   coupés comme les mots réguliers. Les mots étrangers et les sigles sont coupés au mieux.
 * - Un i ou un y suivi d'une voyelle (« lion », « piano », « client », « tion ») reste dans la même syllabe,
 *   comme à l'oral (« lion », « pia-no », « na-tion »), sauf après un groupe b/c/d/f/g/p/t/v + l/r (« cri-er »,
 *   « bi-bli-o-thè-que », « tri-an-gle »). Des mots comme « li-on » écrit en deux syllabes ne sont pas gérés.
 * - Après ou/u + voyelle, on coupe : « jou-er », « tu-er », « ou-est ».
 * - Les mots composés ne sont pas reconnus (« por-te-ma-nteau » sera coupé à sa façon) ; le trait d'union
 *   et l'apostrophe séparent les mots dans `syllabifyText`.
 * - gn est toujours un seul son (pas « stag-nant » ni « diag-nostic »), et h est toujours une consonne.
 *
 * Les syllabes rendues recollent EXACTEMENT le mot d'origine (casse et accents compris, forme NFC).
 */

const VOWEL_LETTERS = new Set('aàâäeéèêëiîïoôöuùûüyÿœæ'.split(''));
/** Occlusives et fricatives qui peuvent précéder l / r au début d'une syllabe. */
const OBSTRUENTS = new Set(['b', 'c', 'd', 'f', 'g', 'k', 'p', 't', 'v', 'ph', 'th', 'ch']);
const LIQUIDS = new Set(['l', 'r']);
/** Voyelles (et leur forme avec accent) qui peuvent porter un n/m nasal. */
const NASALABLE = new Set(['a', 'e', 'i', 'o', 'u', 'y', 'ai', 'ei', 'oi', 'î', 'â']);

interface Unit {
  /** Début et fin (exclue) dans le mot d'origine. */
  s: number;
  e: number;
  /** Vrai si c'est une voyelle (ou un groupe de voyelles). */
  v: boolean;
  /** Texte en minuscules. */
  t: string;
}

function lowerChars(word: string): string[] {
  return word.split('').map((c) => {
    const l = c.toLowerCase();
    return l.length === 1 ? l : c;
  });
}

function isVowelAt(w: string[], i: number): boolean {
  return i >= 0 && i < w.length && VOWEL_LETTERS.has(w[i]);
}

/** Le y est une consonne au début d'un mot devant une voyelle, ou entre deux voyelles (« voyage », « crayon »). */
function yIsConsonant(w: string[], i: number): boolean {
  if (w[i] !== 'y') return false;
  if (i === 0) return isVowelAt(w, 1);
  return isVowelAt(w, i - 1) && isVowelAt(w, i + 1);
}

function isVowelUnitStart(w: string[], i: number): boolean {
  return isVowelAt(w, i) && !yIsConsonant(w, i);
}

/** Longueur du plus long groupe de voyelles (trigramme, digramme) qui commence en `i`, ou 1. */
function vowelUnitLength(w: string[], i: number): number {
  const at = (k: number) => w[i + k] ?? '';
  const tri = at(0) + at(1) + at(2);
  if (tri === 'eau' || tri === 'oeu' || tri === 'oui' || tri === 'aoû') return 3;
  // « feuille », « cueillir » : la voyelle + i devant l ne se coupe pas.
  if ((tri === 'uei' || tri === 'eui') && at(3) === 'l') return 3;
  const bi = at(0) + at(1);
  if (bi === 'œi' && at(2) === 'l') return 2;
  if (['ai', 'aî', 'ei', 'eî', 'au', 'eu', 'eû', 'ou', 'où', 'oû', 'oi', 'oî', 'ui', 'œu'].includes(bi)) return 2;
  // ay, ey, oy, uy devant une consonne ou en fin de mot (« pays », « Aymeric ») ; sinon le y est une consonne.
  if (['ay', 'ey', 'oy', 'uy'].includes(bi) && !isVowelAt(w, i + 2)) return 2;
  return 1;
}

function parseUnits(w: string[]): Unit[] {
  const n = w.length;
  const units: Unit[] = [];
  let i = 0;
  while (i < n) {
    const c = w[i];
    if (isVowelUnitStart(w, i)) {
      let len = vowelUnitLength(w, i);
      let text = w.slice(i, i + len).join('');
      // Voyelle nasale : an, en, on, in, un, ain, ein, oin… (le n/m n'est pas suivi d'une voyelle ni doublé).
      if (NASALABLE.has(text)) {
        const nm = w[i + len];
        if (nm === 'n' || nm === 'm') {
          const next = w[i + len + 1];
          const nasal = next === undefined || (!isVowelAt(w, i + len + 1) && next !== nm);
          if (nasal) {
            len += 1;
            text = w.slice(i, i + len).join('');
          }
        }
      }
      units.push({ s: i, e: i + len, v: true, t: text });
      i += len;
      continue;
    }
    // Consonnes
    let len = 1;
    const next = w[i + 1];
    if (c === 'q') {
      if (next === 'u') len = 2;
    } else if (c === 'g') {
      if (next === 'u' && 'eiéèêëîïy'.includes(w[i + 2] ?? '#')) len = 2;
      else if (next === 'n') len = 2;
      else if (next === 'e' && 'aouàâôûù'.includes(w[i + 2] ?? '#')) len = 2;
    } else if (c === 'c' || c === 'p' || c === 't') {
      if (next === 'h') len = 2;
    } else if (c === 'r' && i === 0 && next === 'h') {
      len = 2;
    }
    units.push({ s: i, e: i + len, v: false, t: w.slice(i, i + len).join('') });
    i += len;
  }
  return units;
}

function mergeInto(units: Unit[], from: number, to: number): void {
  // Fusionne units[from..to] en une seule voyelle.
  const merged: Unit = {
    s: units[from].s,
    e: units[to].e,
    v: true,
    t: units.slice(from, to + 1).map((u) => u.t).join(''),
  };
  units.splice(from, to - from + 1, merged);
}

/** Range l'e muet final, le « -es » et le « -ent » muets dans la voyelle qui les précède. */
function absorbSilentEndings(units: Unit[]): void {
  const L = units.length;
  if (L < 2) return;
  const last = units[L - 1];
  // …voyelle + e
  if (last.v && last.t === 'e' && units[L - 2].v) {
    mergeInto(units, L - 2, L - 1);
    return;
  }
  if (L >= 3) {
    // …voyelle + es
    if (!last.v && last.t === 's' && units[L - 2].v && units[L - 2].t === 'e' && units[L - 3].v) {
      mergeInto(units, L - 3, L - 2);
      return;
    }
    // …voyelle + ent (verbes : « ils jouent », « ils rient »)
    if (!last.v && last.t === 't' && units[L - 2].v && units[L - 2].t === 'en' && units[L - 3].v) {
      mergeInto(units, L - 3, L - 2);
    }
  }
}

/** i + voyelle dans la même syllabe (« pied », « na-tion »), sauf après obstruante + liquide (« cri-er »). */
function mergeGlides(units: Unit[]): void {
  let k = 1;
  while (k < units.length - 1) {
    const u = units[k];
    if (u.v && u.t === 'i' && !units[k - 1].v && units[k + 1].v) {
      const blocked =
        k >= 2 &&
        !units[k - 2].v &&
        OBSTRUENTS.has(units[k - 2].t) &&
        LIQUIDS.has(units[k - 1].t) &&
        !(units[k - 2].t === 'v' && units[k - 1].t === 'l');
      if (!blocked) {
        mergeInto(units, k, k + 1);
        continue;
      }
    }
    k += 1;
  }
}

function isOnsetCluster(a: Unit, b: Unit): boolean {
  if (!OBSTRUENTS.has(a.t) || !LIQUIDS.has(b.t)) return false;
  // « tl », « dl », « vl » et « thl » ne commencent pas une syllabe : « at-las », « ath-lè-te » (mais « bl », « cl », « phl », « chl »).
  if (b.t === 'l' && (a.t === 'd' || a.t === 't' || a.t === 'v' || a.t === 'th')) return false;
  return true;
}

export interface WordAnalysis {
  syllables: string[];
  /** Nombre de noyaux vocaliques trouvés (0 pour « l », « qu »…). */
  nuclei: number;
}

/** Découpe un mot (lettres seules) en syllabes. Exposé pour les tests ; préférez `syllabifyWord`. */
export function analyseWord(input: string): WordAnalysis {
  const word = input.normalize('NFC');
  if (word.length === 0) return { syllables: [], nuclei: 0 };
  const w = lowerChars(word);
  const units = parseUnits(w);
  absorbSilentEndings(units);
  mergeGlides(units);

  const nuclei: number[] = [];
  units.forEach((u, idx) => {
    if (u.v) nuclei.push(idx);
  });
  if (nuclei.length <= 1) return { syllables: [word], nuclei: nuclei.length };

  const cuts: number[] = [];
  for (let a = 0; a < nuclei.length - 1; a += 1) {
    const from = nuclei[a];
    const to = nuclei[a + 1];
    const cluster = units.slice(from + 1, to);
    if (cluster.length === 0) {
      cuts.push(units[to].s);
      continue;
    }
    let splitAt = cluster.length - 1;
    if (cluster.length === 1) splitAt = 0;
    else if (isOnsetCluster(cluster[cluster.length - 2], cluster[cluster.length - 1])) splitAt = cluster.length - 2;
    cuts.push(cluster[splitAt].s);
  }

  const syllables: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    syllables.push(word.slice(start, cut));
    start = cut;
  }
  syllables.push(word.slice(start));
  return { syllables, nuclei: nuclei.length };
}

/** Les syllabes d'un mot, dans l'ordre : `syllabifyWord('table')` donne `['ta', 'ble']`. */
export function syllabifyWord(word: string): string[] {
  return analyseWord(word).syllables;
}

export interface SyllableToken {
  /** Le texte exact (mot ou séparateur). */
  text: string;
  isWord: boolean;
  /** Les syllabes du mot ; pour un séparateur, un seul morceau : le texte lui-même. */
  syllables: string[];
}

const APOSTROPHES = new Set(["'", '’', 'ʼ']);

/** Un mot avec ses apostrophes : « l'école » → « l'é-co-le », « aujourd'hui » → « au-jourd'-hui ». */
function syllabifyRun(run: string): string[] {
  if (![...run].some((ch) => APOSTROPHES.has(ch))) return syllabifyWord(run);
  const parts = run.split(/(['’ʼ])/u);
  const out: string[] = [];
  let carry = '';
  for (let p = 0; p < parts.length; p += 1) {
    const part = parts[p];
    if (part === '') continue;
    if (APOSTROPHES.has(part)) {
      // Apostrophe seule, déjà gérée avec le morceau qui la précède.
      continue;
    }
    const next = parts[p + 1];
    const hasApostropheAfter = next !== undefined && APOSTROPHES.has(next);
    const analysis = analyseWord(part);
    let syllables = analysis.syllables;
    if (syllables.length === 0) continue;
    if (carry) {
      syllables = [carry + syllables[0], ...syllables.slice(1)];
      carry = '';
    }
    if (hasApostropheAfter) {
      if (analysis.nuclei === 0) {
        // Élision (l', d', qu'…) : elle se colle à la première syllabe du mot suivant.
        carry = syllables.join('') + next;
        continue;
      }
      syllables = [...syllables.slice(0, -1), syllables[syllables.length - 1] + next];
    }
    out.push(...syllables);
  }
  if (carry) out.push(carry);
  return out;
}

/**
 * Découpe un texte en mots et séparateurs ; chaque mot porte ses syllabes.
 * Les chiffres, la ponctuation, les espaces et les traits d'union sont des séparateurs.
 */
export function syllabifyText(text: string): SyllableToken[] {
  const tokens: SyllableToken[] = [];
  const re = /\p{L}+(?:['’ʼ]\p{L}+)*['’ʼ]?|[^\p{L}]+/gu;
  for (const match of text.matchAll(re)) {
    const piece = match[0];
    if (/^\p{L}/u.test(piece)) {
      tokens.push({ text: piece, isWord: true, syllables: syllabifyRun(piece) });
    } else {
      tokens.push({ text: piece, isWord: false, syllables: [piece] });
    }
  }
  return tokens;
}
