import { FamilyEntry } from '@/ui/famille/FamilyEntry';
import { ChildGate } from '@/ui/shell/ChildGate';

/** Mode Bulle : chaque page utilise <FocusShell> (pas de navigation pendant le travail). */
export default function BulleLayout({ children }: { children: React.ReactNode }) {
  return <FamilyEntry><ChildGate>{children}</ChildGate></FamilyEntry>;
}
