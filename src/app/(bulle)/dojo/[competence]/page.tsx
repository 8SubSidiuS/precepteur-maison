'use client';

import { useParams } from 'next/navigation';
import { DojoPlayer } from '@/ui/dojo/DojoPlayer';

/** Une compétence du Permis PC en plein écran (mode Bulle, sans télécommande). */
export default function DojoCompetencePage() {
  const params = useParams<{ competence: string }>();
  const raw = params?.competence ?? '';
  return <DojoPlayer skillId={decodeURIComponent(raw)} />;
}
