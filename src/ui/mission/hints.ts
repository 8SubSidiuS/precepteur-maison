/**
 * L'échelle d'indices d'une étape. Règle d'or : l'aide ne donne JAMAIS la réponse.
 * On rassemble les indices du moteur (question inversée, nombres simplifiés, analogie, souvenir d'une réussite),
 * du plus doux au plus explicite, en écartant tout indice qui écrit la réponse attendue.
 */

import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { buildInvertedSecHintForStep } from '@/engines/scaffolding-6e/flash-validation-15s';
import type { PrerequisiteTopicId } from '@/engines/scaffolding-6e/invisible-detour-90s';
import { buildOwnStepHints, isHomeworkWithoutKnownSolution } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import {
  answerVariants,
  cleanHint,
  cleanInstruction,
  containsAnswer,
  mentionsVerb,
  normalizeForMatch,
  tokenLabel,
} from './text';

const DECOR_WORDS = /ferry|escalade|baudrier|grimp|bateau|pont du|cordée|passerelle/iu;

export function buildHintLadder(params: {
  mission: SlicedHomeworkMission;
  step: MonoconsigneStep;
  /** Souvenir d'une réussite passée, déjà adressé à l'enfant (peut être vide). */
  memory: string;
}): string[] {
  const { mission, step, memory } = params;

  // Le parent a relu précisément ces aides. Une adaptation locale ne doit pas les remplacer.
  if (mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED' && step.parentReviewedHints) {
    return [...step.parentReviewedHints];
  }

  // Devoir saisi : pas de solution connue, donc pas d'indice « moteur » (les anciens portent des briques à cliquer
  // ou des nombres du devoir du portail). Les indices viennent de l'énoncé : le verbe, les données, une méthode.
  if (mission.aidsSource === 'agent' && step.hintLadder?.length) return step.hintLadder;
  if (isHomeworkWithoutKnownSolution(mission)) {
    const instruction = cleanInstruction(step.planAHighEnergy.instructionLine);
    const verb = step.actionVerbDetected;
    const verbInText = mentionsVerb(instruction, verb);
    const own = buildOwnStepHints({ verb, verbInText, dataTokens: step.extractedDataTokens.map(tokenLabel), isQuestion: /\?\s*$/u.test(instruction) });
    return memory ? [...own, memory] : own;
  }

  const variants = answerVariants([step.planAHighEnergy, step.planBBivouac]);
  const inverted = buildInvertedSecHintForStep({
    instructionLine: step.planAHighEnergy.instructionLine,
    subjectBridgeColor: mission.subjectBridgeColor,
  });

  // Les analogies du moteur sont habillées de ferry et d'escalade : le décor de passion reste réservé aux
  // 3 moments clés (règle 20/80), on ne garde donc que les analogies neutres.
  const analogy = DECOR_WORDS.test(inverted.analogyHint) ? '' : inverted.analogyHint;

  const candidates = [
    inverted.simplifiedQuestion,
    step.planAHighEnergy.secHintInverseQuestion,
    step.planBBivouac.secHintInverseQuestion,
    analogy,
    memory,
  ];

  const seen = new Set<string>();
  const ladder: string[] = [];
  for (const raw of candidates) {
    const text = cleanHint(raw);
    const key = normalizeForMatch(text);
    if (text.length === 0 || seen.has(key) || containsAnswer(text, variants)) continue;
    seen.add(key);
    ladder.push(text);
  }
  if (ladder.length === 0) {
    ladder.push('Relis les mots en gras, puis dis-toi à voix haute ce que tu cherches.');
  }
  return ladder;
}

/** Quel détour de 90 s proposer après deux erreurs (aucun si le sujet n'est pas concerné). */
export function detourTopic(
  mission: SlicedHomeworkMission,
  step: MonoconsigneStep
): PrerequisiteTopicId | null {
  const text = stepTopic(step);
  if (mission.subjectBridgeColor === 'BLEU_FRANCAIS') {
    return /\b(?:groupe sujet|sujet (?:inversé|éloigné|distant|grammatical|du verbe|de la phrase)|accord (?:du )?sujet[ –-]+verbe)(?!\p{L})/u.test(text) ? 'FRENCH_INVERTED_OR_DISTANT_SUBJECT' : null;
  }
  if (mission.subjectBridgeColor !== 'ROUGE_MATHS') return null;
  if (/(?:[×x÷]|multipli\w* par|divis\w* par)\s*10(?:0|00)?\b|chaque .+ coûte 10 €.*prix/u.test(text))
    return 'DECIMAL_CURSOR_SHIFT_X10_100';
  if (/\d[.,]\d/u.test(text) && /enlève|retire|soustra|différence|\d\s*[-−]\s*\d/u.test(text))
    return 'DECIMAL_SUBTRACTION_ZERO_PADDING';
  return null;
}

function stepTopic(step: MonoconsigneStep) {
  return [step.notion, step.planAHighEnergy.instructionLine].join(' ').normalize('NFC').toLocaleLowerCase('fr');
}

/** Exemple indépendant. Ne pas compléter les indices validés du parent ni écrire le mot attendu. */
export function oppositeExample(mission: SlicedHomeworkMission, step: MonoconsigneStep) {
  const topic = stepTopic(step);
  if (mission.subjectBridgeColor !== 'BLEU_FRANCAIS' || step.parentReviewedHints || step.parentAnswerRule ||
      !/antonyme|sens (?:opposé|contraire)|contraire (?:de|du|des)\b/u.test(topic)) return;
  const variants = answerVariants([step.planAHighEnergy, step.planBBivouac]);
  for (const [a,b] of [['ouvrir','fermer'], ['haut','bas']]) {
    const example = '« ' + a + ' » et « ' + b + ' » ont des sens opposés. Et pour ton mot ?';
    if (!topic.includes(a) && !topic.includes(b) && !containsAnswer(example, variants)) return example;
  }
}

/**
 * Le concept reconnu dans l'énoncé, ou `null` s'il n'y en a pas de précis : un devoir saisi qui ne parle ni de
 * fractions ni de relatifs ne doit pas faire remonter un souvenir de périmètre.
 */
export function specificBridgeConceptKey(mission: SlicedHomeworkMission): string | null {
  const statement = mission.rawStatementText.toLowerCase();
  if (mission.subjectBridgeColor === 'BLEU_FRANCAIS') return /ulysse|odyssée/u.test(statement) ? 'comprehension_implicite_odyssee_6e' : null;
  if (mission.subjectBridgeColor === 'JAUNE_HISTOIRE_GEO' || mission.subjectBridgeColor === 'VERT_SVT') {
    return /échelle/u.test(statement) && /carte|distance/u.test(statement) ? 'echelles_carte_geographie_6e' : null;
  }
  if (mission.subjectBridgeColor !== 'ROUGE_MATHS') return null;
  if (statement.includes('fraction') || statement.includes('3/4')) return 'probleme_verbal_fraction_multi_etapes';
  if (statement.includes('relatif') || statement.includes('température') || statement.includes('sous-marin')) {
    return 'nombres_relatifs_repere_6e';
  }
  if (/périmètre|perimetre|grillage|convert/u.test(statement)) return 'perimetre_polygones_conversions_6e';
  return null;
}
