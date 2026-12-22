/**
 * Le verdict de contexte (« Pourquoi », « Signaux de ce soir », Scénarios), dit au parent.
 *
 * L'état « nominal » (aucun contexte inhabituel) ne dit rien de plus que « rien à signaler ». Le texte du moteur, lui, commente
 * un écart de temps de démarrage (« démarrage bien plus rapide que prévu ce soir ») qui n'apprend rien au parent quand tout va
 * bien, et son message à l'enfant (« Belle grimpe fluide ! ») n'est jamais montré : sans transformation de l'écran, il n'y a pas
 * de bandeau. Les autres cas viennent d'un contexte déclaré, du temps de démarrage relevé par le journal ou d'une soirée simulée :
 * leur texte reste celui du moteur, simplifié.
 */

import type { ContextualSenseMakingVerdict } from '@/engines/data-intelligence/contextual-zscore';
import { plainText } from './format';

export interface ContextVerdictLines {
  /** Ce que lit le parent. */
  parent: string;
  /** Ce que voit l'enfant. */
  child: string;
}

export function isNominalVerdict(verdict: Pick<ContextualSenseMakingVerdict, 'diagnosisType' | 'workspaceMutationDirective'>): boolean {
  return verdict.diagnosisType === 'ETAT_FLUIDE_NOMINAL' && verdict.workspaceMutationDirective === 'KEEP_CURRENT_WORKSPACE';
}

export function contextVerdictLines(
  verdict: Pick<
    ContextualSenseMakingVerdict,
    'diagnosisType' | 'workspaceMutationDirective' | 'whyTraceParent' | 'whyTraceChild' | 'isQuarantineProtected'
  >,
  childName: string
): ContextVerdictLines {
  if (isNominalVerdict(verdict)) {
    return {
      parent: `Rien d’inhabituel ce soir : l’écran reste comme d’habitude.${verdict.isQuarantineProtected ? ' Cette soirée est mise de côté : elle ne compte pas dans les moyennes.' : ''}`,
      child: 'Rien de particulier, son écran ne change pas.',
    };
  }
  return { parent: plainText(verdict.whyTraceParent, childName), child: plainText(verdict.whyTraceChild, childName) };
}
