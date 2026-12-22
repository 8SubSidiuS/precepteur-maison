'use client';


/** Réglages de l’édition locale. */

import { ButtonLink, PageHeader } from '@/ui/kit';
import { de } from '@/ui/text';
import { SETTINGS as SECTIONS } from '@/ui/parents/sections';
import { AnchorNav, FoldGroup, Section } from '@/ui/parents/blocks';
import { AgeStyleSection } from '@/ui/parents/reglages/AgeStyleSection';
import { ComfortNeedsSection } from '@/ui/parents/reglages/ComfortNeedsSection';
import { ParentCodeSection, PointerSection, WelcomeSection } from '@/ui/parents/reglages/DeviceSections';
import { BackupSection } from '@/ui/parents/reglages/BackupSection';
import { ErasePanel } from '@/ui/parents/reglages/ErasePanel';
import { InstallSection } from '@/ui/parents/reglages/InstallSection';
import { ProfileSection } from '@/ui/parents/reglages/ProfileSection';
import { DemoSection, ProfilesSection } from '@/ui/parents/reglages/ProfilesSection';
import { useChildLabel } from '@/ui/childLabel';

/** La phrase courte de chaque ligne, par `id` de section : ce qu’on y trouve, pour choisir la bonne sans l’ouvrir. */
const CHILD_HINTS = {
  profil: 'Prénom, âge, classe et comment l’enfant vous appelle',
  style: 'Taille des textes et des boutons, ton, compagnon',
  confort: 'Ce qui aide au quotidien, sans diagnostic',
  pointeur: 'Taille des zones à cliquer',
};

const ACCESS_HINTS = {
  code: 'Le code à 4 chiffres de cet espace',
  installation: 'Comme une application, sans barre d’adresse',
};


const WELCOME_HINTS = {
  rencontre: 'Rejouer l’accueil, sans rien effacer',
  demo: 'Un profil fictif, séparé de ceux de vos enfants',
};

const DATA_HINTS = {
  sauvegarde: 'Exporter ou restaurer un fichier par enfant',
  donnees: 'Ce que conserve ce navigateur',
  effacer: 'Tout supprimer de cet appareil, pour de bon',
};

export default function ParentsSettingsPage() {
  const childName = useChildLabel();

  return (
    <div className="parent-guide space-y-5">
      <PageHeader
        title="Réglages"
        action={<ButtonLink href="/parents/guide" size="sm">Ouvrir le guide des parents</ButtonLink>}
        lead={`Le profil ${de(childName)}, les aides à la lecture et les sauvegardes.`}
      />
      <AnchorNav items={SECTIONS} label="Sommaire des réglages" />
      <div className="min-w-0 space-y-7">
        <ProfilesSection />
        <FoldGroup title={`Pour ${childName}`} hints={CHILD_HINTS}>
          <ProfileSection />
          <AgeStyleSection />
          <ComfortNeedsSection />
          <PointerSection />
        </FoldGroup>
        <FoldGroup title="Code parent et installation" hints={ACCESS_HINTS}>
          <ParentCodeSection />
          <InstallSection />
        </FoldGroup>
        <FoldGroup title="Accueil et démonstration" hints={WELCOME_HINTS}>
          <WelcomeSection />
          <DemoSection />
        </FoldGroup>
        <FoldGroup title="Sauvegarde et données" hints={DATA_HINTS}>
          <BackupSection />
          <Section id="donnees" title="Où sont conservées les données ?">
            <div className="reading space-y-2 text-ink-soft">
              <p>Les profils, les réponses et le journal sont conservés dans le navigateur, sur cet ordinateur. Chaque personne qui utilise la même session du navigateur peut avoir accès à ces données. Utilisez une session distincte par famille.</p>
              <p>Exportez régulièrement une sauvegarde par enfant et gardez-la dans un endroit privé. Sauvegardez séparément les projets du Studio.</p>
              <p>Le lanceur ne connecte ni compte familial en ligne, ni assistant distant. {process.env.NEXT_PUBLIC_DICTEE === 'oui' ? 'Dictée activée. Si vous autorisez le micro, le navigateur peut transmettre la voix à son fournisseur.' : 'La dictée par le navigateur est désactivée.'}</p>
            </div>
          </Section>
          <ErasePanel />
        </FoldGroup>
      </div>
    </div>
  );
}
