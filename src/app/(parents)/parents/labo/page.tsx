'use client';

/**
 * Espace Parents · Laboratoire.
 * Les coulisses du Précepteur : tout ce qu’il ajuste, pourquoi, et comment revenir en arrière.
 * Principe « boîte de verre » : aucune décision sans explication lisible. Les réglages avancés
 * et les simulateurs sont repliés dans le « Mode expert ».
 */

import { useEffect, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink, Card, Chip, PageHeader, Toggle } from '@/ui/kit';
import { AnchorNav, Callout, Section, SectionBoundary } from '@/ui/parents/blocks';
import { AutonomySection } from '@/ui/parents/labo/Autonomy';
import { CollectiveInsightsSection } from '@/ui/parents/labo/expert/CollectiveInsights';
import { ContextScenariosSection } from '@/ui/parents/labo/expert/ContextScenarios';
import { DetourPassionsSection } from '@/ui/parents/labo/expert/DetourPassions';
import { ProsodyBackspaceSection } from '@/ui/parents/labo/expert/ProsodyBackspace';
import { ScreenDirectiveSection } from '@/ui/parents/labo/expert/ScreenDirective';
import { SimulatorsSection } from '@/ui/parents/labo/expert/Simulators';
import { Vector6dSection } from '@/ui/parents/labo/expert/Vector6d';
import { GenomeVersionsSection } from '@/ui/parents/labo/GenomeVersions';
import { NightlyDreamSection } from '@/ui/parents/labo/NightlyDream';
import { SafeguardsSection } from '@/ui/parents/labo/Safeguards';
import { ToolingRfcsSection } from '@/ui/parents/labo/ToolingRfcs';
import { WhyTraceSection } from '@/ui/parents/labo/WhyTrace';
import { useChildLabel } from '@/ui/childLabel';
import { LAB as MAIN_SECTIONS } from '@/ui/parents/sections';

const EXPERT_SECTIONS = [
  { id: 'contextes', label: 'Soirées types' },
  { id: 'ecran', label: 'Réglages de l’écran' },
  { id: 'profil-6d', label: 'Repères de réglage' },
  { id: 'simulateurs', label: 'Simulateurs' },
  { id: 'voix-effacements', label: 'Voix et effacements' },
  { id: 'detour-passions', label: 'Détour et passions' },
  { id: 'pistes', label: 'Idées d’ailleurs' },
];

export default function ParentsLabPage() {
  const childName = useChildLabel();
  const quarantined = usePrecepteurStore((s) => s.isSessionQuarantinedOutlier);
  const frozen = usePrecepteurStore((s) => s.isAutonomyFrozenByParent);
  const [expert, setExpert] = useState(false);
  // Un lien vers une section du mode expert (« Soirées types », « Repères de réglage ») arrive sur une page où elle n'existe pas encore :
  // le mode expert s'ouvre, puis la page défile jusqu'à la section.
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.slice(1);
      if (!EXPERT_SECTIONS.some((section) => section.id === id)) return;
      // La section est déjà là (mode expert ouvert) : le navigateur et Next s'en chargent. Sinon, on l'ouvre et on y va ensuite.
      if (document.getElementById(id)) return;
      wanted.current = id;
      setExpert(true);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  useEffect(() => {
    if (!expert || !wanted.current) return;
    const target = document.getElementById(wanted.current);
    wanted.current = null;
    target?.scrollIntoView();
    // Le lecteur d'écran arrive sur la section, pas seulement l'œil (Next n'a pas pu y mettre le focus : elle n'existait pas encore).
    target?.focus({ preventScroll: true });
  }, [expert]);

  return (
    <div className="parent-guide space-y-5">
      <PageHeader
        title="Laboratoire"
        lead={`Vous pouvez vous passer de cette page : tout marche sans elle. Elle montre comment Précepteur s’adapte à ${childName}, et pourquoi. Si vous changez un réglage, vous pourrez revenir en arrière.`}
        action={quarantined || frozen ? (
          <div className="flex flex-wrap items-center gap-2">
            {quarantined ? <Chip tone="wax">Soirée mise de côté</Chip> : null}
            {frozen ? <Chip tone="sea">Niveau d’aide bloqué</Chip> : null}
          </div>
        ) : undefined}
      />

      <AnchorNav items={expert ? [...MAIN_SECTIONS, ...EXPERT_SECTIONS] : MAIN_SECTIONS} label="Sommaire du laboratoire" />
      <div className="min-w-0 space-y-5">

        <NightlyDreamSection />
        <SectionBoundary title="Pourquoi l’écran a changé">
          <WhyTraceSection />
        </SectionBoundary>
        <GenomeVersionsSection />
        <SafeguardsSection />
        <AutonomySection />
        <ToolingRfcsSection />

        <Card tone="tinted" className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0 space-y-1">
            <h2 className="text-[1.15rem] text-ink">Cap, le compagnon</h2>
            <p className="text-ink-soft">
              Une page d’essai du dessin de Cap : ses allures, ses humeurs, ses mouvements. Elle ne change rien pour votre enfant.
            </p>
          </div>
          <ButtonLink href="/parents/labo/mascotte" variant="secondary">
            Voir les dessins de Cap
          </ButtonLink>
        </Card>

        <Card tone="tinted" className="space-y-3 p-5">
          <h2 className="text-[1.15rem] text-ink">Examiner une proposition d’IA</h2>
          <p className="text-ink-soft">Un essai pour vous, sur des exercices inventés : choisir ce qu’on envoie à une IA, vérifier sa réponse, puis décider. Au départ, aucune IA n’est reliée.</p>
          <ButtonLink href="/parents/labo/delegation" variant="secondary">Ouvrir l’essai</ButtonLink>
        </Card>

        <Section
          id="expert"
          title="Mode expert"
          tone="lilac"
          lead="Pour les curieux : des essais et des réglages internes. Rien ici ne mesure les capacités de votre enfant."
        >
          <Toggle
            checked={expert}
            onChange={setExpert}
            label="Afficher le mode expert"
            description="Soirées types, réglages de l’écran, simulateurs, voix et effacements…"
          />
          {expert ? (
            <Callout tone="care">
              <p>Attention : trois essais changent vraiment la séance de votre enfant. Ce sont « Soirées types », « Quand proposer une pause ? » et « Mode direct ce soir ». Utilisez-les en dehors des devoirs. Les autres essais ne changent rien.</p>
            </Callout>
          ) : null}
        </Section>

        {expert ? (
          <>
            <ContextScenariosSection />
            <ScreenDirectiveSection />
            <Vector6dSection />
            <SimulatorsSection />
            <ProsodyBackspaceSection />
            <DetourPassionsSection />
            <CollectiveInsightsSection />
          </>
        ) : null}
      </div>
    </div>
  );
}
