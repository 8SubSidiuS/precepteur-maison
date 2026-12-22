import type { Metadata } from 'next';
import { FamilySharedScreen } from '@/ui/famille/FamilySharedScreen';
export const metadata: Metadata = { title: 'Espace Parents partagé' };
export default function Page() { return <FamilySharedScreen />; }
