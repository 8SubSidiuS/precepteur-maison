/**
 * Dérivations pures du Défi Flash : à partir des données du moteur (question, options, mots-clés),
 * on prépare ce que les trois formats montrent à l'enfant. Rien ne dépend du DOM ni du store.
 */

import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { FlashValidation15sItem } from '@/engines/scaffolding-6e/flash-validation-15s';
import { cleanFlashPrompt, cleanOption, foldText, stripLeadingSymbols } from '../text';

export type FlashFormat = 'miroir' | 'piege' | 'secret';

export function resolveFlashFormat(
  mission: Pick<SlicedHomeworkMission, 'flashValidation15s'>,
  challenge: Pick<FlashValidation15sItem, 'format'>
): FlashFormat {
  switch (mission.flashValidation15s.format) {
    case 'MIROIR_INVERSE':
      return 'miroir';
    case 'SECRET_D_OUVREUSE':
      return 'secret';
    case 'PIEGE_DU_PRECEPTEUR':
      return 'piege';
    default:
      return challenge.format === 'FORMAT_1_INVERTED_MIRROR'
        ? 'miroir'
        : challenge.format === 'FORMAT_3_OPENER_SECRET_ORAL'
          ? 'secret'
          : 'piege';
  }
}

export const FORMAT_META: Record<FlashFormat, { name: string; tagline: string }> = {
  miroir: { name: 'Et si ça changeait ?', tagline: 'On change un détail : que se passe-t-il ?' },
  piege: { name: 'Cherche l’erreur', tagline: 'Touche l’endroit exact où elle se cache.' },
  secret: { name: 'Les 2 mots-clés', tagline: 'Choisis les 2 mots essentiels à retenir.' },
};

// ---------------------------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------------------------

export interface FlashOptionView {
  id: string;
  text: string;
  /** Comment l'option se résume en icône (Miroir inversé) : plus / moins / pareil. */
  trend: 'up' | 'down' | 'same' | null;
  isCorrect: boolean;
}

function trendOf(symbol: string, text: string): FlashOptionView['trend'] {
  if (/📈|⬆|↗/u.test(symbol) || /^(augmenter|monter|plus grand)/iu.test(text)) return 'up';
  if (/📉|⬇|↘/u.test(symbol) || /^(baisser|diminuer|descendre|plus petit)/iu.test(text)) return 'down';
  if (/🟰|⚖|=/u.test(symbol) || /^(rester|identique|pareil)/iu.test(text)) return 'same';
  return null;
}

export function toOptionViews(challenge: Pick<FlashValidation15sItem, 'options'>): FlashOptionView[] {
  return challenge.options.map((option) => {
    const cleaned = cleanOption(option.label);
    return {
      id: option.id,
      text: cleaned.text,
      trend: trendOf(cleaned.symbol, cleaned.text),
      isCorrect: option.isCorrect,
    };
  });
}

export function cleanedPrompt(challenge: Pick<FlashValidation15sItem, 'questionPrompt'>): string {
  return cleanFlashPrompt(challenge.questionPrompt);
}

// ---------------------------------------------------------------------------------------------
// Piège du Précepteur : une phrase découpée en segments cliquables
// ---------------------------------------------------------------------------------------------

export interface TrapSegment {
  id: string;
  text: string;
  /** Vrai si l'erreur se cache ici (jamais montré à l'écran avant la réponse). */
  isSpot: boolean;
}

export interface TrapSentence {
  /** Ce qui précède la phrase citée (« Un élève a écrit : »). */
  intro: string;
  segments: TrapSegment[];
}

/** Zones d'erreur retenues à la main pour les défis du catalogue (l'erreur est un mélange d'unités). */
const CURATED_SPOTS: Record<string, string[]> = {
  'flash-conv-piege': ['4,5 km', '+', '200 m'],
};

const UNIT_TOKEN = /^(?:km|hm|dam|m|dm|cm|mm|kg|hg|g|mg|t|l|dl|cl|ml|h|min|s|€|%|°c|km²|m²|cm²|m³)$/iu;
const NUMBER_TOKEN = /^[-+−]?\d[\d.,]*$/u;

/** Découpe une phrase en segments : un nombre et son unité restent ensemble (« 4,5 km »). */
export function splitIntoTrapSegments(sentence: string): string[] {
  const words = sentence.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const next = words[i + 1];
    if (NUMBER_TOKEN.test(word) && next && UNIT_TOKEN.test(next) && !/^[+\-−×÷=]$/u.test(next)) {
      out.push(`${word} ${next}`);
      i += 1;
    } else {
      out.push(word);
    }
  }
  return out;
}

function compact(text: string): string {
  return foldText(text).replace(/\s+/g, '');
}

export function buildTrapSentence(
  challenge: Pick<FlashValidation15sItem, 'id' | 'questionPrompt' | 'options'>
): TrapSentence | null {
  const prompt = cleanFlashPrompt(challenge.questionPrompt);
  const quote = prompt.match(/^(.*?)«\s*([^»]+?)\s*»/su);
  if (!quote) return null;

  const intro = stripLeadingSymbols(quote[1]).trim();
  const parts = splitIntoTrapSegments(quote[2]);
  if (parts.length < 3) return null;

  const correct = challenge.options.find((o) => o.isCorrect);
  const wrong = challenge.options.filter((o) => !o.isCorrect);
  const correctText = compact(cleanOption(correct?.label ?? '').text);
  const wrongTexts = wrong.map((o) => compact(cleanOption(o.label).text));
  const curated = CURATED_SPOTS[challenge.id]?.map(compact);

  const segments: TrapSegment[] = parts.map((text, index) => {
    const key = compact(text);
    const auto =
      key.length >= 2 && correctText.includes(key) && !wrongTexts.some((label) => label.includes(key));
    const isSpot = curated ? curated.includes(key) : auto;
    return { id: `seg-${index}`, text, isSpot };
  });

  return segments.some((s) => s.isSpot) ? { intro, segments } : null;
}

// ---------------------------------------------------------------------------------------------
// Secret d'ouvreuse : 2 mots-clés à choisir parmi quelques mots
// ---------------------------------------------------------------------------------------------

export interface KeywordChip {
  id: string;
  /** Le mot affiché. */
  text: string;
  /** Le mot-clé attendu qu'il représente : c'est lui qu'on « dit » au moteur (jamais « moutons » pour « mouton »). */
  spoken: string;
  isKeyword: boolean;
}

const STOPWORDS = new Set([
  'avec', 'bien', 'dans', 'pour', 'sans', 'plus', 'tout', 'tous', 'tres', 'faire', 'etre', 'avoir',
  'cette', 'elle', 'sont', 'mais', 'comme', 'donc', 'leur', 'leurs', 'sous', 'vers', 'chez', 'entre',
  'car', 'que', 'qui', 'une', 'des', 'les', 'aux', 'par', 'sur', 'son', 'ses', 'est', 'pas', 'fort',
  'forte', 'fortes', 'forts', 'meme', 'juste', 'brute', 'brut', 'plusieurs', 'chaque', 'quand',
]);

function words(text: string): string[] {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) ?? []).map((w) => w.replace(/^[’'-]+|[’'-]+$/g, ''));
}

/** Petit hachage stable : mélange l'ordre des mots sans `Math.random` (pas d'écart serveur / client). */
function stableHash(text: string): number {
  let hash = 7;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 9973;
  return hash;
}

/**
 * Prépare les mots à choisir : les mots-clés attendus (lus dans la bonne réponse) mélangés
 * à quelques mots tirés des mauvaises réponses. `null` si on ne peut pas faire un choix honnête
 * (le format retombe alors sur les cartes-réponses).
 */
export function buildKeywordChips(
  challenge: Pick<FlashValidation15sItem, 'id' | 'options' | 'expectedOralKeywords' | 'questionPrompt'>,
  maxChips: number
): KeywordChip[] | null {
  const total = Math.min(5, Math.max(3, maxChips));
  const expected = challenge.expectedOralKeywords
    .map((raw) => ({ raw, folded: foldText(raw) }))
    .filter((k) => k.folded.length >= 3);
  const keywordsFolded = expected.map((k) => k.folded);
  const correctLabel = challenge.options.find((o) => o.isCorrect)?.label ?? '';
  const correctFolded = new Set(words(cleanOption(correctLabel).text).map(foldText));

  // « Ulysse » et « Personne » gardent leur majuscule ; un mot qui ouvre seulement la phrase la perd.
  const names = new Set([challenge.questionPrompt, ...challenge.options.map((o) => cleanOption(o.label).text)]
    .flatMap((text) => [...text.matchAll(/(?<=[\p{L}\p{N},;:]\s|[’'(]|«\s)\p{Lu}[\p{L}’-]*\p{Ll}/gu)].map(([name]) => foldText(name))));
  const shown = (word: string) => (names.has(foldText(word)) ? word : word.toLowerCase());

  const seen = new Set<string>();
  const keywordWords: Array<{ text: string; spoken: string }> = [];
  for (const word of words(cleanOption(correctLabel).text)) {
    const folded = foldText(word);
    if (folded.length < 4 || STOPWORDS.has(folded) || seen.has(folded)) continue;
    const match = expected.find((k) => folded.startsWith(k.folded) || k.folded.startsWith(folded));
    if (match) {
      seen.add(folded);
      keywordWords.push({ text: shown(word), spoken: match.raw });
    }
  }
  if (keywordWords.length < 2) return null;

  // Mots-pièges : les plus plausibles d'abord (noms propres ou communs), pas les adverbes
  // ni les mots déjà donnés dans la question.
  const promptFolded = new Set(words(challenge.questionPrompt).map(foldText));
  const ranked: Array<{ word: string; rank: number }> = [];
  for (const option of challenge.options.filter((o) => !o.isCorrect)) {
    for (const word of words(cleanOption(option.label).text)) {
      const folded = foldText(word);
      if (folded.length < 5 || STOPWORDS.has(folded) || seen.has(folded) || correctFolded.has(folded)) continue;
      if (keywordsFolded.some((k) => folded.startsWith(k) || k.startsWith(folded))) continue;
      seen.add(folded);
      const rank = (folded.endsWith('ment') ? 2 : 0) + (promptFolded.has(folded) ? 1 : 0);
      ranked.push({ word: shown(word), rank });
    }
  }
  const distractors = ranked
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.word);
  if (distractors.length === 0) return null;

  const keywordCount = Math.min(keywordWords.length, total >= 5 ? 3 : 2);
  const distractorCount = Math.min(distractors.length, total - keywordCount);
  const chips: KeywordChip[] = [
    ...keywordWords
      .slice(0, keywordCount)
      .map(({ text, spoken }) => ({ id: `kw-${text}`, text, spoken, isKeyword: true })),
    ...distractors
      .slice(0, distractorCount)
      .map((text) => ({ id: `dx-${text}`, text, spoken: text, isKeyword: false })),
  ];
  return chips.sort((a, b) => stableHash(a.text + challenge.id) - stableHash(b.text + challenge.id));
}

// ---------------------------------------------------------------------------------------------
// Micro-arrêt réflexif : les mots parmi lesquels l'enfant désigne « celui qui prouve »
// ---------------------------------------------------------------------------------------------

export function proofWordCandidates(
  mission: Pick<SlicedHomeworkMission, 'highlightedDataTokens' | 'detectedActionVerbs' | 'rawStatementText'>,
  max: number
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (value: string) => {
    const clean = value.trim();
    const key = foldText(clean);
    if (!clean || seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  mission.highlightedDataTokens.forEach(push);
  mission.detectedActionVerbs.forEach(push);
  if (out.length < 2) {
    words(mission.rawStatementText)
      .filter((w) => foldText(w).length >= 5 && !STOPWORDS.has(foldText(w)))
      .forEach(push);
  }
  return out.slice(0, Math.max(2, max));
}

// ---------------------------------------------------------------------------------------------
// Fluidité de l'exercice (alimente le désétayage)
// ---------------------------------------------------------------------------------------------

/**
 * Faute de compteur d'erreurs côté mission, on lit la télémétrie du store : des rafales
 * d'effacements « sémantiques » ou un balayage nerveux du pointeur disent que l'exercice a coincé.
 * Le parent de l'écran peut toujours imposer sa propre mesure (prop `wasExerciseFluid`).
 */
export function inferExerciseFluidity(sample: {
  backspaceSemanticBurstCount: number;
  pointerWiperSweeps: number;
}): boolean {
  return sample.backspaceSemanticBurstCount === 0 && sample.pointerWiperSweeps < 2;
}
