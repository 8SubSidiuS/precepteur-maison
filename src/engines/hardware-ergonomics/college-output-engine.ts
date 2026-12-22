/**
 * [JALON 2 — TOME 1 SECTION 3] Moteur des 2 Modes de Sortie vers le Collège
 *
 * MODE 1 : « Guide de Recopie Minimale » (Mode Cahier Papier — Tome 1 §3.1)
 * - Préserve les réponses intégrales ; la fenêtre d'empan réduit la charge de recopie sans retirer de mots (recette du 19 octobre, D1 :
 *   « cahier tronqué »). Le Compresseur Essentiel 6e (`compressNotebookLineToEssential6e`) reste disponible pour ses usages explicites.
 * - Gabarit Visuel « Miroir de Cahier Seyès » : respecte les codes couleurs du collège (Titre/N° en Rouge à 2 carreaux de la marge, corps en Bleu, résultat souligné en Vert/Rouge, icône ↩️ À la ligne).
 * - Fenêtre d'Empan Visuel : découpe le texte en briques respirables de 3 à 4 mots pilotables à la barre `Espace` (100% lumière sur le groupe actif, 30% sur le reste, ✅ sur les groupes déjà copiés).
 * - Aide orthographique vocale (« 🎧 Dicte-moi mes 3 mots ») avec repérage des lettres muettes ou pièges (ex: isocèle, terminaisons -ent muettes).
 *
 * MODE 2 : « Export Propre PAP / Cartable Numérique » (Impression Bandelette 16cm ou Dépôt ENT — Tome 1 §3.2)
 * - Bandelette Cahier 16 cm de largeur (pour ne jamais dépasser d'un cahier 21x29,7 ou 24x32 ni couvrir la marge rouge du professeur) entourée de pointillés de découpe ✂️.
 * - Certificat discret d'Autonomie Pédagogique (Anti-Soupçon d'IA pour l'Enseignant) + Option « Brouillon joint ».
 * - Classement par « Ponts-Couleurs » & Nommage automatique normalisé (`YYYY-MM-DD_Matiere_ExRef_Prenom.pdf`).
 */

import { isHomeworkAnswer } from '@/shared/homeworkAnswer';
import type { SlicedHomeworkMission } from '../../ai/schemas/monoconsigne.schema';
import { localIsoDay } from '../daily-life/day-clock';
import { recomposePastedHomework } from '../pasted-text';
import { maskAbbreviationDots, unmaskDots } from '../scaffolding-6e/abbreviation-dots';
import { getPreset6eHomeworkMissions, SUBJECT_BRIDGE_METADATA } from '../scaffolding-6e/monoconsigne-slicer';

export interface VisualSpanChunk {
  chunkIndex: number;
  lineIndex: number;
  wordsText: string;
  wordCount: number;
  colorStyle: 'ROUGE_TITRE_2_CARREAUX' | 'BLEU_CORPS' | 'SOULIGNE_RESULTAT_VERT';
  isEndOfLine: boolean;
  ttsPhoneticHint: string; // Texte lu par "🎧 Dicte-moi mes 3 mots" (avec alerte lettre muette/orthographe)
}

export interface SeyesNotebookGuide {
  reassuringBannerText: string;
  totalLinesCount: number;
  totalWordsCount: number;
  lines: {
    lineNumber: number;
    indentationCarreaux: number;
    colorRole: 'ROUGE_TITRE' | 'BLEU_CALCUL_ET_PHRASE';
    underlineColor: 'VERT' | 'ROUGE' | 'AUCUN';
    rawLineText: string;
    chunks: VisualSpanChunk[];
  }[];
  allFlatChunks: VisualSpanChunk[];
}

export interface PapStrip16cmExport {
  normalizedFileName: string;
  bridgeColorFolderLabel: string;
  bridgeIcon: string;
  stripWidthCm: 16;
  leftTeacherMarginCm: 3.5;
  headerDateFormatted: string;
  subjectLabel: string;
  exerciseReference: string;
  learnerName: string;
  formattedAnswerLines: {
    stepBadge: string;
    finalText: string;
    underlinedConclusion: string;
    childInitialDraft: string;
  }[];
  autonomyCertificateText: string;
}

/** Un numéro de ligne ou de question en tête : « 2) », « b) », « 3. ». */
const LEADING_LINE_MARKER = /^(?:\d+\)|[a-d]\)|\d+\.)$/u;
/**
 * Compresseur Essentiel 6e (Tome 1 §3.1.1) :
 * Condense une ligne de réponse pour supprimer les formulations de brouillon trop longues
 * et garantir que chaque question reste dans l'enveloppe de 25 à 35 mots au total.
 * Elle n'est plus appliquée automatiquement au guide de recopie, qui garde chaque réponse entière (recette du 19 octobre, D1).
 */
export function compressNotebookLineToEssential6e(
  rawLineInput: string,
  maxWordsPerLine: number = 14
): string {
  // Une ligne collée peut arriver avec « e » puis accent, ou des ligatures : les expressions ci-dessous écrivent « é » en un seul signe.
  const rawLine = recomposePastedHomework(rawLineInput);
  const safeMaxWords = Number.isFinite(maxWordsPerLine)
    ? Math.max(1, Math.min(20, Math.trunc(maxWordsPerLine)))
    : 14;
  // La phrase de brouillon retirée laisse une minuscule en tête de phrase (« À la question, la longueur… ») : on la remet.
  let capitalizeAt: number | null = null;
  const stripped = rawLine.replace(
    /(?<![\p{L}])(?:Pour r[ée]pondre [àa] la question|On peut en d[ée]duire que|Je pense que|[ÀA] la question)(?![\p{L}])\s*,?\s*/giu,
    (match: string, offset: number) => {
      if (capitalizeAt === null && (offset === 0 || LEADING_LINE_MARKER.test(rawLine.slice(0, offset).trim()))) {
        capitalizeAt = offset;
      }
      return '';
    }
  );
  let cleaned = stripped.replace(/\s+/g, ' ').trim();
  if (capitalizeAt !== null) {
    cleaned = cleaned.replace(/^((?:\d+\)|[a-d]\)|\d+\.)\s*)?(\p{Ll})/u, (_all, marker: string | undefined, letter: string) => `${marker ?? ''}${letter.toUpperCase()}`);
  }

  const words = cleaned.split(' ').filter((w) => w.length > 0);
  if (words.length <= safeMaxWords) {
    return cleaned;
  }
  // La coupe garde toujours un nombre, et son unité : le premier nombre de la ligne (« 142,5 », « 1 425 ») et le mot qui le suit
  // (« m », « € », « mètres », « billes »), même si la ligne dépasse alors le palier d'un mot ou deux. « Le périmètre du
  // rectangle est égal à 146 m » ne devient pas « …est égal. », ni « …est de 18 degrés Celsius » « …est de 18. ».
  let keepUntil = -1;
  for (let index = LEADING_LINE_MARKER.test(words[0]) ? 1 : 0; index < words.length; index += 1) {
    if (/\d/u.test(words[index])) {
      keepUntil = index;
      break;
    }
  }
  if (keepUntil >= 0) {
    // Un nombre écrit avec des espaces (« 1 425 ») tient en plusieurs mots, comme son unité.
    while (keepUntil + 1 < words.length && /\d$/u.test(words[keepUntil]) && /^\d{3}(?![\d])/u.test(words[keepUntil + 1])) keepUntil += 1;
    if (keepUntil + 1 < words.length && UNIT_AFTER_NUMBER.test(words[keepUntil + 1])) keepUntil += 1;
  }
  // On ne coupe jamais un nombre en deux (« 1 | 425 € » donnerait « 1 ») : si la coupe tombe dans un nombre à espaces,
  // on s'arrête avant lui.
  let cut = Math.max(safeMaxWords, keepUntil + 1);
  while (cut > 1 && cut > keepUntil + 1 && /\d$/u.test(words[cut - 1]) && /^\d{3}(?![\d])/u.test(words[cut])) cut -= 1;
  // « La vitesse est de 18 km/h car il a parcouru 45 km en 2 h 30 min » : le résultat vient AVANT sa justification. La coupe ne garde pas la
  // proposition du dernier nombre (« …c'est-à-dire 2,5 heures. », sans le résultat) ni un début de justification (« …car le carré de la plus longue. ») :
  // elle s'arrête devant le dernier « car », « parce que », « puisque » ou « mais » (sans nombre derrière) dont ce qui précède tient dans la ligne.
  for (const connector of [...cleaned.matchAll(/(?<![\p{L}])(?:(?:car|puisque|mais|parce\s+que)(?![\p{L}])|parce\s+qu['’])/giu)].reverse()) {
    if (connector.index === undefined || connector.index === 0) continue;
    const assertion = cleaned.slice(0, connector.index).replace(/[\s,;:]+$/u, '');
    const assertionWords = assertion.split(' ').filter((word) => word.length > 0);
    const after = cleaned.slice(connector.index);
    // Après « car » ou « puisque », un nombre est une justification ; après « mais », il peut être le résultat (« …146 m, mais comme il y a un portail de
    // 3,5 m, la longueur est de 142,5 m ») : la coupe ne se fait alors pas devant « mais ».
    const numberBeforeOnly = /^mais/iu.test(after) ? !/\d/u.test(after) : /\d/u.test(assertion) || !/\d/u.test(after);
    const bareMarkerOnly = assertionWords.length === 1 && LEADING_LINE_MARKER.test(assertionWords[0]);
    if (assertionWords.length >= 3 && assertionWords.length <= safeMaxWords && numberBeforeOnly && !bareMarkerOnly) {
      return /[.!?]$/u.test(assertion) ? assertion : `${assertion}.`;
    }
  }
  // Une phrase-réponse qui rappelle la donnée avant le résultat (« Léa avait 24 billes… , il lui reste donc 16 billes. ») perdrait son résultat
  // à la coupe après le premier nombre : la ligne garde alors la proposition qui porte le dernier nombre (jamais une ligne de calcul : son
  // « = » est recopié en entier ailleurs).
  const resultClause = clauseOfLastNumber(cleaned, words, cut, safeMaxWords);
  let sliced = resultClause !== null ? resultClause.replace(/\.$/u, '') : words.slice(0, cut).join(' ').replace(/[,:;]+$/, '');
  // Rien ne reste en suspens à la fin : « …pour ses. », « …plus forte que. », « …égal à. », « …pour ses trois. ».
  for (let guard = 0; guard < 4; guard += 1) {
    const next = sliced.replace(PLURAL_DETERMINER_AND_NUMBER_AT_END, '').replace(DANGLING_WORDS_AT_END, '').replace(/[,:;]+$/, '').trim();
    if (next === sliced) break;
    sliced = next;
  }
  return /[.!?]$/.test(sliced) ? sliced : `${sliced}.`;
}

/**
 * La proposition qui porte le dernier nombre d'une phrase-réponse trop longue (« …, il lui reste donc 16 billes. » → « Il lui reste donc 16 billes. »),
 * avec son numéro de ligne s'il y en a un. `null` quand la coupe ordinaire garde déjà ce nombre, quand la ligne n'a qu'un nombre, quand c'est une ligne de
 * calcul (« = »), ou quand la proposition est elle-même trop longue.
 */
function clauseOfLastNumber(cleaned: string, words: string[], cut: number, maxWords: number): string | null {
  if (cleaned.includes('=')) return null;
  const first = LEADING_LINE_MARKER.test(words[0]) ? 1 : 0;
  // Les nombres de la ligne : « 1 425 » est un seul nombre (ses tranches de trois chiffres suivent un mot qui finit par un chiffre).
  const numberStarts: number[] = [];
  let lastNumberWord = -1;
  for (let index = first; index < words.length; index += 1) {
    if (!/\d/u.test(words[index])) continue;
    const continuesPrevious = index > first && /\d$/u.test(words[index - 1]) && /^\d{3}(?![\d])/u.test(words[index]);
    if (!continuesPrevious) numberStarts.push(index);
    lastNumberWord = index;
  }
  if (numberStarts.length < 2 || lastNumberWord < cut) return null;

  const marker = first === 1 ? `${words[0]} ` : '';
  const body = words.slice(first).join(' ');
  const clauses = body.split(/(?<=[,;:])\s+|\s+(?=soit\s)/iu).map((clause) => clause.trim()).filter((clause) => clause.length > 0);
  let at = -1;
  for (let index = clauses.length - 1; index >= 0; index -= 1) {
    if (/\d/u.test(clauses[index])) {
      at = index;
      break;
    }
  }
  if (at <= 0) return null;
  let clause = clauses.slice(at).join(' ').replace(/[,:;]+$/, '').replace(/^(?:et|puis|alors|ensuite|mais|donc)\s+/iu, '').trim();
  if (clause.split(' ').length > maxWords + 4) return null;
  clause = clause.charAt(0).toUpperCase() + clause.slice(1);
  return `${marker}${/[.!?]$/.test(clause) ? clause : `${clause}.`}`;
}

/** Le mot qui suit un nombre et en est l'unité ou le nom : « m », « €», « mètres », « degrés », « billes ». */
const UNIT_AFTER_NUMBER =
  /^(?:[€%°]|(?:k|h|da|d|c|m)?m[²³]?|(?:k|m|c|d)?g|(?:m|c|d|h|k)?l|t|h|min|s|(?:\p{L}+(?:s|x)))[.,;:!?]*$/iu;
/** Des mots qui ne finissent jamais une phrase : la coupe ne laisse pas « …pour ses. », « …plus forte que. » ou « …égal à. ». */
const DANGLING_WORDS_AT_END = new RegExp(
  `(?:\\s+(?:[+\\-×÷=]|${[
    'et', 'ou', 'de', 'du', 'des', 'à', 'au', 'aux', 'le', 'la', 'les', 'un', 'une', 'pour', 'avec', 'dans', 'sur', 'par',
    'que', 'qui', 'dont', 'où', 'ce', 'cet', 'cette', 'ces', 'son', 'sa', 'ses', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes',
    'notre', 'nos', 'votre', 'vos', 'leur', 'leurs', 'est', 'sont', 'a', 'ont', 'était', 'étaient', 'ne', 'se', 'en', 'y',
    'très', 'plus', 'moins', 'aussi', 'donc', 'car', 'mais', 'comme', 'si', 'quand', 'pendant', 'après', 'avant', 'vers',
    'chez', 'sous', 'sans', 'entre', 'alors', 'puis', 'ensuite', 'ainsi',
    // Un sujet sans son verbe ne finit pas une phrase : « Ulysse n’est pas le plus fort mais il. »
    'il', 'elle', 'on', 'ils', 'elles', 'je', 'tu', 'nous', 'vous',
    // « …croient qu’il. », « …si l’on. » : une conjonction élidée avec son pronom ne finit pas non plus une phrase.
    "(?:qu|s)['’](?:il|ils|elle|elles|on|un|une)", "[dl]['’](?:un|une)", "l['’]on",
    // « …mais elle n'a. » : un verbe nié dont le « pas » manque.
    "n['’](?:a|est|ont|y)",
  ].join('|')}))+[,:;]*$`,
  'iu'
);

/** « …pour ses trois » : un déterminant pluriel et son nombre, coupés avant leur nom. */
const PLURAL_DETERMINER_AND_NUMBER_AT_END =
  /\s+(?:les|des|ses|mes|tes|ces|nos|vos|leurs|aux)\s+(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|vingt)[,:;]*$/iu;

const NON_SILENT_ENT_WORDS_6E = new Set([
  'seulement',
  'vraiment',
  'comment',
  'souvent',
  'moment',
  'élément',
  'element',
  'segment',
  'document',
  'quotient',
  'continent',
  'parent',
  'client',
  'présent',
  'present',
  'absent',
  'différent',
  'different',
  'précédent',
  'precedent',
  'équivalent',
  'equivalent',
  'transparent',
  'adolescent',
  'argent',
  'serpent',
  'talent',
  'torrent',
  'accent',
  'agent',
  'patient',
  'ingrédient',
  'ingredient',
  'nutriment',
  'sédiment',
  'sediment',
  'orient',
  'occident',
  'vent',
  'dent',
  'cent',
  'aliment',
  'monument',
  'instrument',
  'vêtement',
  'vetement',
  'bâtiment',
  'batiment',
  'mouvement',
  'changement',
  'classement',
  'entraînement',
  'entrainement',
  'stationnement',
  'raisonnement',
  'environnement',
  'gouvernement',
  'appartement',
  'département',
  'departement',
  'médicament',
  'medicament',
  'complément',
  'complement',
  'événement',
  'evenement',
  'règlement',
  'reglement',
  'jugement',
  'logement',
  'traitement',
  'équipement',
  'equipement',
  'sentiment',
  'fragment',
  'pigment',
  'ciment',
  'froment',
  'jument',
  'sarment',
  'serment',
  'tourment',
]);

const SILENT_MENT_PLURAL_VERBS_6E = new Set([
  'aiment',
  'forment',
  'ferment',
  'nomment',
  'sèment',
  'sement',
  'calment',
  'arment',
  'rament',
  'allument',
  'consomment',
  'transforment',
  'informent',
  'confirment',
  'estiment',
  'expriment',
  'impriment',
  'suppriment',
  'animent',
  'riment',
  'abîment',
  'abiment',
  'entament',
  'réclament',
  'reclament',
  'acclament',
  'proclament',
  'blâment',
  'blament',
  'assument',
  'résument',
  'resument',
  'parfument',
  'fument',
]);

/** Le mot qui précède un verbe au pluriel : « ils », « elles », « qui », « ne », « se », ou un nom en -s/-x (« frères », « enfants »). */
const PLURAL_SUBJECT_BEFORE_VERB = /^(?:ils|elles|qui|ne|n|se|s|[\p{L}'’-]*[sx])$/iu;
/** En tête d'empan, on ne voit pas le sujet : seules les formes qui ressemblent à un verbe au pluriel comptent. */
const VERB_SHAPED_ENT = /(?:ient|aient|ennent|ivent|rent|issent|uent)$/iu;

function isLikelySilentPluralVerbEnt(wordRaw: string): boolean {
  const lower = wordRaw.toLowerCase();
  const stripped = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (lower.length < 5 || !lower.endsWith('ent')) return false;
  if (NON_SILENT_ENT_WORDS_6E.has(lower) || NON_SILENT_ENT_WORDS_6E.has(stripped)) return false;
  // Les mots en -ment de 6+ lettres sont presque tous des adverbes (rapidement, exactement) ou des noms en -ment,
  // sauf les verbes du 1er groupe dont le radical se termine par -m (aiment, forment, ferment, consomment...).
  if (lower.endsWith('ment')) {
    return SILENT_MENT_PLURAL_VERBS_6E.has(lower) || SILENT_MENT_PLURAL_VERBS_6E.has(stripped);
  }
  return true;
}

/**
 * Détecte les pièges orthographiques, lettres muettes ou nombres décimaux dans un empan de 3-4 mots
 * pour les épeler doucement lors du clic sur « 🎧 Dicte-moi mes 3 mots » (Tome 1 §3.1.4).
 */
export function buildTtsHintForChunk(wordsText: string): string {
  if (/(?<![\p{L}])isoc[èe]les?(?![\p{L}])/iu.test(wordsText)) {
    return `${wordsText} — isocèle, avec un C, un E accent grave et un E muet à la fin.`;
  }
  if (/(?<![\p{L}])Personne(?![\p{L}])/u.test(wordsText)) {
    return `${wordsText} — attention, majuscule à Personne et deux N : P, E, R, S, O, N, N, E.`;
  }
  if (/(?<![\p{L}])personnes?(?![\p{L}])/iu.test(wordsText)) {
    return `${wordsText} — attention aux deux N de personne : P, E, R, S, O, N, N, E.`;
  }
  if (/(?<![\p{L}])p[ée]rim[èe]tres?(?![\p{L}])/iu.test(wordsText)) {
    return `${wordsText} — accent aigu sur le premier E et accent grave sur le deuxième E de périmètre.`;
  }
  if (/(?<!\d)142[,.]5(?!\d)/.test(wordsText)) {
    return `${wordsText} — cent-quarante-deux virgule cinq.`;
  }
  if (/(?<!\d)(?:1\s*425|1425)(?!\d)/.test(wordsText)) {
    // L'unité n'est dite que si elle est écrite : « 1 425 m » ne devient pas des euros.
    return `${wordsText} — mille-quatre-cent-vingt-cinq${/€|euros?/iu.test(wordsText) ? ' euros' : ''}.`;
  }
  // Détection ciblée des terminaisons verbales pluriel muettes en -ent (ex: croient, viennent, écrivent, préparent, répètent)
  // avec frontières Unicode (?<![\p{L}])...(?![\p{L}]) pour ne jamais tronquer les lettres accentuées (é, è, ê).
  // Un nom ou un adjectif en -ent (« récent », « incident », « content ») se prononce [ã] : l'indice n'est donné que si le mot
  // suit un sujet pluriel (« ils », « elles », un nom en -s ou -x) ou, en tête d'empan, s'il a la forme d'un verbe au pluriel.
  const wordList = wordsText.split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter(Boolean);
  const silentVerbMatch = wordList.find((word, index) => {
    if (!/^\p{L}{3,}ent$/iu.test(word) || !isLikelySilentPluralVerbEnt(word)) return false;
    return index > 0 ? PLURAL_SUBJECT_BEFORE_VERB.test(wordList[index - 1]) : VERB_SHAPED_ENT.test(word);
  });
  if (silentVerbMatch) {
    return `${wordsText} — attention à la terminaison muette E, N, T à la fin de « ${silentVerbMatch} ».`;
  }
  return wordsText;
}

/**
 * Un mot qui ferme ou complète le précédent : « » », « ? », « : », « €. » (ponctuation et symboles de fin), « m », « cm² », « euros » derrière
 * un nombre, « 52 » derrière « p. », « Ex. » ou « n° ». Une brique ne s'ouvre jamais sur lui : « € » seul, « » » seul ou « 52 » séparé de « p. »
 * ne se recopient pas.
 */
const CLOSING_MARK_START = /^[»”)\]!?:;,.…%‰€$£°]/u;
const MEASURE_UNIT_AFTER_NUMBER =
  /^(?:(?:km|hm|dam|dm|cm|mm|m)[²³]?|kg|mg|g|t|L|l|dL|cL|mL|ha|h|min|s|km\/h|m\/s|°C|euros?|mètres?|litres?|grammes?|kilos?|secondes?|minutes?|heures?|jours?|semaines?|mois|ans|fois)(?![\p{L}\d])/u;
/** Une unité qui n'est pas un mot de la phrase : elle peut être suivie de la seconde partie d'une mesure (« 12 h 30 », « 3 m 50 », « 2 kg 300 g »). */
const COMPOUND_MEASURE_UNIT = /^(?:(?:km|hm|dam|dm|cm|mm|m)|kg|mg|g|t|L|l|dL|cL|mL|h|min|s|€|euros?|ans|mois)$/u;
const REFERENCE_WORD = /^(?:ex|exo|exos|exercices?|p|pp|pages?|n°|no|fig|figs|l|ll|v|chap|q|questions?|activités?|problèmes?|leçons?|unités?)\.?$/iu;
const OPENING_MARK_ONLY = /^[«“(\[]$/u;

/**
 * Les mots d'une ligne, et pour chacun : doit-il rester avec le mot d'avant (`continuesPrevious`) ? C'est le cas du suivant d'un nombre écrit avec
 * des espaces (« 4 500 », « 12 345 678 » : une brique ne montre jamais « = 4 » puis « 500 m », lu « quatre » puis « cinq cents mètres »), d'une
 * ponctuation ou d'un symbole de fin, d'une unité derrière son nombre, d'un numéro derrière « p. » ou « Ex. », et de ce qui suit « « » ou « ( ».
 */
function wordsAndNumberGroups(lineText: string): { words: string[]; continuesPrevious: boolean[]; sticksHard: boolean[] } {
  const words: string[] = [];
  const continuesPrevious: boolean[] = [];
  // Un mot qui ne se détache jamais du précédent (unité, ponctuation, numéro de page) : le second morceau d'une mesure (« 30 » dans « 12 h 30 »)
  // s'en distingue, car « 1 h 15 min 30 s » plus long qu'une brique se coupe avant « 15 » ou « 30 », jamais avant « min » ou « s ».
  const sticksHard: boolean[] = [];
  for (const word of lineText.trim().split(/\s+/)) {
    if (word.length === 0) continue;
    const previous = words[words.length - 1];
    const beforePrevious = words[words.length - 2];
    // Un groupe de 3 chiffres derrière un groupe de 1 à 3 chiffres qui ne suit pas une virgule ni un point (« 142,5 500 » n'en est pas un).
    const thousandsGroup = previous !== undefined && /^\d{3}(?!\d)/u.test(word) && /(?<![\d.,])\d{1,3}$/u.test(previous);
    const closing = previous !== undefined && CLOSING_MARK_START.test(word);
    const unit = previous !== undefined && /\d[.,;:)]*$/u.test(previous) && MEASURE_UNIT_AFTER_NUMBER.test(word);
    const reference = previous !== undefined && /^\d+(?:[-–]\d+)?[.,;:)]*$/u.test(word) && REFERENCE_WORD.test(previous);
    const afterOpening = previous !== undefined && OPENING_MARK_ONLY.test(previous);
    // La seconde partie d'une mesure : « 30 » dans « 12 h 30 », « 50 » dans « 3 m 50 », « 15 » dans « 1 h 15 min ».
    const secondPart =
      previous !== undefined && beforePrevious !== undefined && /^\d{1,3}$/u.test(word) && COMPOUND_MEASURE_UNIT.test(previous) && /\d$/u.test(beforePrevious);
    const hard = thousandsGroup || closing || unit || reference || afterOpening;
    continuesPrevious.push(hard || secondPart);
    sticksHard.push(hard);
    words.push(word);
  }
  return { words, continuesPrevious, sticksHard };
}

/**
 * Découpe une phrase en briques respirables de `maxWordsPerChunk` mots au plus (3 à 4 mots par défaut, Tome 1 §3.1.3).
 * Un nombre à espaces (« 1 425 »), son unité (« € », « m »), une ponctuation de fin (« » », « ? ») et une référence (« p. 52 ») ne sont jamais coupés
 * entre deux briques : la brique s'arrête avant eux (sauf s'ils sont plus longs qu'une brique entière).
 */
export function splitLineIntoVisualSpanChunks(
  lineText: string,
  lineIndex: number,
  colorStyle: 'ROUGE_TITRE_2_CARREAUX' | 'BLEU_CORPS' | 'SOULIGNE_RESULTAT_VERT',
  startingChunkIndex: number,
  maxWordsPerChunk: number = 3
): VisualSpanChunk[] {
  const safeMaxWords = Number.isFinite(maxWordsPerChunk)
    ? Math.max(1, Math.min(10, Math.trunc(maxWordsPerChunk)))
    : 3;
  const { words, continuesPrevious, sticksHard } = wordsAndNumberGroups(lineText);

  if (words.length === 0) return [];

  const chunks: VisualSpanChunk[] = [];
  let start = 0;
  while (start < words.length) {
    let end = Math.min(words.length, start + safeMaxWords);
    if (end < words.length && continuesPrevious[end]) {
      let groupStart = end;
      while (groupStart > start && continuesPrevious[groupStart]) groupStart -= 1;
      if (groupStart > start) {
        end = groupStart;
      } else {
        // La suite collée est plus longue qu'une brique : elle se coupe là où le mot suivant n'est ni une unité ni une ponctuation.
        let cut = end;
        while (cut > start + 1 && sticksHard[cut]) cut -= 1;
        if (!sticksHard[cut]) end = cut;
      }
    }
    const slice = words.slice(start, end);
    const wordsText = slice.join(' ');
    const isEndOfLine = end >= words.length;
    chunks.push({
      chunkIndex: startingChunkIndex + chunks.length,
      lineIndex,
      wordsText,
      wordCount: slice.length,
      colorStyle: isEndOfLine && colorStyle === 'BLEU_CORPS' ? 'SOULIGNE_RESULTAT_VERT' : colorStyle,
      isEndOfLine,
      ttsPhoneticHint: buildTtsHintForChunk(wordsText),
    });
    start = end;
  }

  return chunks;
}

/**
 * Construit le « Guide de Recopie Minimale » (Mode 1 — Cahier Papier Seyès)
 * avec fenêtre d'empan de 3-4 mots pilotée à la barre `Espace`.
 */
export function buildMinimalCopyNotebookGuide(
  mission: SlicedHomeworkMission,
  customStepLines?: Record<number, string>,
  maxWordsPerSpan: number = 3
): SeyesNotebookGuide {
  const rawLines: {
    indentationCarreaux: number;
    colorRole: 'ROUGE_TITRE' | 'BLEU_CALCUL_ET_PHRASE';
    underlineColor: 'VERT' | 'ROUGE' | 'AUCUN';
    text: string;
  }[] = [
    {
      indentationCarreaux: 2,
      colorRole: 'ROUGE_TITRE',
      underlineColor: 'ROUGE',
      text: `${mission.exerciseReference} (${mission.subjectLabel})`,
    },
  ];

  const copyable = mission.steps.filter(isHomeworkAnswer);
  for (const step of copyable) {
    const customStepText = customStepLines?.[step.stepNumber]?.trim();
    // Une réponse appartient à l'enfant : ni résumé automatique, ni coupe par nombre de mots (une coupe peut supprimer une négation,
    // une condition, ou le résultat d'une ligne de calcul). La fenêtre d'empan découpe ensuite la ligne entière en groupes de recopie.
    // Seules les anciennes lignes de modèle peuvent contenir ce marqueur technique.
    const rawLineText = customStepText || step.completedLineForNotebook.replace(/\s*->\s*Résultat validé\.?$/i, '.');
    const paragraphs = rawLineText.split(/\r\n|[\n\r\u2028\u2029]/u);
    paragraphs.forEach((text, index) => rawLines.push({
      indentationCarreaux: 0,
      colorRole: 'BLEU_CALCUL_ET_PHRASE',
      underlineColor: step === copyable.at(-1) && index === paragraphs.length - 1 ? 'VERT' : 'AUCUN',
      text,
    }));
  }

  let runningChunkIndex = 0;
  const allFlatChunks: VisualSpanChunk[] = [];

  const structuredLines = rawLines.map((line, idx) => {
    const style =
      line.colorRole === 'ROUGE_TITRE' ? 'ROUGE_TITRE_2_CARREAUX' : 'BLEU_CORPS';
    const chunks = splitLineIntoVisualSpanChunks(
      line.text,
      idx,
      style,
      runningChunkIndex,
      maxWordsPerSpan
    );
    runningChunkIndex += chunks.length;
    allFlatChunks.push(...chunks);

    return {
      lineNumber: idx + 1,
      indentationCarreaux: line.indentationCarreaux,
      colorRole: line.colorRole,
      underlineColor: line.underlineColor,
      rawLineText: line.text,
      chunks,
    };
  });

  const totalWordsCount = allFlatChunks.reduce((acc, c) => acc + c.wordCount, 0);
  const answerLinesCount = Math.max(1, structuredLines.length - 1);

  return {
    reassuringBannerText: `${answerLinesCount} ${answerLinesCount > 1 ? 'réponses' : 'réponse'} à recopier (${totalWordsCount} mots découpés en ${allFlatChunks.length} empans de ${maxWordsPerSpan} mots au plus).`,
    totalLinesCount: structuredLines.length,
    totalWordsCount,
    lines: structuredLines,
    allFlatChunks,
  };
}

/** Le corrigé livré est la seule source des groupes préenregistrables du Cahier. */
export function presetNotebookSpeech(missionId: string, spanWords: number): Map<string, string> {
  const preset = getPreset6eHomeworkMissions().find((mission) => mission.missionId === missionId);
  const clips = new Map<string, string>();
  if (!preset) return clips;
  const operations: Record<string, string> = { '×': 'fois', '÷': 'divisé par', '+': 'plus', '-': 'moins', '=': 'égale' };
  for (const { ttsPhoneticHint } of buildMinimalCopyNotebookGuide(preset, undefined, spanWords).allFlatChunks) {
    const spoken = ttsPhoneticHint
      .replace(/[×+=÷]|(?<!\S)-(?!\S)/gu, (signe) => ` ${operations[signe]} `)
      .replace(/\s*€/gu, ' euros')
      .replace(/ {2,}/g, ' ')
      .trim();
    clips.set(ttsPhoneticHint, /\s|[.!?…]$/u.test(spoken) ? spoken : `${spoken}.`);
  }
  return clips;
}

/**
 * Construit l'« Export Propre PAP / Bandelette Cahier 16 cm » (Mode 2 — Tome 1 §3.2)
 * incluant le Certificat discret d'Autonomie Pédagogique et le nommage automatique Ponts-Couleurs.
 */
export function buildPap16cmStripExport(params: {
  mission: SlicedHomeworkMission;
  learnerName: string;
  effectiveDurationMinutes: number;
  assistanceLevelLabel?: string;
  customStepLines?: Record<number, string>;
  customChildDraftTraces?: Record<number, string>;
  dateIso?: string;
}): PapStrip16cmExport {
  const { mission, learnerName, effectiveDurationMinutes } = params;
  const rawDateStr = (params.dateIso ?? '').trim();
  const isoMatch = rawDateStr.match(/^(\d{4}-\d{2}-\d{2})/);
  // Sans date donnée, c'est le jour LOCAL (celui du cahier de l'enfant), pas le jour UTC : entre minuit et 2 h, ils diffèrent.
  const datePart = isoMatch ? isoMatch[1] : localIsoDay(new Date());
  const safeDurationMinutes = Number.isFinite(effectiveDurationMinutes)
    ? Math.max(0, Math.round(effectiveDurationMinutes))
    : 0;
  const bridgeMeta =
    SUBJECT_BRIDGE_METADATA[mission.subjectBridgeColor] ??
    SUBJECT_BRIDGE_METADATA.ROUGE_MATHS;

  const cleanRef =
    mission.exerciseReference
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '')
      .slice(0, 14) || 'Devoir';
  const cleanName =
    learnerName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '') || 'Eleve';

  const normalizedFileName = `${datePart}_${bridgeMeta.shortCode}_${cleanRef}_${cleanName}.pdf`;
  // Le prénom écrit pour le professeur garde ses accents et son trait d'union (« Marie-Léa ») : `cleanName` ne sert qu'au nom de fichier.
  const displayName = learnerName.trim() || 'Élève';

  const formattedAnswerLines = mission.steps.filter(isHomeworkAnswer).map((step) => {
    const customLineRaw = params.customStepLines?.[step.stepNumber]?.trim();
    const customLine = customLineRaw && customLineRaw.length > 0 ? customLineRaw : undefined;
    // Seulement ce que l'enfant a écrit : la trace prévue par un devoir d'exemple n'est pas son travail.
    const customDraftRaw = params.customChildDraftTraces?.[step.stepNumber]?.trim();
    // Le texte saisi (phrases, calculs, ponctuation et retours ligne) est la source de vérité, réponse importée comprise.
    // Une conclusion déduite de « : » ou « = » dupliquerait une partie de la réponse, pourrait retirer une factorielle
    // ou une condition, et donner à tort l'impression qu'elle a été validée.
    if (customLine) {
      return {
        stepBadge: step.badgeLabel,
        finalText: customLine,
        underlinedConclusion: '',
        childInitialDraft: customDraftRaw || '',
      };
    }
    const rawText = step.completedLineForNotebook.replace(
      /\s*->\s*Résultat validé\.?$/i,
      '.'
    );
    // Découpe de phrase sur un point suivi d'une espace ou de la fin du texte : « 3.5 » et « 142.5 » ne sont pas coupés,
    // et le point final d'« 1) 146. » ne laisse pas une partie vide (qui doublait le point : « 1) 146.. »).
    // Le point d'une abréviation (« 753 av. J.-C. selon… », « M. Dupont », « p. 45 ») ne finit pas la phrase : comme dans le découpage des devoirs.
    const parts = maskAbbreviationDots(rawText).split(/\.(?=\s|$)/).map(unmaskDots);
    const mainCalc = parts[0] ? `${parts[0].trim()}.` : rawText;
    const conclusion = parts
      .slice(1)
      .map((p) => p.trim())
      .filter(Boolean)
      .join('. ')
      .trim();

    let derivedConclusion = conclusion;
    if (!derivedConclusion) {
      derivedConclusion = `Réponse validée : ${step.planAHighEnergy.expectedUserCompletion}`;
    }
    return {
      stepBadge: step.badgeLabel,
      finalText: mainCalc,
      underlinedConclusion: derivedConclusion,
      childInitialDraft: customDraftRaw || '',
    };
  });

  const assistanceLabel =
    params.assistanceLevelLabel ??
    'Niveau 2 - Saisie assistée et amorçage séquentiel sans génération de réponse';

  const autonomyCertificateText = `Trace du travail Précepteur — Réponses enregistrées pour ${displayName} (Durée de travail effectif : ${safeDurationMinutes} min | Découpage monoconsigne actif (${mission.steps.length} étapes) | Indice TCLI support initial : ${mission.tcliScore} | Assistance graphique : ${assistanceLabel}).`;

  return {
    normalizedFileName,
    bridgeColorFolderLabel: `Pont ${bridgeMeta.icon} ${bridgeMeta.label}`,
    bridgeIcon: bridgeMeta.icon,
    stripWidthCm: 16,
    leftTeacherMarginCm: 3.5,
    headerDateFormatted: datePart,
    subjectLabel: mission.subjectLabel,
    exerciseReference: mission.exerciseReference,
    learnerName,
    formattedAnswerLines,
    autonomyCertificateText,
  };
}
