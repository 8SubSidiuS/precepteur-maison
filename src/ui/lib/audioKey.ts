/**
 * Clé d'une phrase lue à voix haute : la même phrase donne toujours le même fichier audio pré-enregistré
 * (`/audio/fr/<clé>.mp3`), quel que soit l'écran qui la prononce.
 *
 * La normalisation ne sert qu'à la clé : elle gomme ce qui ne s'entend pas (apostrophe droite ou courbe,
 * espaces insécables, marques de mise en forme), jamais la ponctuation qui change l'intonation. Une multiplication écrite
 * avec un astérisque ou le signe × entre deux chiffres se DIT « fois » (voir `multiplicationsEnMots`).
 *
 * ⚠ Doit rester identique à `scripts/audio/cle.mjs`, qu'utilisent les scripts d'extraction et de génération
 * (un test vérifie que les deux donnent la même clé).
 */

/**
 * « 12*3 » et « 12 × 3 » se disent « 12 fois 3 ». L'astérisque entre deux chiffres est une multiplication : le retirer comme une marque
 * de mise en forme (voir `normalizeSpokenText`) faisait lire « 123 ». Le signe × entre deux chiffres se dit « fois » de la même façon
 * (la voix le lisait au hasard : « fois », « multiplié par », ou rien). Une chaîne « 3*4*5 » se dit « 3 fois 4 fois 5 ».
 * ⚠ Doit rester identique à `scripts/audio/cle.mjs`.
 */
export function multiplicationsEnMots(text: string): string {
  return text.replace(/(\d)\s*[*×]\s*(?=\d)/gu, '$1 fois ');
}

/**
 * Texte réellement prononcé, ramené à une forme unique : les pictogrammes (émojis) ne se disent pas, et les paliers qui
 * les gardent à l'écran lisent la même phrase que ceux qui les retirent.
 */
export function normalizeSpokenText(text: string): string {
  return multiplicationsEnMots(
    text
      .normalize('NFC')
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, '')
  )
    .replace(/[*_`#]/g, '')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[   \s]+/g, ' ')
    // Le pictogramme retiré laisse parfois une espace devant le point ou la virgule (« fini 🏆. »).
    .replace(/ +(?=[.,])/g, '')
    .trim();
}

/** Ce qui ferme une citation ou une parenthèse : jamais le début d'une phrase. */
const CLOSING = new Set(['»', '”', ')', ']', '}']);

/**
 * Abréviations dont le point ne termine pas la phrase (« 52 av. J.-C. », « Ex. 4 p. 52 », « M. Martin »).
 * Le point des écritures « Mme. » et « n°. » est accepté aussi.
 */
const ABBREVIATION = /^(?:av|apr|J\.-C|Ex|Exs|p|pp|M|MM|Mme|Mmes|Mlle|Dr|Pr|St|Ste|cf|vol|fig|chap|env|n°)\.$/iu;

/** Le mot qui finit à `end` (inclus) est-il une abréviation connue ? */
function endsWithAbbreviation(text: string, end: number): boolean {
  const from = text.lastIndexOf(' ', end) + 1;
  const word = text.slice(from, end + 1).replace(/^[«“("[]+/u, '');
  return ABBREVIATION.test(word);
}

/**
 * Découpe en phrases : après « . ! ? … » suivis d'une espace (la ponctuation reste avec sa phrase), sauf
 * - si le caractère suivant ferme une citation ou une parenthèse (« Acr… » reste d'un seul morceau) ;
 * - si le point suit une abréviation connue (`av.`, `J.-C.`, `Ex.`, `p.`, `M.`, `Mme`…).
 *
 * ⚠ Doit rester identique à `scripts/audio/cle.mjs` (un test compare les deux).
 */
export function splitSentences(text: string): string[] {
  const s = normalizeSpokenText(text);
  const pieces: string[] = [];
  const boundary = /[.!?…]\s+/gu;
  let start = 0;
  for (let m = boundary.exec(s); m; m = boundary.exec(s)) {
    const next = s.charAt(m.index + m[0].length);
    if (CLOSING.has(next)) continue;
    if (s.charAt(m.index) === '.' && endsWithAbbreviation(s, m.index)) continue;
    pieces.push(s.slice(start, m.index + 1));
    start = m.index + m[0].length;
  }
  pieces.push(s.slice(start));
  return pieces.map((piece) => piece.trim()).filter(Boolean);
}

/**
 * La plus courte suite de segments (phrases consécutives réunies) dont chacun a un fichier enregistré, ou null.
 * `has(clé)` dit si la phrase de cette clé est enregistrée. Sert à la lecture (chaîner des fichiers) ET à l'extraction
 * (savoir quelles phrases manquent vraiment).
 *
 * ⚠ Doit rester identique à `scripts/audio/cle.mjs`.
 */
export function shortestCover(units: string[], has: (key: string) => boolean): string[] | null {
  const n = units.length;
  // best[i] : la plus courte suite qui couvre units[0..i), ou null.
  const best: Array<string[] | null> = Array.from({ length: n + 1 }, () => null);
  best[0] = [];
  for (let i = 0; i < n; i += 1) {
    const before = best[i];
    if (!before) continue;
    for (let j = i + 1; j <= n; j += 1) {
      const segment = units.slice(i, j).join(' ');
      if (!has(audioKey(segment))) continue;
      const candidate = [...before, segment];
      const current = best[j];
      if (!current || candidate.length < current.length) best[j] = candidate;
    }
  }
  return best[n];
}

/** Empreinte cyrb53 sur 64 bits, en 16 caractères hexadécimaux. */
export function audioKey(text: string): string {
  const s = normalizeSpokenText(text);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/** Les clés des enregistrements français existants restent identiques. */
export function voiceKey(text: string, language = 'fr'): string {
  const lang = language.split('-')[0].toLowerCase();
  return audioKey(lang === 'fr' ? text : lang + '|' + text);
}

/** Les passages en langue étrangère gardent leurs mots et leurs nombres.
 * Découpage commun à l’autorisation serveur et au lecteur. */
export function voiceSentences(text: string, language = 'fr'): string[] {
  if (/^fr(?:-|$)/i.test(language)) return splitSentences(text);
  return text.normalize('NFC').trim().replace(/\s+/gu, ' ')
    .split(/(?<!\b(?:Mr|Mrs|Ms|Dr|Prof|St)\.)(?<=[.!?…]) /u).filter(Boolean);
}
