'use client';

/** Les formulations que l’enfant a choisi de garder, accompagnées du retour de l’atelier. */

import { FirstStep } from '@/ui/kit/FirstStep';
import { ChevronLeft, Gem } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { ButtonLink, Card, Chip, CompanionSays, PageHeader } from '@/ui/kit';
import { nomMatiere } from './donnees-studio';
import { sansEtiquette } from './texte';
import { Pagination, usePagine, useTexte } from './ui';

export function CoffrePepites() {
  const pepites = usePrecepteurStore((s) => s.divergentNuggetsArchive);
  const byAge = useByAge();
  const t = useTexte();
  const { maxChoices } = useAgeUi();
  const pages = usePagine(pepites, Math.min(maxChoices, 3));

  const ligne = byAge({
          explorateur: 'Voici tes idées géniales.',
          aventurier: 'Chaque pépite est une idée à toi, gardée telle qu’elle est venue.',
          pilote: 'Tes idées et les exemples du cours.',
        });

  return (
    <div className="space-y-6">
      <div>
        <ButtonLink href="/hors-piste" variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
          Loisirs
        </ButtonLink>
      </div>
      <PageHeader
        title="Le coffre à pépites"
        lead={pepites.length > 0 && "Retrouve tes mots et le repère du cours qui les accompagne."}
        action={pepites.length > 0 && <Chip tone="lilac" icon={<Gem />}>{pepites.length} pépite{pepites.length > 1 ? 's' : ''}</Chip>}
      />
      {pepites.length === 0 ? (
        <FirstStep scene="coffre" actions={
          <ButtonLink href="/hors-piste/studio/double-tamis" variant="primary" size="lg" icon={<Gem />}>
            Tester une idée
          </ButtonLink>
        }>
          <h2>Ta première pépite</h2>
          <p className="reading text-ink-soft">Explique une idée avec tes mots, puis compare-les à ceux du cours.</p>
        </FirstStep>
      ) : (
        <>
          <CompanionSays mood="joie" text={ligne} scene="ambient">{ligne}</CompanionSays>
          <ul className="space-y-4" aria-label="Les pépites">
            {pages.visibles.map((pepite) => (
              <li key={pepite.id}>
                <Card tone="raised" className="space-y-4 p-6">
                  {/* Pas de jauge « Originalité » : le score ne comptait que des mots-clés de l'idée, il ne mesurait pas l'originalité. */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Chip tone="lilac" wrap>
                      {nomMatiere(pepite.subject)}
                    </Chip>
                  </div>
                  <p className="reading text-[0.95rem] text-ink-soft">{t(pepite.exercisePromptSummary)}</p>
                  <blockquote className="reading whitespace-pre-wrap break-words rounded-card border border-lilac/25 bg-lilac-soft px-4 py-3 text-[1.08rem] italic text-ink">
                    « {pepite.childRawDivergentIdea} »
                  </blockquote>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="space-y-1 rounded-card border border-kelp/25 bg-kelp-soft p-4">
                      <h2 className="font-display text-[1.05rem] text-ink">Ce que l’atelier a repéré</h2>
                      <p className="reading text-[0.98rem] text-ink">{t(sansEtiquette(pepite.tamisAValidationFr))}</p>
                    </div>
                    <div className="space-y-1 rounded-card border border-cap/20 bg-cap-soft p-4">
                      <h2 className="font-display text-[1.05rem] text-ink">Repère du cours</h2>
                      <p className="reading text-[0.98rem] text-ink">{t(sansEtiquette(pepite.tamisBCollegeCodeTranslationFr))}</p>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={pages.page} pages={pages.pages} onPrecedente={pages.precedente} onSuivante={pages.suivante} libelle="Autres pépites" />
          <ButtonLink href="/hors-piste/studio/double-tamis" variant="secondary" size="lg" icon={<Gem />}>
            Ajouter une pépite
          </ButtonLink>
        </>
      )}
    </div>
  );
}
