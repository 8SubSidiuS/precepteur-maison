import { z } from 'zod';

// Le numéro sert uniquement au rapprochement dans Précepteur. Le relais reçoit
// une liste ordonnée de paires, sans métadonnées ni clé de correction.
// Ce que l'enfant (ou le parent) attend de Codex à propos d'une réponse.
export const intentSchema = z.enum(['conseil', 'autrement', 'contester', 'parent']);
export type ReviewIntent = z.infer<typeof intentSchema>;
// previous : l'essai précédent de l'enfant, ou l'avis dont il parle. remark : sa question ou son argument.
const dialogue = {
  intent: intentSchema.optional(),
  previous: z.string().trim().min(1).max(1800).optional(),
  remark: z.string().trim().min(1).max(400).optional(),
};
export const correctionInput = z.object({
  child: z.string().min(1).max(100),
  missionId: z.string().min(1).max(160),
  answers: z.array(z.object({
    step: z.number().int().min(1).max(5),
    answer: z.string().trim().min(1).max(1800),
    previous: dialogue.previous,
  }).strict()).min(1).max(5),
  intent: dialogue.intent, remark: dialogue.remark,
}).strict().refine(v => new Set(v.answers.map(a => a.step)).size === v.answers.length &&
  (!v.intent || v.answers.length === 1) && (!v.remark || !!v.intent));
export type CorrectionInput = z.infer<typeof correctionInput>;
/** Une consigne, une réponse, puis ce que la publication contient pour juger. Construit par le serveur. */
export type CorrectionPair = { instruction: string; answer: string } & Partial<Record<
  'subject' | 'statement' | 'support' | 'criteria' | 'reference' | 'previous' | 'remark', string>> & { intent?: ReviewIntent };

// Un signe de comparaison est permis en maths, une balise non. « nul » aussi, sauf adressé à l'enfant.
const text = (max: number) => z.string().trim().max(max).refine(t =>
  !/[\p{Cc}\p{Cf}@]|<\/?[a-z][^<>]*>|https?:|www\.|\b(?:idiote?|stupide)\b|\btu es (?:\p{L}+ )?(?:nul(?:le)?|incapable|mauvaise?|bête)\b/iu.test(t));
export const suggestionSchema = z.object({
  status: z.enum(['solide', 'erreur', 'incomplet', 'formulation', 'incertain']),
  excerpt: text(120),
  explanation: text(360),
  hint: text(240),
  example: text(300),
}).strict().refine(v => v.explanation.length >= 5 && (v.status !== 'incertain' && v.status !== 'solide' || !v.example));

const flat = (value: unknown) => typeof value === 'string'
  ? value.replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ').trim() : '';
// Couper à la fin d'une phrase, sinon à un mot, plutôt que de jeter un avis un peu long.
function shorten(value: string, max: number) {
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max / 2 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
}
const foldChar = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[’‘`]/u, "'").replace(/[“”«»]/u, '"').replace(/\s/u, ' ');

/** Retrouver l'extrait cité dans la réponse, malgré une casse, un accent ou une apostrophe différents. */
export function findExcerpt(answer: string, excerpt: string) {
  if (!excerpt || answer.includes(excerpt)) return excerpt;
  const fold = (s: string) => [...s].map(c => foldChar(c).slice(0, 1) || ' ').join('');
  const chars = [...answer];
  const wanted = fold(excerpt).replace(/[.\s]+$/u, '');
  const at = wanted ? fold(answer).indexOf(wanted) : -1;
  return at < 0 ? '' : chars.slice(at, at + wanted.length).join('');
}

/**
 * Un avis juste mais imparfait dans la forme reste utile : un extrait mal recopié, une phrase un peu
 * longue ou un champ vide ne doivent pas laisser l'enfant sans retour. Le fond et la sécurité des
 * textes restent contrôlés par le schéma.
 */
export function readSuggestion(raw: unknown, answer: string, intent?: ReviewIntent): Suggestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const status = value.status;
  const parsed = suggestionSchema.safeParse({
    status,
    excerpt: findExcerpt(answer, shorten(flat(value.excerpt), 120).replace(/…$/u, '')),
    explanation: shorten(flat(value.explanation), 360),
    hint: shorten(flat(value.hint), 240),
    // Pendant la recherche, jamais de solution, même si le modèle en propose une.
    example: status === 'solide' || status === 'incertain' || intent === 'conseil' ? '' : shorten(flat(value.example), 300),
  });
  return parsed.success ? parsed.data : null;
}
export type Suggestion = z.infer<typeof suggestionSchema>;
export const correctionReply = z.object({
  results: z.array(z.object({ step: z.number().int().min(1).max(5), suggestion: suggestionSchema }).strict()).max(5),
}).strict();

// Une seule réponse libre à la fois. Aucun énoncé, corrigé ou choix de règlement
// fourni par le navigateur. La révision lie la demande au cours effectivement ouvert.
export const lessonCorrectionInput = z.object({
  child: z.string().min(1).max(100),
  lessonId: z.string().min(1).max(160),
  revision: z.number().int().nonnegative(),
  question: z.union([z.literal('role'), z.number().int().positive(),
    z.object({ oral: z.number().int().positive() }).strict(),
    z.object({ recall: z.number().int().nonnegative() }).strict()]),
  answer: z.string().trim().min(1).max(1800).optional(),
  ...dialogue,
}).strict();
export type LessonReviewTarget = Omit<z.infer<typeof lessonCorrectionInput>, 'child' | 'answer' | keyof typeof dialogue>;
export type LessonQuestion = LessonReviewTarget & {question:Exclude<LessonReviewTarget['question'],{oral:number}>};
