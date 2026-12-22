'use client';

import { useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { Chip, Segmented } from '@/ui/kit';
import { Callout } from '../blocks';
import { plainText } from '../format';
import { childLabelOf, useChildLabel } from '@/ui/childLabel';
import { buildHintLadder } from '@/ui/mission/hints';
import { cleanInstruction } from '@/ui/mission/text';
import { que } from '@/ui/text';

type Plan = 'A' | 'B';

/**
 * Aperçu des étapes d’un devoir découpé. Deux versions sont préparées d’avance :
 * le plan A (énergie normale) et le plan B (soirée difficile : consigne plus courte, amorce plus complète).
 */
export function StepsPreview({ mission, childName: recipientName, beforeSend = false }: { mission: SlicedHomeworkMission; childName?: string; beforeSend?: boolean }) {
  // Enfant suivi par défaut ; le destinataire choisi quand le devoir est parti vers un autre enfant.
  const followedName = useChildLabel();
  const childName = childLabelOf(recipientName ?? followedName);
  const [plan, setPlan] = useState<Plan>('A');
  // Le moteur note un verbe par étape : un devoir à deux « Calcule » ne dit pas « Calcule, Calcule ».
  const verbs = [...new Map(mission.detectedActionVerbs.map((verb) => [verb.trim().toLocaleLowerCase('fr'), verb.trim()] as const)).values()].filter(Boolean);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.85rem] text-ink-soft">
          {mission.steps.length} {mission.steps.length > 1 ? 'étapes' : 'étape'}
          {!beforeSend && <> · consignes repérées : <span className="font-medium text-ink">{verbs.join(', ') || 'aucune'}</span></>}
        </p>
        <Segmented<Plan>
          label="Version à afficher"
          value={plan}
          onChange={setPlan}
          options={[
            { value: 'A', label: 'Soirée normale' },
            { value: 'B', label: 'Soirée difficile' },
          ]}
        />
      </div>

      <p className="text-[0.8rem] text-ink-soft">
        {beforeSend ? 'Comparez les consignes des deux versions. Votre enfant peut demander un indice à chaque étape.'
          : <>Aperçu de ce {que(childName)} verra : les textes lui sont adressés directement. « Soirée difficile » montre la version d’un soir de fatigue.</>}
      </p>
      <ol className="space-y-2">
        {mission.steps.map((step) => {
          const hint = beforeSend && buildHintLadder({ mission, step, memory: '' })[0];
          const content = plan === 'A' ? step.planAHighEnergy : step.planBBivouac;
          return (
            <li key={step.stepNumber} className="rounded-card border border-line/70 bg-raised p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[0.9rem] font-semibold text-ink">
                  {step.stepNumber}
                </span>
                <p className="text-[0.92rem] font-semibold text-ink">{step.actionVerbDetected}</p>
                {step.extractedDataTokens.slice(0, 4).map((token) => (
                  <Chip key={token} tone="wax" wrap>
                    {token}
                  </Chip>
                ))}
              </div>
              <p className="mt-2 text-[0.88rem] text-ink">{plainText(cleanInstruction(content.instructionLine), childName)}</p>
              {content.preFilledStarter ? (
                <p className="mt-1 text-[0.85rem] text-ink-soft">
                  Début de réponse proposé : <span className="italic text-ink">{content.preFilledStarter}</span>
                </p>
              ) : null}
              {hint && <details className="mt-1 text-[0.88rem]">
                <summary className="cursor-pointer py-2 font-semibold">Voir le premier indice de l’étape {step.stepNumber}</summary>
                <p className="rounded-btn bg-kelp-soft p-3">{plainText(hint, childName)}</p>
              </details>}
              {!beforeSend && content.magneticBricks.length > 0 ? (
                <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.8rem] text-ink-soft">
                  Étiquettes à toucher :
                  {content.magneticBricks.slice(0, 5).map((brick) => (
                    <Chip key={brick} wrap>
                      {brick}
                    </Chip>
                  ))}
                </p>
              ) : null}
              {step.unitTrapWarning ? (
                <Callout tone="care" className="mt-2 p-2.5 text-[0.82rem]">
                  <p>{plainText(step.unitTrapWarning, childName)}</p>
                </Callout>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
