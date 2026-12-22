/**
 * La « notion » que le Précepteur tient pour une copie corrigée ajoutée à la main (« SVT — Contrôle n°2 »). Module PUR.
 *
 * Une copie ne mesure que son contrôle, sur papier. Sa notion est donc propre à CETTE copie : son identifiant et sa clé en
 * dérivent (deux contrôles de la même matière font deux notions), et la clé se termine toujours par `_6e_exam`, qui est ce
 * que l'Espace Parents reconnaît (« Née d'une copie corrigée : seule la part papier est connue »).
 */

import type { GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import type { KnowledgeGraphNode } from '@/engines/data-intelligence/knowledge-graph';

/** Fin de la clé d'une notion née d'une copie (voir `VictoryMemory`). */
export const EXAM_COPY_KEY_SUFFIX = '_6e_exam';

/** Place de la notion dans l'espace sémantique du graphe : un repère de calcul, jamais affiché ni présenté comme une mesure. */
export const EXAM_COPY_SEMANTIC_VECTOR: KnowledgeGraphNode['semanticVector8d'] = [0.74, 0.72, 0.68, 0.45, 0.71, 0.42, 0.75, 0.52];

function slug(text: string, separator: '-' | '_'): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, separator);
}

/** Identifiant de la notion d'une copie : le même pour la même copie, différent pour chaque copie. */
export function examCopyNodeId(copyId: string): string {
  return `node-concept-copie-${copyId}`;
}

/** Clé de la notion d'une copie : matière + copie, jamais celle d'une autre copie de la même matière. */
export function examCopyCanonicalKey(copy: Pick<GradedExamCopySample, 'id' | 'subject'>): string {
  return `${slug(copy.subject, '_')}_${slug(copy.id, '_')}${EXAM_COPY_KEY_SUFFIX}`;
}
