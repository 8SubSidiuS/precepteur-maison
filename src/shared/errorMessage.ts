/** Noms des erreurs levées par le navigateur ou une bibliothèque : leur message est en anglais ou technique. */
const RAW = new Set(['TypeError', 'SyntaxError', 'RangeError', 'ReferenceError', 'EvalError', 'URIError', 'ZodError', '$ZodError']);

/**
 * Le message à montrer après un échec. Un texte écrit par Précepteur passe tel quel.
 * Réseau coupé, mémoire pleine ou réponse illisible : on montre la phrase de repli, jamais « Failed to fetch ».
 */
export function errorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || RAW.has(error.name)) return fallback;
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) return fallback;
  return error.message.trim() ? error.message : fallback;
}
