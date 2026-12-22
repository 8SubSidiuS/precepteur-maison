/**
 * Les champs qui reçoivent un CODE (le code parent à 4 chiffres, le code famille) : ce ne sont pas des mots de passe à retenir.
 * Sans ces attributs, un gestionnaire de mots de passe propose d'enregistrer le code parent (et de le remplir sur le pavé d'un
 * autre appareil), et un navigateur sur téléphone ouvre le clavier des lettres.
 * Fonctions et constantes pures, sans React.
 */

/** Dit aux navigateurs et aux gestionnaires de mots de passe courants (1Password, LastPass, Bitwarden, Dashlane) de laisser ce champ. */
export const NO_PASSWORD_MANAGER = {
  autoComplete: 'off',
  autoCapitalize: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

/**
 * Un code à 4 chiffres : masqué (`password` cache les chiffres sur tous les navigateurs), pavé de chiffres sur téléphone, 4 au plus.
 * (Le code famille, lui, est un mot : il prend `NO_PASSWORD_MANAGER` seul.)
 */
export const PIN_FIELD = {
  type: 'password',
  inputMode: 'numeric',
  pattern: '[0-9]*',
  maxLength: 4,
  ...NO_PASSWORD_MANAGER,
} as const;

/**
 * Un code COLLÉ ne ressemble pas à un code tapé : sur un clavier AZERTY, taper « é » donne « 2 » (règle d'interaction A.5), mais un
 * « - » ou un « ( » collé depuis un message n'est pas un « 6 » ou un « 5 ». Traduire un texte collé en chiffres donnait un autre
 * code que celui qu'on croyait coller. Rend l'explication à donner si le texte collé contient autre chose que des chiffres (les
 * espaces sont ignorés : « 12 34 » est un code), ou `null` si on peut le prendre tel quel.
 */
export function pastedCodeProblem(text: string): string | null {
  const compact = text.replace(/\s+/gu, '');
  if (compact === '' || /^[0-9]+$/u.test(compact)) return null;
  return 'Ce code collé contient autre chose que des chiffres (tiret, apostrophe, parenthèse…). Il n’a pas été utilisé : tapez plutôt les 4 chiffres.';
}
