/**
 * La fiche d'une leçon : ce que l'enfant apprend, escale par escale.
 *
 * Une escale y porte, dans cet ordre de lecture : la phrase « À retenir » (`keyPoint`), l'explication (`visibleSummary`),
 * un exemple (`example`) et une astuce pour retenir (`memoryHook`). Les leçons d'avant la fiche n'ont que l'explication.
 *
 * Partagé entre le serveur (voix enregistrées, couverture du cours source) et l'appareil (lecture à voix haute) : les deux
 * doivent découper exactement les mêmes phrases, sinon la voix enregistrée d'une escale n'est jamais retrouvée.
 */

export interface FicheStopover {
  title?: string;
  keyPoint?: string;
  visibleSummary: string;
  example?: string;
  memoryHook?: string;
}

/** Un morceau suivi d'un autre se termine par une ponctuation forte : la phrase suivante ne s'y colle pas. */
export function withFinalStop(text: string): string {
  const trimmed = text.trim();
  return /[.!?…][\s\u00a0\u202f]*["»)\]]?$/u.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** Les morceaux lus d'une escale, dans l'ordre de la fiche. */
export function escaleParts(stop: FicheStopover): string[] {
  return [stop.keyPoint, stop.visibleSummary, stop.example, stop.memoryHook]
    .map(part => part?.trim() ?? '')
    .filter(Boolean);
}

/**
 * Le texte lu d'une escale. Sans fiche, c'est l'explication telle quelle (les voix déjà enregistrées restent valables) ;
 * avec une fiche, chaque morceau sauf le dernier finit par un point.
 */
export function escaleSpokenText(stop: FicheStopover): string {
  const parts = escaleParts(stop);
  return parts.map((part, index) => index < parts.length - 1 ? withFinalStop(part) : part).join(' ');
}

/** Comparaison tolérante : casse, accents, apostrophes et espaces ne comptent pas. */
export function foldFicheText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[‘’ʼ`]/gu, "'")
    .replace(/[\s  ]+/gu, ' ')
    .toLowerCase()
    .trim();
}

/** L'élément figure-t-il, en mots entiers, dans ce texte ? */
export function ficheMentions(text: string, item: string): boolean {
  const needle = foldFicheText(item);
  if (!needle) return false;
  const haystack = foldFicheText(text);
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    const before = haystack.charAt(from - 1), after = haystack.charAt(from + needle.length);
    const edge = (char: string) => !char || !/[\p{L}\p{N}]/u.test(char);
    if (edge(before) && edge(after)) return true;
    from = haystack.indexOf(needle, from + 1);
  }
  return false;
}

/** Tout le texte d'une escale où un élément du cours peut figurer. */
export function escaleFicheText(stop: FicheStopover): string {
  return [stop.title ?? '', ...escaleParts(stop)].join(' \n ');
}
