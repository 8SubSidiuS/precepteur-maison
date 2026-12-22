'use client';

import { ArrowRight } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi } from '@/ui/age';
import { ButtonLink, Card, Chip } from '@/ui/kit';
import { dossiersPourAge } from './donnees';
import { bilanDesSignalements, compteBluffs } from './lecture-bouclier';
import { useHorsPiste } from './progression';
import { Blason } from './Scenes';

export function Bouclier() {
  const resolus = useHorsPiste((s) => s.resolus);
  const entree = usePrecepteurStore((s) => s.criticalSensorsInput);
  const { band } = useAgeUi();
  const dossiers = dossiersPourAge(band);
  const termines = dossiers.filter((d) => resolus[d.id]).length;
  const prochain = dossiers.find((d) => !resolus[d.id]);
  const progression = termines / dossiers.length;
  const rivets = [0, 1, 2, 3] as const;
  const rang = prochain ? rivets[Math.min(3, Math.ceil(4 * progression))] : 4;
  const nom = prochain ? (termines ? 'Bouclier en construction' : 'Bouclier en chantier') : 'Bouclier complet';
  const bluffs = compteBluffs(entree);

  return (
    <Card as="section" tone="sea" className="grid grid-cols-1 items-center gap-6 p-6 md:grid-cols-[9rem_1fr]" aria-labelledby="bouclier-titre">
      <div className="mx-auto w-28 md:w-full">
        <Blason pourcentage={progression * 100} rang={rang} />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="bouclier-titre" className="text-[1.4rem] text-ink">Mon bouclier anti-bluff</h2>
          <Chip tone="wax" wrap>{nom}</Chip>
        </div>
        <div className="space-y-1">
          <p className="reading font-semibold text-ink">
            {termines} {termines > 1 ? 'dossiers terminés' : 'dossier terminé'} sur {dossiers.length}.
          </p>
          <p className="reading text-ink-soft">
            {!prochain ? 'Tu as tous les tampons. Quel dossier veux-tu rejouer ?'
              : rang === 0 ? 'Termine un dossier pour gagner le premier des 4 rivets, les gros clous ronds.'
              : `Ton bouclier a déjà ${rang} ${rang > 1 ? 'rivets' : 'rivet'} sur 4. Tu gagneras le dernier quand tous les dossiers seront terminés.`}
          </p>
          {bluffs.proposes > 0 && <p className="text-[0.9rem] text-ink-soft">
            Bluffs · {bilanDesSignalements(bluffs)}
          </p>}
        </div>
        <ButtonLink href={prochain ? `/hors-piste/detective/${prochain.id}` : '/hors-piste/detective'} variant="soft" size="md" iconRight={<ArrowRight />}>
          {prochain ? prochain.titre : 'Choisir un dossier à rejouer'}
        </ButtonLink>
      </div>
    </Card>
  );
}
