'use client';

/**
 * Espace Parents · Journal de découvertes.
 * Le résumé de la semaine en tête, ouvert. Les modules se rangent ensuite en deux listes de lignes repliables, chacune avec la
 * phrase courte de ce qu’elle contient :
 * - les activités de l’enfant, tirées des vraies séances : courbes de sérénité et d’autonomie, mémoire des victoires, esprit
 *   critique, forces divergentes, projets et explications ;
 * - les pistes et exemples à explorer ensemble : découvertes validées, idées écartées, fiche passerelle, simulateur.
 * Une ligne s’ouvre au doigt, au clavier ou par l’ancre de l’adresse (« Voir les courbes » de la vue d’ensemble vise `#courbes`).
 * Principe : comprendre sans surveiller. Pas de classement, pas de note brute en premier.
 */

import { PageHeader } from '@/ui/kit';
import { de } from '@/ui/text';
import { JOURNAL as SECTIONS } from '@/ui/parents/sections';
import { AnchorNav, FoldGroup, Section, SectionBoundary } from '@/ui/parents/blocks';
import { BridgeSheetSection } from '@/ui/parents/journal/BridgeSheet';
import { CausalSimulator } from '@/ui/parents/journal/CausalSimulator';
import { CriticalBarometerSection } from '@/ui/parents/journal/CriticalBarometer';
import { CurvesSection } from '@/ui/parents/journal/Curves';
import { DiscardedSection, DiscoveriesSection } from '@/ui/parents/journal/Discoveries';
import { DivergentStrengthsSection } from '@/ui/parents/journal/DivergentStrengths';
import { VictoryMemorySection } from '@/ui/parents/journal/VictoryMemory';
import { WeekSummarySection } from '@/ui/parents/journal/WeekSummary';
import { useChildLabel } from '@/ui/childLabel';
import {
  PROJECT_OBSERVATIONS_LEAD,
  PROJECT_OBSERVATIONS_TITLE,
  ProjectObservationsBody,
} from '@/ui/programming/ProjectObservations';

/** La phrase courte de chaque ligne, par `id` de section : ce qu’on y trouve, pour choisir la bonne sans l’ouvrir. */
const ACTIVITY_HINTS = {
  courbes: 'Soirs travaillés, courbes et repères par matière',
  victoires: 'Souvenirs de réussite et Défis Flash',
  'esprit-critique': 'Comment votre enfant vérifie une information',
  forces: 'Idées gardées et créations du Studio',
  'observations-projets': 'Résultat, aide reçue et explication personnelle',
};

const IDEAS_HINTS = {
  decouvertes: 'Des idées à essayer, pas des conclusions',
  ecartees: 'Des habitudes qui gênent parfois, et quoi essayer',
  passerelle: 'Trois demandes simples à lui transmettre',
  simulateur: 'Un exercice inventé, plus court ou plus long',
};

export default function ParentsJournalPage() {
  const childName = useChildLabel();

  return (
    <div className="parent-guide space-y-5">
      <PageHeader
        title="Journal de découvertes"
        lead={`Retrouvez les activités ${de(childName)}, les idées gardées et des exemples à explorer ensemble.`}
      />
      <AnchorNav items={SECTIONS} label="Sommaire du journal" />
      <div className="min-w-0 space-y-7">
        <WeekSummarySection variant="journal" />
        <FoldGroup title={`Les activités ${de(childName)}`} hints={ACTIVITY_HINTS}>
          <CurvesSection />
          <SectionBoundary title="Mémoire des victoires">
            <VictoryMemorySection />
          </SectionBoundary>
          <CriticalBarometerSection />
          <DivergentStrengthsSection />
          <SectionBoundary title="Projets et explications">
            <Section id="observations-projets" title={PROJECT_OBSERVATIONS_TITLE} lead={PROJECT_OBSERVATIONS_LEAD}>
              <ProjectObservationsBody />
            </Section>
          </SectionBoundary>
        </FoldGroup>
        <FoldGroup title="Pistes et exemples à explorer" hints={IDEAS_HINTS}>
          <DiscoveriesSection />
          <DiscardedSection />
          <BridgeSheetSection />
          <CausalSimulator />
        </FoldGroup>
      </div>
    </div>
  );
}
