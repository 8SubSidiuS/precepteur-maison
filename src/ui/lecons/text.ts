/**
 * Petits utilitaires de texte pour les leçons : les contenus des moteurs sont riches en émojis
 * et en méta-vocabulaire (« Escale 1 — », « Brouillard sur… »). L'écran enfant les nettoie.
 */

import { agentFogSegments, findAgentFogKeywordSpans } from '@/shared/agent/fog';

const EMOJI_UNIT = '\\p{Extended_Pictographic}\\uFE0F?(?:\\u200D\\p{Extended_Pictographic}\\uFE0F?)*';
const LEADING_DECOR = new RegExp(`^[\\s\\u200D\\u20E3]*(?:${EMOJI_UNIT}[\\s\\u200D\\u20E3]*)+`, 'u');
const FIRST_EMOJI = new RegExp(`^\\s*(${EMOJI_UNIT})`, 'u');

/** Retire les émojis décoratifs en tête de phrase (« 🚨 Piège ! » → « Piège ! »). */
export function stripDecor(text: string): string {
  return text.replace(LEADING_DECOR, '').trim();
}

/** Premier émoji d'un libellé (« 🏛️ Pont 1 : Le Lieu » → « 🏛️ »), sinon null. */
export function firstEmoji(text: string): string | null {
  return FIRST_EMOJI.exec(text)?.[1] ?? null;
}

/** « Escale 2 — Les Habitants (Le Piège du Contrôle !) » → « Les Habitants (Le Piège du Contrôle !) ». */
export function stopoverTitle(title: string): string {
  return stripDecor(title).replace(/^(?:Escale|Deck|Pont)\s+\d+\s*[—–-]\s*/iu, '');
}

/** « 🏛️ Pont 1 : Le Lieu » → « Le Lieu ». */
export function stopoverTag(label: string): string {
  const text = stripDecor(label);
  const afterColon = text.split(':').slice(1).join(':').trim();
  return afterColon || text;
}

/** « 🌫️ Brouillard sur l’Escale 1 : Comment… ? » → « Comment… ? ». */
export function fogQuestion(prompt: string): string {
  return stripDecor(prompt)
    .replace(/^Brouillard sur [^:]+:\s*/iu, '')
    .replace(/\s*->\s*/g, ' → ')
    .trim();
}

/** Contenu entre guillemets français : « Euh… » → Euh… (sinon le texte nettoyé). */
export function quoted(text: string): string {
  const match = /«\s*([\s\S]*?)\s*»/u.exec(stripDecor(text));
  return match ? match[1].trim() : stripDecor(text);
}

/** Titre de chapitre sans la parenthèse finale, et cette parenthèse à part. */
export function splitChapterTitle(title: string): { main: string; sub: string | null } {
  const match = /^(.*?)\s*\(([^)]*)\)\s*$/u.exec(title);
  if (!match) return { main: title.trim(), sub: null };
  return { main: match[1].trim(), sub: match[2].trim() };
}

const CATALOG_SUBTITLES: Record<string, string> = {
  'lecon-histoire-athenes-6e': '5e siècle av. J.-C. · Démocratie et citoyenneté',
  'lecon-svt-plantes-6e': 'Photosynthèse et matière organique',
  'lecon-anglais-ferry-routine-6e': 'La journée du capitaine et les mots d’habitude · Présent simple',
};

/** Les parenthèses d'un cours importé font partie du titre relu par le parent. */
export function lessonHeading(lesson: { lessonId: string; chapterTitle: string }) {
  if (lesson.lessonId.startsWith('lecon-agent-')) return { main: lesson.chapterTitle, sub: null };
  const base = splitChapterTitle(lesson.chapterTitle);
  return CATALOG_SUBTITLES[lesson.lessonId] ? { main: base.main, sub: CATALOG_SUBTITLES[lesson.lessonId] } : base;
}

/** Sujet d'un contrôle sans l'en-tête « Contrôle : » ni la parenthèse finale. */
export function examTopic(topic: string): string {
  return topic
    .replace(/^(?:contr[oô]le|[ée]valuation)[^:]{0,24}:\s*/iu, '')
    .replace(/\s*\([^)]*\)\s*$/u, '')
    .trim();
}

/** Consigne d'une escale de radar, sans jargon technique ni parenthèses de méta-données. */
export function plainActivity(text: string): string {
  return text
    .replace(/`/g, '')
    .replace(/\s*\([^)]*(?:τ|anticip)[^)]*\)/giu, '')
    .replace(/\s*->\s*/g, ' → ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Traduit une consigne brute d’étape de contrôle en phrase active, courte et concrète pour l’enfant,
 * sans jargon d’ingénieur (« transfert Écran → Papier », « surlignage bicolore ») et sans le mot « escale »
 * réservé aux leçons (Tome 14, B-10).
 */
export function childExamActivity(text: string): string {
  const clean = plainActivity(text);
  if (/transfert\s+[ÉE]cran\s*→\s*Papier/iu.test(clean)) {
    return 'Pose 1 seul calcul sur ton vrai cahier : ta main sera prête le jour du contrôle.';
  }
  if (/surlignage\s+bicolore/iu.test(clean)) {
    return 'Réponds à 2 questions rapides, entoure les mots importants en couleur, puis écris 1 ligne sur ton cahier.';
  }
  if (/mousqueton.*12\s*m/iu.test(clean)) {
    return 'Déplace le repère sur la ligne de 12 m pour placer 1/3 et 3/4, sans rien écrire.';
  }
  return clean
    .replace(/\bExplorer les escales de la carte\b/giu, 'Parcours les parties de la carte du cours')
    .replace(/\bDécouverte visuelle des 3-4 repères clés et jeu du Brouillard qui tombe \(zéro stylo\)\./giu,
      'Découvre les parties du cours sur la carte, puis retrouve les mots cachés sans stylo.')
    .replace(/\b3 questions Vrai\/Faux à l’oral \+ 1 Inversion des rôles \([^)]*\)\./giu,
      'Réponds à voix haute à 3 phrases Vrai ou Piège, puis corrige l’erreur de ton compagnon.')
    .replace(/\bescales?\b/giu, (match) => (match.toLowerCase().endsWith('s') ? 'étapes' : 'étape'));
}

/** Normalisation tolérante aux accents et à la casse pour comparer des textes libres. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export interface TextSegment {
  text: string;
  /** Vrai si le segment est un mot-clé de la leçon. */
  keyword: boolean;
}

/** Découpe autour des mots entiers ; les leçons importées préservent leurs notations scientifiques. */
export function splitByKeywords(text: string, keywords: string[], importedMaths?: boolean): TextSegment[] {
  if (importedMaths !== undefined) {
    return agentFogSegments(text, findAgentFogKeywordSpans(text, keywords, importedMaths));
  }
  // Les mots importés sont vérifiés sans accents côté serveur. On retrouve les mêmes mots ici,
  // tout en gardant leurs graphies et leurs indices dans le texte original pour l'affichage.
  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let originalIndex = 0;
  for (const character of text) {
    const end = originalIndex + character.length;
    const folded = normalizeText(character);
    // normalizeText retire aussi les espaces de bord ; ceux-ci doivent garder leur place dans la phrase.
    const comparison = /^\s+$/u.test(character) ? character : folded;
    normalized += comparison;
    for (let i = 0; i < comparison.length; i += 1) {
      starts.push(originalIndex);
      ends.push(end);
    }
    if (!comparison && ends.length) ends[ends.length - 1] = end;
    originalIndex = end;
  }
  const cleaned = [...new Set(keywords
    .map((keyword) => normalizeText(keyword))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length))]
    .map((keyword) => keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/gu, '\\s+'));
  if (cleaned.length === 0) return [{ text, keyword: false }];
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${cleaned.join('|')})(?![\\p{L}\\p{M}\\p{N}])`, 'gu');
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const match of normalized.matchAll(pattern)) {
    const matchIndex = match.index ?? 0;
    const start = starts[matchIndex];
    const end = ends[matchIndex + match[0].length - 1];
    if (start > cursor) segments.push({ text: text.slice(cursor, start), keyword: false });
    segments.push({ text: text.slice(start, end), keyword: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), keyword: false });
  return segments.length > 0 ? segments : [{ text, keyword: false }];
}

/**
 * Les mots-clés jaunes du résumé d'une escale, comme le serveur les a vérifiés : une leçon de Claude garde la notation
 * exacte en maths et en sciences (CO₂, x̄) ; une leçon du catalogue suit la comparaison sans accents.
 */
export function stopKeywordSegments(
  lesson: { lessonId: string; subjectBridgeColor: string },
  stop: { visibleSummary: string; fogHiddenKeywords: string[] },
): TextSegment[] {
  const importedMaths = lesson.lessonId.startsWith('lecon-agent-')
    ? lesson.subjectBridgeColor === 'ROUGE_MATHS' || lesson.subjectBridgeColor === 'VERT_SVT' || lesson.subjectBridgeColor === 'ORANGE_PHYSIQUE_CHIMIE'
    : undefined;
  return splitByKeywords(stop.visibleSummary, stop.fogHiddenKeywords, importedMaths);
}

/** Les n premières lettres d'une réponse (indice « Ça commence par… »), sans symbole initial. */
export function firstLetters(answer: string, count = 3): string {
  return answer.replace(/^[^\p{L}]+/u, '').slice(0, count);
}

/** Mélange déterministe (même ordre côté serveur et client : pas d'écart d'hydratation). */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;
  const random = () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const VERDICT_WORD = /\b(piege|faux|fausse|erreur|mensonge|menteur|vrai|vraie|exact|exacte|juste|correct)\b/g;
const TRAP_WORDS = new Set(['piege', 'faux', 'fausse', 'erreur', 'mensonge', 'menteur']);
/** « pas », « pas du tout », « pas un »… juste avant le mot : « c’est pas vrai » dit le contraire de « c’est vrai ». */
const NEGATION_BEFORE = /\b(?:pas|jamais|nullement)\s+(?:du\s+tout\s+|vraiment\s+|tout\s+a\s+fait\s+)?(?:un\s+|une\s+|le\s+|la\s+)?$/;

/** Comprend « vrai » / « piège » dans une phrase dictée, négation comprise (« ce n’est pas vrai » = piège). */
export function parseVerdictFromSpeech(transcript: string): 'VRAI' | 'PIEGE' | null {
  const text = normalizeText(transcript);
  let trap = false;
  let truth = false;
  for (const match of text.matchAll(VERDICT_WORD)) {
    const negated = NEGATION_BEFORE.test(text.slice(0, match.index ?? 0));
    if (TRAP_WORDS.has(match[1]) !== negated) trap = true;
    else truth = true;
  }
  if (trap && !truth) return 'PIEGE';
  if (truth && !trap) return 'VRAI';
  return null;
}

/** La phrase qui ouvre la carte d'une leçon. Ici, et non dans l'écran, pour que la liste des voix la trouve. */
export const ESCALE_INTRO =
  'Cette leçon a plusieurs parties, appelées escales. Lis-les dans l’ordre et repère les mots surlignés.';
