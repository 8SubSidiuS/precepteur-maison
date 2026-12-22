/**
 * Petites règles de français pour les phrases qui contiennent le prénom de l'enfant.
 * « d’EleveModele », « qu’Inès » mais « de Karim », « que Léo ».
 */

const ELIDING_START = /^[aeiouyàâäéèêëîïôöùûüœæh]/i;

/** Prénoms à h aspiré : « le livre de Hugo », pas « d’Hugo » (les autres h de prénoms sont muets : « d’Hélène »). */
const ASPIRATED_NAMES = /^(?:hugo|hans|harry|heidi)(?![\p{L}])/iu;

/**
 * « y » consonne, prononcé comme dans « yoga » ou « yaourt » : « de Yanis », « de Yasmine », « de Yann », « de Youssef », pas
 * « d’Yanis ». Sont épargnés les « y » voyelle (« d’Yves », « d’Yvonne », « d’Ysée », « d’Ylan ») et « yeux », « yeuse ».
 */
const CONSONANT_Y = /^y(?!eux|euse)[aeéèiou]/iu;

function elides(word: string): boolean {
  const text = word.trim();
  return ELIDING_START.test(text) && !ASPIRATED_NAMES.test(text) && !CONSONANT_Y.test(text);
}

/** Noms de choses à h aspiré courants chez les enfants (« de hockey », « de handball », « de hip-hop »), pas « d’hockey ». */
const ASPIRATED_H_THINGS =
  /^h(?:ockey|andball|and(?![\p{L}])|ip[-\s]?hop|amster|arry|[ée]ros|[ée]risson|arpe|ibou|omard|aricot|all(?![\p{L}])|amac|ache|angar|asard|aut|onte|urler|y[èe]ne|uit|ula|ooligan|ot[-\s]?dog|acker|obby)/iu;

/** Élision devant le nom d'une chose : voyelle ou h muet oui ; h aspiré, « y » consonne non ; un sigle s'épelle. */
function thingElides(label: string): boolean {
  const text = label.trim();
  if (!ELIDING_START.test(text)) return false;
  // Un sigle s'épelle : « d’EPS », « d’HG » (la lettre H se dit « ache »).
  if (/^\p{Lu}{2,}(?![\p{L}])/u.test(text)) return true;
  return !ASPIRATED_H_THINGS.test(text) && !CONSONANT_Y.test(text);
}

/** « de » + prénom avec élision. */
export function de(name: string): string {
  return elides(name) ? `d’${name}` : `de ${name}`;
}

/** « que » + prénom avec élision. */
export function que(name: string): string {
  return elides(name) ? `qu’${name}` : `que ${name}`;
}

/**
 * Un titre ou un mot entre guillemets français, avec des espaces INSÉCABLES : le guillemet fermant ne passe jamais seul
 * en début de ligne (« … cm\n» est bouclée »). Sans effet sur la voix : la clé d'une phrase lue gomme ces espaces.
 */
export function guillemets(text: string): string {
  return `«\u00A0${text}\u00A0»`;
}

/** Colle les guillemets déjà écrits dans un texte (« mot » → «\u00A0mot\u00A0») : pour un texte qu'on n'a pas fabriqué soi-même. */
export function glueGuillemets(text: string): string {
  return text.replace(/«[ \t]+/gu, '«\u00A0').replace(/[ \t]+»/gu, '\u00A0»');
}

/**
 * « de » + le nom d'une chose (une passion, une matière), qui peut commencer par un article :
 * « des animaux », « du foot », « de la musique », « de l’espace », mais aussi « d’Escalade » ou « de Judo ».
 * À réserver aux libellés de choses : pour un prénom, `de()` suffit (un prénom n'a pas d'article).
 * Le libellé reste tel que l'enfant l'a écrit : « Minecraft » ou « Pokémon » ne doivent pas perdre leur majuscule, et on ne
 * sait pas distinguer « Judo » de « Lego ». L'élision, elle, suit la prononciation : « de hockey », « de yoga », « d’escalade ».
 */
export function deLabel(label: string): string {
  const text = label.trim();
  const les = /^les\s+(\S.*)$/i.exec(text);
  if (les) return `des ${les[1]}`;
  const le = /^le\s+(\S.*)$/i.exec(text);
  if (le) return `du ${le[1]}`;
  const la = /^la\s+(\S.*)$/i.exec(text);
  if (la) return `de la ${la[1]}`;
  const l = /^l[’'](\S.*)$/i.exec(text);
  if (l) return `de l’${l[1]}`;
  return thingElides(text) ? `d’${text}` : `de ${text}`;
}

/** Surnoms courants des parents et des proches, par pronom (sans accents ni majuscules). */
const FEMININE_NICKNAMES = new Set(['maman', 'mam', 'mama', 'mamoune', 'mum', 'mom', 'mamie', 'mamy', 'meme', 'mamita', 'tata', 'tatie', 'tati', 'marraine', 'nounou']);
const MASCULINE_NICKNAMES = new Set(['papa', 'pap', 'pa', 'papi', 'papy', 'pepe', 'dad', 'daddy', 'tonton', 'parrain']);

/**
 * Pronom pour reprendre le surnom du parent : « elle » pour Maman ou « ta famille » (surnom vide),
 * « il » pour Papa. Un surnom inconnu (un prénom, « Jo ») ne dit pas qui il désigne : `null`, et la
 * phrase s'écrit sans pronom.
 */
export function parentPronoun(nickname: string): 'elle' | 'il' | null {
  const key = nickname
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  if (!key || FEMININE_NICKNAMES.has(key)) return 'elle';
  if (MASCULINE_NICKNAMES.has(key)) return 'il';
  return null;
}

/**
 * Le premier du mois s'écrit « 1er » (« jeudi 1er octobre », « 1er oct. 2026 »), mais `toLocaleDateString('fr-FR')` écrit « 1 octobre ».
 * `formatted` est la date déjà mise en forme, `date` le jour qu'elle dit : seul le premier jour est touché, et seul le nombre seul
 * (« 1 », jamais « 11 » ni « 2026-10-01 ») change.
 */
export function withFirstOrdinal(formatted: string, date: Date): string {
  return date.getDate() === 1 ? formatted.replace(/(^|\s)1(?=\s|$|,)/u, '$11er') : formatted;
}
