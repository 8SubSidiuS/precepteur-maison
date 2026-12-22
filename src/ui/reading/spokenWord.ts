/** État éphémère, jamais persisté : repère de lecture estimé à partir du temps écoulé dans le fichier. */
interface SpokenWord {
  owner: object;
  text: string;
  start: number;
  end: number;
}
let current: SpokenWord | null = null;
const listeners = new Set<() => void>();
export const subscribeSpokenWord = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const getSpokenWord = () => current;
export const getServerSpokenWord = () => null;
export function reportSpokenWord(owner: object, text: string, start: number, length = 0) {
  if (!Number.isInteger(start) || start < 0 || start >= text.length) return;
  const wordLength = length > 0 ? length : /^\S+/u.exec(text.slice(start))?.[0].length ?? 0;
  current = { owner, text, start, end: Math.min(text.length, start + wordLength) };
  listeners.forEach((listener) => listener());
}
export function clearSpokenWord(owner?: object) {
  if (!current || (owner && current.owner !== owner)) return;
  current = null;
  listeners.forEach((listener) => listener());
}

/** Une escale est lue d’un trait, alors que chaque partie est affichée séparément.
 * On ne projette que des passages entiers, jamais un mot isolé d’un choix de réponse. */
export function spokenRange(word: SpokenWord | null, text: string, part: boolean) {
  if (!word) return null;
  if (word.text === text) return word;
  if (!part) return null;
  const block = text.trim();
  if (!block) return null;
  const at = word.text.lastIndexOf(block, word.start);
  const end = at + block.length;
  if (at < 0 || word.start >= end || (at && !/\s/u.test(word.text[at - 1])) ||
      (end < word.text.length && !/[\s.!?…]/u.test(word.text[end]))) return null;
  const offset = at - text.indexOf(block);
  return { start: word.start - offset, end: Math.min(word.end, end) - offset };
}
