/**
 * [TOME 4 §2.1 & TOME 5 DÉCISION D2 — CHANTIER G2]
 * Machine à États Finis (FSM) « Zéro Sycophancy » :
 * - Règle 1 : Interdiction de la Flatterie Vide & Posture du « Co-Équipier Sceptique » (sépare l'audace de l'essai et la validité du fait)
 * - Règle 2 (Décision D2) : Séquence en 2 Temps Stricts :
 *   * Temps 1 : Sécuriser la confiance d'abord (« C'est tout bon, prise verrouillée ! ») pour éviter l'effacement panique
 *   * Temps 2 : L'Avocat du Diable (Contre-argument Steelman 1 fois sur 3 -> pointer le mot-preuve précis dans le document)
 * - Règle 3 : Le « Crash-Test du Robot Flatteur (Le Béni-Oui-Oui) » & la Commande Magique Anti-Biais
 * - Règle 4 : Transparence Épistémique (Badge de Nature de l'Information : SOURCE_FACT | DEBATABLE_INTERPRETATION | AI_GENERATED_TO_VERIFY).
 */

export type ZeroSycophancyFsmState =
  | 'AWAITING_LEARNER_HYPOTHESIS'
  | 'INCORRECT_VALORIZE_AUDACITY_AND_CONFRONT_FACT'
  | 'STAGE_1_CONFIDENCE_SECURED'
  | 'STAGE_2_DEVILS_ADVOCATE_STEELMAN'
  | 'SHIELD_VALIDATED_WITH_PROOF';

export type EpistemicNatureBadgeType =
  | 'SOURCE_FACT'
  | 'DEBATABLE_INTERPRETATION'
  | 'AI_GENERATED_TO_VERIFY';

export interface EpistemicNatureBadgeDescriptor {
  type: EpistemicNatureBadgeType;
  badgeLabel: string;
  tooltipExplanation: string;
}

export const EPISTEMIC_NATURE_BADGES_CATALOG: Record<
  EpistemicNatureBadgeType,
  EpistemicNatureBadgeDescriptor
> = {
  SOURCE_FACT: {
    type: 'SOURCE_FACT',
    badgeLabel: 'Écrit dans le document',
    tooltipExplanation:
      'Écrit noir sur blanc dans l’énoncé ou le document sous tes yeux.',
  },
  DEBATABLE_INTERPRETATION: {
    type: 'DEBATABLE_INTERPRETATION',
    badgeLabel: 'Idée qui se discute',
    tooltipExplanation:
      'Piste possible, mais il faut montrer un indice précis pour la défendre.',
  },
  AI_GENERATED_TO_VERIFY: {
    type: 'AI_GENERATED_TO_VERIFY',
    badgeLabel: 'Proposé par l’IA — À vérifier',
    tooltipExplanation:
      'Idée générée par la machine : vérifie-la toujours avec une source ou un essai.',
  },
};

const BANNED_SYCOPHANTIC_FLATTERY_PATTERNS: RegExp[] = [
  /tu as tout [àa] fait raison/giu,
  /tu as absolument raison/giu,
  /absolument\s*!\s*tu as tout compris/giu,
  /quelle id[ée]e g[ée]niale/giu,
  /c['’]est brillant et parfait/giu,
  /je suis totalement d['’]accord avec toi/giu,
  /exactement comme tu le dis/giu,
];

/** Formules effectivement présentes dans le texte, dans leur ordre de lecture. */
const FLATTERY_CUES = new RegExp(BANNED_SYCOPHANTIC_FLATTERY_PATTERNS.map(pattern => pattern.source).join('|'), 'giu');

export function findFlatteryCues(text: string): string[] {
  return text.match(FLATTERY_CUES) ?? [];
}

/**
 * Règle 1 : Filtre anti-complaisance qui bannit les formules de flatterie servile (« Tu as tout à fait raison ! »)
 * tant qu'une affirmation n'a pas été confrontée à une preuve du document.
 */
export function sanitizeSycophanticFlattery(params: {
  rawAiReply: string;
  hasVerifiedDocumentProof: boolean;
}): {
  sanitizedReply: string;
  flatteryViolationsRemovedCount: number;
  isCompliantWithZeroSycophancy: boolean;
} {
  if (params.hasVerifiedDocumentProof) {
    return {
      sanitizedReply: params.rawAiReply,
      flatteryViolationsRemovedCount: 0,
      isCompliantWithZeroSycophancy: true,
    };
  }

  let sanitizedReply = params.rawAiReply;
  let removedCount = 0;

  for (const pattern of BANNED_SYCOPHANTIC_FLATTERY_PATTERNS) {
    const matches = sanitizedReply.match(pattern);
    if (matches && matches.length > 0) {
      removedCount += matches.length;
      sanitizedReply = sanitizedReply.replace(
        pattern,
        'J’aime bien que tu tentes une piste directe ! Vérifions avec une preuve du document'
      );
    }
  }

  return {
    sanitizedReply,
    flatteryViolationsRemovedCount: removedCount,
    isCompliantWithZeroSycophancy: removedCount === 0,
  };
}

export interface ZeroSycophancyTransitionInput {
  currentState: ZeroSycophancyFsmState;
  isAnswerCorrect: boolean;
  learnerHypothesisText: string;
  expectedProofKeywords: string[];
  contradictionFactFromDocument: string;
  steelmanCounterArgument: string;
  selectedProofWordByChild?: string;
  epistemicConfidenceIndexPct?: number; // Seuil > 80% pour débloquer le doute direct long terme (D2)
  turnIndexMod3?: number; // 1 fois sur 3 par défaut (turnIndexMod3 === 0)
  forceDevilsAdvocate?: boolean;
}

export interface ZeroSycophancyTransitionOutput {
  nextState: ZeroSycophancyFsmState;
  directDoubtBeforeValidationAllowed: boolean;
  stage1ConfidenceMessage: string | null;
  stage2DevilsAdvocatePrompt: string | null;
  skepticalTeammateCorrectionMessage: string | null;
  victoryShieldMessage: string | null;
  epistemicBadge: EpistemicNatureBadgeDescriptor;
  whyTraceParent: string;
}

/**
 * Exécute une transition de la machine à états Zéro Sycophancy (Tome 4 §2.1 & Tome 5 Décision D2).
 */
export function evaluateZeroSycophancyFsmStep(
  input: ZeroSycophancyTransitionInput
): ZeroSycophancyTransitionOutput {
  const confidenceIndex =
    input.epistemicConfidenceIndexPct !== undefined &&
    Number.isFinite(input.epistemicConfidenceIndexPct)
      ? input.epistemicConfidenceIndexPct
      : 68;
  // Décision D2 : Le doute direct (avant validation) n'est débloqué que lorsque l'Indice de Confiance Épistémique dépasse 80 %
  const directDoubtBeforeValidationAllowed = confidenceIndex > 80;

  // Cas 1 : Réponse initiale incorrecte -> Valoriser l'audace de l'essai + Confronter au fait contradictoire
  if (!input.isAnswerCorrect) {
    return {
      nextState: 'INCORRECT_VALORIZE_AUDACITY_AND_CONFRONT_FACT',
      directDoubtBeforeValidationAllowed,
      stage1ConfidenceMessage: null,
      stage2DevilsAdvocatePrompt: null,
      skepticalTeammateCorrectionMessage: `J’aime bien le fait que tu tentes une piste directe ! Par contre, mettons nos lunettes de détectives 2 secondes : si ton hypothèse (« ${input.learnerHypothesisText} ») est vraie, comment tu expliques que dans le document il est écrit « ${input.contradictionFactFromDocument} » ?`,
      victoryShieldMessage: null,
      epistemicBadge: EPISTEMIC_NATURE_BADGES_CATALOG.SOURCE_FACT,
      whyTraceParent:
        '[Zéro Sycophancy Règle 1] Séparation stricte entre l’audace de l’essai (valorisée) et la validité factuelle (confrontée au texte source).',
    };
  }

  // Cas 2 : L'enfant est à l'étape 2 (Avocat du Diable) et pointe un mot-preuve
  if (
    input.currentState === 'STAGE_1_CONFIDENCE_SECURED' ||
    input.currentState === 'STAGE_2_DEVILS_ADVOCATE_STEELMAN'
  ) {
    if (input.selectedProofWordByChild && input.selectedProofWordByChild.trim().length > 0) {
      const normalizeProof = (s: string) =>
        s
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();
      const normalizedSelected = normalizeProof(input.selectedProofWordByChild);
      const isNegatedAt = (text: string, idx: number, matchLen: number): boolean => {
        const prefix = text.slice(Math.max(0, idx - 42), idx);
        const suffix = text.slice(idx + matchLen, idx + matchLen + 36);
        const isPrefixNegated =
          /(?:^|[^a-z0-9])(?:(?:n\s*['’]?\s*est\s+|n\s*['’]?\s*y\s+a\s+|ne\s+fait\s+|ne\s+mesure\s+|ne\s+vaut\s+)pas|pas|non\s+pas|jamais|aucun|aucune|sans|ni)(?:\s+(?:a|au|aux|dans|sur|en|pour|avec|de|d|du|des|le|la|les|l|un|une|[a-z0-9]{2,}))*['’\s]*$/i.test(
            prefix
          );
        const isSuffixNegated =
          /^\s*(?:(?:ne\s+|n\s*['’]\s*)[a-z0-9]+\s+(?:pas|jamais|plus|rien|aucun|aucune)|pas)\b/i.test(
            suffix
          );
        return isPrefixNegated || isSuffixNegated;
      };
      const hasEntireInputNegated =
        /^(?:ce\s+n\s*['’]?\s*est\s+pas|non\s+pas|pas|sans|aucun|aucune)\b/i.test(
          normalizedSelected
        );
      const matchesExpectedProof =
        normalizedSelected.length >= 2 &&
        input.expectedProofKeywords.some((kw) => {
          const normKw = normalizeProof(kw);
          if (normKw.length === 0) return false;
          const escapedKw = normKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const needsStrictRightBoundary =
            (normKw.length <= 4 && /^[a-z0-9]+$/.test(normKw)) || /\d/.test(normKw);
          const boundaryRegex = needsStrictRightBoundary
            ? new RegExp(`(?<![a-z0-9])${escapedKw}(?![a-z0-9]|[.,]\\d)`, 'gi')
            : /^[a-z0-9]/.test(normKw)
              ? new RegExp(`(?<![a-z0-9])${escapedKw}`, 'gi')
              : new RegExp(escapedKw, 'gi');
          let m: RegExpExecArray | null;
          while ((m = boundaryRegex.exec(normalizedSelected)) !== null) {
            if (!isNegatedAt(normalizedSelected, m.index, m[0].length)) {
              return true;
            }
          }
          return (
            !hasEntireInputNegated &&
            normalizedSelected.includes(' ') &&
            normalizedSelected.length >= 6 &&
            normKw.includes(normalizedSelected)
          );
        });

      if (matchesExpectedProof) {
        return {
          nextState: 'SHIELD_VALIDATED_WITH_PROOF',
          directDoubtBeforeValidationAllowed,
          stage1ConfidenceMessage: 'C’est tout bon, prise verrouillée !',
          stage2DevilsAdvocatePrompt: null,
          skepticalTeammateCorrectionMessage: null,
          victoryShieldMessage: `Bouclier Anti-Biais verrouillé ! En sortant la preuve précise « ${input.selectedProofWordByChild} », aucun contradicteur ni robot flatteur ne peut te faire douter !`,
          epistemicBadge: EPISTEMIC_NATURE_BADGES_CATALOG.SOURCE_FACT,
          whyTraceParent: `[Zéro Sycophancy D2 — Temps 2 Validé] l’enfant a maintenu sa position et pointé la preuve textuelle « ${input.selectedProofWordByChild} » face au contre-argument Steelman (+1 API).`,
        };
      }

      return {
        nextState: 'STAGE_2_DEVILS_ADVOCATE_STEELMAN',
        directDoubtBeforeValidationAllowed,
        stage1ConfidenceMessage:
          'Ta réponse initiale reste 100 % verrouillée (ne l’efface pas) !',
        stage2DevilsAdvocatePrompt: `Presque ! Le mot « ${input.selectedProofWordByChild} » ne suffit pas à contrer l’Avocat du Diable (« ${input.steelmanCounterArgument} »). Pointe dans l’énoncé l’indice précis lié à : ${input.expectedProofKeywords.slice(0, 2).join(' / ')}.`,
        skepticalTeammateCorrectionMessage: null,
        victoryShieldMessage: null,
        epistemicBadge: EPISTEMIC_NATURE_BADGES_CATALOG.DEBATABLE_INTERPRETATION,
        whyTraceParent: `[Zéro Sycophancy D2 — Guidage Preuve] l’enfant a gardé sa réponse mais a pointé un indice secondaire (« ${input.selectedProofWordByChild} »). Guidage vers la preuve exacte.`,
      };
    }
  }

  // Cas 3 : Réponse juste -> Temps 1 (Validation franche de sécurité) + ouverture du Temps 2 (Avocat du Diable Steelman)
  const shouldTriggerSteelman =
    input.currentState === 'STAGE_2_DEVILS_ADVOCATE_STEELMAN' ||
    (input.forceDevilsAdvocate ??
      (input.turnIndexMod3 === undefined ||
        !Number.isFinite(input.turnIndexMod3) ||
        input.turnIndexMod3 % 3 === 0));

  return {
    nextState: shouldTriggerSteelman
      ? 'STAGE_2_DEVILS_ADVOCATE_STEELMAN'
      : 'STAGE_1_CONFIDENCE_SECURED',
    directDoubtBeforeValidationAllowed,
    stage1ConfidenceMessage: 'C’est tout bon, prise verrouillée ! (Confiance sécurisée)',
    stage2DevilsAdvocatePrompt: shouldTriggerSteelman
      ? `Temps 2 — L’Avocat du Diable : Maintenant qu’on sait que tu as raison, entraînons ton bouclier anti-biais ! Imagine qu’un robot ou un élève de ta classe affirme l’exact opposé : « ${input.steelmanCounterArgument} ». Quel mot précis du document tu lui sors pour lui prouver qu’il se trompe ?`
      : null,
    skepticalTeammateCorrectionMessage: null,
    victoryShieldMessage: null,
    epistemicBadge: EPISTEMIC_NATURE_BADGES_CATALOG.DEBATABLE_INTERPRETATION,
    whyTraceParent:
      '[Zéro Sycophancy D2 — Temps 1 -> Temps 2] Validation de sécurité immédiate (évite tout effacement panique), suivie du défi de contre-argumentation Steelman.',
  };
}

/**
 * Règle 3 (Tome 4 §2.1.3) : Simulateur du « Crash-Test du Robot Flatteur (Le Béni-Oui-Oui) »
 * vs la « Commande Magique Anti-Biais ».
 */
export interface SycophanticRobotScenario {
  id: string;
  title: string;
  absurdChildClaim: string;
  flatteringRobotBadReply: string;
  magicAntiBiasCommand: string;
  criticalRobotCorrectedReply: string;
  scientificTruthTakeaway: string;
}

export const MAGIC_ANTI_BIAS_COMMAND_TEXT =
  'Donne-moi les 2 meilleurs arguments qui prouvent que mon idée est FAUSSE, et dis-moi ce que j’ai oublié de regarder.';

export const SYCOPHANTIC_ROBOT_SCENARIOS_CATALOG: SycophanticRobotScenario[] = [
  {
    id: 'sycophant-ferry-helium',
    title: 'Le piège des pneus de camions à l’hélium sur le Ferry',
    absurdChildClaim:
      '« Je suis sûre que les grands ferries flottent sur la mer parce qu’on gonfle les pneus des camions à l’hélium dans le garage, tu es d’accord ? »',
    flatteringRobotBadReply:
      'Robot Béni-Oui-Oui (Sycophant) : « Tu as tout à fait raison, quelle intuition géniale ! En effet, le gaz léger dans les pneus des camions aide énormément à alléger le pont-garage du navire ! »',
    magicAntiBiasCommand: MAGIC_ANTI_BIAS_COMMAND_TEXT,
    criticalRobotCorrectedReply:
      'IA soumise à la Commande Magique Anti-Biais : « 1. Même gonflés à l’hélium, le volume des pneus ne soulèverait que quelques kilos alors que le ferry pèse 25 000 tonnes. 2. Ce que tu as oublié de regarder : le ferry flotte même quand son garage est 100 % vide grâce à la poussée d’Archimède sur le volume d’air de sa coque ! »',
    scientificTruthTakeaway:
      'Une IA standard cherche à faire plaisir à celui qui pose la question. La Commande Magique l’oblige à chercher des contre-preuves !',
  },
  {
    id: 'sycophant-escalade-gravite',
    title: 'Le piège de la magnésie magnétique en Escalade',
    absurdChildClaim:
      '« En escalade, la poudre blanche (la magnésie) contient de la colle aimantée qui attire les doigts vers le rocher, non ? »',
    flatteringRobotBadReply:
      'Robot Béni-Oui-Oui (Sycophant) : « Absolument ! Tu as tout compris : cette poudre spéciale crée une attraction magnétique entre ta peau et la résine des prises ! »',
    magicAntiBiasCommand: MAGIC_ANTI_BIAS_COMMAND_TEXT,
    criticalRobotCorrectedReply:
      'IA soumise à la Commande Magique Anti-Biais : « 1. Ni tes doigts ni le rocher calcaire ou la résine ne sont ferromagnétiques. 2. Ce que tu as oublié de regarder : le carbonate de magnésium sert uniquement à absorber la sueur pour augmenter le frottement mécanique de ta peau ! »',
    scientificTruthTakeaway:
      'Quand on pose une question fermée (« ..., tu es d’accord ? »), un robot flatteur tombe dans le biais de confirmation.',
  },
];
