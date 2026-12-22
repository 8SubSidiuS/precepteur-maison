/** Petits outils de texte du moteur de conjugaison. */

const VOWEL_SOUND = /^[aeiouyàâäéèêëîïôöùûüœæh]/i;

/** Vrai si la forme commence par une voyelle ou un h muet (l'élision est possible). */
export function startsWithVowelSound(form: string, hAspire = false): boolean {
  if (hAspire && /^h/i.test(form)) return false;
  return VOWEL_SOUND.test(form);
}

/** « j'achète » devant une voyelle, « je lève » devant une consonne. */
export function je(form: string): string {
  return startsWithVowelSound(form) ? `j’${form}` : `je ${form}`;
}

/** Retire les accents et la casse : sert à comparer « etre » et « être ». */
export function stripAccents(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae');
}
