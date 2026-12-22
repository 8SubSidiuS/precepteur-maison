import { formatPoints } from '../format';

const points = (value: number) => ` (${formatPoints(value)} ${value >= 2 ? 'points' : 'point'})`;

/**
 * La phrase que le parent peut dire à son enfant après une copie : elle ne cite que ce qui s'est réellement perdu.
 * Une copie sans point perdu en temps ni en pièges de consigne n'a « rien manqué » : on ne l'invente pas.
 */
export function parentSentence(lost: { timePoints: number; trapPoints: number; understoodPoints?: number }): string {
  // Aucun point acquis : « Tu avais compris la leçon » ne s'appuie sur rien (copie blanche, ou points tous perdus). On ne l'affirme pas.
  if (lost.understoodPoints !== undefined && !(lost.understoodPoints > 0)) return 'On va regarder la copie ensemble, question par question.';
  const time = lost.timePoints > 0;
  const traps = lost.trapPoints > 0;
  if (time && traps) {
    return `Tu avais compris la leçon. Les points perdus viennent du manque de temps${points(lost.timePoints)} et de pièges dans les consignes${points(lost.trapPoints)}.`;
  }
  if (time) return `Tu avais compris la leçon. Les points perdus viennent du manque de temps${points(lost.timePoints)}.`;
  if (traps) return `Tu avais compris la leçon. Les points perdus viennent de pièges dans les consignes${points(lost.trapPoints)}.`;
  return 'Tu avais compris la leçon, et ça se voit sur ta copie.';
}
