/**
 * Les abréviations d'un texte de 6e (français et anglais) : à quoi le point d'un mot abrégé sert dans le découpage en phrases du Lecteur.
 *
 * Une liste qui grandissait un mot à la fois laissait chaque passage trouver une abréviation de plus (« hab. », « tél. », « Alt. », « tab. », « e.g. »…).
 * Ici, la liste est écrite d'un coup pour l'usage scolaire (titres, références d'un livre ou d'un cahier, mois et jours, géographie, grammaire et dictionnaire,
 * sigles, anglais), et les cas qu'elle ne connaît pas sont couverts par des règles générales : une initiale, un sigle à points, un mot sans voyelle (« qqn. »),
 * un point suivi d'un mot qui ne peut pas ouvrir une phrase.
 *
 * Ce module ne contient que des données et des tests de mots : il ne coupe rien lui-même.
 */

import { ACTION_VERB_SOURCE, CLAUSE_START_VERB_SOURCE } from '../scaffolding-6e/action-verbs';
import { SCHOOL_ABBREVIATIONS } from '../scaffolding-6e/abbreviation-dots';

/**
 * Comment le point d'une abréviation se comporte devant le mot qui suit.
 * - `toujours` : la suite est son complément, même devant une majuscule (« av. J.-C. », « cf. Hugo », « p. XII ») ;
 * - `souple` : une minuscule, un chiffre ou une ponctuation derrière lui continue la phrase, une majuscule la finit (« le 12 oct. Pense… ») ;
 * - `titre` : le point est suivi d'un nom (« M. Dupont », « St. Patrick ») ; il finit la phrase seulement devant un mot qui ouvre une phrase (« Il », « Trace ») ;
 * - `initiale` : une lettre majuscule seule (« J. Verne »), mais aussi le nom d'un point (« le point A. Trace… ») ou d'une vitamine (« la vitamine C. Elle… ») ;
 * - `initiales` : plusieurs initiales (« J.-J. », « J. K. », « H.G. »), sans autre sens possible ;
 * - `siecle` : le « s. » d'un siècle, derrière un numéro en chiffres romains.
 */
export type AbbreviationKind = 'toujours' | 'souple' | 'titre' | 'initiale' | 'initiales' | 'siecle';

const words = (list: string): ReadonlySet<string> => new Set(list.trim().split(/\s+/u));
const union = (...lists: Array<ReadonlySet<string> | readonly string[]>): ReadonlySet<string> =>
  new Set(lists.flatMap((list) => [...list]));
const lowered = (list: readonly string[]): string[] => list.map((word) => word.toLowerCase());

/**
 * La liste des devoirs (`SCHOOL_ABBREVIATIONS`, tenue par le découpeur de devoirs) est la base : le Lecteur la lit au lieu d'en tenir une autre.
 * Ce module y ajoute ce que seul un texte à lire contient (jours et mois de l'anglais, grammaire et dictionnaire, adresses, civilités anglaises).
 */

/** Titres et civilités : le point est suivi d'un nom propre. La majuscule compte (« M. » n'est pas « m. », le mètre). */
const TITLES = union(
  SCHOOL_ABBREVIATIONS.titles,
  words(`
    Me Mgr Drs Prof Sts Stes Mlles
    Mr Mrs Ms Mx Messrs Rev Hon Sr Jr Mt Mts Pte
    Capt Cne Cdt Cpt Col Gal Gén Lt Sgt Adj
  `)
);

/**
 * Références d'un livre, d'un cahier ou d'un énoncé qui ne sont pas des mots et ne finissent jamais une phrase : elles introduisent toujours leur complément,
 * même devant une majuscule (« cf. Hugo », « par ex. Paris », « p. XII »).
 */
const ALWAYS = union(
  lowered(SCHOOL_ABBREVIATIONS.always),
  words(`
    approx p pp ex exo exos fig figs chap éd éds dir trad coll réf réfs n° tabl sc str
    ibid op cit sq sqq suiv resp spéc notam vs viz esp
    c.-à-d c-à-d p.ex i.e e.g
  `)
);

/**
 * Abréviations qui peuvent aussi finir une phrase ou qui sont aussi des mots : une majuscule derrière elles ouvre la phrase suivante.
 * Repris de la liste des devoirs : références devant un numéro (« doc. », « q. », « art. », « vol. »), jours et mois, « hab. », « alt. », « max. », « etc. »…
 * Ajoutés ici : jours et mois de l'anglais, géographie, grammaire et dictionnaire, adresses. « sept. » est traité à part (c'est aussi le nombre sept).
 */
const SOFT = union(
  lowered(SCHOOL_ABBREVIATIONS.beforeANumber),
  lowered(SCHOOL_ABBREVIATIONS.beforeLowercase),
  lowered(SCHOOL_ABBREVIATIONS.beforeLowercaseOrNumber),
  lowered(SCHOOL_ABBREVIATIONS.months),
  words(`
    ill ch id al no nos
    fév jan feb mar apr jun jul aug sep dec
    mon tue tues wed thu thur thurs fri sat sun
    lat long tel pop dens dép dépt rég arr
    adj adv fém masc sing plur pl pron prép conj interj loc inv intr tr trans
    boul bd ave rte
    prof profs trim sem bât prés imp fut subj ind compl attr
    a.m p.m
  `)
);

/** Les étiquettes d'une entrée de dictionnaire : « n. m. », « n. f. », « v. tr. », « adj. », « adv. », « loc. »… */
const DICTIONARY_LABELS = words(`
  n m f v nm nf adj adv fém masc sing plur pl pron prép conj interj loc inv intr tr trans pr
`);

/**
 * Sigles à points connus de l'école : « U.S.A. Il… » finit la phrase, « l'O.N.U. comme son père » la continue.
 * Écrits sans points ni tirets ; « J.-C. » (Jésus-Christ) et les points cardinaux composés (« S.-E. ») y sont aussi.
 */
const ACRONYMS = words(`
  USA UK UE EU ONU URSS SVT EPS JO CDI SNCF RATP TV BD PDG CEE TGV TER HLM PME OTAN OMS ONG PIB RF RFA RDA RU
  AR NB PS CM CE CP CM1 CM2 CE1 CE2 DM DS TP TD QCM EMC BCD CPE AESH PAI ENT SMS DVD CD PC WC ADN ARN OGM AM PM
  JC SE SO NE NO NNE NNO SSE SSO ENE ESE ONO OSO
`);

/** Unités qui suivent un nombre : « 5 m. » finit sa phrase, le point n'est pas celui d'une abréviation. */
const UNITS = words(`
  m g l h s t q a j km hm dam dm cm mm kg hg dag cg mg dl cl ml hl dal ha min mn sec ms mol
`);

/** Noms qui précèdent la lettre d'un point, d'un sommet, d'une vitamine… : « le point A. Trace… », « la vitamine C. Elle… ». */
const LABEL_NOUNS = words(`
  point points sommet sommets côté côtés segment segments droite droites demi-droite angle angles triangle rectangle carré losange parallélogramme
  cercle centre milieu plan figure vitamine groupe lettre case colonne ligne option réponse proposition cas hypothèse pot tube boîte échantillon
  expérience schéma document zone région extrémité origine abscisse ordonnée fraction nombre variable inconnue classe catégorie type
  niveau étape partie section sujet exercice question tableau
  vertex side line letter answer
`);

/**
 * Mots qui ouvrent une phrase (jamais le début d'un nom propre) : pronoms, déterminants, conjonctions, prépositions, adverbes, en français et en anglais.
 * Après une initiale ou un titre, un tel mot en majuscule est le début de la phrase suivante, pas un nom (« la vitamine C. Elle… », « Church St. It… »).
 */
const STARTERS = words(`
  il elle ils elles on je tu nous vous ce cet cette ces ça cela ceci celui celle ceux celles
  mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs un une quelques certains certaines plusieurs chaque tout tous toute toutes aucun aucune
  dans sur sous avec sans pour par en au aux chez vers selon depuis pendant après avant devant derrière entre contre
  quand lorsque si mais et ou donc puis ensuite enfin alors ainsi pourtant cependant comme que qui quel quelle quels quelles où comment pourquoi combien
  voici voilà aussi très parfois souvent toujours jamais déjà encore bientôt hier demain aujourd maintenant peut ni rien
  j c s n m t qu
  it he she we they i you the a an this that these those there here my our your his her its their then now after before but and so when what where who why how if in on at to for with by from of as no yes please also today tomorrow yesterday
`);

/** Mots qui peuvent ouvrir un nom propre (« M. Le Goff », « Mme De Gaulle ») : ils ne prouvent pas, seuls, qu'une phrase commence. */
const NAME_PARTICLES = words('le la les l de du des d');

const VOWELS = /[aeiouyàâäéèêëîïôöùûüœæ]/iu;
const ACTION_VERB = new RegExp(`^(?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})$`, 'iu');

/** Le mot abrégé sans son point final, ses parenthèses ni son élision (« d’hab. » → « hab »). */
export function abbreviationHead(token: string): string | null {
  const match = /^[(\[«"'“‘]*(.+?)\.[)\]»”"'’]*$/u.exec(token);
  if (!match) return null;
  return match[1].replace(/^(?:qu|[ldjmnstc])['’](?=\p{L})/iu, '');
}

/** Vrai si le mot est un nombre (« 5 », « 12,5 », « 1/50 », « 48° », « 51′ »). Après lui, un « m. » est le mètre et un « L. » le litre. */
export function isNumberToken(token: string | undefined): boolean {
  return token !== undefined && /^[(\[«"'“‘]*[−+-]?\d[\d.,/]*[²³°′″'"%]?[)\]]*$/u.test(token.replace(/[;:,]$/u, ''));
}

/** Vrai si le mot nomme ce que désigne une lettre qui le suit : « point », « sommet », « vitamine », « groupe »… */
export function isLabelNoun(token: string | undefined): boolean {
  if (token === undefined) return false;
  return LABEL_NOUNS.has(token.toLowerCase().replace(/^[(\[«"'“‘]+|[)\]»”"'’.,;:]+$/gu, ''));
}

/** Le mot, sans ponctuation autour ni élision : « L’eau » → « eau », « It’s » → « it », « Trace » → « trace ». */
function bareWord(token: string): string {
  return token
    .replace(/^[(\[«"'“‘—–-]+/u, '')
    .replace(/[)\]»”"'’.,;:!?…]+$/u, '')
    .toLowerCase();
}

/**
 * Vrai si ce mot (écrit avec une majuscule) ouvre une phrase plutôt qu'un nom propre : un pronom, un déterminant, un verbe de consigne.
 * `withParticles` : compte aussi « Le », « La », « Les », « De »… (une initiale ne précède jamais « Le » dans « J. Le Goff » aussi souvent qu'une lettre de figure
 * précède « Le liquide » ; un titre, lui, précède « Le » dans « M. Le Maire »).
 */
export function opensSentence(token: string | undefined, withParticles: boolean): boolean {
  if (token === undefined) return false;
  const base = bareWord(token);
  // Une lettre seule (« C. », « J. ») est une initiale ou le nom d'un point, pas le « c' » de « c'est » : seule une élision écrite compte.
  if (/^\p{L}$/u.test(base) && !/['’]/u.test(token)) return false;
  const elided = /^(\p{L}{1,2})['’]/u.exec(base);
  const word = elided ? elided[1] : base.replace(/['’].*$/u, '');
  if (NAME_PARTICLES.has(word)) return withParticles;
  return STARTERS.has(word) || ACTION_VERB.test(base);
}

/**
 * Comment le point de ce mot se comporte, ou `null` si ce n'est pas une abréviation (un mot ordinaire, une unité après un nombre).
 * `previous` est le mot juste avant : un « m. » après « 5 » est le mètre, un « L. » après « 5 » est le litre.
 */
export function abbreviationKind(token: string, previous?: string, next?: string): AbbreviationKind | null {
  const head = abbreviationHead(token);
  if (head === null || head === '') return null;
  const afterNumber = isNumberToken(previous);
  const low = head.toLowerCase();
  // « apr. J.-C. » (après) ou « 12 Apr. » (avril en anglais) : seul ce qui suit les distingue.
  if (low === 'apr') return /^J\.?-?C/u.test(next ?? '') ? 'toujours' : 'souple';

  // « J.-C. », « U.S.A. », « S.-E. », « J.-J. », « J.K. », « H. G. » : des lettres majuscules séparées par des points.
  if (/^\p{Lu}(?:\.-?\p{Lu})+$/u.test(head)) {
    return ACRONYMS.has(head.replace(/[.-]/gu, '')) ? 'souple' : 'initiales';
  }
  if (/^\p{Lu}$/u.test(head)) return head === 'M' && !afterNumber ? 'titre' : 'initiale';
  if (TITLES.has(head)) return 'titre';
  // « s. » après « VIIIe » est le siècle ; « 5 s. » est la seconde.
  if (/^ss?$/u.test(head) && /^[(\[«"'“‘]*[IVXLC]+(?:e|er|ème)$/u.test(previous ?? '')) return 'siecle';
  if (afterNumber && UNITS.has(head)) return null;
  // « sept. » est un mois derrière un quantième (« le 12 sept. à 8 h »), sinon le nombre sept (« Il y en a sept. »). « Sept. » en majuscule est le mois.
  if (low === 'sept') return head === 'Sept' || afterNumber || previous === '1er' ? 'souple' : null;
  if (ALWAYS.has(low)) return 'toujours';
  // Une étiquette de dictionnaire ou de grammaire (« chat : n. m. Petit animal… », « chanter : v. tr. Produire… ») ouvre une définition : la majuscule qui suit n'ouvre pas une phrase.
  // Elle est reconnue derrière deux-points ou derrière une autre étiquette ; ailleurs (« Relève les adj. Puis… »), elle peut finir la phrase.
  if (DICTIONARY_LABELS.has(low) && (/:$/u.test(previous ?? '') || (previous !== undefined && DICTIONARY_LABELS.has(abbreviationHead(previous)?.toLowerCase() ?? '')))) return 'toujours';
  if (SOFT.has(low)) return 'souple';
  // Une lettre minuscule seule : « l. 3 », « v. 12 », « q. 2 », « t. 2 », « n. f. » (dictionnaire).
  if (/^\p{Ll}$/u.test(head)) return 'souple';
  // Un mot sans voyelle (« qqn », « tjrs », « ctr »...) est une abréviation : aucun mot ne s'écrit sans voyelle.
  // Derrière un nombre, ce mot est plutôt un symbole d'unité (« 440 Hz. », « 60 dB. », « 230 V. », « 10 kWh. ») : il finit sa phrase.
  if (/^\p{L}{2,5}$/u.test(head) && !VOWELS.test(head) && !UNITS.has(low)) return afterNumber ? null : 'souple';
  return null;
}
