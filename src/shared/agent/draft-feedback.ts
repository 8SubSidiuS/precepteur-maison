/** Only these choices can be shared. No parent notes or child responses. */
export const feedbackLabels = {
  clarify: 'Expliquer plus clairement',
  shorten: 'Raccourcir le texte',
  support: 'Ajouter ou corriger un document',
  answer: 'Vérifier la question et sa réponse',
  simulation: 'Revoir les réglages de l’expérience',
} as const;
export type FeedbackReason = keyof typeof feedbackLabels;
export type FeedbackState = 'requested' | 'review';
export type DraftFeedback = {
  reason: FeedbackReason;
  section?: number;
  requested_at: string;
  based_on_version: number;
  state: FeedbackState;
  changed_fields?: string[];
};

export function feedbackTarget(kind: 'mission' | 'lesson', section?: number) {
  return section ? (kind === 'mission' ? 'Étape ' : 'Escale ') + section
    : kind === 'mission' ? 'Tout le devoir' : 'Toute la leçon';
}
export const feedbackStatus = (state: FeedbackState) =>
  state === 'requested' ? 'Modification demandée' : 'Modification à relire';
