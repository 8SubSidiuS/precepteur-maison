'use client';

import { GuideNotice } from '@/ui/parents/guide/GuideNotice';

/**
 * Espace Parents · Vue d’ensemble.
 * Un résumé calme : ce soir, les contrôles à venir, les signaux de ce soir en langage clair,
 * un moment fierté, trois idées de conversation et, tout en bas, les mots du Précepteur. Rien ici n’affiche de note brute ni de flux en direct.
 * Avant la première séance, le résumé, les signaux et (sans devoir prêt) le moment fierté n’ont rien de vrai à montrer : ils se
 * rangent dans « Après les premières séances » au lieu d’aligner leurs cartes vides.
 */

import { useState } from 'react';
import { BackupCapacity } from '@/ui/backup/BackupCapacity';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { ButtonLink, PageHeader } from '@/ui/kit';
import { SectionBoundary } from '@/ui/parents/blocks';
import { ConversationIdeasCard, PrideMomentCard } from '@/ui/parents/overview/ConversationCards';
import { FirstEveningsCard } from '@/ui/parents/overview/FirstEveningsCard';
import { GlossarySection } from '@/ui/parents/overview/Glossary';
import { Shortcuts } from '@/ui/parents/overview/Shortcuts';
import { SignalsCard } from '@/ui/parents/overview/SignalsCard';
import { TonightCard } from '@/ui/parents/overview/TonightCard';
import { UpcomingExamsCard } from '@/ui/parents/overview/UpcomingExamsCard';
import { WeekSummarySection } from '@/ui/parents/journal/WeekSummary';
import { useHasObservations } from '@/ui/parents/useHasObservations';
import { useMissionsWithProgress } from '@/ui/missions';
import { de, withFirstOrdinal } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

export default function ParentsOverviewPage() {
  const profile = useFamilyStore(selectActiveProfile);
  const childName = useChildLabel();
  // La page ne se rend qu'après l'ouverture de l'Espace Parents (jamais sur le serveur) : la date se lit tout de suite. Posée dans un effet,
  // elle arrivait une fraction de seconde après l'affichage, et le haut de la page bougeait sous les yeux du parent.
  const [today] = useState(() => {
    const now = new Date();
    const day = withFirstOrdinal(now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), now);
    return day.charAt(0).toUpperCase() + day.slice(1);
  });
  const observed = useHasObservations();
  const hasMissions = useMissionsWithProgress().length > 0;

  return (
    <div className="space-y-5">
      {/* La date ouvre la phrase d'introduction : un surtitre au-dessus du titre répétait l'en-tête sans rien hiérarchiser. */}
      <PageHeader
        title="Vue d’ensemble"
        lead={`${today}. Un résumé de la semaine ${de(childName)} sur cet appareil, en quelques minutes.`}
      />
      {profile && !profile.demo && <BackupCapacity key={'backup-' + profile.id} id={profile.id} overview />}
      {profile && !profile.demo && (
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/parents/devoirs">Ajouter un devoir</ButtonLink>
          <ButtonLink variant="secondary" href="/parents/reglages#sauvegarde">Sauvegarder le travail</ButtonLink>
        </div>
      )}
      <GuideNotice hasWork={observed || hasMissions} />
      <TonightCard />
      {observed ? <WeekSummarySection variant="overview" /> : null}
      <SectionBoundary title="Contrôles à venir">
        <UpcomingExamsCard />
      </SectionBoundary>
      {observed ? <SignalsCard /> : <FirstEveningsCard withPrideMoment={!hasMissions} />}
      <SectionBoundary title="Idées de conversation">
        {hasMissions ? <PrideMomentCard /> : null}
        <ConversationIdeasCard />
      </SectionBoundary>
      <Shortcuts />
      <GlossarySection />
    </div>
  );
}
