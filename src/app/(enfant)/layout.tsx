import type { Metadata } from 'next';
import { FamilyEntry } from '@/ui/famille/FamilyEntry';
import { ChildGate } from '@/ui/shell/ChildGate';
import { ChildShell } from '@/ui/shell/ChildShell';
import { AgentContentBridge } from '@/ui/sync/AgentContentBridge';
import { HomeworkSyncBridge } from '@/ui/sync/HomeworkSyncBridge';

/** Titre de la page d'accueil de l'enfant ; chaque autre page a le sien (un `layout.tsx` dans son dossier). Jamais le prénom. */
export const metadata: Metadata = { title: { default: 'Accueil', template: '%s · Précepteur' } };

export default function EnfantLayout({ children }: { children: React.ReactNode }) {
  return (
    <FamilyEntry><ChildGate>
      <HomeworkSyncBridge />
      <AgentContentBridge />
      <ChildShell>{children}</ChildShell>
    </ChildGate></FamilyEntry>
  );
}
