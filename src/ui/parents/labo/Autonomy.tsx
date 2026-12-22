'use client';

import type { AutonomyTier1To4, IntraStepScaffoldingCran } from '@/engines/scaffolding-6e/fading-4-stages';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Chip, Segmented, Toggle } from '@/ui/kit';
import { Callout, KeyValue, Section } from '../blocks';
import { CRAN_EFFECT_NOTE, CRAN_LABELS, cranText, TIER_NOTES, TIER_WHEN } from '../labels';

const TIERS: AutonomyTier1To4[] = [1, 2, 3, 4];
const CRANS: IntraStepScaffoldingCran[] = ['E1', 'E2', 'E3', 'E4'];

/** Niveau d’aide (1 à 4) et filet de sécurité « soirée houleuse ». */
export function AutonomySection() {
  const baseline = usePrecepteurStore((s) => s.baselineAutonomyTier);
  const active = usePrecepteurStore((s) => s.activeAutonomyTier);
  const cran = usePrecepteurStore((s) => s.activeIntraStepCran);
  const cranSemantics = usePrecepteurStore((s) => s.cranSemantics);
  const stormy = usePrecepteurStore((s) => s.stormyEveningSafetyNetActive);
  const frozen = usePrecepteurStore((s) => s.isAutonomyFrozenByParent);
  const quarantined = usePrecepteurStore((s) => s.isSessionQuarantinedOutlier);
  const setBaseline = usePrecepteurStore((s) => s.setBaselineAutonomyTier);
  const setCran = usePrecepteurStore((s) => s.setIntraStepCran);
  const toggleStormy = usePrecepteurStore((s) => s.toggleStormyEveningSafetyNet);

  const locked = frozen || quarantined;

  return (
    <Section
      id="autonomie"
      title="Niveau d’aide"
      // Rien ne fait monter le niveau de semaine en semaine : `selectActiveAutonomyTier` part du niveau choisi, le baisse (soirée
      // houleuse, énergie basse) ou le monte à 4 (contrôle à J-2 au plus). « Retire ses aides très progressivement » promettait une
      // montée que personne n'exécute. Le cran d'aide dans une étape se choisit à part, plus bas (Tome 12 P0-F01).
      lead="Vous choisissez deux choses : qui découpe l’énoncé, et combien d’aide est proposée dans une étape. Un Défi Flash réussi ne retire aucune aide."
    >
      <p className="text-[0.9rem] text-ink-soft">
        Le découpage va du niveau 1 (le plus d’aide) au niveau 4 (le moins d’aide). Aujourd’hui, seul le niveau 1 change l’écran de votre enfant : des ciseaux
        montrent les coupes. Le niveau est aussi noté dans le PDF de fin de devoir.
      </p>
      {locked ? (
        <Callout tone="care">
          <p>
            {frozen
              ? 'Le niveau d’aide est bloqué. Pour le changer, désactivez d’abord « Bloquer le niveau d’aide », plus haut.'
              : 'Ce soir est mis de côté : le niveau d’aide ne peut pas être changé. Pour le changer, désactivez « Soirée mise de côté », plus haut.'}
          </p>
        </Callout>
      ) : (
        <Segmented<AutonomyTier1To4>
          label="Découpage de l’énoncé"
          value={baseline}
          onChange={setBaseline}
          options={TIERS.map((tier) => ({ value: tier, label: `Niveau ${tier}` }))}
        />
      )}

      {/* Choisir un autre niveau de départ change ce bloc : la zone d'état, déjà là, annonce le nouveau niveau. */}
      <div role="status" aria-live="polite" className="space-y-2 rounded-card border border-line/70 bg-raised p-4">
        <div className="flex flex-wrap items-center gap-2">
          {/* Le titre du catalogue du moteur tutoie l'enfant (« Je te montre où je coupe ») et parle d'escalade et de « Fluos » : le niveau suffit,
              la phrase dessous dit ce qu'il fait. */}
          <p className="text-[0.95rem] font-semibold text-ink">Niveau {active}</p>
          {active !== baseline ? <Chip tone="wax" wrap>
              Appliqué ce soir : niveau {active}
            </Chip> : null}
        </div>
        <p className="text-[0.86rem] text-ink-soft">{TIER_NOTES[active]}</p>
        <dl>
          <KeyValue label="Quand l’utiliser">{TIER_WHEN[active]}</KeyValue>
          <KeyValue label="Aide dans une étape">{cranText(cran)}</KeyValue>
        </dl>
        {cranSemantics === 'legacy-ambiguous' ? (
          <p className="text-[0.86rem] text-ink-soft">
            Ce réglage vient d’une ancienne version, où les noms prêtaient à confusion. Vérifiez qu’il vous convient :
            choisissez-le de nouveau ci-dessous, ou prenez-en un autre.
          </p>
        ) : null}
      </div>
      {/* Après le choix, pas avant : c'est une précision, et le parent trouvait neuf phrases avant le premier bouton. */}
      <p className="text-[0.86rem] text-ink-soft">
        Précepteur change ce niveau tout seul dans deux cas. Il passe au niveau 1 les soirs difficiles ou de fatigue. Il passe au niveau 4 le jour
        d’un contrôle et les deux jours d’avant, si l’énergie est bonne. Ensuite, il revient au niveau que vous avez choisi.
      </p>

      <div className="space-y-2 rounded-card border border-line/70 bg-raised p-4">
        <p className="text-[0.95rem] font-semibold text-ink">Aide dans une étape</p>
        <p className="text-[0.86rem] text-ink-soft">
          Ici, c’est l’inverse du découpage : à gauche, peu d’aide ; à droite, beaucoup d’aide.
        </p>
        {!locked ? (
          <Segmented<IntraStepScaffoldingCran>
            label="Aide dans une étape"
            value={cran}
            onChange={setCran}
            options={CRANS.map((value) => ({ value, label: CRAN_LABELS[value] }))}
          />
        ) : (
          <p className="text-[0.86rem] text-ink-soft">Bloqué pour l’instant : votre choix est gardé.</p>
        )}
        <p className="text-[0.82rem] text-ink-soft">{CRAN_EFFECT_NOTE}</p>
      </div>

      <div className="rounded-card border border-line/70 bg-raised px-4 py-3.5">
        <Toggle
          checked={stormy}
          onChange={() => toggleStormy()}
          label="Plus d’aide ce soir"
          description="Pour un soir de fatigue ou de tension : l’énoncé est découpé au niveau 1, le plus d’aide. La soirée compte quand même. Pour ne pas la compter, voyez « Soirée mise de côté », plus haut. S’arrête tout seul à 4 h du matin. Si le niveau d’aide est bloqué, le découpage ne change pas."
        />
      </div>
    </Section>
  );
}
