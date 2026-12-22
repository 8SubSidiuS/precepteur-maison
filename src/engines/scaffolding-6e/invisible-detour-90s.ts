/**
 * [TOME 2 §4.2]
 * Le « Détour Invisible sans Étiquette de Classe » (Réparation des Lacunes Fondamentales en 90-120s) :
 * - Règle 1 : Distinguer une « Erreur d'Inattention » (1re erreur -> simple rappel d'attention)
 *   d'une « Vraie Lacune de Fondation » (2e erreur consécutive ou hésitation -> ouverture du Détour Invisible 90s).
 * - Règle 2 : Camouflage valorisant « Zéro Étiquette de Classe » :
 *   bannissement absolu des mots "CM1", "CM2", "primaire", "école élémentaire", "révision des bases", "rappel de l'an dernier", "tu aurais dû voir ça".
 *   Vocabulaire de substitution : "Astuce de Pro", "Réglage d'Outil", "Raccourci de calcul".
 * - Règle 3 : Bulles interactives de 60 à 90 secondes (Maths : Raccourci du Curseur x10/100/1000, Calibrage Virgule ; Français : Détecteur "C'est... qui").
 */

export type PrerequisiteTopicId =
  | 'DECIMAL_CURSOR_SHIFT_X10_100'
  | 'DECIMAL_SUBTRACTION_ZERO_PADDING'
  | 'FRENCH_INVERTED_OR_DISTANT_SUBJECT';

export interface InvisibleDetourModule90s {
  id: PrerequisiteTopicId;
  valorizingBadgeLabel: '⚡ Astuce de Pro' | '🔧 Réglage d’Outil' | '🚀 Raccourci de calcul';
  title: string;
  durationSeconds: 90 | 60;
  firstErrorAttentionNudge: string;
  secondErrorDetourIntro: string;
  interactiveRuleExplanation: string;
  microPracticeQuestion: {
    prompt: string;
    options: Array<{
      id: string;
      label: string;
      isCorrect: boolean;
    }>;
    victoryFeedback: string;
  };
}

export interface PrerequisiteAttemptDiagnosis {
  topicId: PrerequisiteTopicId;
  errorCountOnPrerequisite: number;
  classification: 'INATTENTION_SLIP' | 'CONFIRMED_FOUNDATION_GAP_TRIGGER_DETOUR';
  shouldOpenInvisibleDetour90s: boolean;
  immediateMessageChild: string;
  detourModule: InvisibleDetourModule90s;
}

// Liste noire stricte des termes humiliants bannis par le Tome 2 §4.2 Règle 2 (avec frontières Unicode strictes)
const BANNED_CLASS_LABELS_REGEX: Array<{ pattern: RegExp; replacement: string }> = [
  {
    pattern:
      /(?<![\p{L}\p{N}])(?:niveau\s+|classe\s+de\s+|programme\s+(?:du|de)\s+)?cm1\s*[/\-]?\s*cm2(?![\p{L}\p{N}])/giu,
    replacement: 'Astuce de Pro',
  },
  {
    pattern:
      /(?<![\p{L}\p{N}])(?:niveau\s+|classe\s+de\s+|programme\s+(?:du|de)\s+)?(?:cp|ce1|ce2|cm1)(?![\p{L}\p{N}])/giu,
    replacement: 'Astuce de Pro',
  },
  {
    pattern:
      /(?<![\p{L}\p{N}])(?:niveau\s+|classe\s+de\s+|programme\s+(?:du|de)\s+)?cm2(?![\p{L}\p{N}])/giu,
    replacement: 'Réglage d’Outil',
  },
  {
    pattern:
      /(?<![\p{L}\p{N}])(?:(?:à\s+l['’]|en\s+|niveau\s+|classe\s+(?:de\s+)?|programme\s+(?:du|de\s+l['’]|de)\s+)?(?:[ée]cole\s+|cours\s+)?(?:primaire|[ée]l[ée]mentaire)|cours\s+moyen)(?![\p{L}\p{N}])/giu,
    replacement: 'méthode express',
  },
  {
    pattern: /(?<![\p{L}\p{N}])r[ée]vision\s+des\s+bases(?![\p{L}\p{N}])/giu,
    replacement: 'Raccourci de calcul',
  },
  {
    pattern: /(?<![\p{L}\p{N}])rappel\s+de\s+l['’]an\s+dernier(?![\p{L}\p{N}])/giu,
    replacement: 'Réglage d’Outil',
  },
  {
    pattern: /(?<![\p{L}\p{N}])tu\s+aurais\s+d[ûu]\s+voir\s+[cç]a(?![\p{L}\p{N}])/giu,
    replacement: 'voici le raccourci que les profs oublient souvent de montrer',
  },
];

/**
 * Filtre lexical strict « Zéro Étiquette de Classe » (Tome 2 §4.2 Règle 2) :
 * Garantit qu'aucun message affiché à l'enfant ne contient de référence humiliante au primaire (CM1/CM2).
 */
export function sanitizeZeroClassLabelVocabulary(rawMessage: string): {
  sanitizedText: string;
  replacedBannedTermsCount: number;
} {
  let sanitizedText = rawMessage;
  let replacedBannedTermsCount = 0;

  for (const rule of BANNED_CLASS_LABELS_REGEX) {
    const matches = sanitizedText.match(rule.pattern);
    if (matches && matches.length > 0) {
      replacedBannedTermsCount += matches.length;
      sanitizedText = sanitizedText.replace(rule.pattern, rule.replacement);
    }
  }

  return {
    sanitizedText,
    replacedBannedTermsCount,
  };
}

export const INVISIBLE_DETOUR_90S_CATALOG: Record<PrerequisiteTopicId, InvisibleDetourModule90s> = {
  DECIMAL_CURSOR_SHIFT_X10_100: {
    id: 'DECIMAL_CURSOR_SHIFT_X10_100',
    valorizingBadgeLabel: '🚀 Raccourci de calcul',
    title: 'La virgule qui glisse (multiplier ou diviser par 10, 100, 1 000)',
    durationSeconds: 90,
    firstErrorAttentionNudge:
      '👀 Attention : ajouter un zéro au bout d’un nombre à virgule (2,80) ne change pas sa valeur. Regarde plutôt où glisse la virgule quand on multiplie par 10.',
    secondErrorDetourIntro:
      '🔧 Voici une astuce pour calculer × 10 ou ÷ 10 d’un coup d’œil : faire glisser la virgule.',
    interactiveRuleExplanation:
      'Multiplier par 10 rend le nombre 10 fois plus grand : la virgule glisse d’un rang vers la droite (2,8 × 10 = 28). Par 100, elle glisse de 2 rangs. Pour diviser par 10, c’est l’inverse : la virgule glisse d’un rang vers la gauche (28 ÷ 10 = 2,8).',
    microPracticeQuestion: {
      prompt: 'À toi d’essayer : combien font 3,5 × 10 ?',
      options: [
        { id: 'opt-35', label: '⚡ 35 (la virgule glisse d’un rang à droite)', isCorrect: true },
        { id: 'opt-350', label: '3,50 (on ajoute un zéro au bout)', isCorrect: false },
        { id: 'opt-035', label: '0,35 (la virgule glisse à gauche)', isCorrect: false },
      ],
      victoryFeedback:
        '🎯 Bien vu ! Tu peux reprendre ton exercice.',
    },
  },
  DECIMAL_SUBTRACTION_ZERO_PADDING: {
    id: 'DECIMAL_SUBTRACTION_ZERO_PADDING',
    valorizingBadgeLabel: '⚡ Astuce de Pro',
    title: 'Ajouter un zéro pour soustraire (par exemple 20,0 - 1,5)',
    durationSeconds: 90,
    firstErrorAttentionNudge:
      '👀 Attention à la virgule ! Écris d’abord 146 sous la forme 146,0 avant d’enlever 3,5.',
    secondErrorDetourIntro:
      '⚡ Voici une astuce pour enlever un nombre à virgule à un nombre entier.',
    interactiveRuleExplanation:
      'Dans « 20 - 1,5 », le chiffre 5 des dixièmes n’a rien au-dessus de lui. Ajoute « ,0 » au nombre entier : « 20,0 - 1,5 ». Les virgules sont alignées, et tu peux soustraire colonne par colonne !',
    microPracticeQuestion: {
      prompt: 'À toi d’essayer : combien font 10 - 2,5 ?',
      options: [
        { id: 'opt-75', label: '🛡️ 7,5 (car 10,0 - 2,5 = 7,5)', isCorrect: true },
        { id: 'opt-85', label: '8,5 (on fait 10 - 2 et on garde ,5)', isCorrect: false },
        { id: 'opt-80', label: '8,0', isCorrect: false },
      ],
      victoryFeedback:
        '🎯 Bien vu ! Tu peux reprendre ton exercice.',
    },
  },
  FRENCH_INVERTED_OR_DISTANT_SUBJECT: {
    id: 'FRENCH_INVERTED_OR_DISTANT_SUBJECT',
    valorizingBadgeLabel: '🔧 Réglage d’Outil',
    title: 'L’astuce « C’est… qui » (trouver le vrai sujet du verbe)',
    durationSeconds: 60,
    firstErrorAttentionNudge:
      '👀 Attention au mot placé juste devant le verbe : ce n’est pas toujours le sujet ! Demande-toi : « Qui fait l’action ? ».',
    secondErrorDetourIntro:
      '🔧 Parfois, le sujet est loin du verbe. Voici une astuce simple pour le repérer.',
    interactiveRuleExplanation:
      'Un mot placé juste devant le verbe peut te piéger. Dans « Ulysse, caché sous les moutons, observe », encadre le sujet avec « C’est… qui » : « C’est Ulysse qui observe ».',
    microPracticeQuestion: {
      prompt:
        'Dans « Près de la grotte, les compagnons d’Ulysse attendent », quel est le vrai sujet du verbe « attendent » ?',
      options: [
        {
          id: 'opt-compagnons',
          label: '🎯 Les compagnons (« Ce sont les compagnons qui attendent »)',
          isCorrect: true,
        },
        {
          id: 'opt-ulysse',
          label: 'Ulysse (le mot juste devant le verbe)',
          isCorrect: false,
        },
        {
          id: 'opt-grotte',
          label: 'La grotte',
          isCorrect: false,
        },
      ],
      victoryFeedback:
        '🎯 Bien vu ! Essaie « C’est… qui » dans ta phrase.',
    },
  },
};

/**
 * Évalue selon la Règle 1 du Tome 2 §4.2 s'il s'agit d'un simple glissement d'attention (1re erreur)
 * ou d'une lacune de fondation confirmée (2e erreur consécutive ou hésitation prolongée -> Détour Invisible 90s).
 */
export function evaluatePrerequisiteErrorForDetour(params: {
  topicId: PrerequisiteTopicId;
  consecutiveErrorsCount: number;
  hesitationLatencyMs?: number;
}): PrerequisiteAttemptDiagnosis {
  const detourModule =
    INVISIBLE_DETOUR_90S_CATALOG[params.topicId] ??
    INVISIBLE_DETOUR_90S_CATALOG.DECIMAL_SUBTRACTION_ZERO_PADDING;
  const safeErrorsCount = Number.isFinite(params.consecutiveErrorsCount)
    ? Math.max(0, Math.round(params.consecutiveErrorsCount))
    : 0;
  const safeHesitationMs =
    params.hesitationLatencyMs !== undefined &&
    Number.isFinite(params.hesitationLatencyMs)
      ? Math.max(0, params.hesitationLatencyMs)
      : 0;
  const isConfirmedGap =
    safeErrorsCount >= 2 || (safeErrorsCount >= 1 && safeHesitationMs > 14000);

  if (!isConfirmedGap) {
    const cleanNudge = sanitizeZeroClassLabelVocabulary(
      detourModule.firstErrorAttentionNudge
    ).sanitizedText;
    return {
      topicId: detourModule.id,
      errorCountOnPrerequisite: safeErrorsCount,
      classification: 'INATTENTION_SLIP',
      shouldOpenInvisibleDetour90s: false,
      immediateMessageChild: cleanNudge,
      detourModule,
    };
  }

  const cleanIntro = sanitizeZeroClassLabelVocabulary(
    detourModule.secondErrorDetourIntro
  ).sanitizedText;

  return {
    topicId: detourModule.id,
    errorCountOnPrerequisite: safeErrorsCount,
    classification: 'CONFIRMED_FOUNDATION_GAP_TRIGGER_DETOUR',
    shouldOpenInvisibleDetour90s: true,
    immediateMessageChild: cleanIntro,
    detourModule,
  };
}
