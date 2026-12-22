/**
 * Chiffres d'un nombre décimal tels que l'enfant les a tapés (le tableau de conversion place ces chiffres,
 * zéros compris, colonne par colonne). Fonctions pures, sans React.
 */

export interface DecimalDigits {
  /** Partie entière sans zéros inutiles à gauche (« 0 » si elle est vide). */
  int: string;
  /** Partie décimale telle que tapée (les zéros de droite comptent : « 2,50 » garde son 0). */
  frac: string;
}

/** Longueur maximale d'un nombre saisi (chiffres et virgule) : assez pour un devoir, trop court pour casser l'affichage. */
export const MAX_NUMBER_LENGTH = 12;

/**
 * Nettoie ce que l'enfant tape : chiffres et une seule virgule. Le point devient une virgule, les espaces
 * disparaissent, le reste est ignoré. Ne change jamais un nombre déjà propre.
 */
export function sanitizeDecimalText(raw: string, maxLength: number = MAX_NUMBER_LENGTH): string {
  let out = '';
  let hasComma = false;
  for (const ch of raw) {
    if (/\d/.test(ch)) {
      out += ch;
    } else if ((ch === ',' || ch === '.') && !hasComma) {
      hasComma = true;
      out += ',';
    }
    if (out.length >= maxLength) break;
  }
  return out;
}

/** Les chiffres d'un nombre positif (« 375 », « 3,75 », « ,5 », « 5, »), ou `null` s'il n'y en a pas. */
export function parseDigits(raw: string): DecimalDigits | null {
  const text = sanitizeDecimalText(raw, 40);
  if (!/\d/.test(text)) return null;
  const [intRaw = '', fracRaw = ''] = text.split(',');
  const int = intRaw.replace(/^0+(?=\d)/, '');
  return { int: int === '' ? '0' : int, frac: fracRaw };
}

/** « 4,2 » pour {int:'4', frac:'2'} ; la virgule disparaît quand il n'y a pas de décimales. */
export function joinDigits(int: string, frac: string): string {
  return frac ? `${int},${frac}` : int;
}

/**
 * Un « O » tapé pour un « 0 » (« 2h3O », « 1O + 5 », « 42OO », « O,5 ») : les deux touches sont voisines sur le clavier AZERTY et se ressemblent à l'écran. Seule la lettre isolée, collée
 * à un chiffre, change ; le « o » d'un mot (« kilos », « mètres », « ohm ») reste une lettre.
 */
export function zeroForLetterO(text: string): string {
  return text
    .replace(/(?<=\d)([oO]+)(?![\p{L}])/gu, (run) => '0'.repeat(run.length))
    .replace(/(?<![\p{L}\d])([oO]+)(?=[\d]|[.,]\d)/gu, (run) => '0'.repeat(run.length));
}
