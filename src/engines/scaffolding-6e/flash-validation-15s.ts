/**
 * [TOME 2 §3.1 & §3.2]
 * Protocole Anti-Surmâchage & Générateur du « Défi Flash de Validation de 15 secondes » :
 * - Les 3 Freins Doux Anti-Impulsivité :
 *   1. Règle du Dernier Pas Non-Mâché
 *   2. Détecteur de Clic Réflexe (< 2000ms sur erreur -> arrêt bienveillant de 1,5s sans donner la correction)
 *   3. Guidage par Questionnement Inversé (« Sec ! » simplifie les nombres au lieu de donner la réponse)
 * - Les 3 Formats de Défis Flash 15s (Zéro écriture) :
 *   1. Format 1 : Le « Miroir Inversé » (Maths & Sciences)
 *   2. Format 2 : Le « Piège du Précepteur » (Grammaire, Orthographe, Conversions, SVT)
 *   3. Format 3 : Le « Secret d'Ouvreuse » (Histoire-Géo, Français, Compréhension)
 * - Focus Éclair de 30 secondes en cas d'erreur (zéro punition, zéro remise à zéro).
 */

import { deLabel } from '@/ui/text';
import { OTHER_SUBJECT_LABEL } from './other-subjects';

export type FlashChallengeFormat6e =
  | 'FORMAT_1_INVERTED_MIRROR'
  | 'FORMAT_2_PRECEPTEUR_TRAP'
  | 'FORMAT_3_OPENER_SECRET_ORAL';

export interface FlashValidation15sItem {
  id: string;
  missionId: string;
  format: FlashChallengeFormat6e;
  formatLabel: string;
  contractBanner: string;
  questionPrompt: string;
  options: Array<{
    id: string;
    label: string;
    isCorrect: boolean;
  }>;
  expectedOralKeywords: string[];
  /**
   * D'autres façons de dire la bonne réponse, que le moteur accepte à voix haute sans les montrer à l'enfant (les mots-clés ci-dessus servent aussi aux cartes de l'écran).
   * Un mot qui finit par « * » vaut toutes ses formes : « baiss* » = baisse, baissé, baisseront…
   */
  extraOralKeywords?: string[];
  /** Expressions (expressions régulières sur le texte sans accents) qui disent aussi la bonne réponse : « mettre en mètres », « regarder si j'ai tout fait ». */
  spokenPatterns?: string[];
  focusEclair30sExplanation: string;
  /**
   * Vrai quand la bonne réponse se dit à l'affirmative (« relire la consigne ») : une négation sur un mot-clé (« sans relire »,
   * « je ne vais pas relire ») la renverse. Faux pour le « Piège du Précepteur » du catalogue, où l'on explique au contraire ce que
   * l'élève piégé n'a PAS fait (« il n'a pas converti »).
   */
  expectsAffirmation?: boolean;
}

export interface InvertedSecHint {
  simplifiedQuestion: string;
  analogyHint: string;
  neverRevealsFinalAnswer: true;
}

export const FLASH_VALIDATION_15S_CATALOG: Record<string, FlashValidation15sItem> = {
  'mission-maths-cloture-6e': {
    id: 'flash-maths-cloture-mirror',
    missionId: 'mission-maths-cloture-6e',
    format: 'FORMAT_1_INVERTED_MIRROR',
    formatLabel: 'Format 1 — Le « Miroir Inversé » (Sens physique de l’opération)',
    contractBanner:
      '⚡ Zéro écriture, promis ! Juste 15 secondes en 1 clic ou à la voix pour débloquer ton Kit Cahier Express.',
    questionPrompt:
      'Imagine qu’on pose DEUX portails de 3,5 m au lieu d’un seul. Le prix du grillage va-t-il baisser ou augmenter ?',
    options: [
      {
        id: 'opt-lower',
        label: '📉 Baisser, car il faut acheter moins de grillage',
        isCorrect: true,
      },
      {
        id: 'opt-higher',
        label: '📈 Augmenter, car il y a deux portails',
        isCorrect: false,
      },
      {
        id: 'opt-same',
        label: '⚖️ Rester identique, le périmètre ne change pas',
        isCorrect: false,
      },
    ],
    expectedOralKeywords: ['baisser', 'baisse', 'baissera', 'diminuer', 'diminue', 'diminuera', 'moins', 'retire', 'soustrait', 'enleve'],
    // Un enfant dit « le prix descend », « ça réduit », « c'est plus bas », « ça a baissé » : le sens est de baisser, quelle que soit la forme du verbe.
    extraOralKeywords: ['baiss*', 'diminu*', 'descend*', 'reduit*', 'reduir*', 'retir*', 'enlev*', 'soustrai*', 'allege*', 'chute', 'chuter'],
    spokenPatterns: ['\\bplus\\s+(?:bas|petit|faible|leger)\\b'],
    focusEclair30sExplanation:
      '🔦 Focus Éclair (10s) : Chaque portail remplace un morceau de grillage ! Avec un 2e portail, on retire encore 3,5 m : on achète donc moins de grillage.',
  },
  'mission-francais-odyssee-6e': {
    id: 'flash-fr-ulysse-secret',
    missionId: 'mission-francais-odyssee-6e',
    format: 'FORMAT_3_OPENER_SECRET_ORAL',
    formatLabel: 'Format 3 — Les 2 mots-clés à retenir',
    contractBanner:
      '⚡ Zéro écriture, promis ! Juste 15 secondes au micro ou en 1 clic pour passer à ton cahier.',
    questionPrompt:
      'Que prouve l’histoire d’Ulysse face au Cyclope ? Choisis les 2 mots-clés indispensables à retenir.',
    options: [
      {
        id: 'opt-ruse-moutons',
        label: '🐑 La ruse (« Personne » + caché sous les moutons) l’emporte sur la force brute',
        isCorrect: true,
      },
      {
        id: 'opt-force-epee',
        label: '⚔️ Ulysse est plus fort physiquement que Polyphème',
        isCorrect: false,
      },
      {
        id: 'opt-bateau',
        label: '⛵ Le Cyclope leur prête son navire pour rentrer à Ithaque',
        isCorrect: false,
      },
    ],
    expectedOralKeywords: ['ruse', 'metis', 'intelligence', 'intelligent', 'malin', 'astuce', 'astucieux', 'personne', 'mouton', 'moutons', 'belier', 'beliers'],
    // « il a trompé le Cyclope », « il est futé », « c'est un rusé » : la ruse se dit avec tous ses synonymes d'école.
    extraOralKeywords: [
      'rusee', 'rusees', 'maligne', 'malins', 'malicieux', 'malicieuse', 'astuces', 'astucieuse', 'astucieuses', 'ingenieu*', 'intelligen*', 'habile*', 'debrouillard*',
      'trompe', 'trompes', 'trompee', 'trompees', 'tromper', 'trompent', 'trompera', 'trompait', 'trompant', 'tromperie', 'dupe', 'duper', 'dupent', 'berne', 'berner', 'piege', 'pieger', 'fute', 'futee', 'futes', 'stratageme*', 'subterfuge*', 'menti', 'mentir', 'mensonge*',
      'cache', 'caches', 'cachee', 'cachent', 'cacher', 'deguis*',
    ],
    focusEclair30sExplanation:
      '🔦 Focus Éclair (10s) : Retiens les 2 astuces d’Ulysse : son faux nom « Personne » et sa cachette sous les moutons pour sortir.',
  },
  'mission-conversions-piege-6e': {
    id: 'flash-conv-piege',
    missionId: 'mission-conversions-piege-6e',
    format: 'FORMAT_2_PRECEPTEUR_TRAP',
    formatLabel: 'Format 2 — Cherche l’erreur (Touche le piège)',
    contractBanner:
      '⚡ Zéro écriture, promis ! Touche l’endroit exact où se cache l’erreur.',
    questionPrompt:
      'Un élève a écrit : « 4,5 km + 200 m = 204,5 m ». Où se cache son erreur ?',
    options: [
      {
        id: 'opt-unit-mismatch',
        label: '🚨 Il a additionné des km et des m sans convertir 4,5 km en 4 500 m !',
        isCorrect: true,
      },
      {
        id: 'opt-comma',
        label: 'Il a juste oublié de mettre une retenue sur le 5',
        isCorrect: false,
      },
      {
        id: 'opt-correct',
        label: 'Son calcul est tout à fait juste',
        isCorrect: false,
      },
    ],
    expectedOralKeywords: ['convertir', 'converti', 'conversion', 'unité', 'unités', 'mélangé', 'mélanger', '4500', '4700', '4,7', '4.7'],
    // « il fallait tout mettre en mètres », « passer les km en mètres », « la même unité » : convertir se dit de plusieurs façons.
    extraOralKeywords: ['convert*', 'melang*', 'additionn*'],
    spokenPatterns: [
      '\\ben\\s+(?:metres?|kilometres?|km)\\b',
      '\\bm[eê]mes?\\s+unites?\\b',
      '\\bunites?\\s+(?:differentes?|pas\\s+pareilles?)\\b',
    ],
    focusEclair30sExplanation:
      '🔦 Focus Éclair (10s) : On n’additionne jamais des km et des m directement ! Convertis d’abord : 4,5 km = 4 500 m, donc 4 500 m + 200 m = 4 700 m.',
  },
};

// Alias directs pour les missionId de getPreset6eHomeworkMissions() dans monoconsigne-slicer.ts
FLASH_VALIDATION_15S_CATALOG['mission_6e_maths_terrain_01'] =
  FLASH_VALIDATION_15S_CATALOG['mission-maths-cloture-6e'];
FLASH_VALIDATION_15S_CATALOG['mission_6e_fr_ulysse_02'] =
  FLASH_VALIDATION_15S_CATALOG['mission-francais-odyssee-6e'];
FLASH_VALIDATION_15S_CATALOG['mission_6e_conversions_piege_03'] =
  FLASH_VALIDATION_15S_CATALOG['mission-conversions-piege-6e'];

const FLASH_OPTION_STOPWORDS = new Set([
  'avec',
  'bien',
  'dans',
  'pour',
  'sans',
  'plus',
  'tout',
  'tous',
  'tres',
  'très',
  'faire',
  'etre',
  'être',
  'avoir',
  'cette',
  'elle',
  'sont',
  'mais',
  'comme',
  'donc',
]);

/**
 * Mots qui ouvrent une nouvelle proposition (sans accent, comme la transcription) : une négation ne les traverse pas.
 * « ça n'augmente pas ça baisse » nie « augmente », pas « baisse ». La parole transcrite n'a presque jamais de virgule.
 */
const CLAUSE_START_WORDS =
  '(?:ca|il|elle|on|ils|elles|je|tu|nous|vous|ce|c|mais|et|donc|car|parce|puisque|que|qui|alors|ensuite|apres|non|oui)';
/** Un mot placé entre une négation et le mot qu'elle vise, tant qu'on reste dans la même proposition. */
const NEGATION_GAP_WORD = `(?!(?:${CLAUSE_START_WORDS}|oubli\\p{L}*)(?![\\p{L}\\d]))[\\p{L}'’]+\\s+`;

/** Un défi (fourni par la mission découpée) rangé comme un `FlashValidation15sItem`, avec ses mots-clés oraux. */
function toFlashItem(
  missionId: string,
  customFlash: {
    formatLabel: string;
    prompt: string;
    options: Array<{ id: string; label: string; isCorrect: boolean }>;
    focusEclair30sExplanation: string;
  }
): FlashValidation15sItem {
  const correctOptionLabel = customFlash.options.find((opt) => opt.isCorrect)?.label ?? '';
  // « j’ai » (ou « j'ai ») n'est pas un mot-clé : l'apostrophe sépare les mots, et « j », « l », « qu » sont trop courts pour compter.
  const extractedOptionKeywords = correctOptionLabel
    .toLowerCase()
    .replace(/[.,;:!?()«»"'’‘`´]/g, ' ')
    .split(/\s+/)
    .filter((w) => !FLASH_OPTION_STOPWORDS.has(w) && (w.length >= 4 || /^\d+(?:[.,]\d+)?$/.test(w)));
  // « Relire la dernière consigne… pour vérifier » se dit aussi « je relis », « je vérifie », « j'ai relu » : les formes conjuguées comptent.
  const methodForms = /\brelire\b/iu.test(correctOptionLabel) ? ['relis', 'relit', 'relu', 'relue', 'verifier', 'verifie', 'verifies'] : [];
  return {
    id: `flash-${missionId}`,
    missionId,
    format: 'FORMAT_2_PRECEPTEUR_TRAP',
    formatLabel: customFlash.formatLabel,
    contractBanner:
      '⚡ Zéro écriture, promis ! Juste 15 secondes en 1 clic ou à la voix pour débloquer ton Kit Cahier Express.',
    questionPrompt: customFlash.prompt,
    options: customFlash.options,
    expectedOralKeywords: Array.from(
      new Set(['unité', 'verbe', 'conclure', 'calcul', 'phrase', 'étapes', ...extractedOptionKeywords, ...methodForms])
    ),
    // « Je vérifie », « je contrôle », « je regarde si j'ai tout fait », « je repasse sur tout » : relire se dit aussi avec les mots d'un enfant qui contrôle son travail.
    ...(methodForms.length > 0
      ? {
          extraOralKeywords: ['verifi*', 'controle*', 'revoi*', 'revu', 'revue', 'repass*', 'recompt*', 'relisent', 'relirai', 'relisant', 'relues', 'relus'],
          spokenPatterns: ['\\bregard\\w*\\s+(?:si|que|tout|encore|bien)\\b'],
        }
      : {}),
    focusEclair30sExplanation: customFlash.focusEclair30sExplanation,
    expectsAffirmation: true,
  };
}

function customSubjectLabel(color: string | undefined): string {
  switch (color) {
    case 'BLEU_FRANCAIS':
      return 'Français';
    case 'JAUNE_HISTOIRE_GEO':
      return 'Histoire-Géo';
    case 'ORANGE_PHYSIQUE_CHIMIE':
      return 'Physique-chimie';
    case 'VERT_SVT':
      return 'SVT';
    case 'VIOLET_ANGLAIS':
      return 'Anglais';
    case 'GRIS_AUTRE':
      return 'Autre matière';
    default:
      return 'Mathématiques';
  }
}

/** Défi Flash tel que le contrat d'une mission découpée (`SlicedHomeworkMission.flashValidation15s`) le range. */
export interface OwnHomeworkFlash {
  format: 'PIEGE_DU_PRECEPTEUR';
  formatLabel: string;
  prompt: string;
  options: Array<{ id: string; label: string; isCorrect: boolean }>;
  focusEclair30sExplanation: string;
}

/**
 * La matière au milieu d'une phrase, avec son « de » : « de français », « de mathématiques », « d’anglais », « d’histoire-géo »,
 * « de SVT » (jamais « de anglais », jamais « de Mathématiques » ni « de svt »). Vide pour un devoir de « Autre » dont on ne connaît
 * pas la matière : « un devoir d’autre matière » ne se dit pas, la phrase se passe alors de la matière.
 */
export function subjectInSentence(subjectLabel: string): string {
  const label = subjectLabel.trim();
  if (label.toLowerCase() === OTHER_SUBJECT_LABEL.toLowerCase()) return '';
  return deLabel(/^\p{Lu}{2,}$/u.test(label) ? label : label.toLowerCase());
}

/**
 * Le Défi Flash d'un devoir SAISI. Le Précepteur n'en connaît pas la solution : il ne peut donc pas « vérifier »
 * un résultat ni un calcul. Le défi porte sur une méthode qui vaut pour tous les devoirs (relire la consigne
 * avant de rendre), jamais sur une réponse inventée. Le verbe cité vient de l'énoncé réel, s'il y en a un.
 */
export function buildOwnHomeworkFlash(params: { subjectLabel: string; lastVerb: string | null }): OwnHomeworkFlash {
  const subject = subjectInSentence(params.subjectLabel);
  const verb = params.lastVerb ? ` (« ${params.lastVerb} »)` : '';
  return {
    format: 'PIEGE_DU_PRECEPTEUR',
    formatLabel: 'Format 2 : Cherche l’erreur (Zéro écrit • 15s)',
    prompt: `⚡ Défi Flash 15s : Avant de rendre un devoir${subject ? ` ${subject}` : ''}, quel réflexe t’évite d’oublier une partie de la consigne ?`,
    options: [
      {
        id: 'flash_relire',
        label: `✅ Relire la dernière consigne${verb} pour vérifier que j’ai répondu à tout`,
        isCorrect: true,
      },
      {
        id: 'flash_vite',
        label: '❌ Rendre dès que j’ai écrit un résultat, sans rien relire',
        isCorrect: false,
      },
    ],
    focusEclair30sExplanation:
      '🔍 Focus Éclair 30s : On oublie souvent la dernière question, tout en bas de l’énoncé. Relis-la avant de rendre ton devoir, et vérifie que tu y as répondu.',
  };
}

/**
 * Récupère ou génère un Défi Flash de Validation de 15s adapté à la mission en cours
 * (supporte les missions du catalogue ainsi que les devoirs personnalisés pré-embarqués).
 */
export function getFlashValidation15sForMission(
  missionId: string,
  customMissionContext?: {
    subjectBridgeColor?: string;
    flashValidation15s?: {
      formatLabel: string;
      prompt: string;
      options: Array<{ id: string; label: string; isCorrect: boolean }>;
      focusEclair30sExplanation: string;
    };
  }
): FlashValidation15sItem {
  if (Object.hasOwn(FLASH_VALIDATION_15S_CATALOG, missionId)) {
    return FLASH_VALIDATION_15S_CATALOG[missionId];
  }

  if (customMissionContext?.flashValidation15s) {
    return toFlashItem(missionId, customMissionContext.flashValidation15s);
  }

  // Sans corrigé connu, ne jamais reprendre le défi disciplinaire d'un autre devoir.
  return toFlashItem(
    missionId,
    buildOwnHomeworkFlash({ subjectLabel: customSubjectLabel(customMissionContext?.subjectBridgeColor), lastVerb: null })
  );
}

/**
 * Évalue une réponse au Défi Flash de 15s (clic ou voix) en appliquant :
 * - Le Détecteur de Clic Réflexe (< 2000ms sur réponse fausse -> arrêt doux de 1,5s sans punition)
 * - Le Focus Éclair de 30s si erreur réfléchie (>= 2000ms).
 */
export function evaluateFlashValidation15sAttempt(params: {
  challenge: FlashValidation15sItem;
  selectedOptionId?: string;
  spokenTranscript?: string;
  reactionLatencyMs: number;
}): {
  isPassed: boolean;
  isReflexClickBlockedUnder2s: boolean;
  triggerFocusEclair30s: boolean;
  feedbackMessage: string;
} {
  const { challenge, reactionLatencyMs } = params;
  const safeLatencyMs = Number.isFinite(reactionLatencyMs)
    ? Math.max(0, reactionLatencyMs)
    : 2500;

  let isCorrect = false;
  if (params.selectedOptionId) {
    const opt = challenge.options.find((o) => o.id === params.selectedOptionId);
    isCorrect = Boolean(opt?.isCorrect);
  } else if (params.spokenTranscript) {
    const normalizeAccents = (s: string) =>
      s
        .toLowerCase()
        // Une transcription écrit « j’ai » (iOS) ou « j'ai » : l'apostrophe typographique devient la droite.
        .replace(/[’‘`´]/g, "'")
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/(\d)\s+(?=\d{3}(?!\d))/g, '$1')
        .trim();
    const normSpoken = normalizeAccents(params.spokenTranscript);
    const hasUnnegatedAugmenter =
      (challenge.missionId === 'mission-maths-cloture-6e' ||
        challenge.missionId === 'mission_6e_maths_terrain_01') &&
      (/\baugment\p{L}*/iu.test(normSpoken) ||
        /\b(?:plus\s+cher|plus\s+grand|reste\s+(?:identique|pareil|le\s+meme)|ne\s+change\s+pas)\b/iu.test(
          normSpoken
        )) &&
      !new RegExp(
        `(?:^|[^\\p{L}\\d])(?:(?:ne|pas|jamais|ni|sans)\\s+|n['’]\\s*)(?:${NEGATION_GAP_WORD}){0,1}(?:augment\\p{L}*|plus\\s+cher|plus\\s+grand)\\b`,
        'iu'
      ).test(normSpoken) &&
      !/\baugment\p{L}*\s+(?:pas|jamais|plus)\b/iu.test(normSpoken);

    // Pour le Format 2 ("Piège du Précepteur"), l'élève explique justement ce que l'élève piégé n'a PAS fait
    // (ex: "Il a additionné sans convertir 4,5 km en 4 500 m" ou "Il n'a pas converti").
    // En revanche, une négation prescriptive ("il ne faut pas convertir", "pas besoin de convertir"),
    // l'affirmation que le calcul ou l'unité est déjà juste ("même unité", "bonne unité") ou une conversion fausse ("450 m") reste fausse.
    const isTrapExplanationFormat = challenge.format === 'FORMAT_2_PRECEPTEUR_TRAP' && !challenge.expectsAffirmation;
    const claimsTrapIsCorrect =
      isTrapExplanationFormat &&
      /\b(?:calcul\s+est\s+(?:tout\s+a\s+fait\s+)?juste|il\s+a\s+raison|c['’]?\s*est\s+(?:tout\s+a\s+fait\s+)?juste|pas\s+de\s+piege|aucun\s+piege|pas\s+d['’]?\s*erreur|aucune\s+erreur|(?:deja|c['’]?\s*est|sont)\s+(?:la\s+|dans\s+la\s+|en\s+)?meme\s+unite|(?:mis|garde)\s+la\s+bonne\s+unite|bonnes\s+unites|deja\s+en\s+metres)\b/iu.test(
        normSpoken
      );
    const hasWrongConversionNumber =
      isTrapExplanationFormat &&
      challenge.missionId === 'mission-conversions-piege-6e' &&
      /(?<!\d)(?:450|45|204[.,]5)(?!\d)/iu.test(normSpoken) &&
      !/(?<!\d)(?:4500|4700)(?!\d)/iu.test(normSpoken);
    const oralKeywords = [...challenge.expectedOralKeywords, ...(challenge.extraOralKeywords ?? [])];
    // « baiss* » : le début d'un mot et toutes ses formes (baisse, baissé, baisseront) ; sans étoile, le mot entier.
    const keywordSource = (kw: string): { source: string; isStem: boolean } | null => {
      const isStem = kw.endsWith('*');
      const normKw = normalizeAccents(isStem ? kw.slice(0, -1) : kw);
      if (!normKw) return null;
      const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return { source: isStem ? `${escaped}\\p{L}*` : escaped, isStem };
    };
    const hasPrescriptiveNegationOnKeyword =
      isTrapExplanationFormat &&
      oralKeywords.some((kw) => {
        const parsed = keywordSource(kw);
        if (!parsed) return false;
        const escapedKw = parsed.source;
        const prescriptiveNegationRegex = new RegExp(
          `(?:ne\\s+faut\\s+pas|faut\\s+pas|pas\\s+besoin\\s+d(?:e\\s+|['’])|inutile\\s+d(?:e\\s+|['’]))\\s*(?:[\\p{L}'’]+\\s+){0,2}${escapedKw}`,
          'iu'
        );
        return prescriptiveNegationRegex.test(normSpoken);
      });

    isCorrect =
      !hasUnnegatedAugmenter &&
      !claimsTrapIsCorrect &&
      !hasWrongConversionNumber &&
      !hasPrescriptiveNegationOnKeyword &&
      (oralKeywords.some((kw) => {
        const parsed = keywordSource(kw);
        if (!parsed) return false;
        const escapedKw = parsed.source;
        // Un mot-clé au singulier se dit aussi au pluriel : « les ruses d'Ulysse » cite la ruse (un nombre ou un mot déjà en -s/-x n'en prend pas).
        const optionalPlural = !parsed.isStem && /[a-rt-wyz]$/.test(normalizeAccents(kw)) ? 's?' : '';
        const kwBoundaryRegex = new RegExp(
          `(?<![\\p{L}\\d]|\\d[.,])${escapedKw}${optionalPlural}(?![\\p{L}\\d]|[.,]\\d)`,
          'iu'
        );
        if (!kwBoundaryRegex.test(normSpoken)) return false;
        if (isTrapExplanationFormat) {
          return true;
        }
        const preNegatedKwRegex = new RegExp(
          `(?:^|[^\\p{L}\\d])(?:(?:ne|pas|jamais|ni|sans|inutile)\\s+|n['’]\\s*)(?:${NEGATION_GAP_WORD}){0,4}${escapedKw}`,
          'iu'
        );
        const postNegatedKwRegex = new RegExp(
          `${escapedKw}${optionalPlural}\\s+(?:pas|jamais|plus)\\b`,
          'iu'
        );
        return !preNegatedKwRegex.test(normSpoken) && !postNegatedKwRegex.test(normSpoken);
      }) ||
        // Une expression qui dit la bonne réponse (« mettre en mètres », « plus bas », « regarder si j'ai tout fait »), niée de la même façon qu'un mot-clé.
        (challenge.spokenPatterns ?? []).some((source) => {
          const pattern = new RegExp(source, 'iu');
          const found = pattern.exec(normSpoken);
          if (!found) return false;
          if (isTrapExplanationFormat) return true;
          const preNegated = new RegExp(
            `(?:^|[^\\p{L}\\d])(?:(?:ne|pas|jamais|ni|sans|inutile)\\s+|n['’]\\s*)(?:${NEGATION_GAP_WORD}){0,4}(?:${source})`,
            'iu'
          );
          return !preNegated.test(normSpoken);
        }));
  }

  if (isCorrect) {
    return {
      isPassed: true,
      isReflexClickBlockedUnder2s: false,
      triggerFocusEclair30s: false,
      feedbackMessage:
        '🎉 Défi Flash 15s validé ! Ta réponse à cette question est correcte. Le Kit Cahier Express est débloqué !',
    };
  }

  // Détecteur de Clic Réflexe (< 2 secondes — Tome 2 §3.1.2)
  if (safeLatencyMs < 2000) {
    return {
      isPassed: false,
      isReflexClickBlockedUnder2s: true,
      triggerFocusEclair30s: false,
      feedbackMessage:
        '⏸️ Hop, départ un peu rapide (< 2s) ! Regarde uniquement les mots-clés de la question avant de re-choisir.',
    };
  }

  // Erreur après lecture -> ouverture du Focus Éclair de 30s sans punition ni remise à zéro (Tome 2 §3.2.C)
  return {
    isPassed: false,
    isReflexClickBlockedUnder2s: false,
    triggerFocusEclair30s: true,
    feedbackMessage: challenge.focusEclair30sExplanation,
  };
}

/**
 * Guidage par Questionnement Inversé pour le bouton « Sec ! » (Tome 2 §3.1.3) :
 * Ne donne jamais la réponse finale, mais simplifie les nombres (ex: remplace 3,5 m par 3 m tout rond).
 */
export function buildInvertedSecHintForStep(params: {
  instructionLine: string;
  subjectBridgeColor: string;
}): InvertedSecHint {
  if (params.instructionLine.includes('146') && params.instructionLine.includes('3,5')) {
    return {
      simplifiedQuestion:
        '🧗‍♀️ Sec (Relais assuré) : Oublie le « ,5 » une seconde ! Si le portail faisait 3 mètres tout rond au lieu de 3,5 m, quelle opération ferais-tu avec 146 et 3 ?',
      analogyHint:
        'C’est comme enlever la largeur de la rampe d’embarquement sur le pont du ferry : on fait une soustraction (146 - 3,5).',
      neverRevealsFinalAnswer: true,
    };
  }

  // Cet indice parle de kilomètres, de mètres et d'une virgule : il serait faux pour « Convertis 2,5 kg en grammes ».
  if (/\d,\d+\s*(?:km|kilomètres?)(?![\p{L}/²³])[^.?!]*\ben\s+m(?:ètres?)?(?![\p{L}/²³])/iu.test(params.instructionLine)) {
    return {
      simplifiedQuestion:
        '🧗‍♀️ Sec (Relais assuré) : Oublie la virgule une seconde ! Combien de mètres y a-t-il dans 4 km tout rond, si 1 km = 1 000 m ?',
      analogyHint:
        'Quand on multiplie par 1 000, la virgule glisse de 3 rangs vers la droite dans le tableau des longueurs.',
      neverRevealsFinalAnswer: true,
    };
  }

  if (params.subjectBridgeColor === 'ROUGE_MATHS') {
    return {
      simplifiedQuestion:
        '🧗‍♀️ Sec (Relais assuré) : Imagine des nombres plus simples, comme 10 et 2. Quelle opération ferais-tu ?',
      analogyHint:
        'Écris d’abord l’opération avec les nombres simples. Remets ensuite les vrais nombres de l’énoncé.',
      neverRevealsFinalAnswer: true,
    };
  }

  return {
    simplifiedQuestion:
      '🧗‍♀️ Sec (Relais assuré) : Ne cherche pas toute la phrase d’un coup ! Dis juste, en 2 mots, qui fait l’action principale dans le texte.',
    analogyHint:
      'Montre du doigt le verbe ou le personnage principal, puis construis ta phrase autour.',
    neverRevealsFinalAnswer: true,
  };
}
