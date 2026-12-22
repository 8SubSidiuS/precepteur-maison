/**
 * Nettoyage des textes issus des moteurs avant de les montrer à l'enfant.
 * Les contenus d'origine contiennent des emojis-indices (✅ / ❌), des préfixes techniques
 * (« Focus Éclair 30s : », « Écho Flash 20s (…) : ») et des « Papa » codés en dur.
 * Tout est pur et testable : aucun accès au store ni au DOM.
 */

/** Symboles / emojis / espaces en tête de chaîne (le « - » d’un nombre négatif n’en fait pas partie). */
const LEADING_SYMBOLS = /^[\s\p{Extended_Pictographic}\p{So}️‍]+/u;

export function stripLeadingSymbols(text: string): string {
  return text.replace(LEADING_SYMBOLS, '').trim();
}

/** Les emojis de tête (utile pour choisir une icône : 📈 / 📉 / 🟰). */
export function leadingSymbols(text: string): string {
  return (text.match(LEADING_SYMBOLS)?.[0] ?? '').trim();
}

/** Minuscules, sans accents, sans espaces superflus : sert aux comparaisons de mots. */
export function foldText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[  ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Retire le préfixe « Défi Flash 15s … : » de l'énoncé d'un défi. */
export function cleanFlashPrompt(prompt: string): string {
  return stripLeadingSymbols(prompt).replace(/^D[ée]fi\s+Flash[^:]*:\s*/iu, '').trim();
}

/** Retire le préfixe « Focus Éclair (10s) : » d'une explication. */
export function cleanFocusExplanation(text: string): string {
  return stripLeadingSymbols(text).replace(/^Focus\s+[ÉE]clair[^:]*:\s*/iu, '').trim();
}

export interface CleanOption {
  /** Texte montré à l'enfant (sans emoji-indice ni commentaire qui trahit la réponse). */
  text: string;
  /** Commentaire final entre parenthèses (« piège… » / « car… »), à ne montrer qu'après la réponse. */
  note?: string;
  /** Emojis d'origine, utiles pour deviner une icône (📈, 📉…). */
  symbol: string;
}

/**
 * Sépare le texte d'une option de son éventuel commentaire final : « -4 °C (piège de la distance) »
 * → `-4 °C` + note. Seules les parenthèses qui commencent par « piège » ou « car » sont masquées,
 * car elles révèlent la réponse ; les autres font partie du libellé.
 */
export function cleanOption(label: string): CleanOption {
  const symbol = leadingSymbols(label);
  const withoutSymbols = stripLeadingSymbols(label);
  const match = withoutSymbols.match(/^(.*?)\s*\(((?:pi[èe]ges?|car)\b[^)]*)\)\s*$/iu);
  if (match && match[1].trim().length > 0) {
    return { text: match[1].trim(), note: match[2].trim(), symbol };
  }
  return { text: withoutSymbols, symbol };
}

/** Première lettre en majuscule (les phrases reconstruites commencent proprement). */
export function capitalize(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

const FAMILY_FALLBACK = 'quelqu’un de ta famille';

/**
 * Remplace « Papa », « Maman », « ton père »… par le mot que l'enfant utilise (`nickname`).
 * Sans surnom, la phrase reste naturelle : « Papa, à ton avis… » devient « À ton avis… »
 * et « ton père » devient « quelqu’un de ta famille ».
 */
export function localizeParentWords(text: string, nickname: string): string {
  const label = nickname.trim();
  let out = text;

  // Interpellation en début de phrase : « Papa, … » (éventuellement après un guillemet).
  out = out.replace(/^(\s*[«"“]?\s*)(?:Papa|Maman)\s*,\s*(\p{L})/u, (_all, lead: string, first: string) =>
    label ? `${lead}${label}, ${first}` : `${lead}${first.toUpperCase()}`
  );

  const replacement = label || FAMILY_FALLBACK;
  out = out.replace(/(?<![\p{L}])(?:ton|ta)\s+(?:père|pere|mère|mere|papa|maman)(?![\p{L}])/giu, replacement);
  out = out.replace(/(?<![\p{L}])(?:Papa|Maman)(?![\p{L}])/gu, replacement);
  return out;
}

/** Retire les guillemets français qui entourent une question piège. */
export function unquote(text: string): string {
  return text.replace(/^\s*[«"“]\s*/u, '').replace(/\s*[»"”]\s*$/u, '').trim();
}

/** « Indice de championne : … » → le texte seul (pas d'adjectif genré sur l'enfant). */
export function cleanSecretAnswer(text: string): string {
  return stripLeadingSymbols(text).replace(/^Indice\s+de\s+champion(?:ne)?\s*:\s*/iu, '').trim();
}

/** « 🌫️ Brouillard sur l’Escale 1 : Comment s’appelle… ? » devient « Comment s’appelle… ? ». */
export function plainFogQuestion(prompt: string): string {
  return stripLeadingSymbols(prompt)
    .replace(/^Brouillard\s+sur\s+[^:]{1,40}:\s*/iu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export interface CleanEcho {
  question: string;
  /** « vu il y a 3 jours » lu dans le préfixe d'origine, si présent. */
  seenAgo?: string;
}

/** « ⏱️ Écho Flash 20s (vu il y a 3 jours) : La passerelle… » → la question seule. */
export function cleanEchoQuestion(question: string): CleanEcho {
  const stripped = stripLeadingSymbols(question);
  const match = stripped.match(/^[ÉE]cho\s+Flash[^(:]*(?:\(([^)]*)\))?\s*:\s*(.*)$/isu);
  if (!match) return { question: stripped };
  const seen = match[1]?.match(/vu\s+il\s+y\s+a\s+\d+\s+jours?/iu)?.[0];
  return { question: match[2].trim(), seenAgo: seen };
}

/** Phrase au pluriel/singulier simple : `plural(2, 'ligne')` → « 2 lignes ». */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

/**
 * Certificat d'autonomie destiné au professeur : sobre et sans sigle interne.
 * (Le moteur y glisse un indice de charge et le mot « monoconsigne », sans intérêt pour un enseignant.)
 */
export function soberAutonomyCertificate(text: string): string {
  return text
    // Le morceau part avec son séparateur « | » ; celui du morceau suivant reste, et deviendra un point.
    .replace(/\s*\|\s*Indice\s+TCLI[^|)]*/iu, '')
    // Une durée de 0 minute est une durée inconnue (mission rouverte, page rechargée) : mieux vaut ne rien écrire
    // sur un document pour le professeur que d'y mettre un chiffre inventé.
    .replace(/\s*\(Dur[ée]e\s+de\s+travail\s+effectif\s*:\s*(\d+)\s*min/iu, (_all, minutes: string) =>
      Number(minutes) > 0 ? `. Temps de travail : ${minutes} min` : ''
    )
    .replace(/D[ée]coupage\s+monoconsigne\s+actif\s*\((\d+)\s+[ée]tapes?\)/iu, (_all, count: string) =>
      `Énoncé découpé en ${plural(Number(count), 'étape')}`
    )
    // Le palier à la sortie décrit un mode proposé, pas une preuve d'usage ou d'autonomie : son libellé le dit déjà (« Aide proposée : … »).
    .replace(/Assistance\s+graphique\s*:\s*/iu, '')
    // Des phrases, pas une suite de morceaux entre parenthèses.
    .replace(/\s*\|\s*/gu, '. ')
    .replace(/\)\.?\s*$/u, '.')
    // Le titre « Trace du travail » est déjà écrit au-dessus.
    .replace(/^Trace\s+du\s+travail(?:\s+Pr[ée]cepteur)?\s*—\s*/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** « 2026-10-17 » → « 17/10/2026 » : la date que lit un professeur. Une autre écriture reste telle quelle. */
export function frenchDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso.trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

/** Une ligne de la bandelette, rangée : la réponse de l'enfant, et sa conclusion soulignée seulement si elle apprend quelque chose. */
export interface StripLine {
  text: string;
  conclusion: string | null;
}

/** Sans numéro d'étape (« 3) »), sans ponctuation de fin, sans accents ni majuscules : pour comparer deux écritures. */
function stripLineKey(text: string): string {
  return foldText(text.replace(/^\s*\d+\s*\)\s*/u, ''))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Une ligne de la bandelette, telle que la lit le professeur :
 * - sans le numéro de la ligne du cahier (« 1) ») : la pastille de l'étape (①) le dit déjà ;
 * - quand l'enfant écrit une phrase, la « conclusion soulignée » que fabrique le moteur est cette même phrase : la réponse
 *   était écrite deux fois. Elle n'est gardée que si elle isole un résultat (« x = 48 cm » → « 48 cm ») ;
 * - « Réponse validée : » n'est écrit que si le Précepteur a vraiment vérifié la réponse (`verified`). Sur un devoir
 *   saisi il n'a pas la solution : il note la réponse sans la juger, et la feuille du professeur ne dit pas le contraire.
 */
export function tidyStripLine(
  item: { finalText: string; underlinedConclusion: string },
  options: { verified?: boolean } = {}
): StripLine {
  const { verified = true } = options;
  const text = item.finalText.trim().replace(/^\d+\)\s*/u, '');
  const conclusion = item.underlinedConclusion.trim();
  if (!conclusion) return { text, conclusion: null };
  const body = conclusion.replace(/^R[ée]ponse\s+valid[ée]e\s*:\s*/iu, '');
  if (stripLineKey(body) === stripLineKey(text)) return { text, conclusion: null };
  return { text, conclusion: verified ? conclusion : body };
}

/**
 * Libellés d'aide du certificat, en langage clair pour un enseignant. Ils ne disent que ce que l'application a fait.
 * Aux paliers 3 et 4, aucun écran n'impose à l'élève de découper l'énoncé (le découpage des étapes est celui du Précepteur, déjà
 * écrit « Énoncé découpé en N étapes » ; le plan personnel de l'énoncé complet reste facultatif et n'est pas mentionné) ni ne le fait
 * passer par la méthode des deux surligneurs, qui se pratique sur le papier, en classe : le seul fait certain est que le Précepteur
 * n'a écrit aucune réponse.
 */
export const AUTONOMY_LEVEL_LABELS: Record<number, string> = {
  1: 'Aide proposée : des débuts de réponse. Précepteur n’a écrit aucune réponse',
  2: 'Aide proposée : des étapes guidées et une aide pour écrire. Précepteur n’a écrit aucune réponse',
  3: 'Précepteur n’a écrit aucune réponse',
  4: 'Précepteur n’a écrit aucune réponse',
};

/**
 * Le libellé d'aide du certificat. Un devoir saisi n'a pas d'amorce (le Précepteur n'invente pas le début de la réponse) :
 * on ne le prétend pas sur la feuille du professeur.
 */
export function autonomyLevelLabel(tier: number, ownHomework: boolean): string {
  if (ownHomework && tier === 1) return AUTONOMY_LEVEL_LABELS[3];
  return AUTONOMY_LEVEL_LABELS[tier] ?? AUTONOMY_LEVEL_LABELS[2];
}

/** Date locale du jour au format AAAA-MM-JJ (pas de décalage UTC le soir). */
export function localTodayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Extrait l'indice d'orthographe d'une brique (« mots — attention aux deux N… » → « attention aux deux N… »). */
export function spellingHintOf(wordsText: string, ttsHint: string): string | null {
  const prefix = `${wordsText} — `;
  return ttsHint.startsWith(prefix) ? ttsHint.slice(prefix.length).trim() : null;
}

/**
 * Concept du graphe de connaissances auquel rattacher le déclic de l'enfant
 * (mêmes règles que l'ancien pipeline : matière d'abord, puis mots de l'énoncé).
 */
export function conceptKeyForMission(mission: {
  subjectBridgeColor: string;
  rawStatementText: string;
}): string {
  if (mission.subjectBridgeColor === 'BLEU_FRANCAIS') return 'comprehension_implicite_odyssee_6e';
  if (mission.subjectBridgeColor === 'JAUNE_HISTOIRE_GEO' || mission.subjectBridgeColor === 'VERT_SVT') {
    return 'echelles_carte_geographie_6e';
  }
  const statement = foldText(mission.rawStatementText);
  if (statement.includes('fraction') || statement.includes('3/4')) return 'probleme_verbal_fraction_multi_etapes';
  if (statement.includes('relatif') || statement.includes('temperature') || statement.includes('sous-marin')) {
    return 'nombres_relatifs_repere_6e';
  }
  return 'perimetre_polygones_conversions_6e';
}
