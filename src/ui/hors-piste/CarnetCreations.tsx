'use client';

/** Le carnet de créations : toutes les cartes postales du Studio, avec leur croquis s’il y en a un. */

import { FirstStep } from '@/ui/kit/FirstStep';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { ButtonLink, Chip, CompanionSays, PageHeader } from '@/ui/kit';
import { PICTOS } from '@/ui/pictos';
import { CartePostale } from './CartePostale';
import { useHorsPiste } from './progression';
import { Pagination, usePagine } from './ui';

export function CarnetCreations({ depuisStudio = false }: { depuisStudio?: boolean }) {
  const cartes = usePrecepteurStore((s) => s.studioPostcards);
  const croquis = useHorsPiste((s) => s.croquis);
  const byAge = useByAge();
  const { maxChoices } = useAgeUi();
  const pages = usePagine(cartes, Math.min(maxChoices, 3));

  const titrePage = useRef<HTMLHeadingElement>(null);
  const pageDemandee = useRef(false);
  const changerPage = (decalage: number) => {
    pageDemandee.current = true;
    pages.aller(pages.page + decalage);
  };
  useEffect(() => {
    if (!pageDemandee.current) return;
    pageDemandee.current = false;
    titrePage.current?.focus({ preventScroll: true });
    titrePage.current?.scrollIntoView({ block: 'start' });
  }, [pages.page]);

  const navigation = {
    page: pages.page,
    pages: pages.pages,
    onPrecedente: () => changerPage(-1),
    onSuivante: () => changerPage(1),
  };

  const ligne = byAge({
          explorateur: 'Voici tout ce que tu as inventé !',
          aventurier: 'Tout ce que tu as inventé est rangé ici. Tu peux le montrer à ta famille.',
          pilote: 'Tes créations, prêtes à être montrées.',
        });

  return (
    <div className="space-y-6">
      <div>
        <ButtonLink href={depuisStudio ? '/hors-piste/studio#studio-carnet' : '/hors-piste'} variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
          {depuisStudio ? 'Retour au Studio' : 'Loisirs'}
        </ButtonLink>
      </div>
      <PageHeader
        title="Mon carnet de créations"
        lead={cartes.length > 0 && "Chaque carte postale garde ton idée, tes choix et ce que tu as vérifié."}
        action={cartes.length > 0 && <Chip tone="wax" icon={PICTOS.creations}>{cartes.length} carte{cartes.length > 1 ? 's' : ''}</Chip>}
      />
      {cartes.length === 0 ? (
        <FirstStep scene="carnet" actions={
          <ButtonLink href="/hors-piste/studio" variant="primary" size="lg" icon={PICTOS.etincelle}>
            Aller au Studio
          </ButtonLink>
        }>
          <h2>Ta première carte postale</h2>
          <p className="reading text-ink-soft">Choisis un atelier. À la fin, garde ta création dans le carnet.</p>
        </FirstStep>
      ) : (
        <>
          <CompanionSays mood="fier" text={ligne} scene="ambient">{ligne}</CompanionSays>
          <Pagination {...navigation} libelle="Pages du carnet, avant les cartes" />
          {pages.pages > 1 && (
            <h2 ref={titrePage} tabIndex={-1} className="scroll-mt-40 text-[1.15rem] text-ink">
              {pages.visibles.length === 1
                ? `Carte ${pages.debut + 1} sur ${cartes.length}`
                : `Cartes ${pages.debut + 1} à ${pages.debut + pages.visibles.length} sur ${cartes.length}`}
            </h2>
          )}
          <ul className="space-y-4" aria-label="Les cartes postales">
            {pages.visibles.map((carte) => (
              <li key={carte.postcardId}>
                <CartePostale carte={carte} croquis={croquis[carte.postcardId]} />
              </li>
            ))}
          </ul>
          <Pagination {...navigation} libelle="Pages du carnet, après les cartes" />
          <ButtonLink href="/hors-piste/studio" variant="secondary" size="lg" icon={PICTOS.etincelle}>
            Une nouvelle création
          </ButtonLink>
        </>
      )}
    </div>
  );
}
