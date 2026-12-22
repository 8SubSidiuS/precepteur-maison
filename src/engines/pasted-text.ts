/**
 * Un texte collé n'arrive pas toujours « propre » : copié d'un PDF, d'une page web ou d'un nom de fichier du Mac, il porte des
 * particularités invisibles qui empêchent les moteurs de reconnaître ses mots.
 * - Accents décomposés (« e » puis le signe de l'accent) : « Résous » ne se reconnaît plus comme verbe d'action.
 * - Ligatures d'imprimerie (« ﬁ », « ﬂ », « ﬀ ») : « Vériﬁe », « Justiﬁe », « Eﬀectue » ne se reconnaissent plus non plus.
 * - Traits d'union conditionnels et espaces de largeur nulle, posés par la mise en page pour couper les mots.
 * Cette fonction remet le texte en état à l'entrée d'un moteur. Un texte déjà propre revient tel quel.
 */

const code = (n: number) => String.fromCharCode(n);

/** Ligatures de l'alphabet latin : ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ. */
const LIGATURES = new RegExp(`[${code(0xfb00)}-${code(0xfb06)}]`, 'gu');

/** Trait d'union conditionnel suivi d'un retour à la ligne : le mot coupé en fin de ligne se recolle. */
const SOFT_HYPHEN_AT_LINE_END = new RegExp(`${code(0xad)}[^\\S\\n]*\\n[^\\S\\n]*`, 'gu');

/** Trait d'union conditionnel, espaces de largeur nulle (dont les liants), joint de mots et marque d'ordre des octets. */
const INVISIBLE = new RegExp(`[${code(0xad)}${code(0x200b)}-${code(0x200d)}${code(0x2060)}${code(0xfeff)}]`, 'gu');

export function recomposePastedText(text: string): string {
  return text
    .normalize('NFC')
    .replace(LIGATURES, (ligature) => ligature.normalize('NFKC'))
    .replace(SOFT_HYPHEN_AT_LINE_END, '')
    .replace(INVISIBLE, '');
}

/**
 * Les émojis d'un message de parent (« 📚 lire pages 10 à 14 », « 👉 Lire le chapitre 3 👉 Faire l'exercice 4 », « 1️⃣ Lire… 2️⃣ Faire… », « …les questions ✏️ ») :
 * - ils empêchaient de reconnaître le verbe en tête de phrase (« 📚 lire pages 10 à 14 et repondre aux questions » restait une seule étape « Identifie », 0 consigne comptée) ;
 * - l'émoji qui sert de puce (« 👉 », « ✅ », « 🔴 », répété devant chaque travail) cachait la liste : trois travaux s'écrasaient en une seule étape ;
 * - ils restaient dans la consigne lue à l'enfant (« Repondre aux questions ✏️ »).
 * Un émoji en tête de ligne part ; un émoji répété qui ouvre chaque travail devient un retour à la ligne ; un chiffre entouré (« 1️⃣ ») devient « 1. » ; les autres partent.
 * Les signes qui font partie du travail ou d'une liste restent : puces (☐ ☑ ☒ ✓ ✔ ➡ ➢ ➤), signes de calcul (✖ ➕ ➖ ➗), flèches (↔ ↩), ©, ®, ™, notes de musique, couleurs de cartes.
 */
const KEPT_SYMBOLS =
  '\\u00A9\\u00AE\\u2122\\u203C\\u2049\\u2139\\u2194-\\u21AA\\u24C2\\u25AA\\u25AB\\u25B6\\u25C0\\u25FB-\\u25FE\\u2610-\\u2612\\u2640\\u2642\\u2660-\\u2667\\u2669-\\u266F\\u2714\\u2716\\u2795-\\u2797\\u27A1\\u27A2\\u27A4';
const EMOJI_ATOM = `(?:(?![${KEPT_SYMBOLS}])\\p{Extended_Pictographic}|\\p{Regional_Indicator}|[#*]\\uFE0F?\\u20E3)[\\uFE0F\\u{1F3FB}-\\u{1F3FF}\\u{E0020}-\\u{E007F}]*`;
const EMOJI_RUN_SOURCE = `${EMOJI_ATOM}(?:(?:[^\\S\\n]|\\u200D)*${EMOJI_ATOM})*`;
const EMOJI_RUN = new RegExp(EMOJI_RUN_SOURCE, 'gu');
const EMOJI_RUN_AT_LINE_START = new RegExp(`(?:^|\\n)[^\\S\\n]*(${EMOJI_RUN_SOURCE})`, 'gu');
const KEYCAP_DIGIT = /(?<![\p{L}\d])(\d)️?⃣[^\S\n]*(?=\p{L})/gu;
const LEFTOVER_EMOJI_MARKS = /[︎️⃣]/gu;
const EMOJI_TEST = /[\u{1F000}-\u{1FAFF}⌀-➿⬀-⯿️⃣]/u;

export function withoutEmoji(text: string): string {
  if (!EMOJI_TEST.test(text)) return text;
  const key = (run: string): string => run.replace(/[\s️]/gu, '');
  const runs = new Map<string, number>();
  for (const match of text.matchAll(EMOJI_RUN)) runs.set(key(match[0]), (runs.get(key(match[0])) ?? 0) + 1);
  const atLineStart = new Set<string>();
  for (const match of text.matchAll(EMOJI_RUN_AT_LINE_START)) atLineStart.add(key(match[1]));
  const cleaned = text
    .replace(KEYCAP_DIGIT, '$1. ')
    .replace(EMOJI_RUN, (run: string, offset: number, whole: string) => {
      if (/(?:^|\n)[^\S\n]*$/u.test(whole.slice(Math.max(0, offset - 200), offset))) {
        // Le même émoji en tête de plusieurs lignes est une puce : « - » (deux puces de suite sont deux travaux) ; un émoji seul en tête n'est qu'un décor.
        return (runs.get(key(run)) ?? 0) >= 2 ? '- ' : '';
      }
      const after = whole.slice(offset + run.length, offset + run.length + 200);
      const count = runs.get(key(run)) ?? 0;
      // Le même émoji répété devant chaque travail (« 🔴 Lire… 🔴 Faire… ») : une puce, donc une ligne par travail.
      if (count >= 2 && /^[^\S\n]*\p{L}/u.test(after) && (atLineStart.has(key(run)) || count >= 3)) return '\n- ';
      return /^[^\S\n]*(?:$|\n)/u.test(after) ? '' : ' ';
    })
    .replace(LEFTOVER_EMOJI_MARKS, '');
  return cleaned.replace(/[^\S\n]+\n/gu, '\n').replace(/\n[^\S\n]+(?=\S)/gu, '\n').replace(/(?<=\S)[^\S\n]{2,}(?=\S)/gu, ' ').trim();
}

/**
 * Un lien collé (« Lien : https://ent.exemple.fr/musique/chant6 », « (voir lien ENT : https://… »), « Regarder la vidéo https://youtu.be/AbCdEf puis résumer », « (www.college.fr) »)
 * ne se lit pas à voix haute et n'est pas une donnée : l'adresse restait dans l'étape lue à l'enfant, ses lettres donnaient une matière (« watch », « youtube » : de l'anglais)
 * et ses chiffres étaient surlignés. L'étiquette « Lien : » part avec l'adresse, une adresse entre parenthèses ou derrière un « : » aussi ; derrière « sur », « via » elle devient
 * « le lien » ; ailleurs « (lien) ». Un texte qui ne serait que ce lien reste tel quel.
 */
const LINK_SOURCE = '(?:https?:\\/\\/|www\\.)[^\\s<>"«»“”]*[^\\s<>"«»“”.,;:!?)\\]]';
const LINK_TEST = /https?:\/\/|www\./iu;
const LINK_WITH_ITS_LABEL = new RegExp(
  `(?:\\(\\s*)?(?:voir\\s+|cf\\.?\\s+|via\\s+)?(?:(?:le|les|ce|cet)\\s+)?(?:lien|liens|url|adresse|site|vid[ée]o)(?:\\s+(?:de\\s+l['’]\\s*|du\\s+)?(?:ent|internet|web|pronote|coll[èe]ge))?\\s*:\\s*${LINK_SOURCE}(?:\\s*\\))?`,
  'giu'
);
const PARENTHESIZED_LINK = new RegExp(`\\(\\s*${LINK_SOURCE}\\s*\\)`, 'giu');
const LINK_AFTER_A_COLON = new RegExp(`[^\\S\\n]*[:–-][^\\S\\n]*${LINK_SOURCE}`, 'giu');
const LINK_AFTER_A_PREPOSITION = new RegExp(`(\\b(?:sur|via|depuis|avec|[àa]\\s+l['’]adresse)\\s+)${LINK_SOURCE}`, 'giu');
const ANY_LINK = new RegExp(LINK_SOURCE, 'giu');
export function withoutLinks(text: string): string {
  if (!LINK_TEST.test(text)) return text;
  const cleaned = text
    .replace(/^[^\S\n]*(?:https?:\/\/|www\.)\S+[^\S\n]*$/gimu, '')
    .replace(LINK_WITH_ITS_LABEL, '')
    .replace(PARENTHESIZED_LINK, '')
    .replace(LINK_AFTER_A_COLON, '')
    .replace(LINK_AFTER_A_PREPOSITION, '$1le lien')
    .replace(ANY_LINK, '(lien)')
    .replace(/[^\S\n]{2,}/gu, ' ')
    .replace(/[^\S\n]+(?=[.,;!?]|\n|$)/gu, '')
    .trim();
  return /\p{L}{3}/u.test(cleaned.replace(/\(lien\)/gu, '')) ? cleaned : text;
}

/** `recomposePastedText`, puis les émojis, puis les liens : le texte d'un devoir tel que les moteurs de découpage le lisent. */
export function recomposePastedHomework(text: string): string {
  return withoutLinks(withoutEmoji(recomposePastedText(text)));
}
