import { explainShift, type ConversionPlan } from '@/engines/numbers/conversion';

export const STEP_TITLES = ['Écris ton nombre', 'Choisis l’unité d’arrivée', 'Complète avec des zéros', 'Lis le résultat'] as const;

export function conversionStepText(step: 1 | 2 | 3 | 4, plan: ConversionPlan): string {
  switch (step) {
    case 1:
      return plan.problem?.kind === 'hors-tableau'
        ? `${plan.problem.message} Regarde si tu l’as bien recopié.`
        : `Choisis son unité de départ. Pour 5 ${plan.from.symbol}, écris 5 et choisis ${plan.from.symbol}.`;
    case 2:
      return `Ton nombre est en ${plan.from.symbol}. Choisis l’unité que tu veux obtenir dans « Convertir en » ou touche sa colonne.`;
    case 3:
      return `Touche chaque zéro en pointillé. Tu peux aussi les ajouter tous avec le bouton.`;
    default:
      return explainShift(plan);
  }
}
