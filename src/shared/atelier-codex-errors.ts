/** Messages autorisés pour la réponse publique. Le texte libre de la réponse ne s’affiche pas dans l’atelier. */
export const ATELIER_ERRORS = {
  busy: { status: 429, message: 'Une demande est déjà en cours. Attends un peu avant de réessayer.' },
  quota: { status: 429, message: 'Ta famille a utilisé toutes ses demandes pour aujourd’hui. Tu peux réessayer demain.' },
  child_quota: { status: 429, message: 'Tu as utilisé toutes tes demandes à Codex pour aujourd’hui. Tu peux continuer à jouer avec Piko.' },
  private: { status: 422, message: 'Ta phrase contient peut-être un nom, une adresse ou un numéro. Retire-les, puis réessaie.' },
  adult: { status: 422, message: 'Parle de cette demande avec un adulte de confiance.' },
  temporary: { status: 503, message: 'Codex n’a pas pu répondre. Réessaie plus tard.' },
  unavailable: { status: 403, message: 'Codex n’est pas autorisé pour ton profil. Un parent peut le changer dans l’Espace Parents.' },
  invalid: { status: 400, message: 'Vérifie ta demande et ton code, puis réessaie.' },
  too_large: { status: 413, message: 'Ton code et ta demande sont trop longs. Raccourcis-les, puis réessaie.' },
} as const;

export type AtelierErrorCode = keyof typeof ATELIER_ERRORS;

export function atelierErrorMessage(status: number, body: unknown): string {
  if (body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' &&
      Object.hasOwn(ATELIER_ERRORS, body.code)) {
    const error = ATELIER_ERRORS[body.code as AtelierErrorCode];
    if (error.status === status) return error.message;
  }
  return ATELIER_ERRORS.temporary.message;
}
