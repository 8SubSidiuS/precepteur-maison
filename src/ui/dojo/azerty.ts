/**
 * Aides AZERTY pures (sans React) : chiffres sans Maj et saisie guidée du « code radio ».
 * Elles s'appuient sur le moteur `azerty-copilot` et restent testables en isolation.
 */

import {
  processAzertyDoubleSpace,
  translateAzertyTopRowToDigit,
} from '@/engines/hardware-ergonomics/azerty-copilot';

/** Touche → chiffre (« & » écrit 1, « é » écrit 2…), ou un vrai chiffre. `null` si ce n'est pas un chiffre. */
export function digitFromKey(
  key: string,
  autoDigitsWithoutShift: boolean
): { digit: string; converted: boolean } | null {
  if (/^\d$/.test(key)) return { digit: key, converted: false };
  const { translatedChar, wasAutoConverted } = translateAzertyTopRowToDigit(key, autoDigitsWithoutShift);
  if (wasAutoConverted && /^\d$/.test(translatedChar)) return { digit: translatedChar, converted: true };
  return null;
}

/** Message à taper dans « Le code radio » (tout en minuscules : pas de Maj à gérer). */
export const RADIO_MODEL = 'l’été, il fait très chaud à 14 h. ça va';

/** L'apostrophe typographique du modèle s'écrit avec la touche « ' » du clavier. */
export function toKeyboardText(text: string): string {
  return text.replace(/’/g, "'");
}

/** Pour l'affichage : l'apostrophe devient typographique. */
export function toDisplayText(text: string): string {
  return text.replace(/'/g, '’');
}

export type RadioStep =
  | { ok: true; typed: string; converted: boolean }
  | { ok: false; reason: 'wrong' | 'slow-double-space' };

const ALWAYS_DIGIT_KEYS = ['&', '"', '(', '-', '_'];
const CONTEXT_DIGIT_KEYS = ['é', "'", 'è', 'ç', 'à'];

/**
 * Une frappe dans « Le code radio » : on n'accepte que ce qui fait avancer vers le modèle.
 * - `& " ( - _` écrivent un chiffre ; `é ' è ç à` aussi, mais seulement juste après un chiffre ;
 * - un premier espace est « en attente » quand le modèle attend un point : le second, rapide,
 *   le transforme en « . » (double-espace).
 */
export function stepRadioTyping(params: {
  typed: string;
  key: string;
  model: string;
  autoDigitsWithoutShift: boolean;
  sinceLastSpaceMs: number;
}): RadioStep {
  const { typed, key, autoDigitsWithoutShift, sinceLastSpaceMs } = params;
  const model = toKeyboardText(params.model);

  if (key === ' ') {
    // Second espace d'un double-espace → point.
    if (typed.endsWith(' ') && model[typed.length - 1] === '.') {
      const ds = processAzertyDoubleSpace(typed, typed.length, sinceLastSpaceMs);
      if (ds.didInsertPeriod && model.startsWith(ds.updatedText)) {
        return { ok: true, typed: ds.updatedText, converted: false };
      }
      return { ok: false, reason: 'slow-double-space' };
    }
    const candidate = `${typed} `;
    if (model.startsWith(candidate)) return { ok: true, typed: candidate, converted: false };
    // Le modèle attend un point : ce premier espace est la moitié du double-espace.
    if (model[typed.length] === '.' && !typed.endsWith(' ')) return { ok: true, typed: candidate, converted: false };
    return { ok: false, reason: 'wrong' };
  }

  if (key === '.' && typed.endsWith(' ') && model[typed.length - 1] === '.' && model.startsWith(typed.slice(0, -1))) {
    return { ok: true, typed: typed.slice(0, -1) + '.', converted: false };
  }
  if (key.length !== 1) return { ok: false, reason: 'wrong' };

  // Le message est tout en minuscules : une lettre pressée en capitale (verrouillage des majuscules, Maj tenue) compte comme
  // la même lettre, au lieu de bloquer l'enfant sur une touche qui brille pourtant.
  const pressed = key.toLowerCase();
  let char = pressed;
  let converted = false;
  if (autoDigitsWithoutShift) {
    const prev = typed.slice(-1);
    const isDigitKey =
      ALWAYS_DIGIT_KEYS.includes(pressed) || (CONTEXT_DIGIT_KEYS.includes(pressed) && /[\d°]/.test(prev));
    if (isDigitKey) {
      const mapped = digitFromKey(pressed, true);
      if (mapped) {
        char = mapped.digit;
        converted = true;
      }
    }
  }

  const candidate = typed + char;
  if (model.startsWith(candidate)) return { ok: true, typed: candidate, converted };
  return { ok: false, reason: 'wrong' };
}

/** Prochaine touche à viser pour finir le modèle (le point = double-espace). */
export function nextRadioTarget(typed: string, model: string): string | null {
  const kb = toKeyboardText(model);
  // Pendant le double espace, le premier appui occupe provisoirement la place du point.
  if (typed.endsWith(' ') && kb[typed.length - 1] === '.' && kb.startsWith(typed.slice(0, -1))) return ' ';
  if (!kb.startsWith(typed)) return null;
  const next = kb[typed.length];
  if (next === undefined) return null;
  return next === '.' ? ' ' : next;
}

/** Vrai quand le prochain geste est le double-espace. */
export function expectsDoubleSpace(typed: string, model: string): boolean {
  const kb = toKeyboardText(model);
  return kb.startsWith(typed) && kb[typed.length] === '.';
}

/** Le mot est-il encore un début valide du mot visé ? (frappe guidée mot à mot) */
export function isWordPrefix(word: string, value: string): boolean {
  return word.startsWith(value.toLowerCase());
}
