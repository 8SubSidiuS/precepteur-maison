/**
 * [JALON 2 — TOME 2, TOME 5 (D13) & TOME 7] Moteur de Découpage Monoconsigne & Pré-Forge Plan A / Plan B
 * - Analyse un énoncé brut de 6e (Maths, Français, Histoire-Géo, SVT, Anglais).
 * - Calcule l'Indice de Charge Extrinsèque du Support Enseignant (TCLI) via `computeTeacherDocumentLoadTcli`.
 * - Extrait les nombres/unités (Fluo Jaune) et les verbes de consigne (Fluo Vert ① ② ③).
 * - Génère séquentiellement chaque micro-étape verrouillée avec :
 *   1) Plan A (Énergie Haute / Croisière : Amorce 50% + Dernier pas non-mâché + Questionnement inversé "Sec !")
 *   2) Plan B (Mode Bivouac / Fatigue : Compression 1 ligne + Amorce 75% + Briques Magnétiques Clic-Clic)
 * - Génère le Défi Flash de Validation de 15 secondes (Verrou de Maîtrise Anti-Surmâchage) + Moment Fierté 60s (D9).
 */

import { checkCalculation } from '../numbers/calculation-check';
import { numericConflict, violatesRule, answerPolicy, sameSpelling, type AnswerPolicy } from '../../shared/agent/answer-policy';
import { equivalentQuantity, fractionFormConflict, invalidFraction, statedNumber, wrongOperation } from '../numbers/verified-quantity';
import { foldAgentWrittenAnswer, isAgentWrittenAnswer, stripAgentSentencePunctuation, usesStrictAgentNotation } from '../../shared/agent/notation';
import {
  SlicedHomeworkMissionSchema,
  type SlicedHomeworkMission,
  type SubjectBridgeColor,
} from '../../ai/schemas/monoconsigne.schema';
import { localIsoDay } from '../daily-life/day-clock';
import { computeTeacherDocumentLoadTcli, measurementUnitsIn, mixedUnitFamilies } from '../data-intelligence/context-vector-ct';
import { recomposePastedHomework } from '../pasted-text';
import { breakFlatDashNumbering } from './action-verbs';
import { dueDayFromStatement } from './due-date';
import {
  EXERCISE_LABEL_SOURCE,
  asksQuestion,
  capSeeds,
  capitalizeFirst,
  findActionVerb,
  flattenLines,
  isBareExpression,
  joinContext,
  seedStepsFromStatement,
  shortenForBivouac,
  tidyQuestion,
  prepareStatementText,
  withRestoredApostrophes,
  withoutAbbreviationDots,
  withoutHeaders,
  withoutLabels,
  type StepSeed,
  bareWorkLabelVerb,
} from './statement-seeds';
import { buildOwnHomeworkFlash, subjectInSentence } from './flash-validation-15s';
import { OTHER_SUBJECT_LABEL, otherSubjectNamedIn } from './other-subjects';

// Ces deux fonctions étaient ici avant le déplacement du découpage : elles restent importables d'ici.
export { withoutAbbreviationDots, withoutHeaders };

const STEP_BADGES = ['①', '②', '③', '④', '⑤', '⑥'];

export const SUBJECT_BRIDGE_METADATA: Record<
  SubjectBridgeColor,
  {
    label: string;
    shortCode: string;
    badgeBg: string;
    badgeBorder: string;
    badgeText: string;
    icon: string;
  }
> = {
  ROUGE_MATHS: {
    label: 'Mathématiques',
    shortCode: 'Maths',
    badgeBg: 'bg-rose-500/20',
    badgeBorder: 'border-rose-500/50',
    badgeText: 'text-rose-200',
    icon: '🔴',
  },
  BLEU_FRANCAIS: {
    label: 'Français',
    shortCode: 'Francais',
    badgeBg: 'bg-sky-500/20',
    badgeBorder: 'border-sky-500/50',
    badgeText: 'text-sky-200',
    icon: '🔵',
  },
  JAUNE_HISTOIRE_GEO: {
    label: 'Histoire-Géo',
    shortCode: 'HistGeo',
    badgeBg: 'bg-amber-500/20',
    badgeBorder: 'border-amber-500/50',
    badgeText: 'text-amber-200',
    icon: '🟡',
  },
  ORANGE_PHYSIQUE_CHIMIE: {
    label: 'Physique-chimie', shortCode: 'PhysChim', badgeBg: 'bg-orange-500/20',
    badgeBorder: 'border-orange-500/50', badgeText: 'text-orange-200', icon: '🟠',
  },
  VERT_SVT: {
    label: 'SVT',
    shortCode: 'SVT',
    badgeBg: 'bg-emerald-500/20',
    badgeBorder: 'border-emerald-500/50',
    badgeText: 'text-emerald-200',
    icon: '🟢',
  },
  VIOLET_ANGLAIS: {
    label: 'Anglais',
    shortCode: 'Anglais',
    badgeBg: 'bg-violet-500/20',
    badgeBorder: 'border-violet-500/50',
    badgeText: 'text-violet-200',
    icon: '🟣',
  },
  GRIS_AUTRE: {
    label: 'Autre matière',
    shortCode: 'Autre',
    badgeBg: 'bg-slate-500/20',
    badgeBorder: 'border-slate-500/50',
    badgeText: 'text-slate-200',
    icon: '⚪',
  },
};

/**
 * L'univers pour lequel l'accroche d'amorçage de chaque mission préréglée est écrite : un ferry (la traversée) pour les maths du terrain
 * et les conversions, l'escalade (la falaise) pour Ulysse. L'écran de la mission ne la montre qu'à une enfant dont l'univers est celui-là
 * (voir `hookUniversOf`) : dans les quatre autres, elle parlerait d'un monde qui n'est pas dessiné à côté d'elle.
 */
const PRESET_HOOK_UNIVERS: Record<string, 'traversee' | 'falaise'> = {
  mission_6e_maths_terrain_01: 'traversee',
  mission_6e_fr_ulysse_02: 'falaise',
  mission_6e_conversions_piege_03: 'traversee',
};

/**
 * Catalogue des 3 Vrais Devoirs Types de 6e pré-embarqués dans la Soute du Ferry (ou sélectionnables en 1 clic)
 * illustrant fidèlement les exemples cliniques des Tomes 1, 2, 5 et 7.
 */
export function getPreset6eHomeworkMissions(): SlicedHomeworkMission[] { return []; }

const CUSTOM_MISSION_PREFIX = 'mission_custom_';
/** Un sujet donné avant la consigne : « Sujet de rédaction : … », « Thème : … », ou la phrase entre guillemets qui reste quand l'en-tête « Sujet de rédaction : » est retiré. */
const SUBJECT_LABEL = /^(?:(?:sujet|th[èe]me)(?:\s+(?:de|du|d['’])\s*\p{L}+)?\s*:|\s*[«"“][^»"”]{3,}[»"”]\s*[.]?\s*$)/iu;
/**
 * La mise en situation d'un sujet de rédaction (« Tu es perdu dans une forêt la nuit. Raconte ce que tu vois et ce que tu ressens. ») : sans elle,
 * « Raconte ce que tu vois » ne dit pas où. Elle reste avec la consigne.
 */
const SCENE_SETTING =
  /(?:^|[.!?:]\s*)(?:(?:tu|vous)\s+(?:es|êtes|as|avez|viens|venez|vas|allez|arrives?|arrivez|rentres?|rentrez|trouves?|trouvez|découvres?|découvrez)(?![\p{L}])|imagine(?![\p{L}])|un\s+(?:jour|soir|matin)(?![\p{L}])|il\s+était(?![\p{L}]))/iu;

/**
 * Un devoir saisi garde la réponse de l'enfant et utilise l'auto-vérification par défaut.
 * Un éventuel corrigé parent confirmé est comparé séparément dans StepView ; il ne transforme
 * pas la mission en exercice prédéfini et ne fournit pas sa solution aux aides de ce découpeur.
 */
export function isHomeworkWithoutKnownSolution(mission: { missionId: string; answerMode?: 'self_check' | 'verified_key' }): boolean {
  return mission.answerMode ? mission.answerMode !== 'verified_key' : mission.missionId.startsWith(CUSTOM_MISSION_PREFIX);
}

/** Un devoir libre ne permet pas de deviner le sens d'une opération : le premier choix porte sur une action de lecture. */
export function getOwnHomeworkStartQuestion(): NonNullable<SlicedHomeworkMission['steps'][number]['ballparkCheck']> {
  return {
    prompt: 'Par quoi préfères-tu commencer ?',
    options: [
      {
        id: 'start_reread',
        label: 'Relire la première consigne',
        isPlausibleOrderOfMagnitude: true,
        feedback: 'Tu peux relire une phrase à la fois et la redire avec tes mots.',
      },
      {
        id: 'start_find_action',
        label: 'Repérer ce qui est demandé',
        isPlausibleOrderOfMagnitude: true,
        feedback: 'Tu peux chercher le mot qui dit quoi faire, comme « compare » ou « explique ».',
      },
    ],
  };
}

/** Une consigne qui prolonge l'étape d'avant, avec ses données : « Déduis-en… », « Justifie », « Explique ta méthode », « Réponds par une phrase », « Exprime-la… ». */
const FOLLOW_UP_VERB = /^(?:d[ée]dui|justifi|expliqu|v[ée]rifi|conclu|r[ée]pond|r[ée]dig|exprim|[ée]cri)/iu;
/** Une consigne qui renvoie à ce qui précède : « la fraction obtenue », « ce nombre », « ces deux dates », « son aire », « Trace-le », « Déduis-en ». */
const REFERS_BACK =
  /(?<![\p{L}])(?:obtenue?s?|trouv[ée]e?s?|pr[ée]c[ée]dente?s?|ce|cet|cette|ces|son|sa|ses|leurs?)(?![\p{L}])|-(?:le|la|les|en)(?![\p{L}])/iu;
const UNIT_TRAP_WARNING = 'L’énoncé mélange plusieurs unités. Avant de calculer, mets tout dans la même unité.';

export const OWN_HOMEWORK_PASSION_HOOK = '⛵ Cet énoncé est chargé comme un voilier plein de bagages. On sort les consignes une par une.';

/**
 * L'univers de l'accroche d'une mission : celui pour lequel elle est écrite, ou `null` si la mission n'a pas d'accroche à elle.
 * Les trois missions préréglées portent chacune la leur (`PRESET_HOOK_UNIVERS`) ; l'accroche d'un devoir saisi est toujours celle du
 * voilier (la traversée). Une accroche ne s'affiche que si cet univers est l'univers actif de l'enfant.
 */
export function hookUniversOf(mission: { missionId: string; answerMode?: 'self_check' | 'verified_key' }): 'traversee' | 'falaise' | null {
  if (isHomeworkWithoutKnownSolution(mission)) return 'traversee';
  return PRESET_HOOK_UNIVERS[mission.missionId] ?? null;
}

/** Une aire ou un volume : « 48 cm² », « 50 m³ », ou tapé sans exposant (« 27 cm3 »). Sans espace : « 5 m 3 cm » est une longueur écrite avec deux unités. */
const AREA_OR_VOLUME_UNIT = '(?:km|hm|dam|dm|cm|mm|m)(?:[²³]|[23](?![\\d\\p{L}]))';
const DATA_UNITS =
  // Les unités composées d'abord : « 18 km/h » est une vitesse, « 12 L/min » un débit, « 1 g/cm³ » une masse volumique, pas « 18 km », « 12 L » ou « 1 g ».
  `(?:km|m|cm|L|g|kg)\\s?\\/\\s?(?:h|s|min|100\\s?km|${AREA_OR_VOLUME_UNIT})|€\\s?\\/\\s?(?:kg|L|m|h)|${AREA_OR_VOLUME_UNIT}|` +
  'km|hm|dam|m|dm|cm|mm|kg|g|mg|tonnes?|ha|€|%|°\\s?C|h|min|s|L|cl|ml|litres?|grammes?|kilogrammes?|minutes?|heures?|secondes?|jours?|ans|pages?|billes?|habitants|passagers|voitures|camions|élèves|mètres|décimètres|centimètres|millimètres|kilomètres|euros';

/** « 6e », « 1er », « 1re », « 2ème », « 2nde » : un rang (la classe, le jour, la question), pas une quantité. */
const NOT_AN_ORDINAL = '(?!(?:er|re|[èe]re|e|[èe]me|nde?)(?![\\p{L}\\d]))';

/**
 * Une donnée de l'énoncé : heure (« 8 h 30 »), fraction (« 3/4 », ou « 1/50 000 » : l'échelle d'une carte a un dénominateur à espaces), nombre avec
 * séparateurs de milliers et unité.
 */
const DATA_TOKEN_REGEX = new RegExp(
  `(?<![\\p{L}\\d.,/])(?:[−-](?=\\d))?(?:\\d{1,2}\\s?h\\s?\\d{2}(?:\\s?min)?(?!\\d)|\\d+\\s?\\/\\s?(?:\\d{1,3}(?:\\s\\d{3})+|\\d+)(?!\\d)|\\d{1,3}(?:\\s\\d{3})+(?:[.,]\\d+)?(?!\\d)|\\d+(?:[.,]\\d+)?(?!\\d)${NOT_AN_ORDINAL})(?:\\s*(?:${DATA_UNITS})(?=$|[^\\p{L}'’]))?`,
  'giu'
);


/** Les données de l'énoncé (nombres, fractions, heures, avec leur unité), sans doublon. */
export function extractDataTokens(text: string): string[] {
  const matches = withoutLabels(breakFlatDashNumbering(text)).match(DATA_TOKEN_REGEX) ?? [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, ' ').trim()).filter((m) => m.length > 0)));
}

/** Les mots qu'un énoncé en anglais écrit avec une majuscule sans que ce soit un nom propre du devoir : jours, mois, langues, mots du manuel. */
const ENGLISH_CAPITALISED_WORDS = new Set([
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'January', 'February', 'March', 'April', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'English', 'French', 'Spanish', 'German', 'Unit', 'Units', 'Lesson', 'Student', 'Students', 'Book', 'Workbook', 'Homework', 'Exercise', 'Exercises', 'Page', 'Track',
  // Les outils numériques que le devoir nomme (« À rendre sur Pronote », « chercher sur Internet ») : ce ne sont pas des données de l'exercice.
  'Pronote', 'Classroom', 'Moodle', 'Teams', 'Zoom', 'Google', 'Internet', 'Word', 'Excel', 'PowerPoint', 'Scratch', 'Mail', 'Wikipédia',
  // Les verbes que le découpage écrit lui-même devant une référence (« Fais l'exercice 5 ») : après une virgule, ce n'est pas un nom propre.
  'Fais', 'Réponds',
]);
/** Mots-clés d'un énoncé sans chiffres : expressions entre guillemets, noms propres. */
function extractKeywordTokens(text: string): string[] {
  const found: string[] = [];
  const quotedExpression = /[«"“]\s*([^»"”]{2,40}?)\s*[»"”]/gu;
  for (const quoted of text.matchAll(quotedExpression)) found.push(quoted[1].trim());
  // Un nom propre suit un mot sur la même ligne : un mot qui ouvre une ligne (« ⏎Calcule ») ouvre une phrase.
  // Le nom du professeur (« Mme Morel », « M. Garcia ») que Pronote ou l'ENT écrit en tête n'est pas un mot du devoir.
  // Un mot déjà cité entre guillemets (« Le Cancre ») n'est pas repris seul (« Cancre ») ; un prénom et son nom restent ensemble (« Jacques Prévert »).
  const withoutTeachers = text.replace(quotedExpression, ' « » ').replace(/(?<![\p{L}])(?:Mmes?|Mlles?|Mrs?|Ms|Madame|Monsieur|Mademoiselle|Prof|Professeure?)\.?\s+\p{Lu}[\p{L}-]+/gu, ' ');
  for (const proper of withoutTeachers.matchAll(/(?<=[\p{Ll},;][   ])(\p{Lu}[\p{Ll}-]{3,}(?:[   ]\p{Lu}[\p{Ll}-]{2,})*)/gu)) {
    if (!ENGLISH_CAPITALISED_WORDS.has(proper[1].split(/\s/u)[0])) found.push(proper[1]);
  }
  return Array.from(new Set(found)).slice(0, 4);
}


const QUANTITY_QUESTION_METHOD = 'Relis la question, puis dis à voix haute ce qu’on cherche : un nombre, une durée, un prix ?';
/** Aide par verbe : une méthode, jamais une réponse. */
const VERB_METHODS: Array<[RegExp, string]> = [
  [/^(?:calcule|additionne|soustrais|simplifie|résous|resous|arrondis)/iu, 'Écris d’abord l’opération sur ton brouillon, puis fais-la en plusieurs petits pas.'],
  [/^converti/iu, 'Repère les deux unités, puis demande-toi si le nombre doit devenir plus grand ou plus petit.'],
  [/^(?:déduis|deduis|conclu)/iu, 'Appuie-toi sur ce que tu viens de trouver à l’étape d’avant.'],
  [/^(?:justifi|expliqu|démontr|demontr)/iu, 'Appuie-toi sur un mot ou un nombre du texte, puis dis « parce que ».'],
  [/^(?:relèv|relev|cite|trouv|identifi|souligne|nomme|cherche|liste)/iu, 'Cherche dans le texte la phrase qui contient la réponse, puis recopie seulement le bon morceau.'],
  [/^compar/iu, 'Mets les deux éléments côte à côte et cherche ce qui change entre eux.'],
  [/^(?:mesur|trace|dessine|construis)/iu, 'Prends ta règle et note les valeurs sur ton brouillon avant de commencer.'],
  [/^(?:rédig|redig|écris|ecris|décris|decris|complèt|complet|précis|precis|définis|definis|racont|imagin|invent)/iu, 'Dis ta réponse à voix haute avec tes mots, puis écris-la comme tu l’as dite.'],
  [/^(?:réponds|reponds)/iu, QUANTITY_QUESTION_METHOD],
];

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

/**
 * Les indices d'une étape de devoir saisi, du plus doux au plus précis. Ils viennent de l'énoncé réel
 * (le verbe, les données, une méthode) et ne contiennent JAMAIS de réponse : le Précepteur n'en a pas.
 */
export function buildOwnStepHints(params: {
  verb: string;
  /** Le verbe est écrit dans la consigne (sinon on parle simplement de « ce qu'on cherche »). */
  verbInText: boolean;
  /** Le verbe n'est pas écrit : il vient du nom du travail (« Leçon 4 » → « Apprendre »). On relit la consigne, pas « la question ». */
  verbImplied?: boolean;
  dataTokens: string[];
  /** La consigne est une question (« Combien… ? ») : une consigne à faire (« Apprendre… », « Apporter… ») se relit comme une consigne. */
  isQuestion?: boolean;
}): string[] {
  const hints: string[] = [];
  hints.push(
    params.verbInText
      ? `Repère le verbe : « ${params.verb} ». Qu’est-ce qu’on te demande de faire ? Dis-le avec tes mots.`
      : params.verbImplied
        ? 'Relis la consigne. Qu’est-ce qu’on te demande de faire ? Dis-le avec tes mots.'
        : 'Relis la question. Qu’est-ce qu’on cherche ? Dis-le avec tes mots.'
  );
  // Seules des données chiffrées se repèrent pour servir à l'étape : un titre ou un nom propre (« Le Cancre », « finir ») n'en est pas une.
  const tokens = params.dataTokens.filter((token) => /\d/u.test(token)).slice(0, 3);
  if (tokens.length > 0) {
    hints.push(
      `Dans l’énoncé, repère ${joinWithAnd(tokens)}. À quoi ${tokens.length > 1 ? 'servent ces données' : 'sert cette donnée'} dans cette étape ?`
    );
  }
  const method = VERB_METHODS.find(([pattern]) => pattern.test(params.verb))?.[1];
  // « Un nombre, une durée, un prix ? » ne se demande que devant des nombres (pas pour « Qui sont les deux personnages ? »).
  const fits = method !== undefined && !(method === QUANTITY_QUESTION_METHOD && tokens.length === 0);
  hints.push(
    fits
      ? method
      : (params.verbInText || params.verbImplied) && !params.isQuestion
        ? 'Relis la consigne, puis dis à voix haute ce que tu dois faire avant de commencer.'
        : 'Relis la question, puis dis à voix haute ce que tu cherches avant d’écrire.'
  );
  return hints;
}

/**
 * La réponse de l'enfant, nettoyée pour le cahier : espaces insécables et doublons retirés, consigne de choix
 * (« (Choisis : … ») et début de phrase éventuellement recopié enlevés. On n'invente rien : une réponse de
 * calcul (« x = 3 », « 19/12 ») reste telle qu'elle a été écrite ; seule une vraie phrase prend sa majuscule.
 */
export function cleanOwnAnswer(raw: string, starter = ''): string {
  let answer = (raw ?? '')
    .replace(/\(Choisis\s*:[^)]*\)/giu, ' ')
    .replace(/[  ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const lead = starter.trim();
  if (lead && answer.toLowerCase().startsWith(lead.toLowerCase())) answer = answer.slice(lead.length).trim();
  if (/^\p{Ll}/u.test(answer) && answer.split(' ').length >= 3 && !answer.includes('=')) {
    answer = capitalizeFirst(answer);
  }
  return answer;
}



/**
 * Colle une opération avec des espaces insécables (« 3 + 4 », « 3/4 + 5/6 ») : un titre coupé par un retour à la ligne
 * ou par un raccourci « 3 premiers mots » ne laisse jamais « Calcule 3 + » sans son second opérande.
 */
export function tieExpression(text: string): string {
  return text.replace(/(\d|\))\s([+\-−×÷*=])\s(?=[\d(])/gu, '$1\u00a0$2\u00a0');
}

/** Coupe un texte à la fin d'un mot (jamais au milieu), avec « … » si besoin. */
function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = (lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : text.slice(0, max)).replace(/[\s,;:.!?\-–—]+$/u, '');
  return `${base}…`;
}

/**
 * Identifiant unique d'un devoir découpé. L'horodatage seul ne suffit pas : deux devoirs créés
 * dans la même milliseconde (ex. un pour chaque enfant) se confondraient.
 */
let customMissionCounter = 0;
function nextCustomMissionId(): string {
  customMissionCounter = (customMissionCounter + 1) % 1_000_000;
  const salt = Math.random().toString(36).slice(2, 7);
  return `${CUSTOM_MISSION_PREFIX}${Date.now()}_${customMissionCounter}_${salt}`;
}

/**
 * La réponse secrète du Moment Fierté : le nombre d'étapes, et leurs verbes quand chaque étape en a un vrai dans l'énoncé
 * et qu'ils sont tous différents (« Calcule, Justifie »). Deux fois le même verbe, ou un verbe par défaut (« Réponds »), ne
 * seraient pas des indices : on ne les liste pas.
 */
function prideSecretAnswer(stepCount: number, verbs: string[], allWritten: boolean): string {
  const distinct = new Set(verbs.map((verb) => verb.toLowerCase())).size === verbs.length;
  const list = allWritten && distinct ? ` (${verbs.join(', ')})` : '';
  return stepCount === 1
    ? `Il y avait 1 étape cachée${list}, franchie en prenant le temps !`
    : `Il y avait ${stepCount} étapes cachées${list}, toutes franchies une par une !`;
}

/**
 * Découpe dynamiquement N'IMPORTE QUEL énoncé collé par le Parent (Pré-Embarquement D13) ou capturé par l’enfant (`Ctrl+V` / `Win+Shift+S`).
 * Génère automatiquement :
 * - le score TCLI,
 * - les données extraites (Fluo Jaune) et verbes d'action (Fluo Vert ① ② ③),
 * - les micro-étapes séquentielles avec Plan A (Énergie Haute) et Plan B (Mode Bivouac),
 * - le Défi Flash 15s et le Moment Fierté 60s.
 *
 * Le Précepteur ne connaît pas la solution d'un devoir saisi : aucune étape n'a de « réponse attendue »
 * (voir `isHomeworkWithoutKnownSolution`). Les étiquettes sont des données de l'énoncé, les indices viennent
 * de l'énoncé (verbe, données, méthode), et la ligne du cahier est la réponse de l'enfant.
 */
export function sliceRawHomeworkIntoMonoconsigneMission(params: {
  rawStatementText: string;
  subjectBridgeColor: SubjectBridgeColor | 'VERT_SVT_SCIENCES';
  exerciseReference?: string;
  title?: string;
  sourceOrigin?: 'PARENT_PRE_ONBOARDING_D13' | 'WINDOWS_CLIPBOARD_CAPTURE' | 'PRONOTE_PASTE';
  /** Le jour local (« AAAA-MM-JJ ») de la personne qui saisit le devoir : « pour demain », « pour jeudi » se comptent à partir de lui. Par défaut, celui de cet appareil. */
  todayIsoDay?: string;
}): SlicedHomeworkMission {
  // Un énoncé collé d'un PDF ou d'un nom de fichier du Mac arrive avec ses accents décomposés, ses ligatures (« Vériﬁe ») ou des traits
  // d'union conditionnels : les verbes et les mots-clés, écrits en lettres entières, ne s'y reconnaissent pas. On les remet d'abord en état.
  const cleanText = recomposePastedHomework(params.rawStatementText ?? '').trim();
  const tcliAnalysis = computeTeacherDocumentLoadTcli(cleanText);
  // Les apostrophes oubliées par un parent pressé (« c est de lire », « d exercices ») sont remises pour découper ; les consignes montrées gardent le texte écrit.
  const apostrophes = withRestoredApostrophes(cleanText);
  const analysisText = prepareStatementText(apostrophes.text);
  const shownAnalysisText = apostrophes.undo(analysisText);
  const normalizedColor =
    (params.subjectBridgeColor as string) === 'VERT_SVT_SCIENCES'
      ? 'VERT_SVT'
      : params.subjectBridgeColor;
  const safeSubjectColor: SubjectBridgeColor =
    normalizedColor in SUBJECT_BRIDGE_METADATA
      ? (normalizedColor as SubjectBridgeColor)
      : 'ROUGE_MATHS';
  const subjectMeta = SUBJECT_BRIDGE_METADATA[safeSubjectColor];
  // Un devoir de « Autre » dont le texte nomme la matière (« Espagnol : … », « la tenue d'EPS ») porte ce nom sur sa fiche, pas « Autre matière ».
  const subjectLabel = safeSubjectColor === 'GRIS_AUTRE' ? (otherSubjectNamedIn(cleanText) ?? subjectMeta.label) : subjectMeta.label;
  const subjectInItsSentence = subjectInSentence(subjectLabel);

  // Données de l'énoncé (Fluo Jaune) : nombres, fractions, heures et unités, hors numéros de questions et d'exercices.
  // Sans aucun chiffre, ce sont des mots-clés du texte (guillemets, noms propres), ou rien.
  const numericTokens = extractDataTokens(analysisText);
  const highlightedDataTokens = (numericTokens.length > 0 ? numericTokens : extractKeywordTokens(shownAnalysisText)).slice(0, 6);

  // Découpage en consignes : une consigne par marqueur de liste (1), 2), a)), par phrase interrogative ou à l'impératif,
  // et par verbe d'action coordonné (« …, déduis… », « …puis simplifie… »), sans couper les décimaux, les fractions ni
  // les opérations (« Calcule 3 + 4. Puis… » garde son « 4 »).
  const seeds = capSeeds(seedStepsFromStatement(analysisText).map((seed) => ({ ...seed, question: apostrophes.undo(seed.question), context: apostrophes.undo(seed.context) })));
  const effectiveSeeds: StepSeed[] =
    seeds.length > 0
      ? seeds
      : [{ question: tidyQuestion(truncateAtWord(flattenLines(shownAnalysisText), 180)) || 'Résous la question demandée.', context: '' }];

  const detectedVerbs: string[] = [];
  /** Combien d'étapes ont un vrai verbe de consigne dans l'énoncé (les autres portent « Réponds » ou « Identifie » par défaut). */
  let verbsWrittenInStatement = 0;
  let previousTokens: string[] = [];
  // Les grandeurs dont les consignes mélangent les unités (« 4,5 km » et « 200 m ») : l'alerte d'unités ne concerne que les étapes qui en
  // emploient une. Jugé sur le texte des étapes, pas sur l'énoncé collé : une durée dans la ligne d'en-tête (« contrôle de 1 h, 20 min de
  // calcul mental ») n'est pas une donnée de l'exercice.
  const mixedFamilies = mixedUnitFamilies(measurementUnitsIn(effectiveSeeds.map((seed) => `${seed.context} ${seed.question}`).join('\n')));
  // (L'introduction d'un problème vaut pour toutes ses questions ; celle d'une question numérotée — « 2) Un sac pèse 2 kg. Convertis… » — ne vaut que pour elle.)
  const sharedIntroMixesUnits =
    mixedUnitFamilies(measurementUnitsIn(effectiveSeeds.filter((seed) => !seed.contextOfItsItem).map((seed) => seed.context).join('\n'))).length > 0;
  // Les données de l'énoncé qu'une première étape sans donnée peut afficher : celles qu'aucune étape suivante ne porte déjà.
  const tokensOfLaterSteps = new Set(effectiveSeeds.slice(1).flatMap((seed) => extractDataTokens(`${seed.context} ${seed.question}`)));
  const firstStepFallback = numericTokens.length > 0 ? highlightedDataTokens.filter((token) => !tokensOfLaterSteps.has(token)) : highlightedDataTokens;
  let previousStepMixesUnits = false;

  const steps = effectiveSeeds.map((seed, idx) => {
    const foundVerb = findActionVerb(seed.question);
    // (Un élément de liste sans verbe — « a) 6/8 » — porte celui de sa consigne, « Simplifie », plutôt que « Réponds ».)
    // (Un devoir qui n'est que le nom de son travail — « Leçon 4 », « Dictée » — prend le verbe que ce travail appelle, pas « Identifie ».)
    const impliedVerb = foundVerb || seed.verb || asksQuestion(seed.question) ? null : bareWorkLabelVerb(seed.question);
    const verb = foundVerb ?? seed.verb ?? impliedVerb ?? (asksQuestion(seed.question) ? 'Réponds' : idx === 0 ? 'Identifie' : 'Réponds');
    detectedVerbs.push(verb);
    if (foundVerb) verbsWrittenInStatement += 1;

    const badge = STEP_BADGES[idx] ?? `(${idx + 1})`;
    const question = seed.question;

    // La consigne sans verbe (« Combien lui en reste-t-il ? ») ou dont l'introduction donne des données (« Sachant que… », « En 2 h, une
    // voiture parcourt 150 km. Calcule la distance en 5 h. ») garde sa phrase d'introduction (30 mots au plus) pour rester compréhensible :
    // sans elle, « Calcule la distance en 5 h » n'a rien à calculer.
    const contextHasData = extractDataTokens(seed.context).length > 0;
    // Une consigne qui commence par un pronom (« La savoir par cœur », « Les noter ») renvoie à la phrase d'avant : elle reste avec elle.
    const startsWithPronoun = /^(?:les?|la)\s+\p{L}|^l['’]\p{L}/iu.test(question);
    // (« Sujet de rédaction : « Raconte une journée à l'école au Moyen Âge. » Tu écriras 20 lignes. » : le sujet entre guillemets est ce qu'il faut écrire, il reste avec la consigne.)
    const wantsContext = seed.context.length > 0 && (!foundVerb || contextHasData || startsWithPronoun || SCENE_SETTING.test(seed.context) || SUBJECT_LABEL.test(seed.context));
    const merged = wantsContext ? joinContext(seed.context, question) : question;
    // (Une mise en situation de rédaction compte pour 45 mots : elle fait partie de la consigne.)
    const display = merged.split(/\s+/u).filter(Boolean).length <= (SCENE_SETTING.test(seed.context) ? 45 : 30) ? merged : question;
    const bivouac = shortenForBivouac(question);

    // Les données de cette étape : les siennes et celles de son introduction, sinon celles de l'étape d'avant
    // (« Simplifie la fraction obtenue »), sinon celles de l'énoncé.
    const localTokens = extractDataTokens(`${seed.context} ${question}`);
    // Une étape sans donnée à elle travaille avec celles de l'étape d'avant (« Simplifie la fraction obtenue », « Calcule le périmètre du
    // triangle »), ou, pour la première, avec celles de l'énoncé. Deux exceptions, quand l'énoncé a des données chiffrées :
    // - une consigne dont les données sont dans les éléments qui la suivent (« 2) Simplifie les fractions suivantes. a) 6/8 b) 15/25 »)
    //   n'affiche pas celles de la question d'avant (« À retenir : 4 kg ») ;
    // - la première étape ne prend à l'énoncé que les données qu'aucune étape suivante ne porte (« 1) Lis le doc. 2 p. 62 2) Relève les
    //   3 principaux dieux » : le « 3 » est à l'étape 2).
    const headsItsOwnItems = numericTokens.length > 0 && seed.verb === undefined && effectiveSeeds[idx + 1]?.verb !== undefined;
    const stepDataTokens = (
      localTokens.length > 0 ? localTokens : headsItsOwnItems ? [] : idx === 0 ? firstStepFallback : previousTokens
    ).slice(0, 3);
    previousTokens = stepDataTokens;
    const continuesPreviousStep = FOLLOW_UP_VERB.test(verb) || REFERS_BACK.test(question);
    // L'alerte d'unités ne s'affiche que sur une étape que le mélange concerne : sa consigne ou son introduction emploie une unité de la
    // grandeur mélangée. Une étape sans donnée à elle la garde dans deux cas : l'introduction du problème mélange déjà les unités (« 4,5 km
    // puis 200 m… Calcule la distance totale »), ou elle prolonge l'étape d'avant (« Déduis-en… », « Justifie », « Explique ta méthode »).
    // « Calcule 12 × 3 » ou « Simplifie les fractions suivantes », dans une liste qui demande ailleurs « Convertis 3,2 km en m », n'ont
    // aucune unité à vérifier.
    const stepUnits = measurementUnitsIn(`${seed.context} ${question}`);
    const mixesUnits =
      mixedFamilies.some((family) => stepUnits[family].size > 0) ||
      (localTokens.length === 0 && (sharedIntroMixesUnits || (previousStepMixesUnits && continuesPreviousStep)));
    previousStepMixesUnits = mixesUnits;
    // Les étiquettes d'un devoir saisi sont des données de l'énoncé à insérer, jamais un texte de commande.
    const dataBricks = stepDataTokens.slice(0, 3);

    const hints = buildOwnStepHints({ verb, verbInText: Boolean(foundVerb), verbImplied: impliedVerb !== null, dataTokens: stepDataTokens, isQuestion: asksQuestion(question) });

    return {
      stepNumber: idx + 1,
      badgeLabel: badge,
      actionVerbDetected: verb,
      extractedDataTokens: stepDataTokens,
      unitTrapWarning: mixesUnits ? UNIT_TRAP_WARNING : null,
      // Première action en un clic pour un problème saisi, sans estimation ni solution inventée ; pas pour une simple opération.
      ballparkCheck:
        idx === 0 && safeSubjectColor === 'ROUGE_MATHS' && !isBareExpression(question)
          ? getOwnHomeworkStartQuestion()
          : null,
      planAHighEnergy: {
        instructionLine: `Étape ${badge} (${verb}) : ${display}`,
        preFilledStarter: '',
        expectedUserCompletion: '',
        acceptableSynonyms: [],
        magneticBricks: dataBricks,
        secHintInverseQuestion: hints[0],
      },
      planBBivouac: {
        // Une étape qui garde plusieurs consignes n'est pas annoncée « 1 seule action ».
        instructionLine: `⛺ Étape ${badge} (${bivouac.oneAction ? 'Mode Bivouac — 1 seule action' : 'Mode Bivouac'}) : ${bivouac.line}`,
        preFilledStarter: '',
        expectedUserCompletion: '',
        acceptableSynonyms: [],
        magneticBricks: dataBricks,
        secHintInverseQuestion: hints[1] ?? hints[0],
      },
      // Avant que l'enfant réponde, aucune ligne n'est inventée : la vraie ligne est SA réponse.
      completedLineForNotebook: `${idx + 1}) ${verb} : …`,
      initialChildDraftTrace: `Étape ${idx + 1} (${verb}) : réponse écrite sans intelligence artificielle.`,
    };
  });

  // Une référence lisible : « Exercice 4 » si l'énoncé commence ainsi, sinon la valeur donnée (ou « Devoir du soir »). Elle se lit après les lignes
  // d'en-tête (« Pour le 18/10 ») et sans les espaces en trop, avec son point d'abréviation (« Ex. 4 »).
  const referenceSource = withoutHeaders(cleanText.replace(/[^\S\n]{2,}|[\t\r\f\v]/gu, ' '));
  const referenceInText = referenceSource.match(new RegExp(`^${EXERCISE_LABEL_SOURCE}`, 'iu'));
  const textReference = referenceInText
    ? capitalizeFirst(referenceInText[0].replace(/^(?:faire|refaire|terminer|finir|traiter)\s+(?:l['’]\s*|les?\s+|la\s+)?/iu, '').replace(/[\s:.)\-–—]+$/u, '').trim())
    : '';

  // Le titre montre le verbe et l'objet de la 1re consigne (jamais « Exercice 4 : » coupé au milieu).
  const firstQuestion = effectiveSeeds[0].question.split(/\s+(?:puis|ensuite)\s+/iu)[0] ?? effectiveSeeds[0].question;
  const autoTitle = `${subjectLabel === OTHER_SUBJECT_LABEL ? 'Devoir' : subjectLabel} 6e — ${tieExpression(truncateAtWord(firstQuestion || shownAnalysisText, 46))}`;

  const allVerbsWritten = verbsWrittenInStatement === steps.length;
  const dueOnIso = dueDayFromStatement(cleanText, params.todayIsoDay ?? localIsoDay(new Date()));

  const mission: SlicedHomeworkMission = {
    missionId: nextCustomMissionId(),
    title: params.title?.trim() || autoTitle,
    subjectLabel,
    subjectBridgeColor: safeSubjectColor,
    exerciseReference: params.exerciseReference?.trim() || textReference || 'Devoir du soir',
    sourceOrigin: params.sourceOrigin ?? 'PARENT_PRE_ONBOARDING_D13',
    createdAtUtc: new Date().toISOString(),
    // L'échéance écrite dans le devoir (« Pour le 14/11 ») : le découpage retire cette ligne, la date reste ici.
    ...(dueOnIso ? { dueOnIso } : {}),
    rawStatementText: cleanText,
    tcliScore: tcliAnalysis.tcliScore,
    detectedActionVerbs: detectedVerbs,
    highlightedDataTokens,
    // Écrite pour la traversée : l'écran de la mission ne la montre qu'aux enfants dont l'univers est la traversée.
    passion20PercentHook:
      tcliAnalysis.tcliScore >= 0.55
        ? OWN_HOMEWORK_PASSION_HOOK
        : null,
    steps,
    // Pas de bonne réponse inventée : le défi porte sur une méthode (relire avant de rendre), pas sur le résultat du devoir.
    flashValidation15s: buildOwnHomeworkFlash({
      subjectLabel,
      lastVerb: findActionVerb(effectiveSeeds[effectiveSeeds.length - 1].question),
    }),
    prideMoment60s: {
      // « Papa » et « ton père » sont remplacés à l'affichage par le surnom du parent (ou, sans surnom, par « quelqu'un de ta
      // famille ») : voir `localizeParentWords`. Le surnom peut changer après la création du devoir, il n'est donc jamais figé ici.
      title: '🏆 Ton Moment Fierté de 60s avec Papa (D9)',
      childPitchPrompt: 'Si tu veux, fais deviner le nombre d’étapes à ton père.',
      // La question ne donne pas sa réponse : ni le nombre d'étapes, ni leurs verbes (ceux-ci sont dans la réponse secrète).
      trapQuestionForParent: `« Papa, devine combien d’étapes se cachaient dans mon exercice${subjectInItsSentence ? ` ${subjectInItsSentence}` : ''} ! »`,
      secretAnswerKey: prideSecretAnswer(steps.length, detectedVerbs, allVerbsWritten),
    },
  };

  return SlicedHomeworkMissionSchema.parse(mission);
}

export function hasChoiceHole(value: string): boolean {
  return /\[\s*_+\s*\]/u.test(value) || /\[[^\]/]+\/[^\]?]+\?\]/u.test(value);
}

/** Même clé relue dans l'aperçu MCP et devant l'élève, quelle que soit la longueur de la consigne affichée. */
export function matchesVerifiedMissionAnswer(
  step: SlicedHomeworkMission['steps'][number], color: SubjectBridgeColor, candidate: string,
  activePlan = step.planAHighEnergy,
): boolean {
  return !hasChoiceHole(candidate) && evaluateMonoconsigneStepAttempt({
    step, activePlan, candidateRaw: candidate, strictVerifiedKey: true,
    strictMathNotation: color === 'ROUGE_MATHS',
    strictScientificNotation: color === 'VERT_SVT' || color === 'ORANGE_PHYSIQUE_CHIMIE',
  }).isCorrect;
}

/**
 * Évalue rigoureusement (Zéro Sycophancy) la réponse d'un élève sur une micro-étape Monoconsigne,
 * en empêchant tout faux positif par sous-chaîne numérique (ex: '14250 €' ne valide jamais '1425')
 * tout en acceptant les phrases complètes et les équations posées.
 */
export function evaluateMonoconsigneStepAttempt(
  paramsOrStep: {
    activePlan?: {
      preFilledStarter: string;
      expectedUserCompletion: string;
      acceptableSynonyms: string[];
    };
    planAHighEnergy?: {
      preFilledStarter: string;
      expectedUserCompletion: string;
      acceptableSynonyms: string[];
    };
    planBBivouac?: {
      preFilledStarter: string;
      expectedUserCompletion: string;
      acceptableSynonyms: string[];
    };
    step?: {
      answerUnit?: string;
      answerPolicy?: AnswerPolicy;
      verifiedResults?: string[];
      planAHighEnergy?: {
        instructionLine?: string;
        preFilledStarter: string;
        expectedUserCompletion: string;
        acceptableSynonyms: string[];
      };
      expectedKeywords?: string[];
      completedLineForNotebook?: string;
    };
    expectedKeywords?: string[];
    completedLineForNotebook?: string;
    userRawInput?: string;
    userInput?: string;
    candidateRaw?: string;
    isCustomMission?: boolean;
    /** Une réponse importée libre reste littérale : les majuscules et les signes portent son sens. */
    preserveOwnAnswerText?: boolean;
    /** Clé importée relue : comparer les formes explicites, sans inférence numérique qui perdrait le signe. */
    strictVerifiedKey?: boolean;
    /** En mathématiques, la casse et les marques des variables, points, vecteurs et moyennes restent distinctes. */
    strictMathNotation?: boolean;
    /** Les formules chimiques gardent notamment la casse de leurs symboles (« Co » et « CO »). */
    strictScientificNotation?: boolean;
  },
  secondArgCandidateRaw?: string
): {
  /** La réponse est exploitable (pour un devoir saisi : non vide). Ce n'est PAS un verdict sur le résultat. */
  isValid: boolean;
  /** Vrai seulement si le Précepteur CONNAÎT la solution et que la réponse la donne. Toujours faux pour un devoir saisi. */
  isCorrect: boolean;
  /** La réponse de l'enfant, nettoyée (début de phrase recopié et consigne de choix retirés). */
  candidateCompletion: string;
  /** Faux pour un devoir saisi : la réponse est gardée sans être jugée (« c'est noté »). */
  judged?: false;
} {
  const activePlan =
    paramsOrStep.activePlan ??
    paramsOrStep.planAHighEnergy ??
    paramsOrStep.step?.planAHighEnergy ?? {
      preFilledStarter: '',
      expectedUserCompletion:
        paramsOrStep.expectedKeywords?.[0] ??
        paramsOrStep.step?.expectedKeywords?.[0] ??
        paramsOrStep.completedLineForNotebook ??
        paramsOrStep.step?.completedLineForNotebook ??
        '',
      acceptableSynonyms:
        paramsOrStep.expectedKeywords ??
        paramsOrStep.step?.expectedKeywords ??
        [],
    };
  const userRawInput =
    secondArgCandidateRaw ??
    paramsOrStep.userRawInput ??
    paramsOrStep.userInput ??
    paramsOrStep.candidateRaw ??
    '';
  const isCustomMission = paramsOrStep.isCustomMission ?? false;

  // Rejet immédiat si l'élève n'a pas encore rempli un trou intentionnel CER ([ ___ ])
  if (/\[\s*_+\s*\]/.test(userRawInput)) {
    return {
      isValid: false,
      isCorrect: false,
      candidateCompletion: userRawInput.trim(),
    };
  }

  // Devoir saisi : aucune solution connue, donc aucun verdict. La réponse est gardée telle que l'enfant l'a écrite
  // (nettoyée), jamais comparée à un nombre pris dans l'énoncé.
  if (isCustomMission) {
    const answer = paramsOrStep.preserveOwnAnswerText ? userRawInput.replace(/\s+/gu, ' ').trim() : cleanOwnAnswer(userRawInput, activePlan.preFilledStarter);
    const hasAnswer = paramsOrStep.preserveOwnAnswerText ? /[\p{L}\p{N}\p{Sm}]/u.test(answer) : /[\p{L}\p{N}]/u.test(answer);
    return { isValid: hasAnswer, isCorrect: false, candidateCompletion: answer, judged: false };
  }

  if (paramsOrStep.strictVerifiedKey) {
    // Une forme relue entièrement rédigée (« quarante mètres ») reste du texte, même en maths.
    // Les symboles et noms de points isolés (« x », « le point A ») gardent leur casse.
    const strictSymbols = Boolean(paramsOrStep.strictMathNotation || paramsOrStep.strictScientificNotation);
    const normalizeVerified = (value: string, preserveNotation: boolean, written: boolean) => {
      // La décomposition de compatibilité écrase la notation : 2⁴ devenait 24.
      const decomposed = value.normalize('NFD');
      const accented = preserveNotation ? decomposed : foldAgentWrittenAnswer(value, strictSymbols);
      const normalized = accented
      .replace(/[−﹣－]/gu, '-').replace(/⁄/gu, '/')
      .replace(/[‘’ʼ]/gu, "'")
      .replace(/(?<=\d)\s+(?=\d{3}(?!\d))/gu, '')
      .replace(/(?<=\d),(?=\d)/gu, '.')
      .replace(/\s*([+\-*/=])\s*/gu, '$1')
      .replace(/(?<=\d)\s*(?=[\p{L}€%])/gu, ' ')
      .replace(/\s+/gu, ' ').trim();
      return written ? stripAgentSentencePunctuation(normalized, paramsOrStep.step?.answerUnit) : normalized.replace(/[.?]+$/u, '').trim();
    };
    // La casse d'une unité déclarée porte une information : MW et mW ne sont pas interchangeables.
    // Les autres mots gardent la tolérance de casse des réponses rédigées.
    const unit = paramsOrStep.step?.answerUnit?.trim();
    const unitSuffix = unit
      ? new RegExp(`(?<![\\p{L}])(${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})$`, 'iu')
      : null;
    const writtenUnit = (value: string, written: boolean) => unitSuffix?.exec(written ? stripAgentSentencePunctuation(value.trim(), unit) : value.trim().replace(/[.?]+$/u, '').trim())?.[1] ?? null;
    const candidateCompletion = userRawInput.trim();
    const instruction = paramsOrStep.step?.planAHighEnergy?.instructionLine ?? '';
    const policy = answerPolicy(paramsOrStep.step?.answerPolicy, instruction, unit ?? '', activePlan.expectedUserCompletion);
    if (paramsOrStep.strictMathNotation && !unit && policy === 'meaning' && candidateCompletion.includes('=')) {
      const calculation = checkCalculation(instruction, candidateCompletion);
      if (calculation) {
        const isCorrect = calculation.status === 'solide' &&
          checkCalculation(instruction, activePlan.expectedUserCompletion)?.status === 'solide';
        return { isValid:isCorrect, isCorrect, candidateCompletion };
      }
    }
    // Une question d’identification accepte une réponse nominale introduite en français.
    // Pour une traduction, une citation ou une notation, seule la clé relue fait foi.
    const identifies = /(?:^qui\s|\b(?:trouve|identifie|nomme)\s+(?:la pièce|l[’']objet|le personnage|la personne)\b)/iu.test(instruction)
      && !/\b(?:recopie|traduis|traduction|article|déterminant|pronom|exactement)\b/iu.test(instruction);
    const isCorrect = candidateCompletion.length > 0 &&
      !(paramsOrStep.strictMathNotation && (wrongOperation(candidateCompletion,instruction) ||
        invalidFraction(statedNumber(candidateCompletion,'')) ||
        (!unit && fractionFormConflict(activePlan.expectedUserCompletion,candidateCompletion,instruction)))) &&
      [activePlan.expectedUserCompletion, ...activePlan.acceptableSynonyms]
        .some(form => {
          if (form !== activePlan.expectedUserCompletion &&
              (violatesRule(policy, activePlan.expectedUserCompletion, unit ?? '', form) ||
               numericConflict(policy, activePlan.expectedUserCompletion, unit ?? '', form, paramsOrStep.step?.verifiedResults))) return false;
          if (policy === 'exact') return form.trim().normalize('NFC') === candidateCompletion.normalize('NFC');
          if (policy === 'spelling' && !unit && (!strictSymbols || paramsOrStep.step?.answerPolicy === 'spelling')) return sameSpelling(form,candidateCompletion);
          if ((strictSymbols || paramsOrStep.step?.answerPolicy === 'equivalent_units') &&
              equivalentQuantity(form, candidateCompletion, unit ?? '', instruction, paramsOrStep.step?.completedLineForNotebook, policy === 'equivalent_units')) return true;
          const written = isAgentWrittenAnswer(form);
          const preserveNotation = usesStrictAgentNotation(form, strictSymbols);
          const expected = normalizeVerified(form, preserveNotation, written);
          const candidate = normalizeVerified(candidateCompletion, preserveNotation, written);
          if (expected === candidate) return writtenUnit(form, written) === writtenUnit(candidateCompletion, written);
          if (!identifies || !written || unit || /[\p{N}]/u.test(form)) return false;
          const named = candidate.replace(/^c'est\s+/iu, '');
          return named === expected || named.replace(/^(?:le |la |les |l')/iu, '') === expected;
        });
    return { isValid: isCorrect, isCorrect, candidateCompletion };
  }

  // Nettoyage des consignes CER de choix binaire ex: "(Choisis : 142,5 m ou 0)" pour ne pas polluer l'extraction numérique
  const cleanedRawInput = userRawInput.replace(/\(Choisis\s*:[^)]*\)/gi, '').trim();
  const starterTrimmed = activePlan.preFilledStarter.trim();
  const normalizeApos = (s: string) => s.replace(/[\u2018\u2019\u02BC]/g, "'");

  const candidateCompletion =
    starterTrimmed &&
    normalizeApos(cleanedRawInput)
      .toLowerCase()
      .startsWith(normalizeApos(starterTrimmed).toLowerCase())
      ? cleanedRawInput.slice(starterTrimmed.length).trim()
      : cleanedRawInput;

  const normalizeThousandSpacesAndDecimals = (str: string) =>
    str
      .toLowerCase()
      .replace(/[\u2018\u2019\u02BC]/g, "'")
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      // Fusionne les espaces séparateurs de milliers (ex: "1 425" -> "1425")
      .replace(/(\d)\s+(?=\d{3}(?!\d))/g, '$1')
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/\s+/g, ' ')
      .trim();

  const normCandidate = normalizeThousandSpacesAndDecimals(candidateCompletion);
  if (!normCandidate) {
    return { isValid: false, isCorrect: false, candidateCompletion };
  }

  const canonicalizePhysicalUnit = (rawUnit: string): string => {
    const u = rawUnit.toLowerCase().trim();
    // Une aire ou un volume n'est pas une longueur : « 146 m² » ou « 146 mètres carrés » ne répondent jamais à un périmètre en m.
    const powerOfUnit = /^(km|hm|dam|dm|cm|mm|m)(²|³|2|3)$/.exec(u);
    if (powerOfUnit) return `${powerOfUnit[1]}${powerOfUnit[2] === '²' || powerOfUnit[2] === '2' ? '²' : '³'}`;
    const unitInWords = /^(kilo|hecto|deca|deci|centi|milli)?metres?\s+(carres?|cubes?)$/.exec(u);
    if (unitInWords) {
      const symbols: Record<string, string> = { kilo: 'km', hecto: 'hm', deca: 'dam', deci: 'dm', centi: 'cm', milli: 'mm' };
      return `${symbols[unitInWords[1] ?? ''] ?? 'm'}${unitInWords[2].startsWith('carre') ? '²' : '³'}`;
    }
    if (/^(?:km|kilometres?)$/.test(u)) return 'km';
    if (/^(?:hm|hectometres?)$/.test(u)) return 'hm';
    if (/^(?:dam|decametres?)$/.test(u)) return 'dam';
    if (/^(?:mm|millimetres?)$/.test(u)) return 'mm';
    if (/^(?:cm|centimetres?)$/.test(u)) return 'cm';
    if (/^(?:dm|decimetres?)$/.test(u)) return 'dm';
    if (/^(?:m|metres?)$/.test(u)) return 'm';
    if (/^(?:t|tonnes?)$/.test(u)) return 't';
    if (/^(?:kg|kilogrammes?)$/.test(u)) return 'kg';
    if (/^(?:mg|milligrammes?)$/.test(u)) return 'mg';
    if (/^(?:g|grammes?)$/.test(u)) return 'g';
    if (/^(?:ml|millilitres?)$/.test(u)) return 'ml';
    if (/^(?:cl|centilitres?)$/.test(u)) return 'cl';
    if (/^(?:dl|decilitres?)$/.test(u)) return 'dl';
    if (/^(?:l|litres?)$/.test(u)) return 'l';
    if (/^(?:€|euros?)$/.test(u)) return '€';
    if (/^(?:%|pourcents?)$/.test(u)) return '%';
    if (/^(?:°|degres?)$/.test(u)) return '°';
    if (/^(?:h|heures?)$/.test(u)) return 'h';
    if (/^(?:min|minutes?)$/.test(u)) return 'min';
    if (/^(?:s|sec|secondes?)$/.test(u)) return 's';
    return u;
  };

  // Les aires et les volumes (« m² », « m2 », « mètres carrés ») d'abord : sinon « m » est lu seul et « ² » traîne derrière.
  const unitPattern =
    '(?:km|hm|dam|dm|cm|mm|m)(?:[²³]|[23](?!\\d))|(?:kilo|hecto|deca|deci|centi|milli)?metres?\\s+(?:carres?|cubes?)|km|kilometres?|hm|hectometres?|dam|decametres?|mm|millimetres?|cm|centimetres?|dm|decimetres?|m|metres?|t|tonnes?|kg|kilogrammes?|mg|milligrammes?|g|grammes?|ml|millilitres?|cl|centilitres?|dl|decilitres?|l|litres?|€|euros?|%|pourcents?|°|degres?|h|heures?|min|minutes?|sec|secondes?|s';

  const extractNumberUnitPairs = (
    normStr: string
  ): Array<{ value: number; unit: string | null; index: number; rawNum: string }> => {
    const pairRegex = new RegExp(
      `(\\d+(?:\\.\\d+)?)(?:\\s*(${unitPattern})(?=$|[^\\p{L}\\d]))?`,
      'giu'
    );
    const pairs: Array<{
      value: number;
      unit: string | null;
      index: number;
      rawNum: string;
    }> = [];
    let m: RegExpExecArray | null;
    while ((m = pairRegex.exec(normStr)) !== null) {
      pairs.push({
        value: Number(m[1]),
        unit: m[2] ? canonicalizePhysicalUnit(m[2]) : null,
        index: m.index,
        rawNum: m[1],
      });
    }
    return pairs;
  };

  const isSynonymNegatedInCandidate = (
    candidateStr: string,
    matchIdx: number,
    synStr: string
  ): boolean => {
    const prefix = candidateStr.slice(Math.max(0, matchIdx - 36), matchIdx);
    const synHasOwnNegation = /\b(?:ne|pas|aucun|aucune|jamais|ni|sans)\b/i.test(synStr);
    if (synHasOwnNegation) {
      return /(?:^|[^\p{L}\d])(?:(?:n\s*['’]?\s*est\s+|ce\s+n\s*['’]?\s*est\s+)pas|pas)\s*$/iu.test(
        prefix
      );
    }
    return /(?:^|[^\p{L}\d])(?:(?:n\s*['’]?\s*est\s+|ce\s+n\s*['’]?\s*est\s+|ne\s+fait\s+|ne\s+vaut\s+)pas|pas|jamais|aucun|aucune|sans|ni)(?:\s+(?:un|une|de|d|du|des|le|la|les|l))?['’\s]*$/iu.test(
      prefix
    );
  };

  const binaryOpBetweenNumsRegex = new RegExp(
    `\\d+(?:\\.\\d+)?(?:\\s*(?:${unitPattern})(?=$|[^\\p{L}\\d]))?\\s*\\)?\\s*[+\\-×÷*/]\\s*\\(?\\s*\\d+(?:\\.\\d+)?`,
    'iu'
  );

  // Évaluateur arithmétique pur (descente récursive sans eval) pour vérifier la cohérence d'une opération posée (ex: rejeter "146 + 3,5 = 142,5 m" ou "48 + 25 = 146 m")
  const evaluatePureArithmeticExpression = (rawSeg: string): number | null => {
    const segPairs = extractNumberUnitPairs(rawSeg);
    const distinctUnits = new Set(
      segPairs.map((p) => p.unit).filter((u): u is string => u !== null)
    );
    // Si l'opération mélange des unités différentes (ex: "4,5 km + 200 m"), ne pas évaluer les scalaires bruts sans conversion
    if (distinctUnits.size > 1) return null;

    // Supprime les unités physiques accolées aux nombres et le préfixe textuel éventuel ("calcul :", "p =")
    const withoutUnits = rawSeg
      .replace(/^[^\d(+\-]*/u, '')
      .replace(
        new RegExp(
          `(\\d+(?:\\.\\d+)?)\\s*(?:${unitPattern})(?=$|[^\\p{L}\\d])`,
          'giu'
        ),
        '$1'
      )
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .trim();

    if (!withoutUnits || !/^[\d.\s+\-*/()]+$/.test(withoutUnits)) {
      return null;
    }
    const tokens = withoutUnits.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
    if (!tokens || tokens.length < 3) return null;

    let pos = 0;
    const parsePrimary = (): number | null => {
      if (pos >= tokens.length) return null;
      const tok = tokens[pos];
      if (tok === '(') {
        pos += 1;
        const inner = parseAddSub();
        if (inner === null || tokens[pos] !== ')') return null;
        pos += 1;
        return inner;
      }
      if (tok === '+' || tok === '-') {
        pos += 1;
        const operand = parsePrimary();
        if (operand === null) return null;
        return tok === '-' ? -operand : operand;
      }
      const num = Number(tok);
      if (!Number.isFinite(num)) return null;
      pos += 1;
      return num;
    };

    const parseMulDiv = (): number | null => {
      let left = parsePrimary();
      if (left === null) return null;
      while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
        const op = tokens[pos];
        pos += 1;
        const right = parsePrimary();
        if (right === null) return null;
        if (op === '*') {
          left *= right;
        } else {
          if (Math.abs(right) < 1e-12) return null;
          left /= right;
        }
      }
      return left;
    };

    const parseAddSub = (): number | null => {
      let left = parseMulDiv();
      if (left === null) return null;
      while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
        const op = tokens[pos];
        pos += 1;
        const right = parseMulDiv();
        if (right === null) return null;
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const val = parseAddSub();
    return val !== null && pos === tokens.length && Number.isFinite(val) ? val : null;
  };

  const hasMathematicallyFalseEquation = (normStr: string): boolean => {
    if (!normStr.includes('=')) return false;
    const segments = normStr
      .split('=')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length < 2) return false;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const leftSeg = segments[i];
      const rightSeg = segments[i + 1];
      const leftHasOp = binaryOpBetweenNumsRegex.test(leftSeg);
      const rightHasOp = binaryOpBetweenNumsRegex.test(rightSeg);
      if (leftHasOp && !rightHasOp) {
        const leftVal = evaluatePureArithmeticExpression(leftSeg);
        const rightNums = rightSeg.match(/\d+(?:\.\d+)?/g) ?? [];
        const rightVal = rightNums.length >= 1 ? Number(rightNums[0]) : null;
        if (
          leftVal !== null &&
          rightVal !== null &&
          Number.isFinite(rightVal) &&
          Math.abs(leftVal - rightVal) > 1e-4
        ) {
          return true;
        }
      } else if (!leftHasOp && rightHasOp) {
        const rightVal = evaluatePureArithmeticExpression(rightSeg);
        const leftNums = leftSeg.match(/\d+(?:\.\d+)?/g) ?? [];
        const leftVal =
          leftNums.length >= 1 ? Number(leftNums[leftNums.length - 1]) : null;
        if (
          rightVal !== null &&
          leftVal !== null &&
          Number.isFinite(leftVal) &&
          Math.abs(rightVal - leftVal) > 1e-4
        ) {
          return true;
        }
      }
    }
    return false;
  };

  // Détection d'une auto-correction explicite ("142,5 m, non 143,5 m", "142,5 m plutôt 143,5 m")
  const extractSelfCorrectionNum = (segmentStr: string): number | null => {
    const selfCorrectionRegex =
      /\d+(?:\.\d+)?(?:\s*[\p{L}€°%]+)?\s*(?:[.,;:]|\b)\s*(?:non|plutot|en\s+fait|pardon|erreur)\s+(?:c\s*'\s*est\s+|ca\s+fait\s+|il\s+reste\s+)?(\d+(?:\.\d+)?)/giu;
    let lastCorrection: RegExpExecArray | null = null;
    let cm: RegExpExecArray | null;
    while ((cm = selfCorrectionRegex.exec(segmentStr)) !== null) {
      lastCorrection = cm;
    }
    return lastCorrection ? Number(lastCorrection[1]) : null;
  };

  // Extrait le nombre conclu par une équation ("146 - 3,5 = 142,5" ou "142,5 = 146 - 3,5"), une auto-correction ou un verbe de résultat
  const extractExplicitEquationResultNum = (
    normStr: string,
    targetPhysicalUnit: string | null = null
  ): number | null => {
    if (normStr.includes('=')) {
      const segments = normStr
        .split('=')
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length >= 2) {
        const lastSeg = segments[segments.length - 1];
        const firstSeg = segments[0];
        const lastSegNums = lastSeg.match(/\d+(?:\.\d+)?/g) ?? [];
        const firstSegNums = firstSeg.match(/\d+(?:\.\d+)?/g) ?? [];
        // Cas d'une égalité de conversion sans opérateur binaire (ex: "4 500 m = 4,5 km" vs "4,5 km = 4 500 m")
        if (
          targetPhysicalUnit !== null &&
          !binaryOpBetweenNumsRegex.test(firstSeg) &&
          !binaryOpBetweenNumsRegex.test(lastSeg) &&
          firstSegNums.length === 1 &&
          lastSegNums.length === 1
        ) {
          const firstPairs = extractNumberUnitPairs(firstSeg);
          const lastPairs = extractNumberUnitPairs(lastSeg);
          if (
            firstPairs[0]?.unit === targetPhysicalUnit &&
            lastPairs[0]?.unit !== null &&
            lastPairs[0]?.unit !== targetPhysicalUnit
          ) {
            return firstPairs[0].value;
          }
        }
        if (
          !binaryOpBetweenNumsRegex.test(lastSeg) &&
          lastSegNums.length >= 1
        ) {
          const correctedInLastSeg = extractSelfCorrectionNum(lastSeg);
          if (correctedInLastSeg !== null) {
            return correctedInLastSeg;
          }
          // Prend le premier nombre immédiatement après le signe '=' (ignore les nombres de rappel dans une justification ex: "= 1 425 € à 10 € le mètre" ou "= 142,5 m car le portail mesure 3,5 m")
          return Number(lastSegNums[0]);
        }
        if (
          !binaryOpBetweenNumsRegex.test(firstSeg) &&
          firstSegNums.length === 1
        ) {
          return Number(firstSegNums[0]);
        }
        if (lastSegNums.length >= 1) {
          return Number(lastSegNums[0]);
        }
      }
    }

    const correctedOverall = extractSelfCorrectionNum(normStr);
    if (correctedOverall !== null) {
      return correctedOverall;
    }

    const verbResRegex =
      /\b(?:egal(?:e|es)?(?:\s+a)?|fait|font|donne(?:nt)?|vaut|reste(?:nt)?|faut|c\s*'\s*est|est\s+de|trouv\p{L}*|obtien\p{L}*|cout\p{L}*|pai\p{L}*)\s+(\d+(?:\.\d+)?)/giu;
    let lastVerbVal: number | null = null;
    let vm: RegExpExecArray | null;
    while ((vm = verbResRegex.exec(normStr)) !== null) {
      if (!isSynonymNegatedInCandidate(normStr, vm.index, vm[0])) {
        lastVerbVal = Number(vm[1]);
      }
    }
    return lastVerbVal;
  };

  const expectedNormalized = normalizeThousandSpacesAndDecimals(
    activePlan.expectedUserCompletion
  );
  const expectedNums = expectedNormalized.match(/\d+(?:\.\d+)?/g) ?? [];
  const expectedResultNumber =
    extractExplicitEquationResultNum(expectedNormalized) ??
    (expectedNums.length === 1 ? Number(expectedNums[0]) : null);

  const expectedPairs = extractNumberUnitPairs(expectedNormalized);
  const expectedPhysicalUnit =
    expectedResultNumber !== null
      ? (expectedPairs.find(
          (p) => Math.abs(p.value - expectedResultNumber) < 1e-6 && p.unit !== null
        )?.unit ??
        expectedPairs[expectedPairs.length - 1]?.unit ??
        null)
      : null;

  const candidatePairs = extractNumberUnitPairs(normCandidate);

  // Zéro Sycophancy (CRITIQUE-1 Passe 22, Passe 23 & Passe 25) : vérifie l'unité physique rattachée au nombre-réponse attendu
  // (rejette "4 500 km", "4 500 m = 4 500 km", "Il paie 1 425 m à 10 € le mètre", mais accepte "Il y a 4 500 m dans 4,5 km" et "4 500 m = 4,5 km").
  if (expectedResultNumber !== null && expectedPhysicalUnit !== null) {
    const matchingResultPairs = candidatePairs.filter(
      (p) =>
        Math.abs(p.value - expectedResultNumber) < 1e-6 &&
        !isSynonymNegatedInCandidate(normCandidate, p.index, p.rawNum)
    );
    if (matchingResultPairs.length > 0) {
      const hasConflictingUnitOnResult = matchingResultPairs.some(
        (p) => p.unit !== null && p.unit !== expectedPhysicalUnit
      );
      if (hasConflictingUnitOnResult) {
        return { isValid: false, isCorrect: false, candidateCompletion };
      }
    }
  }

  // Rejette toute équation dont l'opération arithmétique posée contredit le résultat écrit (ex: "146 + 3,5 = 142,5 m" ou "48 + 25 = 146 m")
  if (hasMathematicallyFalseEquation(normCandidate)) {
    return { isValid: false, isCorrect: false, candidateCompletion };
  }

  const matchesSynonymStrictly = activePlan.acceptableSynonyms.some((syn) => {
    const normSyn = normalizeThousandSpacesAndDecimals(syn);
    if (!normSyn) return false;
    if (normSyn === normCandidate) return true;
    const escaped = normSyn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Frontières numériques et lexicales strictes : '1425' ne matche JAMAIS '14250' ni '146' ne matche '1460' ou '146.5',
    // tout en autorisant un point ou une virgule de ponctuation en fin de phrase ("ne viennent pas l'aider.", "Personne.")
    const strictBoundaryRegex = new RegExp(
      `(?<![\\p{L}\\d]|\\d[.,])${escaped}(?![\\p{L}\\d]|[.,]\\d)`,
      'giu'
    );
    let m: RegExpExecArray | null;
    while ((m = strictBoundaryRegex.exec(normCandidate)) !== null) {
      if (!isSynonymNegatedInCandidate(normCandidate, m.index, normSyn)) {
        return true;
      }
    }
    return false;
  });

  const hasUncalculatedBinaryOp = binaryOpBetweenNumsRegex.test(normCandidate);
  const hasConflictingNumberDisjunction =
    /\d+(?:\.\d+)?(?:\s*[\p{L}€°%]+)?\s+ou\s+\d+(?:\.\d+)?/iu.test(normCandidate);
  const candidateNums = normCandidate.match(/\d+(?:\.\d+)?/g) ?? [];

  if (matchesSynonymStrictly) {
    if (expectedResultNumber !== null && Number.isFinite(expectedResultNumber)) {
      if (hasConflictingNumberDisjunction) {
        return { isValid: false, isCorrect: false, candidateCompletion };
      }
      const explicitEquationResult = extractExplicitEquationResultNum(
        normCandidate,
        expectedPhysicalUnit
      );
      if (explicitEquationResult === null && hasUncalculatedBinaryOp) {
        return { isValid: false, isCorrect: false, candidateCompletion };
      }
      if (
        explicitEquationResult !== null &&
        Math.abs(expectedResultNumber - explicitEquationResult) > 1e-6
      ) {
        return { isValid: false, isCorrect: false, candidateCompletion };
      }
    }
    return { isValid: true, isCorrect: true, candidateCompletion };
  }

  // Fallback d'équivalence numérique pour les nombres décimaux (ex: "142,50 m" === "142,5 m")
  // ou les phrases/opérations complètes dont le résultat final correspond au nombre attendu

  if (
    expectedResultNumber !== null &&
    Number.isFinite(expectedResultNumber) &&
    candidateNums.length >= 1 &&
    !hasConflictingNumberDisjunction
  ) {
    const explicitEquationResult = extractExplicitEquationResultNum(
      normCandidate,
      expectedPhysicalUnit
    );
    if (explicitEquationResult === null && hasUncalculatedBinaryOp) {
      return { isValid: false, isCorrect: false, candidateCompletion };
    }
    const lastNumStr = candidateNums[candidateNums.length - 1];
    const lastNumIdx = normCandidate.lastIndexOf(lastNumStr);
    if (
      explicitEquationResult === null &&
      lastNumIdx !== -1 &&
      isSynonymNegatedInCandidate(normCandidate, lastNumIdx, lastNumStr)
    ) {
      return { isValid: false, isCorrect: false, candidateCompletion };
    }
    const targetCandidateNum =
      explicitEquationResult !== null
        ? explicitEquationResult
        : Number(lastNumStr);

    if (
      Number.isFinite(targetCandidateNum) &&
      Math.abs(expectedResultNumber - targetCandidateNum) < 1e-6
    ) {
      return { isValid: true, isCorrect: true, candidateCompletion };
    }
  }

  return { isValid: false, isCorrect: false, candidateCompletion };
}

