import type { SubjectBridgeColor } from '../../ai/schemas/monoconsigne.schema';
/**
 * [TOME 2 §4.1]
 * Protocole « Leçon Active Zéro Stylo » en 3 Temps (10 minutes chrono) :
 * - Temps 1 : Transformation du pavé de cours en « Carte Spatiale d'Escales » (3 à 4 escales maximum)
 * - Temps 2 : Ancrage Actif « Debout & Au Micro » en 3 mini-boucles :
 *   * Boucle 1 : L'Effacement Progressif (« Le Brouillard qui tombe » [ ? ])
 *   * Boucle 2 : Le « Radar Vrai / Faux Express » (chasser les confusions classiques de contrôle)
 *   * Boucle 3 : L'Inversion des Rôles (« Fais passer l'oral au Précepteur » qui fait exprès de se tromper)
 * - Temps 3 : Adaptation spécifique Anglais 6e (« Puzzle de Syllabes Visuel » sans stylo).
 */

import { hasNonNegatedWholeWordMatch, matchesReviewedCorrection, normalizeAgentLessonAnswer, usesStrictAgentNotation } from '../../shared/agent/notation';
import { matchesLessonAnswerSet } from '../../shared/agent/lesson-answers';
import { correctTypos, foldAnswer, isNegatedAt, spokenNumbers, wordOccurrences } from './reponse-libre';

import type { LessonVisual } from '../lesson-visual/recipe';

export interface SpatialLessonStopover {
  discovery?: import('@/shared/agent/discovery').Discovery;
  revisits?: import('@/shared/agent/discovery').Revisits;
  memoryAid?: import('@/shared/agent/memory-aid').MemoryAid;
  support?: import('@/shared/agent/study-support').StudySupport;
  visual?: LessonVisual;
  stopoverNumber: 1 | 2 | 3 | 4;
  notion?: string;
  fogFeedback?: string[];
  title: string;
  bridgeDeckLabel: string;
  /** La phrase « À retenir » de la fiche : la définition, la règle ou la date exacte du cours. */
  keyPoint?: string;
  visibleSummary: string;
  /** Un exemple concret ou un contre-exemple de la phrase à retenir. */
  example?: string;
  /** Une astuce pour retenir. */
  memoryHook?: string;
  fogHiddenKeywords: string[]; // Mots remplacés par [ ? ] dans la Boucle 1 "Le Brouillard qui tombe"
  questionLanguage?: 'fr'|'en';
  answerLanguage?: 'fr'|'en';
  fogQuestionPrompt: string;
  expectedFogAnswer: string;
  expectedFogAnswers?: string[];
}

export interface TrueOrTrapFlashStatement {
  stopoverNumber?: number;
  memoryAid?: import('@/shared/agent/memory-aid').MemoryAid;
  id: string;
  supportRef?: string;
  statement: string;
  verdict: 'VRAI' | 'PIEGE';
  explanation: string;
}

export interface RoleReversalPrecepteurMistake {
  memoryAid?: import('@/shared/agent/memory-aid').MemoryAid;
  id: string;
  supportRef?: string;
  precepteurHesitantClaim: string;
  mistakeToCorrect: string;
  expectedCorrectionKeywords: string[];
  acceptedCorrections?: string[];
  victoryReplyFromPrecepteur: string;
}

export interface EnglishSyllablePuzzleItem {
  id: string;
  fullWord: string;
  frenchMeaning: string;
  phoneticHint: string;
  syllableBricks: string[]; // ex: ['WED', 'NES', 'DAY']
}

export interface SpatialLessonMap6e {
  lessonId: string;
  fogDistractors?: Record<string, string[]>;
  roleHints?: { hint: string; reveal: string };
  subjectBridgeColor: SubjectBridgeColor;
  subjectLabel: string;
  chapterTitle: string;
  /** Ce que l'enfant saura dire ou faire à la fin, en tête de la fiche. */
  objective?: string;
  /** Partie d'un cours trop long pour une seule leçon. */
  part?: { number: number; total: number };
  /** Temps 1 : Max 4 escales spatiales (jamais plus de 4 blocs visuels à l'écran — Tome 2 §4.1) */
  stopovers: SpatialLessonStopover[];
  /** Temps 2 Boucle 2 : Radar Vrai / Piège Express */
  trueOrTrapStatements: TrueOrTrapFlashStatement[];
  /** Temps 2 Boucle 3 : Inversion des Rôles ("Corrige le Précepteur") */
  roleReversalChallenge: RoleReversalPrecepteurMistake;
  /** Temps 3 : Puzzle de Syllabes Visuel (Anglais / Vocabulaire 6e) */
  syllablePuzzles?: EnglishSyllablePuzzleItem[];
}

export const SPATIAL_LESSON_MAPS_6E_CATALOG: Record<string, SpatialLessonMap6e> = {
  'lecon-histoire-athenes-6e': {
    lessonId: 'lecon-histoire-athenes-6e',
    subjectBridgeColor: 'JAUNE_HISTOIRE_GEO',
    subjectLabel: 'Histoire 6e',
    chapterTitle: 'La cité d’Athènes au Ve siècle av. J.-C. (démocratie et citoyenneté)',
    stopovers: [
      {
        stopoverNumber: 1,
        title: 'Escale 1 — Les 2 Lieux Clés de la Cité',
        bridgeDeckLabel: '🏛️ Pont 1 : Le Lieu',
        visibleSummary:
          'L’Acropole (colline sacrée en haut, avec le temple du Parthénon dédié à la déesse Athéna) vs l’Agora (grande place en bas pour le marché et les débats).',
        fogHiddenKeywords: ['Acropole', 'Parthénon', 'Agora'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur l’Escale 1 : Comment s’appelle la colline sacrée où se trouve le temple du Parthénon ?',
        expectedFogAnswer: 'Acropole',
      },
      {
        stopoverNumber: 2,
        title: 'Escale 2 — Les Habitants (Le Piège du Contrôle !)',
        bridgeDeckLabel: '👥 Pont 2 : Qui est Citoyen ?',
        visibleSummary:
          'Seulement 10 % des habitants sont Citoyens (hommes nés de père et mère athéniens après le service militaire / éphébie). Sont exclus : les femmes, les métèques (étrangers libres) et les esclaves.',
        fogHiddenKeywords: ['Citoyens', 'métèques', 'esclaves'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur l’Escale 2 : Un marchand grec libre qui habite à Athènes mais qui est né dans une autre cité, comment l’appelle-t-on ?',
        expectedFogAnswer: 'Métèque',
      },
      {
        stopoverNumber: 3,
        title: 'Escale 3 — Le Pouvoir (La Démocratie Athénienne)',
        bridgeDeckLabel: '🗳️ Pont 3 : Voter les Lois',
        visibleSummary:
          'L’Ecclésia (assemblée des citoyens sur la colline de la Pnyx) vote les lois et la guerre à main levée. La Boulè prépare les lois par tirage au sort.',
        fogHiddenKeywords: ['Ecclésia', 'Pnyx', 'Boulè'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur l’Escale 3 : Comment s’appelle l’assemblée des citoyens qui vote les lois à main levée sur la colline de la Pnyx ?',
        expectedFogAnswer: 'Ecclésia',
      },
    ],
    trueOrTrapStatements: [
      {
        id: 'trap-ath-1',
        statement: 'À Athènes, tout le monde a le droit de voter puisque c’est une démocratie.',
        verdict: 'PIEGE',
        explanation:
          '🚨 Piège classique de contrôle ! Seuls les hommes citoyens (10 % des habitants) votent : ni les femmes, ni les métèques, ni les esclaves.',
      },
      {
        id: 'trap-ath-2',
        statement: 'Les citoyens votent les lois à main levée à l’Ecclésia sur la colline de la Pnyx.',
        verdict: 'VRAI',
        explanation: '✅ Exact ! Pour voter, chaque citoyen lève la main, et on regarde combien de mains sont levées.',
      },
      {
        id: 'trap-ath-3',
        statement: 'Un métèque est un esclave qui appartient à la cité d’Athènes.',
        verdict: 'PIEGE',
        explanation:
          '🚨 Piège ! Un métèque est un étranger LIBRE (souvent artisan ou marchand) qui vit à Athènes, pas un esclave.',
      },
    ],
    roleReversalChallenge: {
      id: 'rev-athenes-parthenon',
      precepteurHesitantClaim:
        '🎙️ Le Précepteur récite sa leçon : « Euh... alors, pour voter les lois de la cité, tous les citoyens athéniens se réunissent dans le Parthénon sur l’Acropole, c’est bien ça ? »',
      mistakeToCorrect: 'Confond le Parthénon (temple religieux sur l’Acropole) avec l’Ecclésia (sur la Pnyx).',
      expectedCorrectionKeywords: ['ecclésia', 'ecclesia', 'pnyx', 'temple', 'religieux', 'culte', 'sanctuaire', 'prier', 'prie', 'prient', 'prière'],
      victoryReplyFromPrecepteur:
        '🤦‍♂️ Mais oui tu as raison ! Le Parthénon c’est le temple d’Athéna sur l’Acropole ! Pour voter les lois, ils vont à l’Ecclésia sur la colline de la Pnyx. Merci de m’avoir sauvé du piège !',
    },
  },
  'lecon-svt-plantes-6e': {
    lessonId: 'lecon-svt-plantes-6e',
    subjectBridgeColor: 'VERT_SVT',
    subjectLabel: 'SVT 6e',
    chapterTitle: 'Les besoins nutritifs des plantes vertes (matière organique et photosynthèse)',
    stopovers: [
      {
        stopoverNumber: 1,
        title: 'Escale 1 — Les 4 Ingrédients de la Plante',
        bridgeDeckLabel: '🌱 Pont 1 : Ce que la plante prélève',
        visibleSummary:
          'Pour grandir, une plante verte n’a besoin que de matière minérale : de l’eau, des sels minéraux (par les racines) et du dioxyde de carbone CO₂ (par les feuilles), à condition d’avoir de la lumière.',
        fogHiddenKeywords: ['eau', 'sels minéraux', 'dioxyde de carbone', 'lumière'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur l’Escale 1 : Quel gaz la plante verte absorbe-t-elle par ses feuilles grâce à la lumière ?',
        expectedFogAnswer: 'Dioxyde de carbone',
      },
      {
        stopoverNumber: 2,
        title: 'Escale 2 — La Fabrication (Producteur Primaire)',
        bridgeDeckLabel: '☀️ Pont 2 : La Photosynthèse',
        visibleSummary:
          'Grâce à l’énergie du soleil (photosynthèse), la plante fabrique sa propre matière organique (feuilles, tiges, racines) et rejette du dioxygène O₂.',
        fogHiddenKeywords: ['matière organique', 'photosynthèse', 'Producteur Primaire'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur l’Escale 2 : Comment appelle-t-on la matière fabriquée par la plante (amidon, bois, feuilles) à partir du minéral ?',
        expectedFogAnswer: 'Matière organique',
      },
      {
        stopoverNumber: 3,
        title: 'Escale 3 — L’Expérience Témoin (La Règle d’Or en SVT)',
        bridgeDeckLabel: '🧪 Pont 3 : Prouver par l’expérience',
        visibleSummary:
          'Pour prouver que la lumière est indispensable, on compare le pot A (avec lumière = Témoin) et le pot B (dans le noir, mais avec la même eau et les mêmes sels minéraux) : on ne change qu’UN SEUL facteur à la fois !',
        fogHiddenKeywords: ['Témoin', 'un seul facteur'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur l’Escale 3 : Dans une expérience de SVT, combien de conditions a-t-on le droit de modifier entre le pot témoin et le pot test ?',
        expectedFogAnswer: 'Une seule',
      },
    ],
    trueOrTrapStatements: [
      {
        id: 'trap-svt-1',
        statement: 'Pour tester l’effet de la lumière ET des sels minéraux, on met une plante dans le noir sans sels minéraux.',
        verdict: 'PIEGE',
        explanation:
          '🚨 Piège d’expérience ! Si on change 2 choses en même temps, on ne sait plus laquelle a empêché la plante de pousser !',
      },
      {
        id: 'trap-svt-2',
        statement: 'Les plantes vertes sont appelées producteurs primaires car elles fabriquent leur matière organique uniquement à partir de matière minérale.',
        verdict: 'VRAI',
        explanation: '✅ Exactement : eau + sels minéraux + CO₂ + lumière !',
      },
    ],
    roleReversalChallenge: {
      id: 'rev-svt-humus',
      precepteurHesitantClaim:
        '🎙️ Le Précepteur récite sa leçon : « Donc les plantes vertes mangent de la terre et des petits morceaux de feuilles mortes par leurs racines pour grandir, c’est ça ? »',
      mistakeToCorrect: 'Croit que la plante mange de la matière organique/terre au lieu d’eau et de sels minéraux.',
      expectedCorrectionKeywords: [
        'eau',
        'sels minéraux',
        'minérale',
        'minérales',
        'minéral',
        'minéraux',
        'lumière',
        'co2',
        'photosynthèse',
        'soleil',
        'dioxyde de carbone',
        'gaz carbonique',
      ],
      victoryReplyFromPrecepteur:
        '🌱 Oups, j’ai parlé comme au Moyen Âge ! Les plantes ne mangent que de la matière minérale (eau, sels minéraux, CO₂) avec de la lumière !',
    },
  },
  'lecon-anglais-ferry-routine-6e': {
    lessonId: 'lecon-anglais-ferry-routine-6e',
    subjectBridgeColor: 'VIOLET_ANGLAIS',
    subjectLabel: 'Anglais 6e',
    chapterTitle: 'La routine du capitaine : les adverbes de fréquence (présent simple)',
    stopovers: [
      {
        stopoverNumber: 1,
        title: 'Escale 1 — Les adverbes de fréquence',
        bridgeDeckLabel: '🧭 Deck 1 : Always → Never',
        visibleSummary:
          'Always veut dire toujours, usually d’habitude, often souvent, sometimes parfois et never jamais. Dans « I usually take the ferry », usually décrit une habitude. Le nombre de trajets peut changer d’une semaine à l’autre.',
        fogHiddenKeywords: ['Always', 'Usually', 'Never'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur le Deck 1 : Quel mot anglais veut dire « d’habitude » ?',
        expectedFogAnswer: 'Usually',
      },
      {
        stopoverNumber: 2,
        title: 'Escale 2 — Le « S » du Capitaine (He / She / It)',
        bridgeDeckLabel: '⚓ Deck 2 : 3e personne du singulier',
        visibleSummary:
          'Au présent simple, check prend un -s dans « The captain checks the radar ». Watch prend -es dans « She watches the sea ».',
        fogHiddenKeywords: ['checks', 'watches', '-S'],
        fogQuestionPrompt:
          '🌫️ Brouillard sur le Deck 2 : Avec « The captain », quelle lettre ajoutes-tu à check au présent simple ?',
        expectedFogAnswer: '-S (checks)',
      },
    ],
    trueOrTrapStatements: [
      {
        id: 'trap-en-1',
        statement: 'En anglais, on dit : « She checks always the compass ».',
        verdict: 'PIEGE',
        explanation:
          '🚨 Piège d’ordre des mots ! Dans cette phrase, always se place avant checks. On dit « She always checks the compass ».',
      },
    ],
    roleReversalChallenge: {
      id: 'rev-en-third-person',
      precepteurHesitantClaim:
        '🎙️ Le Précepteur récite sa leçon : « En anglais, pour dire que le commandant vérifie la météo le mercredi, je dis : The captain check the weather on Wednesday. »',
      mistakeToCorrect: 'A oublié le -S à checks avec The captain (He/She).',
      expectedCorrectionKeywords: ['checks', 'watches', '-s', 'terminaison', 'troisième', '3e personne', 'singulier'],
      victoryReplyFromPrecepteur:
        '⚓ Bien vu ! « The captain CHECKS » avec un S !',
    },
    syllablePuzzles: [
      {
        id: 'puz-wednesday',
        fullWord: 'Wednesday',
        frenchMeaning: 'mercredi',
        phoneticHint: 'Tu entends deux syllabes. Pour écrire le mot, assemble les trois briques.',
        syllableBricks: ['Wed', 'nes', 'day'],
      },
      {
        id: 'puz-usually',
        fullWord: 'usually',
        frenchMeaning: 'd’habitude',
        phoneticHint: 'Regarde la fin de usually. Il y a deux l à la suite.',
        syllableBricks: ['u', 'su', 'al', 'ly'],
      },
    ],
  },
};

/**
 * Normalise une chaîne pour la comparaison tolérante aux accents (NFD) en 6e.
 */
function normalizeForLessonMatch(str: string): string {
  return str
    .toLowerCase()
    .replace(/[−﹣－]/gu, '-')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[₂²]/g, '2')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const SPATIAL_LESSONS_6E_CATALOG = SPATIAL_LESSON_MAPS_6E_CATALOG;

/**
 * Les mots que l'enfant peut écrire avec une faute de frappe dans cette boucle : les mots de la réponse attendue (brouillard) ou de la correction (inversion des rôles),
 * plus les noms qui disent la même chose (« gaz carbonique »).
 */
/**
 * « Une seule » : l'enfant dit un en chiffre ou en lettres (« 1 », « un », « une seule », « juste une », « seulement une »), sans le nier (« ce n'est pas une seule ») et
 * sans dire un autre nombre (« deux », « 2 »).
 */
function saysExactlyOne(cleanUser: string): boolean {
  const folded = foldAnswer(cleanUser);
  const numbers = spokenNumbers(folded);
  return numbers.length > 0 && numbers.every((n) => n.value === 1 && !isNegatedAt(folded, n.index));
}

function catalogVocabulary(lesson: SpatialLessonMap6e, stage: string, stopoverNumber: number | undefined): string[] {
  if (stage === 'LOOP_1_FOG_DROP') {
    const stop = lesson.stopovers.find((s) => s.stopoverNumber === stopoverNumber) ?? lesson.stopovers[0];
    if (!stop || /(?:^|[\s(])-s(?:[\s)]|$)/u.test(stop.expectedFogAnswer)) return [];
    return [...stop.expectedFogAnswer.split(/[\s'’()-]+/u), 'gaz', 'carbonique'];
  }
  if (stage === 'LOOP_3_ROLE_REVERSAL_EXPLAIN') {
    return lesson.roleReversalChallenge.expectedCorrectionKeywords.flatMap((keyword) => keyword.split(/[\s'’()-]+/u));
  }
  return [];
}

/**
 * Évalue de manière pure et rigoureuse la Boucle 1 (Le Brouillard qui tombe),
 * la Boucle 2 (Radar Vrai / Piège) et la Boucle 3 (Inversion des Rôles) d'une Carte Spatiale 6e.
 */
export function evaluateSpatialLessonLoopAttempt(params: {
  lesson: SpatialLessonMap6e;
  loopStage?: 'LOOP_1_FOG_DROP' | 'LOOP_2_TRUE_OR_TRAP_RADAR' | 'LOOP_3_ROLE_REVERSAL_EXPLAIN';
  loopType?: 'LOOP_1_FOG_DROP' | 'LOOP_2_TRUE_OR_TRAP_RADAR' | 'LOOP_3_ROLE_REVERSAL_EXPLAIN';
  userInput?: string;
  userAnswerText?: string;
  userSelectionOrText?: string;
  stopoverNumber?: number;
  stopoverId?: string;
  statementId?: string;
  selectedAnswers?: string[];
}): {
  isSuccess: boolean;
  isValidated: boolean;
  isValid: boolean;
  feedbackFr: string;
  feedbackMessageFr: string;
} {
  const { lesson } = params;
  const resolvedStopoverNumber =
    params.stopoverNumber ??
    (params.stopoverId
      ? Number(params.stopoverId.replace(/\D/g, '')) || undefined
      : undefined);
  const stage = params.loopStage ?? params.loopType ?? 'LOOP_1_FOG_DROP';
  const typedInput =
    params.userInput ?? params.userAnswerText ?? params.userSelectionOrText ?? '';
  // Une leçon du catalogue pardonne les fautes de frappe sur ses mots-clés (« acropol », « ecclessia », « usualy ») ; une leçon importée garde les notations exactes.
  const lessonVocabulary = lesson.lessonId.startsWith('lecon-agent-') ? [] : catalogVocabulary(lesson, stage, resolvedStopoverNumber);
  const rawInput = lessonVocabulary.length > 0 ? correctTypos(typedInput, lessonVocabulary) : typedInput;
  const cleanUser = normalizeForLessonMatch(rawInput);

  const importedRole = stage === 'LOOP_3_ROLE_REVERSAL_EXPLAIN' && lesson.lessonId.startsWith('lecon-agent-');
  if (importedRole) {
    const challenge = lesson.roleReversalChallenge;
    const success = matchesReviewedCorrection(rawInput, challenge, lesson.roleHints?.reveal);
    const feedback = success ? challenge.victoryReplyFromPrecepteur : 'Compare ton explication avec la correction proposée.';
    return { isSuccess: success, isValidated: success, isValid: success, feedbackFr: feedback, feedbackMessageFr: feedback };
  }
  const matchesCorrectionKeyword = (text: string, keyword: string) =>
    hasNonNegatedWholeWordMatch(normalizeForLessonMatch(text), normalizeForLessonMatch(keyword));

  if (stage === 'LOOP_1_FOG_DROP') {
    const stop =
      lesson.stopovers.find((s) => s.stopoverNumber === resolvedStopoverNumber) ??
      lesson.stopovers[0];
    if (!stop) {
      const msg = 'Aucune escale sélectionnée.';
      return {
        isSuccess: false,
        isValidated: false,
        isValid: false,
        feedbackFr: msg,
        feedbackMessageFr: msg,
      };
    }
    const imported = lesson.lessonId.startsWith('lecon-agent-');
    // Une réponse mathématique ou chiffrée importée porte des notations et unités significatives.
    // La tolérance lexicale du catalogue ne doit pas confondre 3 MW/3 mW, x/X ou ≠/=.
    const maths = lesson.subjectBridgeColor === 'ROUGE_MATHS' || lesson.subjectBridgeColor === 'VERT_SVT' || lesson.subjectBridgeColor === 'ORANGE_PHYSIQUE_CHIMIE';
    if (stop.expectedFogAnswers?.length) {
      const success = matchesLessonAnswerSet(params.selectedAnswers ?? [], stop.expectedFogAnswers, maths);
      const feedback = success ? 'Toutes les bonnes réponses sont sélectionnées.' : 'Vérifie ta sélection : toutes les bonnes réponses sont attendues.';
      return { isSuccess: success, isValidated: success, isValid: success, feedbackFr: feedback, feedbackMessageFr: feedback };
    }
    const preserveNotation = imported && usesStrictAgentNotation(stop.expectedFogAnswer, maths);
    const normalizeImported = (value: string) => normalizeAgentLessonAnswer(value, preserveNotation, maths);
    const normalizedInput = imported ? normalizeImported(rawInput) : cleanUser;
    const cleanExpected = imported ? normalizeImported(stop.expectedFogAnswer) : normalizeForLessonMatch(stop.expectedFogAnswer);
    const caseSensitiveMatch = imported && (preserveNotation || maths);
    const allowsShortSuffixS = cleanExpected.includes('-s');
    const allowsSingleOne =
      cleanExpected.includes('une seule') || cleanExpected.includes('un seul');
    // « CO₂ », « gaz carbonique » et « le carbonique » (avec « gz » ou « gaz » mal tapé) disent la même chose que « dioxyde de carbone ».
    // « carbonique » seul vaut « gaz carbonique » (et « gz carbonique » mal tapé) : le « gaz » placé devant est retiré, pour que « ce n'est pas du gaz carbonique » reste nié.
    const withoutGazBeforeCarbonique = cleanUser.replace(/\b(?:gaz|gz|gas|gazz)\s+(?=carbonique)/gu, '');
    const allowsCo2Synonym =
      cleanExpected.includes('dioxyde') &&
      (['co2', 'co 2', 'co deux', 'c o 2', 'c o deux', 'gaz carbonique'].some((synonym) => hasNonNegatedWholeWordMatch(cleanUser, synonym)) ||
        hasNonNegatedWholeWordMatch(withoutGazBeforeCarbonique, 'carbonique'));
    const hasContradictoryMineralTerm =
      cleanExpected.includes('organique') &&
      ['mineral', 'minerale', 'minerales', 'mineraux'].some((term) =>
        hasNonNegatedWholeWordMatch(cleanUser, term)
      );
    // « Monoxyde de carbone » (le gaz des chaudières) et « dioxyde d'azote » (la pollution) contiennent « carbone » ou
    // « dioxyde », mais ce sont d'autres gaz : ce n'est pas ce que la plante absorbe.
    const hasContradictoryGasTerm =
      cleanExpected.includes('dioxyde') &&
      ['monoxyde', 'azote', 'soufre'].some((term) => hasNonNegatedWholeWordMatch(cleanUser, term));
    const contradictsExpected = hasContradictoryMineralTerm || hasContradictoryGasTerm;

    const catalogSynonym =
      allowsCo2Synonym ||
      (allowsShortSuffixS &&
        (cleanUser === '-s' ||
          cleanUser === 's' ||
          cleanUser === '-es' ||
          cleanUser === 'es' ||
          hasNonNegatedWholeWordMatch(cleanUser, '-s'))) ||
      (allowsSingleOne && saysExactlyOne(cleanUser));
    const isExactMatch = normalizedInput === cleanExpected || (!imported && !contradictsExpected && catalogSynonym);

    // Vérifie les mots distinctifs de la réponse attendue (en excluant les noms génériques déjà présents dans la question comme "matiere")
    const genericPromptNouns = new Set([
      'matiere',
      'facteur',
      'condition',
      'experience',
      'dans',
      'avec',
      'pour',
      'sans',
    ]);
    const significantExpectedWords = [stop.expectedFogAnswer]
      .flatMap((phrase) =>
        normalizeForLessonMatch(phrase)
          .replace(/[()]/g, ' ')
          .split(/\s+/)
      )
      .filter((w) => w.length >= 4 && !genericPromptNouns.has(w));

    // Un mot de la réponse nié (« ce n'est pas du dioxyde de carbone », « not usually ») nie toute la réponse, même si un autre mot du groupe reste affirmé.
    const foldedUser = foldAnswer(cleanUser);
    const negatesAKeyword = significantExpectedWords.some((kw) => {
      const seen = wordOccurrences(foldedUser, kw);
      return seen.present && !seen.affirmed;
    });
    // « -S (checks) » : la réponse est le « s » lui-même. « check » sans s n'est ni « checks » ni le suffixe : ni pluriel toléré, ni mot coupé.
    const wordsOnly = allowsShortSuffixS;
    const hasSignificantKeywordMatch =
      !contradictsExpected &&
      !negatesAKeyword &&
      cleanUser.length >= 4 &&
      significantExpectedWords.length > 0 &&
      significantExpectedWords.some((kw) => {
        const kwSingular = kw.replace(/s$/, '');
        const userSingular = cleanUser.replace(/s$/, '');
        if (
          hasNonNegatedWholeWordMatch(cleanUser, kw) ||
          (!wordsOnly && kwSingular.length >= 4 && hasNonNegatedWholeWordMatch(userSingular, kwSingular))
        ) {
          return true;
        }
        if (
          !wordsOnly &&
          cleanUser.length >= 5 &&
          !/(?:^|[^\p{L}\d])(?:pas|non|jamais|aucun|aucune|sans|ni)\b/iu.test(cleanUser) &&
          kw.includes(cleanUser)
        ) {
          return true;
        }
        return false;
      });

    const importedNaturalAnswer = imported &&
      hasNonNegatedWholeWordMatch(normalizedInput, cleanExpected, caseSensitiveMatch, preserveNotation) &&
      !(lesson.fogDistractors?.[String(stop.stopoverNumber)] ?? []).some(d => hasNonNegatedWholeWordMatch(normalizedInput, normalizeImported(d), caseSensitiveMatch, preserveNotation));
    if (isExactMatch || importedNaturalAnswer || (!imported && hasSignificantKeywordMatch)) {
      const msg = `✅ Brouillard dissipé sur « ${stop.title} » ! Tu as retrouvé « ${stop.expectedFogAnswer} » par effort de récupération active.`;
      return {
        isSuccess: true,
        isValidated: true,
        isValid: true,
        feedbackFr: msg,
        feedbackMessageFr: msg,
      };
    }

    const hintMsg = `💡 Indice : le mot commence par « ${stop.expectedFogAnswer.slice(0, 3)}… ». Clique ou tape « ${stop.expectedFogAnswer} » !`;
    return {
      isSuccess: false,
      isValidated: false,
      isValid: false,
      feedbackFr: hintMsg,
      feedbackMessageFr: hintMsg,
    };
  }

  // Boucle 2 / Boucle 3 : Radar Vrai ou Piège & Inversion des Rôles
  const challenge = lesson.roleReversalChallenge;

  const genericTrapStopwords = new Set([
    'piege',
    'classique',
    'controle',
    'exact',
    'exactement',
    'chose',
    'choses',
    'meme',
    'temps',
    'entre',
    'comme',
    'alors',
    'cette',
    'leurs',
    'avoir',
    'faire',
    'souvent',
    'les',
    'des',
    'une',
    'par',
    'est',
    'pas',
    'sur',
    'son',
    'ses',
    'aux',
    'qui',
    'que',
    'dans',
    'avec',
    'pour',
    'plus',
    'sans',
    'tout',
    'tous',
    'mais',
  ]);

  if (stage === 'LOOP_2_TRUE_OR_TRAP_RADAR') {
    const targetStmtId = params.statementId ?? params.stopoverId;
    const targetedStatement = targetStmtId
      ? lesson.trueOrTrapStatements.find((st) => st.id === targetStmtId)
      : resolvedStopoverNumber !== undefined
        ? lesson.trueOrTrapStatements[resolvedStopoverNumber - 1]
        : undefined;
    const activeStmt = targetedStatement ?? lesson.trueOrTrapStatements[0];
    const isDirectTrapVerdict =
      /^(?:c['’]?\s*est\s+(?:un\s+)?)?(?:piege|faux)$/iu.test(cleanUser);
    const isDirectTrueVerdict =
      /^(?:c['’]?\s*est\s+)?(?:vrai|exact)$/iu.test(cleanUser);

    if (isDirectTrapVerdict || isDirectTrueVerdict) {
      const expectedVerdict: 'VRAI' | 'PIEGE' = isDirectTrapVerdict ? 'PIEGE' : 'VRAI';
      const matchingStatement = targetedStatement
        ? targetedStatement.verdict === expectedVerdict
          ? targetedStatement
          : null
        : (lesson.trueOrTrapStatements.find((st) => st.verdict === expectedVerdict) ?? null);

      if (matchingStatement) {
        const feedbackMsg = `🎯 Radar Vrai/Piège validé (${matchingStatement.verdict}) ! ${matchingStatement.explanation}`;
        return {
          isSuccess: true,
          isValidated: true,
          isValid: true,
          feedbackFr: feedbackMsg,
          feedbackMessageFr: feedbackMsg,
        };
      }
    }

    const startsWithTrueVerdict =
      /^(?:c['’]?\s*est\s+)?(?:vrai|oui|exact|correct)\b/iu.test(cleanUser);
    const startsWithFalseVerdict =
      /^(?:c['’]?\s*est\s+(?:un\s+)?)?(?:faux|non|piege|erreur|mensonge)\b/iu.test(
        cleanUser
      );

    if (
      activeStmt &&
      ((activeStmt.verdict === 'VRAI' && startsWithFalseVerdict) ||
        (activeStmt.verdict === 'PIEGE' && startsWithTrueVerdict))
    ) {
      const failMsg = `⚠️ Verdict contradictoire : ${activeStmt.explanation}`;
      return {
        isSuccess: false,
        isValidated: false,
        isValid: false,
        feedbackFr: failMsg,
        feedbackMessageFr: failMsg,
      };
    }

    const candidateStatements = targetedStatement
      ? [targetedStatement]
      : lesson.trueOrTrapStatements;

    const hasRefutationOrCorrectionMarker =
      startsWithFalseVerdict ||
      /\b(?:piege|faux|non|erreur|mensonge|pas|jamais|ni|seuls?|uniquement|seulement|libre|libres|etranger|etrangers|avant|1\s+seul|un\s+seul|une\s+seule|laquelle|empech\p{L}*)\b/iu.test(
        cleanUser
      );

    for (const stmt of candidateStatements) {
      if (
        (stmt.verdict === 'VRAI' && startsWithFalseVerdict) ||
        (stmt.verdict === 'PIEGE' && startsWithTrueVerdict)
      ) {
        continue;
      }

      const normStmtWords = new Set(
        normalizeForLessonMatch(stmt.statement)
          .replace(/[.,;:!?()«»"']/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3 && !genericTrapStopwords.has(w))
      );
      const positiveExplanationText = normalizeForLessonMatch(stmt.explanation).replace(
        /\b(?:ni\s+les\b|pas\s+un\b|pas\s+une\b|non\s+pas\b).*$/iu,
        ' '
      );

      const activeExplanationKeywords = positiveExplanationText
        .replace(/[.,;:!?()«»"']/g, ' ')
        .split(/\s+/)
        .filter(
          (w) =>
            w.length >= 3 &&
            !genericTrapStopwords.has(w) &&
            (stmt.verdict === 'VRAI' || !normStmtWords.has(w))
        );

      if (stmt.verdict === 'PIEGE' && !hasRefutationOrCorrectionMarker) {
        continue;
      }

      const matchedTrapKeywords = activeExplanationKeywords.filter((kw) =>
        hasNonNegatedWholeWordMatch(cleanUser, kw)
      );

      if (
        (stmt.verdict === 'VRAI' && startsWithTrueVerdict) ||
        matchedTrapKeywords.length >= 1
      ) {
        const feedbackMsg = `🎯 Radar Vrai/Piège validé (${stmt.verdict}) ! ${stmt.explanation}`;
        return {
          isSuccess: true,
          isValidated: true,
          isValid: true,
          feedbackFr: feedbackMsg,
          feedbackMessageFr: feedbackMsg,
        };
      }
    }

    // Fallback sans statementId explicite : accepte les mots-clés de correction du défi de la leçon si l'élève ne répète pas une erreur
    if (!targetedStatement) {
      const repeatsAnyTrapStatement = lesson.trueOrTrapStatements.some(
        (st) =>
          st.verdict === 'PIEGE' &&
          normalizeForLessonMatch(st.statement) === cleanUser
      );
      const matchedChallengeKeywords = challenge.expectedCorrectionKeywords.filter((kw) =>
        hasNonNegatedWholeWordMatch(cleanUser, normalizeForLessonMatch(kw))
      );
      if (!repeatsAnyTrapStatement && matchedChallengeKeywords.length >= 1) {
        const fallbackStmt = activeStmt ?? lesson.trueOrTrapStatements[0];
        const feedbackMsg = `🎯 Radar Vrai/Piège validé ! ${fallbackStmt?.explanation ?? challenge.victoryReplyFromPrecepteur}`;
        return {
          isSuccess: true,
          isValidated: true,
          isValid: true,
          feedbackFr: feedbackMsg,
          feedbackMessageFr: feedbackMsg,
        };
      }
    }

    const retryRadarMsg = `🤔 Radar Vrai/Piège : indique « Vrai » ou « Piège » et justifie pour cette affirmation !`;
    return {
      isSuccess: false,
      isValidated: false,
      isValid: false,
      feedbackFr: retryRadarMsg,
      feedbackMessageFr: retryRadarMsg,
    };
  }

  let correctedEnding = false;
  if (stage === 'LOOP_3_ROLE_REVERSAL_EXPLAIN') {
    const sameStatement = (text: string) => text.replace(/[«»".!?…\s]+/gu, ' ').trim();
    const repeatsExactClaim = sameStatement(cleanUser) === sameStatement(normalizeForLessonMatch(challenge.precepteurHesitantClaim));
    const startsWithUnqualifiedAgreement =
      /^(?:oui|c['’]?\s*est\s+(?:vrai|juste|exact|correct)|exact(?:ement)?|tout\s+a\s+fait)\b/iu.test(
        cleanUser
      ) &&
      !/\b(?:mais|sauf|pourtant|par\s+contre|cependant|non|faux|erreur)\b/iu.test(
        cleanUser
      );
    // Détecte si l'élève répète l'erreur du Précepteur sans la nier ni la corriger
    const repeatsEnglishThirdPersonMistake =
      lesson.lessonId === 'lecon-anglais-ferry-routine-6e' &&
      /\b(?:he|she|it|captain)\s+check\b(?!\s*s)/iu.test(cleanUser) &&
      !hasNonNegatedWholeWordMatch(cleanUser, 'checks') &&
      !hasNonNegatedWholeWordMatch(cleanUser, '-s');
    const repeatsSvtSoilMistake =
      lesson.lessonId === 'lecon-svt-plantes-6e' &&
      /\b(?:mange(?:nt)?|se\s+nourrissent?|nourrit|nourrissent|avale(?:nt)?)\s+(?:(?:de\s+la|de\s+l['’]|du|des|de|d['’])\s*)?(?:la\s+|le\s+|les\s+|l['’])?(?:terre|terreau|feuilles?\s+mortes?|humus)\b/iu.test(
        cleanUser
      ) &&
      !/\b(?:ne\s+mange(?:nt)?\s+pas|pas\s+de\s+terre|non)\b/iu.test(cleanUser);
    const repeatsHistoryParthenonMistake =
      lesson.lessonId === 'lecon-histoire-athenes-6e' &&
      /\b(?:votent|reunissent)\s+(?:les\s+lois\s+)?(?:dans|au|sur)\s+le\s+parthenon\b/iu.test(
        cleanUser
      ) &&
      !/\b(?:ne\s+votent\s+pas|ne\s+se\s+reunissent\s+pas|pas\s+dans\s+le\s+parthenon|non)\b/iu.test(
        cleanUser
      );

    // Une explication peut citer la règle tout en reproduisant une forme
    // incorrecte. Ne pas transformer une conjugaison en faute de frappe.
    const literal = normalizeForLessonMatch(typedInput);
    const english = lesson.lessonId === 'lecon-anglais-ferry-routine-6e';
    const conjugation = /\b(?:checking|checked|checkes|checkings|watches|watching)\b|\b(?:ajoute\w*|met\w*|prend\w*)\s+(?:toujours\s+)?-?(?:ing|ed|es)\b/u;
    const validEnding = /^(?:un\s+)?-?s[.!]?$|\b(?:ajout\w*|met\w*|prend\w*|terminaison|oublie\w*|manque|manke|il y a|faut)\s+(?:toujours\s+)?(?:(?:un|le|la lettre)\s+)?[«"']?-?s\b/u.test(literal)
      && !/\b(?:pas|sans|jamais|enlev\w*|retir\w*)\s+(?:de\s+|un\s+)?-?s\b/u.test(literal);
    const uncorrectedVerb = /\b(?:captain|he|she|it)\s+(?:always\s+|usually\s+)?check\b/u.test(literal) &&
      !/\bchecks\b/u.test(literal);
    correctedEnding = english && validEnding;
    const incorrectEnglish = english && (conjugation.test(literal) || uncorrectedVerb ||
      (!matchesCorrectionKeyword(rawInput, 'checks') && !correctedEnding));
    const exclusiveNeed = lesson.lessonId === 'lecon-svt-plantes-6e' &&
      (/\b(?:seulement|exclusivement|rien que|seul[es]*)\b|\b(?:besoin|faut|necessite\w*)\b.*\buniquement\b|\buniquement\b.*\b(?:besoin|faut|suffit)\b|\bn'(?:ont|a)\s+besoin\s+que\b/u.test(cleanUser) ||
       /\b(?:terre|humus|terreau)\b.{0,30}\b(?:mangee?s?|nourrit|aliment|nourriture)\b/u.test(cleanUser));
    const voteInTemple = lesson.lessonId === 'lecon-histoire-athenes-6e' &&
      /\b(?:temple|parthenon|acropole)\b/u.test(cleanUser) &&
      /\b(?:vot\w*|scrutin|adoptent les lois)\b/u.test(cleanUser) &&
      !/\b(?:pnyx|ecclesia|pas|jamais|non plus)\b/u.test(cleanUser);

    if (incorrectEnglish || exclusiveNeed || voteInTemple) {
      const feedback = 'Compare ton explication avec la correction proposée.';
      return { isSuccess: false, isValidated: false, isValid: false, feedbackFr: feedback, feedbackMessageFr: feedback };
    }
    if (
      repeatsExactClaim ||
      (cleanUser.includes(normalizeForLessonMatch(challenge.precepteurHesitantClaim)) && !challenge.expectedCorrectionKeywords.some(k => matchesCorrectionKeyword(rawInput, k))) ||
      startsWithUnqualifiedAgreement ||
      repeatsEnglishThirdPersonMistake ||
      repeatsSvtSoilMistake ||
      repeatsHistoryParthenonMistake
    ) {
      const failMsg = `⚠️ Attention au piège ! Le Précepteur s'est volontairement trompé : corrige son affirmation.`;
      return {
        isSuccess: false,
        isValidated: false,
        isValid: false,
        feedbackFr: failMsg,
        feedbackMessageFr: failMsg,
      };
    }
  }

  const candidateKeywords = Array.from(new Set(challenge.expectedCorrectionKeywords));

  const matchedKeywords = candidateKeywords.filter((kw) => matchesCorrectionKeyword(rawInput, kw));

  if (correctedEnding || (matchedKeywords.length >= 1 && cleanUser.length >= 2)) {
    const feedbackMsg = challenge.victoryReplyFromPrecepteur;
    return {
      isSuccess: true,
      isValidated: true,
      isValid: true,
      feedbackFr: feedbackMsg,
      feedbackMessageFr: feedbackMsg,
    };
  }

  const retryMsg = `🤔 Le Précepteur t’écoute : utilise un des mots-clés (${challenge.expectedCorrectionKeywords
    .slice(0, 3)
    .join(', ')}) pour lui expliquer son erreur !`;
  return {
    isSuccess: false,
    isValidated: false,
    isValid: false,
    feedbackFr: retryMsg,
    feedbackMessageFr: retryMsg,
  };
}

/**
 * Évalue le Puzzle de Syllabes Visuel d'Anglais 6e (Tome 2 §4.1 Temps 3).
 */
export function evaluateSyllablePuzzleOrder(
  puzzle: EnglishSyllablePuzzleItem,
  clickedBricks: string[]
): {
  isCompleteAndCorrect: boolean;
  assembledWord: string;
  feedback: string;
} {
  const assembledWord = clickedBricks.join('');
  const isCompleteAndCorrect =
    clickedBricks.length === puzzle.syllableBricks.length &&
    assembledWord.normalize('NFC').toUpperCase() === puzzle.fullWord.normalize('NFC').toUpperCase();

  const isPrefixValid = clickedBricks.every(
    (brick, idx) =>
      brick.normalize('NFC').toUpperCase() === (puzzle.syllableBricks[idx] ?? '').normalize('NFC').toUpperCase()
  );

  let feedback: string;
  if (isCompleteAndCorrect) {
    feedback = `📸 Photo mentale parfaite : ${puzzle.syllableBricks.join(' • ')} = ${puzzle.fullWord} (${puzzle.frenchMeaning}) !`;
  } else if (clickedBricks.length === 0) {
    feedback = `Clique sur les ${puzzle.syllableBricks.length} briques syllabiques dans l'ordre pour former « ${puzzle.frenchMeaning} ».`;
  } else if (!isPrefixValid) {
    feedback = `⚠️ Ordre des syllabes inversé (« ${clickedBricks.join(' • ')} »). Clique sur « Réinitialiser » et commence par la 1re brique !`;
  } else {
    feedback = `Continue d'assembler les ${puzzle.syllableBricks.length} briques dans l'ordre (${clickedBricks.length}/${puzzle.syllableBricks.length} : ${clickedBricks.join(' • ')}…).`;
  }

  return {
    isCompleteAndCorrect,
    assembledWord,
    feedback,
  };
}
