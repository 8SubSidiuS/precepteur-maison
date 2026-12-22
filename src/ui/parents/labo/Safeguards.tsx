'use client';

import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Toggle } from '@/ui/kit';
import { Callout, Section } from '../blocks';
import { de } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

/**
 * Garde-fous : trois interrupteurs pour que vous gardiez la main sur ce que le Précepteur
 * peut apprendre ou modifier. Tous sont réversibles.
 */
export function SafeguardsSection() {
  const childName = useChildLabel();
  const quarantined = usePrecepteurStore((s) => s.isSessionQuarantinedOutlier);
  const frozen = usePrecepteurStore((s) => s.isAutonomyFrozenByParent);
  const glitch = usePrecepteurStore((s) => s.intentionalGlitchActive);
  const toggleQuarantine = usePrecepteurStore((s) => s.toggleSessionQuarantineOutlier);
  const toggleFreeze = usePrecepteurStore((s) => s.toggleAutonomyFreezeByParent);
  const toggleGlitch = usePrecepteurStore((s) => s.toggleIntentionalGlitch);

  return (
    <Section
      id="garde-fous"
      title="Soirs difficiles"
      // « Soirée mise de côté » est enregistrée dans le journal : elle se retrouve au rechargement, jusqu'à 4 h du matin.
      // Seul « Jeu du détective » n'est pas enregistré (état de soirée) : il est rallumé à la réouverture de l'application.
      lead="Pour les jours qui ne ressemblent pas aux autres, ou quand vous préférez que rien ne bouge."
    >
      <div className="divide-y divide-line/60 rounded-card border border-line/70 bg-raised px-4 [&>div]:py-3.5">
        <Toggle
          checked={quarantined}
          onChange={() => toggleQuarantine()}
          label="Soirée mise de côté"
          description={`Pour ne pas compter ce soir : maladie, mauvaise nouvelle, gros chagrin. La séance ${de(childName)} ne compte pas dans les moyennes et ne change aucun réglage. S’arrête tout seul à 4 h du matin. Pour aider davantage, voyez « Plus d’aide ce soir », plus bas.`}
        />
        <Toggle
          checked={frozen}
          onChange={() => toggleFreeze()}
          label="Bloquer le niveau d’aide"
          description="Le niveau d’aide ne monte plus et ne baisse plus, jusqu’à ce que vous le débloquiez ici."
        />
        <Toggle
          checked={glitch}
          onChange={() => toggleGlitch()}
          label="Jeu du détective"
          description="De temps en temps, Précepteur glisse une erreur exprès, en disant que c’est un jeu, pour apprendre à vérifier. À couper un soir difficile. Le jeu se rallume quand l’application est rouverte."
        />
      </div>
      {quarantined || frozen ? (
        <Callout tone="care">
          <p>
            {quarantined ? 'Cette soirée est mise de côté : elle ne comptera ni dans les moyennes, ni dans les courbes. ' : ''}
            {frozen ? 'Le niveau d’aide est bloqué : il ne changera pas. ' : ''}
            Vous pouvez annuler à tout moment avec l’interrupteur ci-dessus.
          </p>
        </Callout>
      ) : null}
    </Section>
  );
}
