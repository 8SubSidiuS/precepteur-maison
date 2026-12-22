/** Sens de l'échelle d'aide, distinct des paliers et des aides d'accès (Tome 12 P0-F01). */
export const CURRENT_CRAN_SEMANTICS = 'e1-less-help-v1' as const;
export type CranSemantics = typeof CURRENT_CRAN_SEMANTICS | 'legacy-ambiguous';

/** Sans provenance explicite, conserver la valeur mais ne pas réinterpréter son ancien libellé. */
export function readCranSemantics(value: unknown): CranSemantics {
  return value === CURRENT_CRAN_SEMANTICS ? CURRENT_CRAN_SEMANTICS : 'legacy-ambiguous';
}
