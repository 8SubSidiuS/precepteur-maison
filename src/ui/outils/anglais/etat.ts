/**
 * « Mes mots » : la liste de mots anglais de l'enfant, gardée avec `useToolDraft('anglais/mots')`.
 * 50 mots au plus ; le sens en français est tapé par elle (facultatif).
 */

export interface MotAnglais {
  id: string;
  /** Le mot ou la courte phrase en anglais. */
  en: string;
  /** Le sens en français, tel qu'elle l'a écrit (peut être vide). */
  fr: string;
}

export const MAX_MOTS = 50;
export const MAX_ANGLAIS = 80;
export const MAX_FRANCAIS = 80;
export const MAX_SAISIE = 200;

export function isMotList(value: unknown): value is MotAnglais[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_MOTS &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as MotAnglais).id === 'string' &&
        typeof (item as MotAnglais).en === 'string' &&
        (item as MotAnglais).en.length > 0 &&
        (item as MotAnglais).en.length <= MAX_ANGLAIS &&
        typeof (item as MotAnglais).fr === 'string' &&
        (item as MotAnglais).fr.length <= MAX_FRANCAIS
    )
  );
}

export const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_SAISIE;

/** Nom de la voix anglaise choisie à la main (vide : choix automatique). */
export const isVoiceName = (value: unknown): value is string => typeof value === 'string' && value.length <= 200;

let counter = 0;
export function newWordId(): string {
  counter += 1;
  return `m${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** Espaces en trop retirés, pour comparer deux écritures du même mot. */
export function cleanEnglish(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** La casse distingue certaines fiches anglaises, comme « us » et « US ». */
export function sameWord(a: string, b: string): boolean {
  return cleanEnglish(a) === cleanEnglish(b);
}

/**
 * Les choix de la révision « écoute et retrouve » : le mot à retrouver et quelques-uns de ses voisins dans la liste.
 * La place du bon mot change d'une question à l'autre, sans hasard (le même enfant, les mêmes mots, le même ordre).
 */
export function revisionChoices(words: readonly MotAnglais[], cursor: number, count: number): MotAnglais[] {
  const n = words.length;
  if (n === 0) return [];
  const size = Math.max(1, Math.min(count, n));
  const target = cursor % n;
  const picked = Array.from({ length: size }, (_, k) => words[(target + k) % n]);
  const shift = cursor % size;
  return picked.map((_, i) => picked[(i - shift + size) % size]);
}
