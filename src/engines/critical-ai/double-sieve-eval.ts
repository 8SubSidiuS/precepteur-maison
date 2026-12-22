/**
 * Repère des mots et des calculs dans la réponse pour guider sa comparaison à un exemple du cours.
 * Les champs historiques de score et de durée sont conservés dans le format des archives.
 */

import { parseExpression } from '../numbers/expression';
import { correctTypos } from '../scaffolding-6e/reponse-libre';

import { TAMIS_A_RETOURS } from './double-sieve-textes';
export { TAMIS_A_RETOURS } from './double-sieve-textes';

export interface DivergentNuggetEntry {
  id: string;
  subject: 'Maths' | 'Français' | 'Histoire-Géo' | 'SVT' | 'Physique-Logique';
  exercisePromptSummary: string;
  childRawDivergentIdea: string;
  tamisAValidationFr: string;
  tamisBCollegeCodeTranslationFr: string;
  divergentOriginalityScorePct: number;
  ideationLatencyMs: number;
  writtenTranscriptionDurationMs: number;
  velocityRatioIdeationVsWriting: number;
  capturedAtIso: string;
}

export interface DoubleSieveEvaluationInput {
  subject: DivergentNuggetEntry['subject'];
  exercisePromptSummary: string;
  childRawAnswer: string;
  /** Exemple du cours que l’enfant peut comparer à sa formulation. */
  referenceFr?: string;
  expectedCoreConceptKeywords: string[];
  expectedCollegeFormKeywords: string[];
  ideationLatencyMs: number;
  writtenTranscriptionDurationMs: number;
}

export interface DoubleSieveEvaluationResult {
  tamisAIntrinsicValid: boolean;
  tamisAConfidenceBoostFr: string;
  tamisBCollegeFormComplete: boolean;
  tamisBTranslationBridgeFr: string;
  isDivergentNugget: boolean;
  divergentOriginalityScorePct: number;
  velocityRatioIdeationVsWriting: number;
  parentModule6DiagnosticFr: string;
  nuggetRecord: DivergentNuggetEntry;
}

/**
 * Catalogue initial de Pépites Divergentes de l’enfant (Tome 4 §4.1 & §4.3)
 */


/**
 * Des mots qui disent la même chose que le mot-clé d'un écran : le Studio écrit « soustrai » (soustraire), l'enfant dit « j'enlève », « je retire », « j'ôte ».
 * Chaque groupe commence par les débuts de mots (sans accents) ; un mot-clé qui commence par l'un d'eux accepte tout le groupe.
 */
const SYNONYM_GROUPS: string[][] = [
  ['soustrai', 'enlev', 'retir', 'ote$', 'otes$', 'supprim', 'diminu'],
  ['additionn', 'ajout', 'somme$'],
  ['perimetre', 'contour', 'tour', 'cotes$'],
  ['portail', 'porte$', 'portes$', 'ouverture'],
  ['multipli', 'fois$', 'produit$'],
  ['poussee', 'pousse$', 'pousser$', 'poussent$', 'poussant$'],
  ['creux', 'creuse$', 'creuses$'],
  ['ballast', 'lest$'],
  ['gravite', 'centre de gravite'],
  ['ruse', 'rusee', 'malin$', 'maligne$', 'astuc', 'trompe$', 'trompee$', 'tromper$', 'trompent$', 'fute$', 'futee$', 'duper$', 'dupe$', 'berne$', 'ingenieu', 'intelligen', 'malicieu'],
  ['secourir', 'secour', 'aider$', 'aide$', 'au secours'],
  ['piege', 'pieger$', 'trompe$', 'tromper$'],
  ['cyclope', 'polypheme', 'geant$'],
];

/** Des mots trop courants pour prouver une idée à eux seuls : « de l'eau », « de l'air », « le tour » se trouvent aussi dans des réponses fausses. */
const WEAK_MARKERS = new Set(['eau', 'air', 'tour']);

/**
 * Les résultats des calculs écrits dans la réponse : « (48 + 25) × 2 − 3,5 » vaut 142,5. L'enfant qui écrit son calcul dit la même chose que celui qui écrit le résultat.
 */
function evaluatedResults(answer: string): string[] {
  const results: string[] = [];
  for (const candidate of answer.matchAll(/[\d(][\d\s.,+\-−–×x*÷:/()]*[\d)]/gu)) {
    const text = candidate[0].trim();
    if (!/[+\-−–×x*÷:/]/u.test(text.replace(/^[-−–]/u, ''))) continue;
    const parsed = parseExpression(text);
    if (parsed.ok) results.push(parsed.text);
  }
  return results;
}

const foldText = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

/**
 * Un exercice qui demande une soustraction (le Studio écrit « soustrai » dans ses mots-clés, comme « grillage sauf un portail de 3,5 m ») : dire qu'on AJOUTE la partie
 * à retirer (« j'ajoute le portail », « + 3,5 ») sans jamais parler de la retirer dit le contraire de la réponse, même si le périmètre est bien cité.
 */
function claimsToAddWhatMustBeRemoved(textNfd: string, input: DoubleSieveEvaluationInput): boolean {
  const subtractionStems = SYNONYM_GROUPS[0].map((stem) => stem.replace(/\$$/, ''));
  const keywords = input.expectedCoreConceptKeywords.map(foldText);
  if (!keywords.some((k) => k.startsWith('soustrai'))) return false;
  // Il retire quelque chose : « j'enlève », « moins 3,5 », « − 3,5 ».
  if (new RegExp(`(?<![a-z])(?:${[...subtractionStems, 'moins'].join('|')})|[-−–]\\s*\\d`, 'u').test(textNfd)) return false;
  const objects = new Set<string>();
  for (const keyword of keywords) {
    if (/\d/.test(keyword) || SYNONYM_GROUPS.slice(0, 4).some((g) => g.some((stem) => keyword.startsWith(stem.replace(/\$$/, ''))) && !g.includes('portail'))) continue;
    const group = SYNONYM_GROUPS.find((g) => g.includes(keyword));
    for (const word of group ?? [keyword]) objects.add(word.replace(/\$$/, ''));
  }
  for (const found of foldText(input.exercisePromptSummary).matchAll(/(?:sauf|sans|hors)[^.\d]{0,30}(\d+(?:[.,]\d+)?)/gu)) objects.add(found[1]);
  if (objects.size === 0) return false;
  const escaped = [...objects].map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`(?:ajout\\w*|\\bplus\\b|\\+)\\s*(?:(?:le|la|l'|du|de la|un|une)\\s*)?(?:${escaped})`, 'u').test(textNfd);
}

const METAPHORICAL_SPARK_MARKERS = [
  'radar',
  'camouflage',
  'ferry',
  'bateau',
  'cale',
  'pont',
  'escalade',
  'corde',
  'prise',
  'mousqueton',
  'baudrier',
  'bug',
  'trou d',
];

const CAUSAL_ACTION_MECHANISM_MARKERS = [
  'empêche',
  'croient',
  'viennent pas',
  'venir',
  'pousse',
  'coupe',
  'enlève',
  'retire',
  'équilibre',
  'flotte',
  'divise',
  'multiplie',
  'soustrait',
  'additionne',
  '=',
];

const ABANDONMENT_OR_OFF_TOPIC_PATTERNS = [
  /je\s+ne\s+sais\s+pas/iu,
  /j['’]?sais\s+pas/iu,
  /je\s+(?:ne\s+)?comprends?\s+(?:rien|pas)/iu,
  /j['’]?y\s+arrive\s+pas/iu,
  /aucune\s+id[ée]e/iu,
  /au\s+hasard/iu,
  /n['’]?importe\s+quoi/iu,
  /je\s+pr[ée]f[èe]re\s+faire/iu,
];

/** Empreinte courte et stable d'un texte (FNV-1a 32 bits, en base 36) : sert à distinguer deux pépites qui commencent pareil. */
function fingerprintOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function evaluateWithDoubleSieve(
  input: DoubleSieveEvaluationInput
): DoubleSieveEvaluationResult {
  const normalizeAccents = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  const normalized = input.childRawAnswer.toLowerCase().trim();
  // Le calcul écrit vaut son résultat : « (48 + 25) × 2 − 3,5 » dit 142,5.
  const calculations = evaluatedResults(input.childRawAnswer);
  const normalizedNfd = normalizeAccents(input.childRawAnswer);
  // Un enfant fatigué écrit « creu », « ballas », « perimetr », « dair » : les mots-clés de l'écran se retrouvent à une faute de frappe près, comme au brouillard des leçons.
  const keywordWords = [...input.expectedCoreConceptKeywords, ...input.expectedCollegeFormKeywords].flatMap((keyword) => normalizeAccents(keyword).split(/[^a-z]+/u));
  const typoFixedNfd = correctTypos(input.childRawAnswer, keywordWords, { finalLetterSlip: true });
  const searchableNfd = calculations.length > 0 ? `${typoFixedNfd} ${calculations.join(' ')}` : typoFixedNfd;

  const isNominallyNegatedAt = (
    textNfd: string,
    matchIdx: number,
    matchLen: number
  ): boolean => {
    const prefix = textNfd.slice(Math.max(0, matchIdx - 38), matchIdx);
    const suffix = textNfd.slice(matchIdx + matchLen, matchIdx + matchLen + 36);
    const isPrefixNegated =
      /(?:^|[^a-z0-9])(?:(?:n\s*['’]?\s*est\s+|n\s*['’]?\s*y\s+a\s+|ne\s+fait\s+|ne\s+[a-z0-9]+\s+|n\s*['’]\s*[a-z0-9]+\s+)pas(?:\s+(?:un|une|de|d|du|des|le|la|les|l))?|pas\s+(?:un|une|de|d|du|des|le|la|les)\b|sans|jamais|aucun|aucune|ni(?:\s+(?:un|une|de|d|le|la))?)(?:\s+[a-z0-9'’]+){0,2}['’\s]*$/i.test(
        prefix
      );
    // « la poussée n'existe pas », « l'eau ne sert à rien », « ce n'est pas ça » nient le mot qui précède ; « les autres cyclopes ne viennent pas le secourir » dit au
    // contraire ce que fait le cyclope : un verbe de mouvement ou d'action nié ne nie pas son sujet.
    const isSuffixNegated =
      /^\s*(?:(?:ne\s+|n\s*['’]\s*)(?:est|existe|existent|sert|servent|compte|comptent|joue|jouent|marche|marchent|change|changent|pese|pesent|a|ont|fait|font|vaut|valent)\s+(?:pas|jamais|plus|rien|aucun|aucune)|pas)\b/i.test(
        suffix
      );
    return isPrefixNegated || isSuffixNegated;
  };

  /** `variant` finit par « $ » quand seul le mot entier compte (« porte$ » n'est pas « portera »). */
  const matchesOneMarker = (textNfd: string, variant: string): boolean => {
    const wholeWord = variant.endsWith('$');
    const mNfd = wholeWord ? variant.slice(0, -1) : variant;
    if (!mNfd) return false;
    const escaped = mNfd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rightBoundary =
      wholeWord || (mNfd.length <= 4 && /^[a-z0-9]+$/.test(mNfd)) || /\d$/.test(mNfd)
        ? '(?![a-z0-9]|[.,]\\d)'
        : '';
    const regex = /^[a-z0-9]/.test(mNfd)
      ? new RegExp(`(?<![a-z0-9]|\\d[.,])${escaped}${rightBoundary}`, 'gi')
      : new RegExp(`${escaped}${rightBoundary}`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(textNfd)) !== null) {
      // Un début de mot (« enlev ») s'étend jusqu'à la fin du mot écrit (« enlève ») : la négation (« n'enlève pas ») se lit après le mot entier.
      const wordEnd = rightBoundary === '' && /[a-z]$/.test(mNfd) ? (/^[a-z]*/.exec(textNfd.slice(match.index + match[0].length))?.[0].length ?? 0) : 0;
      if (!isNominallyNegatedAt(textNfd, match.index, match[0].length + wordEnd)) {
        return true;
      }
    }
    return false;
  };

  /** Le mot-clé de l'écran, ses accords (« creux » → « creuse ») et les mots qui disent la même chose (« soustrai » → « enlève », « retire »). */
  const markerVariants = (marker: string): string[] => {
    const mNfd = normalizeAccents(marker);
    const variants = new Set([mNfd]);
    if (mNfd.endsWith('eau')) variants.add(`${mNfd}x`);
    const group = SYNONYM_GROUPS.find((g) => g.some((stem) => mNfd === stem || (mNfd.length >= 5 && mNfd.startsWith(stem))));
    if (group) for (const stem of group) variants.add(stem);
    return [...variants];
  };

  const matchesMarkerAccentsSafe = (textNfd: string, marker: string): boolean =>
    markerVariants(marker).some((variant) => matchesOneMarker(textNfd, variant));

  /** `strong` : un mot qui prouve l'idée ; `weak` : « eau », « air », « tour », qui se trouvent aussi dans des réponses fausses ; `null` : absent. */
  const markerStrength = (textNfd: string, marker: string): 'strong' | 'weak' | null => {
    let found: 'strong' | 'weak' | null = null;
    for (const variant of markerVariants(marker)) {
      if (!matchesOneMarker(textNfd, variant)) continue;
      if (!WEAK_MARKERS.has(variant.replace(/\$$/, ''))) return 'strong';
      found = 'weak';
    }
    return found;
  };

  const isAbandonmentOrRefusal = ABANDONMENT_OR_OFF_TOPIC_PATTERNS.some((rx) =>
    rx.test(normalized)
  );

  const coreStrengths = input.expectedCoreConceptKeywords.map((kw) => ({ kw, strength: markerStrength(searchableNfd, kw) }));
  const matchedCoreConcepts = coreStrengths.filter((m) => m.strength !== null).map((m) => m.kw);
  const strongCoreConcepts = coreStrengths.filter((m) => m.strength === 'strong');
  const matchedCollegeForm = input.expectedCollegeFormKeywords.filter((kw) => markerStrength(searchableNfd, kw) === 'strong');
  const matchedMetaphors = METAPHORICAL_SPARK_MARKERS.filter((m) =>
    matchesMarkerAccentsSafe(normalizedNfd, m)
  );
  const matchedActionMechanism = CAUSAL_ACTION_MECHANISM_MARKERS.filter((c) =>
    matchesMarkerAccentsSafe(normalizedNfd, c)
  );

  // Zéro Sycophancy (Audit CRITIQUE-1 & Passe 23) : une réponse n'est intrinsèquement valide au Tamis A
  // que si elle n'est pas un abandon ET qu'elle mobilise soit au moins un concept-clé du sujet,
  // soit une analogie couplée à un véritable mécanisme d'action physique/logique (et non un simple "parce que"/"quand").
  // Un mot trop courant (« eau », « air », « tour ») ne prouve l'idée qu'avec un autre mot-clé ou un mécanisme (« l'eau pousse le bateau », « je fais le tour et je retire »).
  const hasMechanism = matchedActionMechanism.length > 0;
  const addsTheRemovedPart = claimsToAddWhatMustBeRemoved(searchableNfd, input);
  const tamisAIntrinsicValid =
    !isAbandonmentOrRefusal &&
    !addsTheRemovedPart &&
    (strongCoreConcepts.length > 0 ||
      matchedCollegeForm.length > 0 ||
      (matchedCoreConcepts.length > 0 && (matchedCoreConcepts.length >= 2 || hasMechanism)) ||
      (matchedMetaphors.length > 0 && hasMechanism));

  const tamisBCollegeFormComplete =
    tamisAIntrinsicValid &&
    input.expectedCollegeFormKeywords.length > 0 &&
    matchedCollegeForm.length >= Math.ceil(input.expectedCollegeFormKeywords.length * 0.6);

  const rawIdeationMs = Number.isFinite(input.ideationLatencyMs)
    ? input.ideationLatencyMs
    : 400;
  const rawWritingMs = Number.isFinite(input.writtenTranscriptionDurationMs)
    ? input.writtenTranscriptionDurationMs
    : rawIdeationMs;
  const safeIdeationMs = Math.max(400, rawIdeationMs);
  const safeWritingMs = Math.max(safeIdeationMs, rawWritingMs);
  const velocityRatioIdeationVsWriting = Number((safeWritingMs / safeIdeationMs).toFixed(2));

  const isDivergentNugget =
    tamisAIntrinsicValid && (matchedMetaphors.length > 0 || !tamisBCollegeFormComplete);

  // L'originalité ne dépend que de ce que l'enfant a écrit : la vitesse à laquelle il a tapé (l'écart idéation / écriture,
  // rendu à part) ne la fait pas monter, sinon deux idées identiques n'auraient pas la même « originalité ».
  const divergentOriginalityScorePct = !tamisAIntrinsicValid
    ? 0
    : Math.min(99, Math.max(58, 65 + matchedMetaphors.length * 12 + matchedCoreConcepts.length * 6));

  const tamisAConfidenceBoostFr = tamisAIntrinsicValid ? TAMIS_A_RETOURS.repere : TAMIS_A_RETOURS.aComparer;
  const tamisBTranslationBridgeFr = input.referenceFr ?? (
    input.expectedCollegeFormKeywords.length > 0
      ? `Mots du cours à essayer dans ta formulation : ${input.expectedCollegeFormKeywords.join(', ')}.`
      : 'Relis la question et choisis un mot pour préciser ton idée.'
  );
  // La lecture, les pauses et la dictée peuvent toutes contribuer à ces délais.
  const parentModule6DiagnosticFr = 'Les délais enregistrés vont de l’ouverture à la première saisie, puis de la première saisie à la comparaison.';

  const deterministicSlug =
    normalizedNfd
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'draft';
  // Les 28 premiers caractères ne suffisent pas : « Je pense que c'est parce que… » ouvre souvent deux idées différentes,
  // et le coffre remplace une pépite qui a le même identifiant. L'empreinte de la question et de la réponse entière les sépare.
  const fingerprint = fingerprintOf(`${input.subject}|${input.exercisePromptSummary}|${normalizedNfd}`);

  const nuggetRecord: DivergentNuggetEntry = {
    id: `nugget-${deterministicSlug}-${fingerprint}`,
    subject: input.subject,
    exercisePromptSummary: input.exercisePromptSummary,
    childRawDivergentIdea: input.childRawAnswer,
    tamisAValidationFr: tamisAConfidenceBoostFr,
    tamisBCollegeCodeTranslationFr: tamisBTranslationBridgeFr,
    divergentOriginalityScorePct,
    ideationLatencyMs: safeIdeationMs,
    writtenTranscriptionDurationMs: safeWritingMs,
    velocityRatioIdeationVsWriting,
    capturedAtIso: '2026-10-16T08:00:00.000Z',
  };

  return {
    tamisAIntrinsicValid,
    tamisAConfidenceBoostFr,
    tamisBCollegeFormComplete,
    tamisBTranslationBridgeFr,
    isDivergentNugget,
    divergentOriginalityScorePct,
    velocityRatioIdeationVsWriting,
    parentModule6DiagnosticFr,
    nuggetRecord,
  };
}
