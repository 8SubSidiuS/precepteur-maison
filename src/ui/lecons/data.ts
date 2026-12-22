import { titleWithPart } from '@/shared/family-homework';
import { CHILD_CLEAR_ROLE_CHALLENGES } from '@/shared/catalogueRoles';
import type { ImportedLesson } from '@/shared/agent/schema';
import { normalizeAgentLessonAnswer, usesStrictAgentNotation } from '@/shared/agent/notation';
/**
 * Données et règles pures des leçons « zéro stylo » côté enfant.
 * Les contenus viennent du catalogue du moteur (`SPATIAL_LESSON_MAPS_6E_CATALOG`) ; ce fichier
 * ajoute seulement ce qu'un écran enfant exige : 5 affirmations par leçon, des propositions de
 * réponse cliquables pour le brouillard, des indices, et le lien contrôle → leçon.
 */

import {
  evaluateSyllablePuzzleOrder,
  SPATIAL_LESSON_MAPS_6E_CATALOG,
  type EnglishSyllablePuzzleItem,
  type SpatialLessonMap6e,
  type SpatialLessonStopover,
  type TrueOrTrapFlashStatement,
} from '@/engines/scaffolding-6e/spatial-lesson-map';
import voixCatalogue from './prononciations-catalogue';
import { catalogueStops } from '@/engines/daily-life/recallTopics';
import { examTopicInfo, matchesDiscipline, type ExamTopic } from '@/engines/daily-life/exam-subject';
import { examSubjectFromBridge } from './subjects';
import { firstLetters, normalizeText, seededShuffle } from './text';

export type PlayableLesson = SpatialLessonMap6e & Partial<Pick<ImportedLesson, 'contentRevision' | 'lessonSubject' | 'coverTheme' | 'fogDistractors' | 'fogHints' | 'roleHints' | 'provenance' | 'pronunciation'>>;

/**
 * « Leçon de 6e » : la classe des leçons livrées avec l'application, proposées à tous les âges. Leur identifiant la porte.
 * Une leçon envoyée par la famille n'a pas de classe connue.
 */
export function lessonGradeLabel(lesson: Pick<PlayableLesson, 'lessonId' | 'provenance'>): string | null {
  if (lesson.provenance || lesson.lessonId.startsWith('lecon-agent-')) return null;
  const grade = /-([3-6]e)$/u.exec(lesson.lessonId)?.[1];
  return grade ? `Leçon de ${grade}` : null;
}

/** Nombre d'affirmations du « Vrai ou Piège express ». */
export const TRAP_COUNT = 5;

/**
 * Réécriture adaptée aux enfants dès 8 ans des textes du catalogue :
 * phrases courtes (1 idée = 1 phrase), exemples concrets avant la règle, ordre chronologique clair,
 * tout en conservant exactement les mots-clés et réponses attendues par le moteur.
 */
const CHILD_CLEAR_STOPS: Record<string, Record<number, Partial<Pick<SpatialLessonStopover, 'title' | 'bridgeDeckLabel' | 'visibleSummary' | 'fogQuestionPrompt'>>>> = {
  'lecon-histoire-athenes-6e': {
    1: {
      title: 'Escale 1 — En haut ou en bas : les 2 lieux clés',
      bridgeDeckLabel: 'Pont 1 : En haut / En bas',
      visibleSummary:
        'En haut de la ville se dresse l’Acropole, la colline sacrée des dieux. On y admire le Parthénon, le grand temple de la déesse Athéna. En bas, sur la grande place de l’Agora, les habitants font le marché et discutent.',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 1 : Comment s’appelle la colline sacrée, en haut de la ville, où se dresse le Parthénon ?',
    },
    2: {
      title: 'Escale 2 — Qui a le droit de voter ? (Le piège !)',
      bridgeDeckLabel: 'Pont 2 : Qui est citoyen ?',
      visibleSummary:
        'À Athènes, 1 habitant sur 10 seulement fait partie des citoyens : ce sont les hommes nés de parents athéniens. Les 9 autres ne votent pas : les femmes, les enfants, les métèques (étrangers libres vivant à Athènes) et les esclaves.',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 2 : Un artisan grec libre né dans une autre cité vit à Athènes. Comment l’appelle-t-on ?',
    },
    3: {
      title: 'Escale 3 — Comment les citoyens votent les lois',
      bridgeDeckLabel: 'Pont 3 : Voter les lois',
      visibleSummary:
        'D’abord, le conseil de la Boulè (citoyens tirés au sort) prépare les projets de lois. Ensuite, les citoyens montent sur la colline de la Pnyx. Réunis dans l’assemblée de l’Ecclésia, ils votent les lois et la guerre à main levée.',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 3 : Comment s’appelle l’assemblée des citoyens qui vote à main levée sur la colline de la Pnyx ?',
    },
  },
  'lecon-svt-plantes-6e': {
    1: {
      title: 'Escale 1 — Les 4 besoins d’une plante verte',
      bridgeDeckLabel: 'Pont 1 : Les 4 besoins',
      visibleSummary:
        'Une plante verte ne mange jamais de terre. Elle a besoin de 4 choses. Ses racines puisent de l’eau et des sels minéraux dans le sol. Ses feuilles captent la lumière du soleil et un gaz de l’air : le dioxyde de carbone (CO₂).',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 1 : Quel gaz de l’air la plante verte fait-elle entrer par ses feuilles ?',
    },
    2: {
      title: 'Escale 2 — La photosynthèse dans les feuilles',
      bridgeDeckLabel: 'Pont 2 : La photosynthèse',
      visibleSummary:
        'Grâce au soleil, la feuille réalise la photosynthèse : c’est sa cuisine solaire. Elle transforme l’eau et le CO₂ en matière organique (sucres, feuilles, tiges, bois) et rejette du dioxygène (O₂). Comme la plante fabrique sa nourriture toute seule, on dit que c’est un producteur primaire.',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 2 : Comment appelle-t-on la matière que la plante fabrique elle-même (sucres, feuilles, bois) ?',
    },
    3: {
      title: 'Escale 3 — L’expérience témoin : changer 1 seule chose',
      bridgeDeckLabel: 'Pont 3 : L’expérience témoin',
      visibleSummary:
        'Comment prouver qu’une plante a besoin de lumière ? On garde un pot A normal à la lumière : c’est le pot témoin. Dans le pot B, on coupe la lumière mais on garde la même eau : on change un seul facteur à la fois.',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 3 : Entre le pot témoin et le pot testé, combien de conditions as-tu le droit de changer ?',
    },
  },
  'lecon-anglais-ferry-routine-6e': {
    1: {
      title: 'Escale 1 — Combien de fois ? Les adverbes de fréquence',
      bridgeDeckLabel: 'Pont 1 : Always → Never',
      visibleSummary:
        'Ces 5 mots disent si une habitude revient souvent : always (toujours), usually (d’habitude), often (souvent), sometimes (parfois) et never (jamais). Place le mot juste AVANT le verbe d’action : « I usually take the ferry ».',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 1 : Quel mot anglais veut dire « d’habitude » ?',
    },
    2: {
      title: 'Escale 2 — Le « -S » avec He, She, It',
      bridgeDeckLabel: 'Pont 2 : He / She + verbe-S',
      visibleSummary:
        'Au présent simple, ajoute un -s à la fin du verbe avec he, she, it ou un nom au singulier comme the captain : « The captain checks the radar ». Après ch, sh, s ou x, ajoute -es : « She watches the sea ». Avec I, you, we et they, n’ajoute rien : « I check the radar ».',
      fogQuestionPrompt:
        'Brouillard sur l’Escale 2 : Avec « The captain », quelle lettre ajoutes-tu à la fin du verbe « check » au présent simple ?',
    },
  },
};

const CHILD_CLEAR_PUZZLE_HINTS: Record<string, string> = {
  'puz-wednesday': 'Piège d’écriture : le « d » ne s’entend pas à l’oral, mais il faut bien les 3 morceaux Wed • nes • day.',
  'puz-usually': 'Observe les 4 morceaux dans l’ordre et repère les deux « l » à la fin : u • su • al • ly.',
};

const CHILD_CLEAR_STATEMENTS: Record<string, Pick<TrueOrTrapFlashStatement, 'statement' | 'explanation'>> = {
  'trap-ath-1': {
    statement: 'À Athènes, tous les habitants ont le droit de voter car c’est une démocratie.',
    explanation:
      'Piège classique ! Seul 1 habitant sur 10 est citoyen et vote. Les femmes, les enfants, les métèques et les esclaves ne votent pas.',
  },
  'trap-ath-2': {
    statement: 'Sur la colline de la Pnyx, les citoyens votent les lois à main levée à l’Ecclésia.',
    explanation: 'Exact ! Pour voter, chaque citoyen lève la main, et on regarde combien de mains sont levées.',
  },
  'trap-ath-3': {
    statement: 'À Athènes, un métèque est un esclave qui appartient à la cité.',
    explanation:
      'Piège ! Un métèque est un étranger LIBRE (souvent marchand ou artisan) installé à Athènes, jamais un esclave.',
  },
  'trap-svt-1': {
    statement: 'Pour tester la lumière ET les sels minéraux d’un coup, on met une plante dans le noir sans sels minéraux.',
    explanation:
      'Piège d’expérience ! Si tu changes 2 choses en même temps, impossible de savoir laquelle a empêché la plante de pousser.',
  },
  'trap-svt-2': {
    statement: 'Avec de la lumière, une plante verte fabrique sa matière organique uniquement à partir d’eau, de sels minéraux et de CO₂.',
    explanation: 'Exact ! C’est pour cela qu’on l’appelle un producteur primaire.',
  },
  'trap-en-1': {
    statement: 'En anglais, on dit : « She checks always the compass ».',
    explanation:
      'Piège d’ordre des mots ! L’adverbe se place AVANT le verbe d’action : « She always checks the compass ».',
  },
};

/** Affirmations complémentaires pour atteindre 5 par leçon (phrases courtes, 1 idée par phrase). */
const EXTRA_STATEMENTS: Record<string, TrueOrTrapFlashStatement[]> = {
  'lecon-histoire-athenes-6e': [
    {
      id: 'trap-ath-4',
      statement: 'En haut de l’Acropole se dresse le Parthénon, le grand temple de la déesse Athéna.',
      verdict: 'VRAI',
      explanation: 'Exact ! L’Acropole est la colline sacrée des temples, tout en haut de la cité.',
    },
    {
      id: 'trap-ath-5',
      statement: 'L’Agora est un temple sacré réservé aux prêtres.',
      verdict: 'PIEGE',
      explanation: 'Piège ! L’Agora est la grande place en bas de la ville : on y fait le marché et on y discute.',
    },
  ],
  'lecon-svt-plantes-6e': [
    {
      id: 'trap-svt-3',
      statement: 'Sans lumière, une plante verte ne peut pas fabriquer sa matière organique.',
      verdict: 'VRAI',
      explanation: 'Exact ! La lumière donne l’énergie nécessaire à la photosynthèse dans les feuilles.',
    },
    {
      id: 'trap-svt-4',
      statement: 'La plante fait entrer l’eau et les sels minéraux par ses feuilles.',
      verdict: 'PIEGE',
      explanation: 'Piège ! L’eau et les sels minéraux entrent par les racines. C’est le gaz CO₂ qui entre par les feuilles.',
    },
    {
      id: 'trap-svt-5',
      statement: 'Dans une expérience, on ne change qu’un seul facteur entre le pot témoin et le pot testé.',
      verdict: 'VRAI',
      explanation: 'Exact ! Changer une seule chose permet d’être certain de ce qui a agi.',
    },
  ],
  'lecon-anglais-ferry-routine-6e': [
    {
      id: 'trap-en-2',
      statement: 'On dit bien : « I usually take the ferry ».',
      verdict: 'VRAI',
      explanation: 'Exact ! Le mot d’habitude (usually) se place juste avant le verbe (take).',
    },
    {
      id: 'trap-en-3',
      statement: 'En anglais, « never » veut dire « toujours ».',
      verdict: 'PIEGE',
      explanation: 'Piège ! Never veut dire « jamais » (0 sur 10). Pour dire « toujours » (10 sur 10), utilise always.',
    },
    {
      id: 'trap-en-4',
      statement: 'Avec « she », le verbe watch prend -es : « She watches the sea ».',
      verdict: 'VRAI',
      explanation: 'Exact ! Avec he, she ou it, on ajoute -s ou -es à la fin du verbe.',
    },
    {
      id: 'trap-en-5',
      statement: 'En anglais, « sometimes » veut dire « d’habitude ».',
      verdict: 'PIEGE',
      explanation: 'Piège ! Sometimes veut dire « parfois ». Pour dire « d’habitude », utilise usually.',
    },
  ],
};

/** Ordre d'affichage (on alterne pour que ni « vrai » ni « piège » ne s'installe). */
const STATEMENT_ORDER: Record<string, string[]> = {
  'lecon-svt-plantes-6e': ['trap-svt-1', 'trap-svt-2', 'trap-svt-4', 'trap-svt-3', 'trap-svt-5'],
};

/**
 * Les escales, affirmations et briques réécrites sont calculées une seule fois par leçon du catalogue : leurs identités
 * restent stables d'un appel de `getLesson` à l'autre (la source d'extrait compare les escales par identité).
 */
const CHILD_CLEAR_CACHE = new WeakMap<
  SpatialLessonMap6e,
  Pick<PlayableLesson, 'stopovers' | 'trueOrTrapStatements' | 'roleReversalChallenge' | 'syllablePuzzles'>
>();

function catalogueLesson(lesson: SpatialLessonMap6e): PlayableLesson {
  const cached = CHILD_CLEAR_CACHE.get(lesson) ?? childClearParts(lesson);
  CHILD_CLEAR_CACHE.set(lesson, cached);
  const { syllablePuzzles, ...parts } = cached;
  return {
    ...lesson,
    ...parts,
    ...(syllablePuzzles ? { syllablePuzzles } : {}),
    ...(lesson.lessonId === voixCatalogue.lessonId ? { pronunciation: voixCatalogue.clips } : {}),
  };
}

function childClearParts(
  lesson: SpatialLessonMap6e
): Pick<PlayableLesson, 'stopovers' | 'trueOrTrapStatements' | 'roleReversalChallenge' | 'syllablePuzzles'> {
  const stopOverrides = CHILD_CLEAR_STOPS[lesson.lessonId];
  const stopovers = stopOverrides
    ? lesson.stopovers.map((stop) => ({ ...stop, ...stopOverrides[stop.stopoverNumber] }))
    : lesson.stopovers;
  const extras = EXTRA_STATEMENTS[lesson.lessonId] ?? [];
  const merged = [...lesson.trueOrTrapStatements, ...extras].map((stmt) =>
    CHILD_CLEAR_STATEMENTS[stmt.id] ? { ...stmt, ...CHILD_CLEAR_STATEMENTS[stmt.id] } : stmt
  );
  const order = STATEMENT_ORDER[lesson.lessonId];
  const ordered = order
    ? [...merged].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    : merged;
  const roleOverride = CHILD_CLEAR_ROLE_CHALLENGES[lesson.lessonId];
  const roleReversalChallenge = roleOverride
    ? { ...lesson.roleReversalChallenge, ...roleOverride }
    : lesson.roleReversalChallenge;
  const syllablePuzzles = lesson.syllablePuzzles?.map((puzzle) =>
    CHILD_CLEAR_PUZZLE_HINTS[puzzle.id] ? { ...puzzle, phoneticHint: CHILD_CLEAR_PUZZLE_HINTS[puzzle.id] } : puzzle
  );
  return { stopovers, trueOrTrapStatements: ordered.slice(0, TRAP_COUNT), roleReversalChallenge, syllablePuzzles };
}

export function listLessons(imported: ImportedLesson[] = []): PlayableLesson[] {
  return [...imported, ...Object.values(SPATIAL_LESSON_MAPS_6E_CATALOG).map(catalogueLesson)];
}

/** L'identifiant de route est la clé du catalogue. */
export function getLesson(id: string, imported: ImportedLesson[] = []): PlayableLesson | null {
  const received = imported.find(l => l.lessonId === id);
  if (received) return received;
  const lesson = Object.prototype.hasOwnProperty.call(SPATIAL_LESSON_MAPS_6E_CATALOG, id)
    ? SPATIAL_LESSON_MAPS_6E_CATALOG[id]
    : undefined;
  return lesson ? catalogueLesson(lesson) : null;
}

export function lessonHasEnglish(lesson: PlayableLesson): boolean {
  return (lesson.syllablePuzzles?.length ?? 0) > 0;
}

// ---------------------------------------------------------------------------------------------
// Brouillard : propositions cliquables
// ---------------------------------------------------------------------------------------------

/** Mauvaises réponses plausibles (les confusions classiques du cours). */
const FOG_DISTRACTORS: Record<string, Record<number, string[]>> = {
  'lecon-histoire-athenes-6e': {
    1: ['Agora', 'Pnyx', 'Pirée'],
    2: ['Esclave', 'Citoyen', 'Stratège'],
    3: ['Boulè', 'Agora', 'Parthénon'],
  },
  'lecon-svt-plantes-6e': {
    1: ['Dioxygène', 'Azote', 'Hydrogène'],
    2: ['Matière minérale', 'Eau', 'Sels minéraux'],
    3: ['Deux', 'Toutes', 'Aucune'],
  },
  'lecon-anglais-ferry-routine-6e': {
    1: ['Sometimes', 'Always', 'Often'],
    2: ['-ING (checking)', '-ED (checked)', 'Rien du tout'],
  },
};

/**
 * Indices sur mesure quand « Ça commence par… » n'aurait pas de sens, ou ne départagerait pas les propositions :
 * « Dio… » vaut autant pour « Dioxygène » que pour « Dioxyde de carbone », « Mat… » pour « Matière minérale » que
 * pour « Matière organique » (précisément les deux confusions que la leçon veut défaire).
 */
const FOG_HINT_OVERRIDES: Record<string, Record<number, string>> = {
  'lecon-svt-plantes-6e': {
    1: 'Ce gaz pris dans l’air s’écrit CO₂. (Le gaz O₂, lui, c’est celui que la plante rejette.)',
    2: 'Pense à ce que la plante fabrique pour grandir : ses feuilles, ses tiges, ses racines.',
    3: 'Si tu changes deux choses en même temps, tu ne sauras plus laquelle a fait la différence.',
  },
  'lecon-anglais-ferry-routine-6e': {
    2: 'Ajoute une seule petite lettre à la fin du verbe quand le sujet est he, she ou the captain.',
  },
};

export function fogChoices(lesson: PlayableLesson, stop: SpatialLessonStopover, count: number): string[] {
  const expected = stop.expectedFogAnswer;
  const answers = stop.expectedFogAnswers ?? [expected];
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  const maths = lesson.subjectBridgeColor === 'ROUGE_MATHS' || lesson.subjectBridgeColor === 'VERT_SVT' || lesson.subjectBridgeColor === 'ORANGE_PHYSIQUE_CHIMIE';
  const preserveNotation = imported && answers.some(answer => usesStrictAgentNotation(answer, maths));
  const normalizeChoice = imported
    ? (value: string) => normalizeAgentLessonAnswer(value, preserveNotation, maths)
    : normalizeText;
  const curated = lesson.fogDistractors?.[String(stop.stopoverNumber)] ?? FOG_DISTRACTORS[lesson.lessonId]?.[stop.stopoverNumber] ?? [];
  const fromOtherStops = lesson.stopovers
    .filter((other) => other.stopoverNumber !== stop.stopoverNumber)
    .map((other) => other.expectedFogAnswer);
  const normalizedExpected = normalizeChoice(expected);
  const seen = new Set<string>(answers.map(normalizeChoice));
  const distractors: string[] = [];
  // Imported choices were reviewed for this question. Do not replace close spellings
  // or fill spare places with answers that were never reviewed as distractors here.
  const candidates = imported ? curated : [...curated, ...fromOtherStops, ...stop.fogHiddenKeywords];
  for (const candidate of candidates) {
    const normalized = normalizeChoice(candidate);
    if (!normalized || seen.has(normalized)) continue;
    if (!imported && !preserveNotation && (normalized.includes(normalizedExpected) || normalizedExpected.includes(normalized))) continue;
    seen.add(normalized);
    distractors.push(candidate);
  }
  const wanted = Math.max(2, count, answers.length + 1);
  const picks = [...answers, ...distractors.slice(0, wanted - answers.length)];
  return seededShuffle(picks, `${lesson.lessonId}-fog-${stop.stopoverNumber}`);
}

export function fogFeedback(lesson: PlayableLesson, stop: SpatialLessonStopover, choice?: string) {
  if (!choice || !stop.fogFeedback) return;
  const index = lesson.fogDistractors?.[String(stop.stopoverNumber)]?.indexOf(choice) ?? -1;
  return stop.fogFeedback[index];
}

export function fogHint(lesson: PlayableLesson, stop: SpatialLessonStopover): string {
  const custom = lesson.fogHints?.[String(stop.stopoverNumber)] ?? FOG_HINT_OVERRIDES[lesson.lessonId]?.[stop.stopoverNumber];
  if (custom) return custom;
  return `Ça commence par « ${firstLetters(stop.expectedFogAnswer, 3)}… »`;
}

/** Dernier indice de « Inverser les rôles » : l'erreur est nommée avec bienveillance. */
const ROLE_REVEAL: Record<string, string> = {
  'lecon-histoire-athenes-6e':
    'Le Parthénon est un temple, sur l’Acropole. Pour voter les lois, on va à l’Ecclésia, sur la colline de la Pnyx.',
  'lecon-svt-plantes-6e':
    'Une plante ne mange pas de terre : ses racines puisent de l’eau et des sels minéraux, et ses feuilles captent la lumière.',
  'lecon-anglais-ferry-routine-6e': 'Avec « the captain », il manque un -S à la fin du verbe : check devient checks.',
};

/** Deuxième indice : une piste sur ce qu'il faut regarder, sans donner le mot. */
const ROLE_HINT_LEVEL_2: Record<string, string> = {
  'lecon-histoire-athenes-6e': 'Pense à l’assemblée où les citoyens votent les lois : son nom commence par « Ecc… »',
  'lecon-svt-plantes-6e': 'Pense à ce que la plante prend vraiment dans le sol avec ses racines.',
  'lecon-anglais-ferry-routine-6e': 'Regarde bien la fin du verbe « check » : avec « the captain », que faut-il lui ajouter ?',
};

/** Indice progressif pour « Inverser les rôles » (1 = discret, 3 = l'erreur est nommée). */
export function roleHint(lesson: PlayableLesson, level: number): string {
  const challenge = lesson.roleReversalChallenge;
  if (level <= 1) return 'Relis bien sa phrase : un mot ou une idée est faux. Lequel ?';
  if (level === 2) {
    const custom = lesson.roleHints?.hint ?? ROLE_HINT_LEVEL_2[lesson.lessonId];
    if (custom) return custom;
    const keyword = challenge.expectedCorrectionKeywords[0] ?? '';
    const start = keyword.length <= 3 ? keyword.slice(0, 1) : keyword.slice(0, 3);
    return `Pense à un mot qui commence par « ${start}… »`;
  }
  return `Voilà l’erreur. ${lesson.roleHints?.reveal ?? ROLE_REVEAL[lesson.lessonId] ?? challenge.mistakeToCorrect}`;
}

// ---------------------------------------------------------------------------------------------
// Contrôle → leçon
// ---------------------------------------------------------------------------------------------

/**
 * Retrouve la leçon qui prépare un contrôle (matière + sujet). Retourne null quand aucune leçon
 * du catalogue ne correspond vraiment : on ne propose jamais une leçon à côté de la plaque.
 */
export function revisionId(lesson: PlayableLesson, number: number) {
  return JSON.stringify([lesson.lessonId, lesson.contentRevision ?? 0, number]);
}

export function lessonMatchesExam(l: PlayableLesson, exam: ExamTopic) {
  return examSubjectFromBridge(l.subjectBridgeColor) === exam.subject &&
    (exam.subject !== 'Autre matière' || matchesDiscipline(exam, l));
}

export function lessonIdForExam(exam: ExamTopic, lessons: readonly PlayableLesson[] = listLessons()): string | null {
  if (exam.revisionQuestion) {
    if (exam.revisionQuestion === 'paper') return null;
    return lessons.find(l => lessonMatchesExam(l, exam) &&
      l.stopovers.some(s => revisionId(l,s.stopoverNumber) === exam.revisionQuestion))?.lessonId ?? null;
  }
  // Un intitulé exact, dans une seule leçon publiée de la bonne matière, avant les indices du catalogue.
  const key = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/’/g, "'").replace(/\s+/gu, ' ');
  const name = key(examTopicInfo(exam).topic);
  const related = lessons.filter(l => l.lessonId.startsWith('lecon-agent-') &&
    lessonMatchesExam(l, exam));
  // Une référence devenue obsolète ne doit jamais basculer vers une fiche homonyme.
  const link = exam.revisionLesson;
  if (link) {
    return related.find(l => l.lessonId === link.id && (l.contentRevision ?? 0) === link.revision &&
      l.part?.number === link.part && l.part?.total === link.total &&
      key(titleWithPart(l.chapterTitle, l.part)) === name)?.lessonId ?? null;
  }
  const chapter = related.filter(l => key(l.chapterTitle) === name || key(titleWithPart(l.chapterTitle,l.part)) === name);
  const targets = related.filter(l => l.stopovers.some(s => s.notion && key(s.notion) === name));
  const candidates = targets.length ? targets : chapter;
  if (candidates.length) return candidates.length === 1 ? candidates[0].lessonId : null;
  const subject = normalizeText(exam.subject);
  const topic = normalizeText(exam.topicTitleFr);
  // « Citoyen » et « démocratie » disent aussi la citoyenneté romaine (autre chapitre de 6e) : sans mot propre à Athènes,
  // un contrôle sur Rome n'a pas de leçon ici.
  const athens = /athen|pericl|ecclesia|acropole|agora|metequ/.test(topic);
  const citizenship = /democrat|citoyen/.test(topic) && !/\brom(?:e|ain|aine|ains|aines)\b/.test(topic);
  if (subject.startsWith('histoire') && (athens || citizenship)) {
    return 'lecon-histoire-athenes-6e';
  }
  if (subject === 'svt' && catalogueStops('lecon-svt-plantes-6e', topic).length) {
    return 'lecon-svt-plantes-6e';
  }
  if (subject === 'anglais' && catalogueStops('lecon-anglais-ferry-routine-6e', topic).length) {
    return 'lecon-anglais-ferry-routine-6e';
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Puzzle de syllabes
// ---------------------------------------------------------------------------------------------

/** Ordre de départ des briques : mélangé de façon stable, mais jamais déjà dans le bon ordre. */
export function startOrder(puzzle: EnglishSyllablePuzzleItem): number[] {
  const indices = puzzle.syllableBricks.map((_, i) => i);
  const shuffled = seededShuffle(indices, puzzle.id);
  const alreadySorted = shuffled.every((value, i) => puzzle.syllableBricks[value] === puzzle.syllableBricks[i]);
  return alreadySorted && shuffled.length > 1 ? [...shuffled.slice(1), shuffled[0]] : shuffled;
}

/** L'état du Clic-Clic : les cases (index de brique ou vide) et la brique tenue en main. */
export interface PuzzleBoard {
  slots: Array<number | null>;
  held: number | null;
}

export function emptyBoard(puzzle: EnglishSyllablePuzzleItem): PuzzleBoard {
  return { slots: puzzle.syllableBricks.map(() => null), held: null };
}

/** Clic sur une brique de la boîte : on la prend (ou on la repose si on la tenait déjà). */
export function takeBrick(board: PuzzleBoard, brick: number): PuzzleBoard {
  return { ...board, held: board.held === brick ? null : brick };
}

/** Clic sur une case : on y pose la brique tenue, ou, la main vide, on reprend la brique qui y est. */
export function clickSlot(board: PuzzleBoard, position: number): PuzzleBoard {
  const slots = [...board.slots];
  if (board.held !== null) {
    slots[position] = board.held;
    return { slots, held: null };
  }
  if (slots[position] === null) return board;
  const taken = slots[position];
  slots[position] = null;
  return { slots, held: taken };
}

export interface BoardCheck {
  solved: boolean;
  /** Briques à la bonne place (après vérification). */
  good: number;
  /** Plateau après vérification : en cas d'erreur, seules les briques bien placées restent. */
  board: PuzzleBoard;
}

/** Quand toutes les cases sont remplies, le moteur juge le mot ; sinon rien à vérifier. */
export function checkBoard(puzzle: EnglishSyllablePuzzleItem, board: PuzzleBoard, preserveText = false): BoardCheck | null {
  if (board.slots.some((slot) => slot === null)) return null;
  const bricks = puzzle.syllableBricks;
  const assembled = board.slots.map((slot) => bricks[slot as number]);
  // L’enfant retrouve l’ordre des briques relues. Une majuscule peut porter le sens (mW / MW),
  // même si un ancien mot ordinaire est affiché en capitales avec des briques en minuscules.
  const normalizeBrick = (value: string) => preserveText ? value.normalize('NFC') : value.normalize('NFC').toUpperCase();
  const correct = preserveText
    ? normalizeBrick(assembled.join('')) === normalizeBrick(bricks.join(''))
    : evaluateSyllablePuzzleOrder(puzzle, assembled).isCompleteAndCorrect;
  if (correct) {
    return { solved: true, good: bricks.length, board };
  }
  const slots = board.slots.map((slot, position) =>
    normalizeBrick(bricks[slot as number]) === normalizeBrick(bricks[position]) ? slot : null
  );
  return { solved: false, good: slots.filter((slot) => slot !== null).length, board: { ...board, slots } };
}
