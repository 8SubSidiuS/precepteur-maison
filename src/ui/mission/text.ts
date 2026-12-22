/**
 * Aides de texte pures du Mode Bulle (aucun React) : nettoyage des contenus du moteur
 * pour un enfant, surlignage des verbes et des données, détection des fuites de réponse.
 * Les contenus du moteur contiennent des emojis, des « Étape ① (Mode Bivouac) : » et du jargon
 * interne : tout est nettoyé ici, jamais dans le moteur.
 */

import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { parseReaderText } from '@/engines/french/texte';
import { findAgentFogKeywordSpans } from '@/shared/agent/fog';
import { de, que } from '@/ui/text';

export type StepPlan = MonoconsigneStep['planAHighEnergy'];

const EMOJI = /[\p{Extended_Pictographic}️‍⃣]/gu;

/** Remplace le prénom codé en dur dans un contenu du moteur, avec les bonnes élisions (« d’Inès », « de Karim »). */
export function personalize(text: string, name: string): string {
  return text
    .replace(/(?<![\p{L}])(?:de\s+|d['’])EleveModele(?![\p{L}])/giu, de(name))
    .replace(/(?<![\p{L}])(?:que\s+|qu['’])EleveModele(?![\p{L}])/giu, que(name))
    .replace(/(?<![\p{L}])EleveModele(?![\p{L}])/gu, name);
}

export function capitalize(text: string): string {
  return text.length === 0 ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

export function stripEmoji(text: string): string {
  return text.replace(EMOJI, '').replace(/[ \t]{2,}/g, ' ').trim();
}

/** « Étape ① (Mode Bivouac) : Double de 73 m ? » → « Double de 73 m ? ». */
export function cleanInstruction(line: string): string {
  return capitalize(
    stripEmoji(line)
      .replace(/^[ÉE]tape\s*[①-⑳\d]+\s*(?:\([^)]*\))?\s*:\s*/iu, '')
      .trim()
  );
}

/** Retire l'étiquette interne « Amorçage 15s (Quota 20/80) : » de l'accroche passion. */
export function cleanHook(hook: string): string {
  return capitalize(
    stripEmoji(hook)
      .replace(/^Amor[çc]age[^:]*:\s*/iu, '')
      .trim()
  );
}

/** Retire le préfixe « Sec ! » / « Sec (Relais assuré) : » : le bouton d'aide a son propre nom. */
export function cleanHint(text: string): string {
  return capitalize(
    stripEmoji(text)
      .replace(/^Sec\s*(?:\([^)]*\))?\s*[!:]\s*/iu, '')
      .replace(/`/g, '')
      .trim()
  );
}

/** Texte de retour (emojis et ponctuation de tête retirés). */
export function cleanFeedback(text: string): string {
  return capitalize(
    stripEmoji(text)
      .replace(/`/g, '')
      .replace(/^[\s:–—-]+/u, '')
      .trim()
  );
}

/** « À vue de nez (5s, zéro calcul) : un tour… » → « Un tour… ». */
export function cleanBallparkPrompt(prompt: string): string {
  return capitalize(
    stripEmoji(prompt)
      .replace(/^[ÀA]\s+vue\s+de\s+nez\s*(?:\([^)]*\))?\s*:\s*/iu, '')
      .trim()
  );
}

/** « 48 m (longueur) » → « 48 m ». */
export function tokenLabel(token: string): string {
  return stripEmoji(token).replace(/\s*\([^)]*\)\s*$/u, '').trim();
}

/**
 * F1 sélectionne déjà le plan court. Écran, lecture et sélection utilisent la même
 * consigne entière, y compris les précisions de la dernière phrase.
 */
export function displayedMissionInstruction(line: string, preserveInstruction: boolean): string {
  return preserveInstruction ? line.trim() : cleanInstruction(line);
}

/**
 * Les phrases d'un texte, avec le découpage du Lecteur : un point d'abréviation (« ex. », « p. », « M. », « av. J.-C. ») ne finit
 * pas la phrase (« Fais l'ex. 4 p. 52. Puis… » en fait deux, pas quatre). Les espaces sont ramenées à une seule, comme dans le Lecteur.
 */
export function splitSentences(text: string): string[] {
  const { plain, sentences } = parseReaderText(text);
  return sentences.map((sentence) => plain.slice(sentence.start, sentence.end).trim()).filter(Boolean);
}

/* -------------------------------------------------------------------------- */
/* Détection des fuites de réponse (l'aide ne donne JAMAIS la réponse)         */
/* -------------------------------------------------------------------------- */

export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[«»"“”]/g, ' ')
    .replace(/(\d)[\s  ](?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d)\.(?=\d)/g, '$1,')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Toutes les formes acceptées comme réponse (avec et sans unité). */
export function answerVariants(plans: StepPlan[]): string[] {
  const variants = new Set<string>();
  for (const plan of plans) {
    for (const raw of [plan.expectedUserCompletion, ...plan.acceptableSynonyms]) {
      const value = normalizeForMatch(raw).replace(/[.\s]+$/u, '');
      if (value.length >= 2) variants.add(value);
      const numeric = value.match(/^(\d+(?:,\d+)?)\s*[a-z€%°]*$/u);
      if (numeric && numeric[1].length >= 2) variants.add(numeric[1]);
    }
  }
  return [...variants];
}

/** Vrai si `text` écrit la réponse attendue (nombres entiers sans faux positif sur « 146,0 »). */
export function containsAnswer(text: string, variants: string[]): boolean {
  const haystack = normalizeForMatch(text);
  return variants.some((variant) => {
    const escaped = escapeRegExp(variant);
    const pattern = /\d/.test(variant)
      ? new RegExp(`(?<![\\d,])${escaped}(?!\\d|,\\d)`)
      : new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u');
    return pattern.test(haystack);
  });
}

/** Retire d'un texte les phrases qui écrivent la réponse (ex. explication du Détour). */
export function withoutAnswerSentences(text: string, variants: string[]): string {
  return splitSentences(text)
    .filter((sentence) => !containsAnswer(sentence, variants))
    .join(' ');
}

/* -------------------------------------------------------------------------- */
/* Surlignage : verbes d'action en gras, données en « fluo »                   */
/* -------------------------------------------------------------------------- */

export type SegmentRole = 'plain' | 'verb' | 'data';

export interface Segment {
  text: string;
  role: SegmentRole;
  start: number;
  end: number;
}

function dataPatterns(token: string): string[] {
  const base = tokenLabel(token);
  const patterns = new Set<string>();
  if (base.length >= 2) patterns.add(base);
  const head = base.match(/^\d[\d\s.,]*(?:\s?(?:€|%|\p{L}{1,4}(?![\p{L}])))?/u);
  if (head && head[0].trim().length >= 1) patterns.add(head[0].trim());
  return [...patterns].sort((a, b) => b.length - a.length);
}

interface Range {
  start: number;
  end: number;
  role: Exclude<SegmentRole, 'plain'>;
}

/** Découpe `text` en segments (verbes / données / texte) et liste les données retrouvées dans le texte. */
export function buildSegments(
  text: string,
  verbs: string[],
  dataTokens: string[],
  preserveData = false,
): { segments: Segment[]; located: Set<string> } {
  const ranges: Range[] = [];
  const located = new Set<string>();

  for (const verb of new Set(verbs.map((v) => v.trim()).filter(Boolean))) {
    const re = new RegExp(`(?<![\\p{L}])${escapeRegExp(verb)}(?![\\p{L}])`, 'giu');
    for (const match of text.matchAll(re)) {
      ranges.push({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length, role: 'verb' });
    }
  }

  for (const token of dataTokens) {
    if (preserveData) {
      // Même repérage des expressions entières que pour les leçons, tableaux compris.
      // Le filtre exact conserve en plus la casse et les accents de la donnée relue.
      const expected = token.trim().normalize('NFC');
      for (const span of findAgentFogKeywordSpans(text, [token], true)) {
        if (text.slice(span.start, span.end).normalize('NFC') !== expected) continue;
        ranges.push({ ...span, role: 'data' });
        located.add(token);
      }
      continue;
    }
    for (const pattern of dataPatterns(token)) {
      const re = new RegExp(`(?<![\\p{N}])${escapeRegExp(pattern)}(?![\\p{L}\\p{N}])`, 'giu');
      let found = false;
      for (const match of text.matchAll(re)) {
        found = true;
        ranges.push({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length, role: 'data' });
      }
      if (found) {
        located.add(token);
        break;
      }
    }
  }

  ranges.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const kept: Range[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor) continue;
    kept.push(range);
    cursor = range.end;
  }

  const segments: Segment[] = [];
  let at = 0;
  for (const range of kept) {
    if (range.start > at) {
      segments.push({ text: text.slice(at, range.start), role: 'plain', start: at, end: range.start });
    }
    segments.push({ text: text.slice(range.start, range.end), role: range.role, start: range.start, end: range.end });
    at = range.end;
  }
  if (at < text.length) {
    segments.push({ text: text.slice(at), role: 'plain', start: at, end: text.length });
  }
  return { segments, located };
}

/* -------------------------------------------------------------------------- */
/* Divers                                                                      */
/* -------------------------------------------------------------------------- */

/** Mélange déterministe (la bonne étiquette n'est pas toujours la première, et ne bouge pas à chaque rendu). */
export function stableShuffle<T>(items: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  const next = () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Index de la première étape pas encore faite (reprise là où l'enfant s'était arrêté). */
export function firstIncompleteStepIndex(
  mission: SlicedHomeworkMission,
  completed: Record<number, string> | undefined
): number {
  const index = mission.steps.findIndex((step) => !completed?.[step.stepNumber]);
  return index === -1 ? mission.steps.length - 1 : index;
}

/** Une trouvaille épinglée : « Périmètre : (48 + 25) × 2 = **146 m** ». */
export function parseFinding(line: string): { label: string; value: string | null } {
  const bare = line.replace(/^\s*\d+\s*[).]\s*/u, '').trim();
  const equals = bare.lastIndexOf('=');
  if (equals === -1) return { label: bare.replace(/\.$/u, ''), value: null };
  return {
    label: bare.slice(0, equals).trim(),
    value: bare.slice(equals + 1).replace(/\.\s.*$/u, '').replace(/\.$/u, '').trim(),
  };
}

/** Unité attendue (« 146 m » → « m »), pour le schéma F2 sans donner le nombre. */
export function expectedUnit(expected: string): string {
  const match = expected.trim().match(/[\p{L}€%°]+\.?»?$/u);
  return match && /\d/.test(expected) ? match[0].replace(/[.»]/gu, '') : '';
}

const BREAK_TEXTS: Record<string, string> = {
  'break-balance-climb':
    'Lève-toi, loin de l’écran. Tiens 20 secondes en équilibre sur un pied, puis 20 secondes sur l’autre, en regardant un point au loin. Termine en secouant tes mains.',
  'break-captain-bridge':
    'Lève-toi et fais 10 grands pas dans ta chambre en roulant les épaules vers l’arrière. Bois une gorgée d’eau et respire profondément trois fois.',
};

/** Pause mouvement reformulée en neutre (pas de décor de passion hors des 3 moments clés). */
export function neutralBreakInstruction(proposal: { id: string; instruction: string }): string {
  return BREAK_TEXTS[proposal.id] ?? stripEmoji(proposal.instruction);
}

export { hasChoiceHole } from '@/engines/scaffolding-6e/monoconsigne-slicer';

/** Les deux options d'un trou « [A / B ?] » ; `null` si le trou n'est pas binaire. */
export function parseChoiceHole(value: string): { match: string; options: [string, string] } | null {
  const binary = value.match(/\[\s*([^\]/]+?)\s*\/\s*([^\]?]+?)\s*\?\s*\]/u);
  if (!binary) return null;
  return { match: binary[0], options: [binary[1], binary[2]] };
}

/* -------------------------------------------------------------------------- */
/* Devoir saisi : la réponse est celle de l'enfant                              */
/* -------------------------------------------------------------------------- */

/**
 * La phrase que « Mes idées en vrac » range, pour un devoir saisi : on y retire les débuts et fins que le rangeur invente
 * (« On observe dans cet exercice que », « Calcul : », « = ... ») et on rend sa fraction à l'enfant (« 19/12 », pas « 19 ÷ 12 »).
 * Ce qui est posé dans la réponse, ce sont SES mots.
 */
export function ownPosedSentence(sentence: string, rawIdea: string): string {
  let text = sentence
    .trim()
    // « que il » (anciens devoirs enregistrés) comme « qu’il » : le pronom de l'enfant reste, seul le préfixe part.
    .replace(/^(?:On observe dans cet exercice qu(?:e\s+|[’']\s*)|Calcul\s*:\s*)/iu, '')
    // Le rangeur laisse « = ... » quand l'enfant n'a pas dit de résultat : ce trou n'est pas sa réponse.
    .replace(/\s*=\s*(?:\.{3}|…)\s*\.?\s*$/u, '');
  if (/\d\s*\/\s*\d/u.test(rawIdea)) text = text.replace(/(\d)\s*÷\s*(\d)/gu, '$1/$2');
  return capitalize(text.trim());
}

/** Le verbe de consigne est écrit dans la phrase (sinon c'est un verbe par défaut, comme « Réponds »). */
export function mentionsVerb(text: string, verb: string): boolean {
  return new RegExp(`(?<![\\p{L}])${escapeRegExp(verb)}(?![\\p{L}])`, 'iu').test(text);
}

/** La ligne du cahier d'un devoir saisi : la réponse de l'enfant, nettoyée. Rien d'autre n'y est écrit. */
export function buildOwnNotebookLine(stepNumber: number, answer: string, preserveNotation = false): string {
  const clean = answer.replace(/\s+/gu, ' ').trim();
  // Une ponctuation finale peut être une notation mathématique (5!) dans une réponse importée.
  if (preserveNotation) return `${stepNumber}) ${clean}${/[.!?]$/u.test(clean) ? '' : '.'}`;
  return `${stepNumber}) ${clean.replace(/[.!?]+$/u, '').trim()}.`;
}

/**
 * Les étiquettes d'un devoir saisi : seulement des morceaux de l'énoncé (nombres, unités, mots-clés) à insérer
 * dans la réponse. Les devoirs enregistrés avant la correction portent encore « Valider l'étape » ou
 * « Car les données montrent que… » : ces textes de commande ne sont jamais montrés.
 */
export function dataBricksOf(bricks: string[], statement: string): string[] {
  const haystack = normalizeForMatch(statement);
  const unique = [...new Set(bricks.map((brick) => brick.trim()).filter(Boolean))];
  return unique.filter((brick) => haystack.includes(normalizeForMatch(brick)));
}

/** La ligne du cahier : « 1) Périmètre du terrain = (48 + 25) × 2 = 73 × 2 = 146 m. » */
export function buildNotebookLine(step: MonoconsigneStep, plan: StepPlan, userRaw: string): string {
  const user = userRaw.replace(/\(Choisis\s*:[^)]*\)/giu, '').trim();
  if (!user) return step.completedLineForNotebook;
  const prefix = `${step.stepNumber}) `;
  const singlePeriod = (value: string) => `${value.replace(/[.!?]+$/u, '').trim()}.`;
  const normalize = (value: string) => value.replace(/[\u2018\u2019\u02BC]/gu, "'").toLowerCase();
  const starter = plan.preFilledStarter.trim();
  const alreadyComplete =
    (starter.length > 0 && normalize(user).startsWith(normalize(starter).slice(0, 10))) ||
    user.includes('=') ||
    user.length >= 24;
  const base = alreadyComplete ? user : `${plan.preFilledStarter}${user}`;
  return singlePeriod(/^\d+\s*[).]/u.test(base) ? base : `${prefix}${base}`);
}
